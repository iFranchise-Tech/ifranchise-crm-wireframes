import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";
export const dynamic = "force-dynamic";
export async function PUT(request: Request) {
  try {
    const body = await request.json() as { roleId?: unknown; entityType?: unknown; fieldKey?: unknown; visibility?: unknown; maskPattern?: unknown };
    if (typeof body.roleId !== "string" || typeof body.entityType !== "string" || !/^[a-z][a-z0-9_-]{1,49}$/.test(body.entityType) || typeof body.fieldKey !== "string" || !/^[A-Za-z][A-Za-z0-9_.-]{0,99}$/.test(body.fieldKey) || !["editable", "read_only", "masked", "hidden"].includes(String(body.visibility)) || (body.maskPattern !== undefined && typeof body.maskPattern !== "string")) throw new SecurityError("Field policy is invalid.", 400, "INVALID_FIELD_POLICY");
    const { roleId, entityType, fieldKey } = body as { roleId: string; entityType: string; fieldKey: string };
    const visibility = body.visibility as "editable" | "read_only" | "masked" | "hidden";
    const maskPattern = body.maskPattern as string | undefined;
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "sensitive_data_protection", "configure");
      const targetRole = await client.query("SELECT 1 FROM security_roles WHERE tenant_id=$1 AND id=$2", [principal.tenantId, roleId]);
      if (!targetRole.rowCount) throw new SecurityError("Target role not found.", 404, "ROLE_NOT_FOUND");
      const before = await client.query<any>("SELECT visibility,mask_pattern FROM security_field_policies WHERE tenant_id=$1 AND role_id=$2 AND entity_type=$3 AND field_key=$4", [principal.tenantId, roleId, entityType, fieldKey]);
      await client.query(`INSERT INTO security_field_policies (tenant_id,role_id,entity_type,field_key,visibility,mask_pattern) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (tenant_id,role_id,entity_type,field_key) DO UPDATE SET visibility=EXCLUDED.visibility,mask_pattern=EXCLUDED.mask_pattern`, [principal.tenantId, roleId, entityType, fieldKey, visibility, maskPattern ?? null]);
      await auditLogInterceptor(client, principal, requestId, { action: "field_policy.updated", resourceType: entityType, resourceId: fieldKey, before: before.rows[0] ?? null, after: { roleId, visibility, maskPattern: maskPattern ?? null } });
      return Response.json({ data: { roleId, entityType, fieldKey, visibility }, requestId });
    }, request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Field policy could not be saved." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
