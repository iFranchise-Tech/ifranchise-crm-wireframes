import { SecurityError, withSecurityTransaction } from "@/modules/security/server/database";
import { SessionSecurityService } from "@/modules/security/server/session-security-service";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const userId = new URL(request.url).searchParams.get("userId") ?? undefined;
    return await withSecurityTransaction(async (client, principal, requestId) => Response.json({ data: await SessionSecurityService.list(client, principal, userId), requestId }), request);
  } catch (error) { return Response.json({ error: { code: error instanceof SecurityError ? error.code : "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Could not load sessions." } }, { status: error instanceof SecurityError ? error.status : 500 }); }
}
