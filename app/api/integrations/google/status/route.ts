import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { getGoogleIntegrationConfig } from "@/config/integrations.google";
import { getUserCalendarIntegration, getWorkspaceIntegrationEntitlement } from "@/modules/meetings/integrations/postgres";

export const dynamic = "force-dynamic";
export async function GET() {
  const context = await getClerkWorkspaceContext();
  if (!context) return Response.json({ error: "Sign in to manage calendar integration." }, { status: 401 });
  if (!context.workspaceId) return Response.json({ error: "Select a Clerk organization before connecting a calendar." }, { status: 409 });
  try {
    const [integration, entitlement] = await Promise.all([getUserCalendarIntegration(context.userId, context.workspaceId), getWorkspaceIntegrationEntitlement(context.workspaceId)]);
    return Response.json({ connection: integration ? {
      provider: integration.provider, status: integration.status, accountType: integration.accountType,
      providerEmail: integration.providerEmail, selectedCalendarId: integration.selectedCalendarId,
      syncDirection: integration.syncDirection, userTimezone: integration.userTimezone,
      canUseCalendarIntegration: entitlement.canUseCalendarIntegration,
      requiresAdminApproval: entitlement.requiresAdminApproval,
      mode: "live" as const,
    } : {
      provider: "google", status: entitlement.requiresAdminApproval ? "pending_admin_approval" : "not_connected",
      accountType: null, providerEmail: null, selectedCalendarId: null,
      syncDirection: "one_way_crm_to_google", userTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
      canUseCalendarIntegration: entitlement.canUseCalendarIntegration,
      requiresAdminApproval: entitlement.requiresAdminApproval,
      mode: "live" as const,
    }, ready: Boolean(getGoogleIntegrationConfig()), entitlement }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Integration database is unavailable." }, { status: 503 });
  }
}
