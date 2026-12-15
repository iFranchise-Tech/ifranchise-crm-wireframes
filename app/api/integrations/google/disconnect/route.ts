import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { deleteGoogleCalendarIntegration } from "@/modules/meetings/integrations/postgres";
import { decryptGoogleToken } from "@/modules/meetings/integrations/token-crypto";
import { revokeGoogleToken } from "@/modules/meetings/integrations/google-oauth";
import { GoogleCalendarProvider } from "@/modules/meetings/integrations/google-calendar-provider";
import { getUserCalendarIntegration } from "@/modules/meetings/integrations/postgres";

export const dynamic = "force-dynamic";
export async function POST() {
  const context = await getClerkWorkspaceContext();
  if (!context) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!context.workspaceId) return Response.json({ error: "Select a Clerk organization." }, { status: 409 });
  const { userId, workspaceId: orgId } = context;
  try {
    const existing = await getUserCalendarIntegration(userId, orgId);
    if (existing?.selectedCalendarId) {
      await new GoogleCalendarProvider(userId, orgId).stopCalendarWatch(existing.selectedCalendarId).catch(() => undefined);
    }
    const integration = await deleteGoogleCalendarIntegration(userId, orgId);
    if (integration?.refreshTokenCiphertext || integration?.accessTokenCiphertext) {
      try { await revokeGoogleToken(decryptGoogleToken(integration.refreshTokenCiphertext || integration.accessTokenCiphertext!)); }
      catch { /* Local credentials are already deleted; the user can no longer use this connection from the CRM. */ }
    }
    return Response.json({ disconnected: true });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Could not disconnect Google." }, { status: 503 }); }
}
