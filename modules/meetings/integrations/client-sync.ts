import type { Meeting } from "../types";
import type { CalendarMeetingChangeDTO, CalendarSyncCursorDTO, ExternalEventResultDTO } from "./types";

async function readJson(response: Response): Promise<Record<string, unknown>> {
  return response.json().catch(() => ({})) as Promise<Record<string, unknown>>;
}

export async function syncMeetingToCalendar(meeting: Meeting): Promise<ExternalEventResultDTO | null> {
  const statusResponse = await fetch("/api/integrations/google/status", { cache: "no-store" });
  if (!statusResponse.ok) return null;
  const status = await readJson(statusResponse);
  const connection = status.connection as { status?: string; userTimezone?: string } | undefined;
  if (connection?.status !== "connected") return null;
  const emails = [...new Set([meeting.customerEmail, meeting.brandEmail].filter(email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))];
  const response = await fetch("/api/integrations/google/events", {
    method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
    body: JSON.stringify({
      meetingId: meeting.id, title: meeting.title, description: [meeting.agenda, meeting.remarks].filter(Boolean).join("\n\n"), location: [meeting.location, meeting.address].filter(Boolean).join(", "),
      startAtUtc: new Date(meeting.startAt).toISOString(), endAtUtc: new Date(Date.parse(meeting.startAt) + meeting.duration * 60_000).toISOString(),
      timezone: connection.userTimezone || "Asia/Kolkata", attendees: emails,
      createMeetConference: meeting.format === "Virtual" && meeting.addGoogleMeetConference,
    }),
  });
  const result = await readJson(response);
  if (!response.ok || typeof result.externalEventId !== "string") throw new Error(typeof result.error === "string" ? result.error : "Google Calendar sync failed.");
  return {
    externalEventId: result.externalEventId,
    externalConferenceId: typeof result.externalConferenceId === "string" ? result.externalConferenceId : null,
    meetingLink: typeof result.meetingLink === "string" ? result.meetingLink : null,
    syncState: result.syncState === "pending_sync" ? "pending_sync" : "synced",
    lastSyncedAt: typeof result.lastSyncedAt === "string" ? result.lastSyncedAt : new Date().toISOString(),
  };
}

export async function deleteMeetingFromCalendar(meetingId: string): Promise<void> {
  const response = await fetch(`/api/integrations/google/events/${encodeURIComponent(meetingId)}`, { method: "DELETE", cache: "no-store" });
  if (response.status === 401 || response.status === 409) return;
  if (!response.ok) {
    const result = await readJson(response);
    throw new Error(typeof result.error === "string" ? result.error : "Could not delete the Google Calendar event.");
  }
}

export async function pullGoogleCalendarChanges(cursor: CalendarSyncCursorDTO): Promise<{ changes: CalendarMeetingChangeDTO[]; cursor: CalendarSyncCursorDTO }> {
  const params = new URLSearchParams();
  if (cursor) { params.set("since", cursor.observedAt); params.set("after", cursor.externalEventId); }
  const query = params.size ? `?${params.toString()}` : "";
  const response = await fetch(`/api/integrations/google/events/changes${query}`, { cache: "no-store" });
  const body = await readJson(response);
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "Could not refresh Google Calendar changes.");
  const changes = Array.isArray(body.changes) ? body.changes as CalendarMeetingChangeDTO[] : [];
  const next = body.cursor && typeof body.cursor === "object" ? body.cursor as CalendarSyncCursorDTO : cursor;
  return { changes, cursor: next };
}
