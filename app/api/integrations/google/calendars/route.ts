import { NextResponse } from "next/server";
import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { GoogleCalendarProvider } from "@/modules/meetings/integrations/google-calendar-provider";

export const dynamic = "force-dynamic";
export async function GET() {
  const context = await getClerkWorkspaceContext();
  if (!context) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!context.workspaceId) return Response.json({ error: "Select a Clerk organization." }, { status: 409 });
  try { return Response.json({ calendars: await new GoogleCalendarProvider(context.userId, context.workspaceId).listAvailableCalendars(context.userId) }, { headers: { "cache-control": "no-store" } }); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Could not load writable calendars." }, { status: 502 }); }
}
