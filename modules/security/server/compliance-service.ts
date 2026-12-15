import "server-only";
import type { PoolClient } from "pg";
import { SecurityError, type SecurityPrincipal } from "./database";
import { enforceRBACAndRecordScope } from "./authorization";
import { auditLogInterceptor } from "./audit";

const piiKey = /email|phone|mobile|address|birth|first.?name|last.?name|full.?name|password|secret|token|ssn|tax.?id|government.?id/i;

export class ComplianceService {
  static async createErasureRequest(client: PoolClient, principal: SecurityPrincipal, requestId: string, recordId: string, lawfulBasis: string) {
    await enforceRBACAndRecordScope(client, principal, "privacy_compliance", "create");
    if (lawfulBasis.trim().length < 8) throw new SecurityError("Record the request basis before submitting.", 400, "LAWFUL_BASIS_REQUIRED");
    const record = await client.query("SELECT id,entity_type FROM crm_records WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL", [principal.tenantId, recordId]);
    if (!record.rowCount) throw new SecurityError("Record not found in your authorized workspace.", 404, "RECORD_NOT_FOUND");
    const created = await client.query<{ id: string }>(
      `INSERT INTO security_privacy_requests (tenant_id,subject_record_id,request_type,lawful_basis,due_at)
       VALUES ($1,$2,'erasure',$3,now()+interval '30 days') RETURNING id`, [principal.tenantId, recordId, lawfulBasis.trim().slice(0, 1000)],
    );
    await auditLogInterceptor(client, principal, requestId, { action: "privacy.erasure_requested", resourceType: "privacy_request", resourceId: created.rows[0].id, after: { recordId, dueAt: "30 days" } });
    return { id: created.rows[0].id, status: "pending" };
  }

  static async fulfillErasure(client: PoolClient, principal: SecurityPrincipal, requestId: string, privacyRequestId: string) {
    await enforceRBACAndRecordScope(client, principal, "privacy_compliance", "approve");
    const request = await client.query<any>(
      `SELECT q.id,q.status,q.subject_record_id,r.entity_type,r.payload,r.deleted_at
       FROM security_privacy_requests q JOIN crm_records r ON r.tenant_id=q.tenant_id AND r.id=q.subject_record_id
       WHERE q.tenant_id=$1 AND q.id=$2 AND q.request_type='erasure' FOR UPDATE OF q,r`, [principal.tenantId, privacyRequestId],
    );
    const row = request.rows[0];
    if (!row) throw new SecurityError("Erasure request not found.", 404, "PRIVACY_REQUEST_NOT_FOUND");
    if (row.status !== "approved") throw new SecurityError("The request must be approved before fulfillment.", 409, "APPROVAL_REQUIRED");
    const hold = await client.query("SELECT 1 FROM security_legal_holds WHERE tenant_id=$1 AND record_id=$2 AND released_at IS NULL", [principal.tenantId, row.subject_record_id]);
    if (hold.rowCount) {
      await client.query("UPDATE security_privacy_requests SET status='blocked_legal_hold' WHERE tenant_id=$1 AND id=$2", [principal.tenantId, privacyRequestId]);
      await auditLogInterceptor(client, principal, requestId, { action: "privacy.erasure_blocked", resourceType: "privacy_request", resourceId: privacyRequestId, before: { status: row.status }, after: { status: "blocked_legal_hold" } });
      return { requestId: privacyRequestId, recordId: row.subject_record_id, anonymized: false, blockedByLegalHold: true };
    }
    const preserved: Record<string, unknown> = {};
    const removed: string[] = [];
    for (const [key, value] of Object.entries(row.payload as Record<string, unknown>)) {
      if (piiKey.test(key)) removed.push(key);
      else preserved[key] = value;
    }
    const anonymized = { ...preserved, anonymized: true, anonymizedAt: new Date().toISOString() };
    await client.query("UPDATE crm_records SET payload=$3::jsonb,deleted_at=now(),purge_after=NULL,version=version+1,updated_at=now() WHERE tenant_id=$1 AND id=$2", [principal.tenantId, row.subject_record_id, JSON.stringify(anonymized)]);
    await client.query("UPDATE security_privacy_requests SET status='completed',reviewed_by=$3,completed_at=now() WHERE tenant_id=$1 AND id=$2", [principal.tenantId, privacyRequestId, principal.userId]);
    await auditLogInterceptor(client, principal, requestId, { action: "privacy.erasure_fulfilled", resourceType: row.entity_type, resourceId: row.subject_record_id, before: row.payload, after: { anonymized: true, preservedMetricFields: Object.keys(preserved), removedPiiFieldCount: removed.length } });
    return { requestId: privacyRequestId, recordId: row.subject_record_id, anonymized: true, preservedMetricFields: Object.keys(preserved), removedPiiFieldCount: removed.length };
  }

  static async runRetentionBatch(client: PoolClient, principal: SecurityPrincipal, requestId: string, batchSize = 250) {
    if (principal.roleKey !== "tenant_admin") throw new SecurityError("Retention jobs require a workspace administrator.", 403, "PERMISSION_DENIED");
    const limit = Math.min(500, Math.max(1, Math.floor(batchSize)));
    const eligible = await client.query<any>(
      `SELECT r.id,r.entity_type,r.payload,p.action FROM crm_records r JOIN security_retention_policies p ON p.tenant_id=r.tenant_id AND p.entity_type=r.entity_type AND p.enabled
       WHERE r.tenant_id=$1 AND r.deleted_at IS NULL AND r.created_at<now()-(p.retention_days * interval '1 day')
       AND NOT EXISTS (SELECT 1 FROM security_legal_holds h WHERE h.tenant_id=r.tenant_id AND h.record_id=r.id AND h.released_at IS NULL)
       ORDER BY r.created_at LIMIT $2 FOR UPDATE OF r SKIP LOCKED`, [principal.tenantId, limit],
    );
    for (const record of eligible.rows) {
      if (record.action === "anonymize") {
        const scrubbed = Object.fromEntries(Object.entries(record.payload as Record<string, unknown>).filter(([key]) => !piiKey.test(key)));
        scrubbed.anonymized = true;
        await client.query("UPDATE crm_records SET payload=$3::jsonb,deleted_at=now(),version=version+1,updated_at=now() WHERE tenant_id=$1 AND id=$2", [principal.tenantId, record.id, JSON.stringify(scrubbed)]);
      } else if (record.action === "soft_delete") {
        await client.query("UPDATE crm_records SET deleted_at=now(),purge_after=now()+interval '30 days',version=version+1,updated_at=now() WHERE tenant_id=$1 AND id=$2", [principal.tenantId, record.id]);
      } else {
        await client.query("UPDATE crm_records SET classification='restricted',version=version+1,updated_at=now() WHERE tenant_id=$1 AND id=$2", [principal.tenantId, record.id]);
      }
      await auditLogInterceptor(client, principal, requestId, { action: `retention.${record.action}`, resourceType: record.entity_type, resourceId: record.id, before: record.payload, after: { action: record.action, processedAt: new Date().toISOString() } });
    }
    return { processed: eligible.rowCount ?? 0 };
  }
}
