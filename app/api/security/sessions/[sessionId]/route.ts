import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { SessionSecurityService } from "@/modules/security/server/session-security-service";
export const dynamic = "force-dynamic";
export async function DELETE(request: Request, context: RouteContext<"/api/security/sessions/[sessionId]">) {
  try {
    const { sessionId } = await context.params;
    return await withSecurityTransaction(async (client, principal, requestId) => Response.json({ data: await SessionSecurityService.revoke(client, principal, requestId, sessionId), requestId }), request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Could not revoke session." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
