import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { exchangeGoogleAuthorizationCode, verifyOAuthState } from "@/modules/meetings/integrations/google-oauth";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const url = new URL(request.url);
  const context = await getClerkWorkspaceContext();
  const userId = context?.userId;
  const orgId = context?.workspaceId;
  const cookieStore = await cookies();
  const cookieState = cookieStore.get("google_calendar_oauth_state")?.value;
  const queryState = url.searchParams.get("state");
  const redirect = new URL("/settings/integrations", url.origin);
  cookieStore.delete("google_calendar_oauth_state");
  if (url.searchParams.has("error")) {
    redirect.searchParams.set("integrationError", "Google authorization was not completed.");
    return NextResponse.redirect(redirect);
  }
  if (!userId || !orgId || !queryState || !cookieState || queryState !== cookieState || !verifyOAuthState(queryState, userId, orgId)) {
    redirect.searchParams.set("integrationError", "Google authorization state was invalid or expired. Please try again.");
    return NextResponse.redirect(redirect);
  }
  const code = url.searchParams.get("code");
  if (!code) {
    redirect.searchParams.set("integrationError", "Google did not return an authorization code.");
    return NextResponse.redirect(redirect);
  }
  try {
    await exchangeGoogleAuthorizationCode({ code, userId, workspaceId: orgId });
    redirect.searchParams.set("connected", "google");
  } catch (error) {
    redirect.searchParams.set("integrationError", error instanceof Error ? error.message : "Google account could not be connected.");
  }
  return NextResponse.redirect(redirect);
}
