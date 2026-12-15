import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { enforceRBACAndRecordScope } from "@/modules/security/server/authorization";
import { auditLogInterceptor } from "@/modules/security/server/audit";
import { ComplianceService } from "@/modules/security/server/compliance-service";
export const dynamic = "force-dynamic";
type Context = RouteContext<"/api/security/privacy/[requestId]">;
export async function PATCH(request: Request, context: Context) {
  try {
    const [{ requestId: id }, body] = await Promise.all([context.params, request.json() as Promise<{ status?: unknown }>]);
    if (body.status !== "approved" && body.status !== "rejected") throw new SecurityError("Choose approved or rejected.", 400, "INVALID_STATUS");
    return await withSecurityTransaction(async (client, principal, requestId) => {
      await enforceRBACAndRecordScope(client, principal, "privacy_compliance", "approve");
      const before = await client.query("SELECT id,status,request_type FROM security_privacy_requests WHERE tenant_id=$1 AND id=$2 FOR UPDATE", [principal.tenantId, id]);
      if (!before.rowCount) throw new SecurityError("Privacy request not found.", 404, "PRIVACY_REQUEST_NOT_FOUND");
      await client.query("UPDATE security_privacy_requests SET status=$3,reviewed_by=$4 WHERE tenant_id=$1 AND id=$2", [principal.tenantId, id, body.status, principal.userId]);
      await auditLogInterceptor(client, principal, requestId, { action: `privacy.${body.status}`, resourceType: "privacy_request", resourceId: id, before: before.rows[0], after: { ...before.rows[0], status: body.status, reviewedBy: principal.userId } });
      return Response.json({ data: { id, status: body.status }, requestId });
    }, request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Could not update request." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
export async function POST(request: Request, context: Context) {
  try {
    const { requestId: id } = await context.params;
    return await withSecurityTransaction(async (client, principal, requestId) => Response.json({ data: await ComplianceService.fulfillErasure(client, principal, requestId, id), requestId }), request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Could not fulfill request." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
