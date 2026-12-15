import "server-only";
import type { PoolClient } from "pg";
import { SecurityError, type SecurityPrincipal } from "./database";
import { applyFieldLevelSecurity, enforceRBACAndRecordScope } from "./authorization";
import { auditLogInterceptor } from "./audit";

export class MergeService {
  static score(left: Record<string, unknown>, right: Record<string, unknown>) {
    const normalize = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const emailMatch = normalize(left.Email) && normalize(left.Email) === normalize(right.Email);
    const phoneMatch = normalize(left.Phone) && normalize(left.Phone) === normalize(right.Phone);
    const nameLeft = normalize(left.Name); const nameRight = normalize(right.Name);
    const nameMatch = nameLeft && nameRight && (nameLeft === nameRight || nameLeft.includes(nameRight) || nameRight.includes(nameLeft));
    return Math.min(1, Number(Boolean(emailMatch)) * 0.55 + Number(Boolean(phoneMatch)) * 0.35 + Number(Boolean(nameMatch)) * 0.1);
  }

  static async merge(client: PoolClient, principal: SecurityPrincipal, requestId: string, input: { masterId: string; duplicateId: string; reason: string; expectedMasterVersion: number }) {
    await enforceRBACAndRecordScope(client, principal, "data_merge_corrections", "merge");
    if (input.masterId === input.duplicateId || input.reason.trim().length < 8) throw new SecurityError("Choose two different records and provide a merge reason.", 400, "INVALID_MERGE");
    const selected = await client.query<any>(
      `SELECT id,entity_type,display_ref,payload,owner_id,brand_id,classification,version,deleted_at,merged_into_id
       FROM crm_records r WHERE tenant_id=$1 AND id=ANY($2::uuid[]) AND deleted_at IS NULL AND merged_into_id IS NULL
         AND ${principal.roleKey === "tenant_admin" ? "true" : "(owner_id IN (WITH RECURSIVE rt(user_id) AS (SELECT $3::text UNION ALL SELECT p.user_id FROM security_principals p JOIN rt ON p.tenant_id=$1 AND p.manager_user_id=rt.user_id WHERE p.status='active') SELECT user_id FROM rt) OR EXISTS (SELECT 1 FROM security_sharing_rules s WHERE s.tenant_id=$1 AND s.record_id=r.id AND s.access_level='edit' AND (s.expires_at IS NULL OR s.expires_at>now()) AND (s.subject_user_id=$3 OR s.subject_role_id=$4)))"}
       FOR UPDATE`,
      [principal.tenantId, [input.masterId, input.duplicateId], principal.userId, principal.roleId],
    );
    const master = selected.rows.find((row: any) => row.id === input.masterId);
    const duplicate = selected.rows.find((row: any) => row.id === input.duplicateId);
    if (!master || !duplicate) throw new SecurityError("One or both records are unavailable in your authorized scope.", 404, "RECORD_NOT_FOUND");
    if (master.entity_type !== duplicate.entity_type || master.version !== input.expectedMasterVersion) throw new SecurityError("Records must have the same entity type and the master version must be current.", 409, "VERSION_CONFLICT");
    const before = { master: master.payload, duplicate: duplicate.payload };
    const proposedChanges = Object.fromEntries(Object.entries(duplicate.payload as Record<string, unknown>).filter(([key, value]) => key in master.payload ? master.payload[key] == null || master.payload[key] === "" : value != null && value !== ""));
    const writableChanges = await applyFieldLevelSecurity(client, principal, master.entity_type, proposedChanges, "write");
    const mergedPayload = { ...duplicate.payload, ...master.payload, ...writableChanges };
    const updated = await client.query(
      `UPDATE crm_records SET payload=$3::jsonb,version=version+1,updated_at=now() WHERE tenant_id=$1 AND id=$2 RETURNING version`,
      [principal.tenantId, master.id, JSON.stringify(mergedPayload)],
    );
    await client.query(
      `DELETE FROM crm_record_links link
       WHERE link.tenant_id=$1 AND (link.source_record_id=$2 OR link.target_record_id=$2)
         AND (CASE WHEN link.source_record_id=$2 THEN $3::uuid ELSE link.source_record_id END)
             <> (CASE WHEN link.target_record_id=$2 THEN $3::uuid ELSE link.target_record_id END)
         AND EXISTS (
           SELECT 1 FROM crm_record_links existing
           WHERE existing.tenant_id=$1 AND existing.id<>link.id
             AND existing.relationship_type=link.relationship_type
             AND existing.source_record_id=CASE WHEN link.source_record_id=$2 THEN $3::uuid ELSE link.source_record_id END
             AND existing.target_record_id=CASE WHEN link.target_record_id=$2 THEN $3::uuid ELSE link.target_record_id END
         )`, [principal.tenantId, duplicate.id, master.id],
    );
    await client.query("DELETE FROM crm_record_links WHERE tenant_id=$1 AND (source_record_id=$2 OR target_record_id=$2) AND (source_record_id=$2 AND target_record_id=$3 OR source_record_id=$3 AND target_record_id=$2)", [principal.tenantId, duplicate.id, master.id]);
    await client.query("UPDATE crm_record_links SET source_record_id=CASE WHEN source_record_id=$2 THEN $3 ELSE source_record_id END,target_record_id=CASE WHEN target_record_id=$2 THEN $3 ELSE target_record_id END WHERE tenant_id=$1 AND (source_record_id=$2 OR target_record_id=$2)", [principal.tenantId, duplicate.id, master.id]);
    await client.query("UPDATE security_documents SET record_id=$3 WHERE tenant_id=$1 AND record_id=$2", [principal.tenantId, duplicate.id, master.id]);
    await client.query("UPDATE security_sync_jobs SET record_id=$3,updated_at=now() WHERE tenant_id=$1 AND record_id=$2", [principal.tenantId, duplicate.id, master.id]);
    await client.query("UPDATE security_import_rows SET record_id=$3 WHERE tenant_id=$1 AND record_id=$2", [principal.tenantId, duplicate.id, master.id]);
    await client.query("UPDATE crm_records SET deleted_at=now(),purge_after=now()+interval '30 days',merged_into_id=$3,version=version+1,updated_at=now() WHERE tenant_id=$1 AND id=$2", [principal.tenantId, duplicate.id, master.id]);
    await client.query("UPDATE security_duplicate_candidates SET state='merged',reviewed_by=$3,reviewed_at=now() WHERE tenant_id=$1 AND (left_record_id=$2 OR right_record_id=$2)", [principal.tenantId, duplicate.id, principal.userId]);
    await client.query(
      `INSERT INTO security_merge_history (tenant_id,master_record_id,duplicate_record_id,actor_id,reason,before_state,after_state)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)`,
      [principal.tenantId, master.id, duplicate.id, principal.userId, input.reason.trim(), JSON.stringify({ master: master.payload, duplicate: duplicate.payload }), JSON.stringify(mergedPayload)],
    );
    await auditLogInterceptor(client, principal, requestId, { action: "record.merge", resourceType: master.entity_type, resourceId: master.id, before, after: { ...mergedPayload, mergedDuplicateId: duplicate.id, version: updated.rows[0].version } });
    return { masterId: master.id, duplicateId: duplicate.id, payload: mergedPayload, version: updated.rows[0].version };
  }
}
