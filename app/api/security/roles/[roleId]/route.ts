import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";
export const dynamic = "force-dynamic";
const modules = new Set(["data_directory","duplicate_management","data_merge_corrections","import_management","export_management","role_based_access","record_level_restrictions","authentication_sessions","file_document_security","sensitive_data_protection","audit_logs","security_monitoring","backup_recovery","data_synchronization","privacy_compliance"]);
const actions = new Set(["read","create","update","delete","export","merge","revoke","configure","approve"]);
export async function PATCH(request: Request, context: RouteContext<"/api/security/roles/[roleId]">) {
  try {
    const [{ roleId }, body] = await Promise.all([context.params, request.json() as Promise<{ permissions?: unknown }>]);
    if (!Array.isArray(body.permissions) || body.permissions.length > 500 || !body.permissions.every(item => !!item && typeof item === "object" && typeof item.moduleKey === "string" && modules.has(item.moduleKey) && typeof item.actionKey === "string" && actions.has(item.actionKey) && typeof item.allowed === "boolean")) throw new SecurityError("Permission matrix is invalid.", 400, "INVALID_PERMISSION_MATRIX");
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "role_based_access", "configure");
      const role = await client.query<any>("SELECT id,role_key,name FROM security_roles WHERE tenant_id=$1 AND id=$2 FOR UPDATE", [principal.tenantId, roleId]);
      if (!role.rowCount) throw new SecurityError("Role not found.", 404, "ROLE_NOT_FOUND");
      if (role.rows[0].role_key === "tenant_admin") throw new SecurityError("The workspace administrator role is managed by the identity provider.", 409, "PROTECTED_ROLE");
      const before = await client.query<any>("SELECT module_key,action_key,allowed FROM security_role_permissions WHERE tenant_id=$1 AND role_id=$2 ORDER BY module_key,action_key", [principal.tenantId, roleId]);
      for (const grant of body.permissions as Array<{ moduleKey: string; actionKey: string; allowed: boolean }>) {
        await client.query(`INSERT INTO security_role_permissions (tenant_id,role_id,module_key,action_key,allowed) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id,role_id,module_key,action_key) DO UPDATE SET allowed=EXCLUDED.allowed`, [principal.tenantId, roleId, grant.moduleKey, grant.actionKey, grant.allowed]);
      }
      await auditLogInterceptor(client, principal, requestId, { action: "role.permissions_updated", resourceType: "security_role", resourceId: roleId, before: { permissions: before.rows }, after: { permissions: body.permissions } });
      return Response.json({ data: { id: roleId, permissions: body.permissions }, requestId });
    }, request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Permissions could not be updated." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
