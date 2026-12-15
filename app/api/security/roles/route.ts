import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const body = await request.json() as { name?: unknown; roleKey?: unknown; parentRoleId?: unknown };
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.length > 100 || typeof body.roleKey !== "string" || !/^[a-z][a-z0-9_]{1,48}$/.test(body.roleKey) || body.roleKey === "tenant_admin") throw new SecurityError("Role details are invalid.", 400, "INVALID_ROLE");
    const name = body.name.trim();
    const roleKey = body.roleKey as string;
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "role_based_access", "configure");
      let parentRoleId: string | null = null;
      if (typeof body.parentRoleId === "string") {
        const parent = await client.query<{ role_key: string }>("SELECT role_key FROM security_roles WHERE tenant_id=$1 AND id=$2", [principal.tenantId, body.parentRoleId]);
        if (!parent.rowCount || parent.rows[0].role_key === "tenant_admin") throw new SecurityError("Choose a valid non-admin parent role.", 400, "INVALID_ROLE_PARENT");
        parentRoleId = body.parentRoleId;
      }
      const role = await client.query<{ id: string }>("INSERT INTO security_roles (tenant_id,role_key,name,parent_role_id) VALUES ($1,$2,$3,$4) RETURNING id", [principal.tenantId, roleKey, name, parentRoleId]);
      await auditLogInterceptor(client, principal, requestId, { action: "role.created", resourceType: "security_role", resourceId: role.rows[0].id, after: { roleKey, name, parentRoleId } });
      return Response.json({ data: { id: role.rows[0].id }, requestId }, { status: 201 });
    }, request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Role could not be created." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
