import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { buildGoogleAuthorizationUrl, createOAuthState } from "@/modules/meetings/integrations/google-oauth";
import { getWorkspaceIntegrationEntitlement } from "@/modules/meetings/integrations/postgres";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const context = await getClerkWorkspaceContext();
  if (!context) return Response.json({ error: "Sign in to connect Google Calendar." }, { status: 401 });
  const { userId, workspaceId: orgId } = context;
  if (!orgId) return Response.json({ error: "Select a Clerk organization before connecting Google Calendar." }, { status: 409 });
  try {
    const entitlement = await getWorkspaceIntegrationEntitlement(orgId);
    if (!entitlement.canUseCalendarIntegration) return Response.json({ error: "Google Calendar integration is not enabled for this workspace plan." }, { status: 403 });
    if (entitlement.requiresAdminApproval) return Response.json({ error: "A workspace administrator must approve Google Calendar access." }, { status: 403 });
    const state = createOAuthState(userId, orgId);
    const cookieStore = await cookies();
    cookieStore.set("google_calendar_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/integrations/google/callback", maxAge: 600 });
    return NextResponse.redirect(buildGoogleAuthorizationUrl(state));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not start Google authorization." }, { status: 503 });
  }
}
