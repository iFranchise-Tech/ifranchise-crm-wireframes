import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";
export const dynamic = "force-dynamic";
export async function PATCH(request: Request, context: RouteContext<"/api/security/principals/[userId]">) {
  try {
    const [{ userId }, body] = await Promise.all([context.params, request.json() as Promise<{ roleId?: unknown; managerUserId?: unknown; brandIds?: unknown }>]);
    if (typeof body.roleId !== "string" || (body.managerUserId !== undefined && body.managerUserId !== null && typeof body.managerUserId !== "string") || (body.brandIds !== undefined && (!Array.isArray(body.brandIds) || !body.brandIds.every(item => typeof item === "string" && item.length <= 100)))) throw new SecurityError("Principal assignment is invalid.", 400, "INVALID_PRINCIPAL");
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "role_based_access", "configure");
      const role = await client.query<any>("SELECT id,role_key FROM security_roles WHERE tenant_id=$1 AND id=$2", [principal.tenantId, body.roleId]);
      if (!role.rowCount || role.rows[0].role_key === "tenant_admin") throw new SecurityError("Choose an assignable workspace role.", 400, "INVALID_ROLE");
      if (body.managerUserId) {
        const manager = await client.query("SELECT 1 FROM security_principals WHERE tenant_id=$1 AND user_id=$2 AND status='active'", [principal.tenantId, body.managerUserId]);
        if (!manager.rowCount || body.managerUserId === userId) throw new SecurityError("Choose an active manager other than the user.", 400, "INVALID_MANAGER");
      }
      const before = await client.query<any>("SELECT p.user_id,p.role_id,r.role_key,p.manager_user_id,p.brand_ids,p.status FROM security_principals p JOIN security_roles r ON r.tenant_id=p.tenant_id AND r.id=p.role_id WHERE p.tenant_id=$1 AND p.user_id=$2 FOR UPDATE OF p", [principal.tenantId, userId]);
      await client.query(
        `INSERT INTO security_principals (tenant_id,user_id,role_id,manager_user_id,brand_ids)
         VALUES ($1,$2,$3,$4,$5::text[]) ON CONFLICT (tenant_id,user_id) DO UPDATE
         SET role_id=EXCLUDED.role_id,manager_user_id=EXCLUDED.manager_user_id,brand_ids=EXCLUDED.brand_ids,updated_at=now()`,
        [principal.tenantId, userId, body.roleId, body.managerUserId ?? null, body.brandIds ?? []],
      );
      await auditLogInterceptor(client, principal, requestId, { action: "principal.access_updated", resourceType: "security_principal", resourceId: userId, before: before.rows[0] ?? null, after: { userId, roleId: body.roleId, managerUserId: body.managerUserId ?? null, brandIds: body.brandIds ?? [] } });
      return Response.json({ data: { userId, roleId: body.roleId }, requestId });
    }, request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Access could not be updated." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
