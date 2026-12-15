import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { GoogleCalendarProvider } from "@/modules/meetings/integrations/google-calendar-provider";
import { getMeetingSync, getUserCalendarIntegration, saveMeetingSync } from "@/modules/meetings/integrations/postgres";
import type { CalendarEventPayload } from "@/modules/meetings/integrations/types";

export const dynamic = "force-dynamic";
type SyncRequest = Omit<CalendarEventPayload, "externalEventId" | "calendarId">;
function validPayload(value: unknown): value is SyncRequest {
  if (!value || typeof value !== "object") return false;
  const body = value as Partial<SyncRequest>;
  if (!(typeof body.meetingId === "string" && body.meetingId.length > 0 && body.meetingId.length <= 100 && typeof body.title === "string" && body.title.trim().length > 0 && body.title.length <= 250 && typeof body.description === "string" && body.description.length <= 20_000 && (body.location === undefined || (typeof body.location === "string" && body.location.length <= 2_000)) && typeof body.startAtUtc === "string" && Number.isFinite(Date.parse(body.startAtUtc)) && typeof body.endAtUtc === "string" && Number.isFinite(Date.parse(body.endAtUtc)) && typeof body.timezone === "string" && body.timezone.length <= 80 && Array.isArray(body.attendees) && body.attendees.length <= 100 && body.attendees.every(email => typeof email === "string" && email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) && typeof body.createMeetConference === "boolean")) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: body.timezone }); } catch { return false; }
  return true;
}

export async function POST(request: Request) {
  const context = await getClerkWorkspaceContext();
  if (!context) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!context.workspaceId) return Response.json({ error: "Select a Clerk organization." }, { status: 409 });
  const { userId, workspaceId: orgId } = context;
  let payload: unknown;
  try { payload = await request.json(); } catch { return Response.json({ error: "Invalid meeting sync request." }, { status: 400 }); }
  if (!validPayload(payload) || Date.parse(payload.endAtUtc) <= Date.parse(payload.startAtUtc)) return Response.json({ error: "Meeting details are invalid." }, { status: 400 });
  try {
    const existingEventId = await getMeetingSync(orgId, payload.meetingId, userId);
    const result = await new GoogleCalendarProvider(userId, orgId).upsertEvent({ ...payload, externalEventId: existingEventId });
    const integration = await getUserCalendarIntegration(userId, orgId);
    if (!integration?.selectedCalendarId) throw new Error("Choose a target Google Calendar before syncing meetings.");
    await saveMeetingSync({ workspaceId: orgId, userId, calendarId: integration.selectedCalendarId, meetingId: payload.meetingId, externalEventId: result.externalEventId, externalConferenceId: result.externalConferenceId, meetingLink: result.meetingLink, conferenceProvider: result.meetingLink ? "google_meet" : "none", syncState: "synced" });
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Google Calendar sync failed." }, { status: 502 });
  }
}
