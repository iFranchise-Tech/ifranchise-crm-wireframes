import { randomUUID } from "node:crypto";
import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const body = await request.json() as { recordId?: unknown; entityType?: unknown; subjectUserId?: unknown; subjectRoleId?: unknown; accessLevel?: unknown; expiresAt?: unknown };
    if ((body.recordId !== undefined && typeof body.recordId !== "string") || (body.entityType !== undefined && typeof body.entityType !== "string") || (body.subjectUserId !== undefined && typeof body.subjectUserId !== "string") || (body.subjectRoleId !== undefined && typeof body.subjectRoleId !== "string") || (body.accessLevel !== "read" && body.accessLevel !== "edit") || typeof body.expiresAt !== "string" || !Number.isFinite(Date.parse(body.expiresAt)) || (!body.recordId && !body.entityType) || (!body.subjectUserId && !body.subjectRoleId)) throw new SecurityError("Sharing rule is invalid. Specify an audience, scope and expiration.", 400, "INVALID_SHARING_RULE");
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "record_level_restrictions", "configure");
      if (body.recordId) {
        const record = await client.query("SELECT 1 FROM crm_records WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL", [principal.tenantId, body.recordId]);
        if (!record.rowCount) throw new SecurityError("Shared record not found.", 404, "RECORD_NOT_FOUND");
      }
      if (body.subjectRoleId) {
        const role = await client.query("SELECT 1 FROM security_roles WHERE tenant_id=$1 AND id=$2", [principal.tenantId, body.subjectRoleId]);
        if (!role.rowCount) throw new SecurityError("Target role not found.", 404, "ROLE_NOT_FOUND");
      }
      const id = randomUUID();
      await client.query("INSERT INTO security_sharing_rules (tenant_id,id,record_id,entity_type,subject_role_id,subject_user_id,access_level,expires_at,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [principal.tenantId, id, body.recordId ?? null, body.entityType ?? null, body.subjectRoleId ?? null, body.subjectUserId ?? null, body.accessLevel, body.expiresAt, principal.userId]);
      await auditLogInterceptor(client, principal, requestId, { action: "sharing_rule.created", resourceType: "record_sharing_rule", resourceId: id, after: { recordId: body.recordId, entityType: body.entityType, subjectUserId: body.subjectUserId, subjectRoleId: body.subjectRoleId, accessLevel: body.accessLevel, expiresAt: body.expiresAt } });
      return Response.json({ data: { id }, requestId }, { status: 201 });
    }, request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Sharing rule could not be created." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
