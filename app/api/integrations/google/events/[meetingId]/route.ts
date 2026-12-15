import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { GoogleCalendarProvider } from "@/modules/meetings/integrations/google-calendar-provider";
import { getMeetingSync, removeMeetingSync } from "@/modules/meetings/integrations/postgres";

export const dynamic = "force-dynamic";
export async function DELETE(_request: Request, routeContext: RouteContext<"/api/integrations/google/events/[meetingId]">) {
  const authContext = await getClerkWorkspaceContext();
  if (!authContext) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!authContext.workspaceId) return Response.json({ error: "Select a Clerk organization." }, { status: 409 });
  const { userId, workspaceId: orgId } = authContext;
  const { meetingId } = await routeContext.params;
  try {
    const eventId = await getMeetingSync(orgId, meetingId, userId);
    if (eventId) await new GoogleCalendarProvider(userId, orgId).deleteEvent(eventId);
    await removeMeetingSync(orgId, meetingId, userId);
    return Response.json({ deleted: true });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Could not remove the Google Calendar event." }, { status: 502 }); }
}
