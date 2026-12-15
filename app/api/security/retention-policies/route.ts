import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";
export const dynamic = "force-dynamic";
export async function PUT(request: Request) {
  try {
    const body = await request.json() as { entityType?: unknown; retentionDays?: unknown; action?: unknown; enabled?: unknown; legalHoldRequired?: unknown };
    if (typeof body.entityType !== "string" || !/^[a-z][a-z0-9_-]{1,49}$/.test(body.entityType) || typeof body.retentionDays !== "number" || !Number.isInteger(body.retentionDays) || body.retentionDays < 30 || body.retentionDays > 36500 || !["archive", "soft_delete", "anonymize"].includes(String(body.action)) || typeof body.enabled !== "boolean" || typeof body.legalHoldRequired !== "boolean") throw new SecurityError("Retention policy is invalid.", 400, "INVALID_RETENTION_POLICY");
    const entityType = body.entityType as string;
    const action = body.action as "archive" | "soft_delete" | "anonymize";
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "privacy_compliance", "configure");
      const before = await client.query<any>("SELECT entity_type,retention_days,action,enabled,legal_hold_required FROM security_retention_policies WHERE tenant_id=$1 AND entity_type=$2 FOR UPDATE", [principal.tenantId, entityType]);
      await client.query(`INSERT INTO security_retention_policies (tenant_id,entity_type,retention_days,action,enabled,legal_hold_required,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (tenant_id,entity_type) DO UPDATE SET retention_days=EXCLUDED.retention_days,action=EXCLUDED.action,enabled=EXCLUDED.enabled,legal_hold_required=EXCLUDED.legal_hold_required,updated_by=EXCLUDED.updated_by,updated_at=now()`, [principal.tenantId, entityType, body.retentionDays, action, body.enabled, body.legalHoldRequired, principal.userId]);
      await auditLogInterceptor(client, principal, requestId, { action: "retention_policy.updated", resourceType: "retention_policy", resourceId: entityType, before: before.rows[0] ?? null, after: { entityType, retentionDays: body.retentionDays, action, enabled: body.enabled, legalHoldRequired: body.legalHoldRequired } });
      return Response.json({ data: { entityType, retentionDays: body.retentionDays, action, enabled: body.enabled }, requestId });
    }, request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Retention policy could not be saved." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
