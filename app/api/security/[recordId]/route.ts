import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { applyFieldLevelSecurity, enforceRBACAndRecordScope, recordScopePredicate } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";

export const dynamic = "force-dynamic";
type Context = RouteContext<"/api/security/[recordId]">;
function failure(error: unknown) {
  const status = error instanceof SecurityError ? error.status : 500;
  return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof SecurityError ? error.message : "The record operation could not be completed." } }, { status });
}

export async function PATCH(request: Request, context: Context) {
  try {
    const [{ recordId }, body] = await Promise.all([context.params, request.json() as Promise<{ payload?: unknown; expectedVersion?: number }>]);
    if (!body.payload || typeof body.payload !== "object" || Array.isArray(body.payload)) throw new SecurityError("Record changes are invalid.", 400, "INVALID_RECORD");
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "data_directory", "update");
      const scoped = await client.query<any>(`SELECT r.* FROM crm_records r WHERE r.tenant_id=$1 AND r.id=$2 AND ${recordScopePredicate("r", "edit")} FOR UPDATE`, [principal.tenantId, recordId]);
      const before = scoped.rows[0];
      if (!before) throw new SecurityError("Record not found in your authorized scope.", 404, "RECORD_NOT_FOUND");
      if (body.expectedVersion !== undefined && body.expectedVersion !== before.version) throw new SecurityError("This record changed since it was loaded. Refresh and try again.", 409, "VERSION_CONFLICT");
      const changes = await applyFieldLevelSecurity(client, principal, before.entity_type, body.payload as Record<string, unknown>, "write");
      const payload = { ...before.payload, ...changes };
      const result = await client.query<any>(`UPDATE crm_records AS r SET payload=$3::jsonb,version=version+1,updated_at=now() WHERE r.tenant_id=$1 AND r.id=$2 AND ${recordScopePredicate("r", "edit")} RETURNING r.id,r.display_ref,r.entity_type,r.payload,r.owner_id,r.brand_id,r.classification,r.version,r.created_at,r.updated_at`, [principal.tenantId, recordId, JSON.stringify(payload)]);
      await auditLogInterceptor(client, principal, requestId, { action: "record.update", resourceType: before.entity_type, resourceId: recordId, before: before.payload, after: payload });
      return Response.json({ data: result.rows[0], requestId });
    }, request);
  } catch (error) { return failure(error); }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const { recordId } = await context.params;
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "data_directory", "delete");
      const scoped = await client.query<any>(`SELECT r.* FROM crm_records r WHERE r.tenant_id=$1 AND r.id=$2 AND ${recordScopePredicate("r", "edit")} FOR UPDATE`, [principal.tenantId, recordId]);
      const before = scoped.rows[0];
      if (!before || before.deleted_at) throw new SecurityError("Record not found in your authorized scope.", 404, "RECORD_NOT_FOUND");
      const result = await client.query(`UPDATE crm_records AS r SET deleted_at=now(),purge_after=now()+interval '30 days',version=version+1,updated_at=now() WHERE r.tenant_id=$1 AND r.id=$2 AND ${recordScopePredicate("r", "edit")} RETURNING r.deleted_at,r.purge_after`, [principal.tenantId, recordId]);
      await auditLogInterceptor(client, principal, requestId, { action: "record.soft_delete", resourceType: before.entity_type, resourceId: recordId, before: before.payload, after: result.rows[0] });
      return Response.json({ data: { id: recordId, deletedAt: result.rows[0].deleted_at, purgeAfter: result.rows[0].purge_after }, requestId });
    }, request);
  } catch (error) { return failure(error); }
}
