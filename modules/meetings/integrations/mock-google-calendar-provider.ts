import type { CalendarConferenceProvider } from "./provider";
import type { CalendarEventPayload, CalendarSummaryDTO, ExternalEventResultDTO, IntegrationStatusDTO } from "./types";

const mockCalendars: CalendarSummaryDTO[] = [
  { id: "primary", name: "Primary calendar", primary: true, timezone: "Asia/Kolkata" },
  { id: "team-calendar", name: "iFranchise team", primary: false, timezone: "Asia/Kolkata" },
];

/** Local-only adapter. Replace this implementation when a server provider is wired. */
export class MockGoogleCalendarProvider implements CalendarConferenceProvider {
  constructor(private readonly status: IntegrationStatusDTO) {}

  async getAuthorizationUrl(userId: string, scopes: string[]): Promise<string> {
    // TODO: Wire live Google OAuth authorization URL generation on the server.
    return `mock://google-calendar/authorize?user=${encodeURIComponent(userId)}&scopes=${encodeURIComponent(scopes.join(" "))}`;
  }

  async getConnectionStatus(_userId: string): Promise<IntegrationStatusDTO> {
    return this.status;
  }

  async listAvailableCalendars(_userId: string): Promise<CalendarSummaryDTO[]> {
    // TODO: Wire live Google Calendar API v3 calendarList.list.
    return mockCalendars;
  }

  async upsertEvent(eventPayload: CalendarEventPayload): Promise<ExternalEventResultDTO> {
    // TODO: Wire live Google Calendar API v3 events.insert/events.update and Meet conferenceData.
    const id = `mock-${eventPayload.meetingId.toLowerCase()}`;
    return {
      externalEventId: id,
      externalConferenceId: eventPayload.createMeetConference ? `mock-conference-${eventPayload.meetingId}` : null,
      meetingLink: eventPayload.createMeetConference ? `https://meet.google.com/mock-${eventPayload.meetingId.toLowerCase()}` : null,
      syncState: "pending_sync",
      lastSyncedAt: new Date().toISOString(),
    };
  }

  async deleteEvent(_externalEventId: string): Promise<void> {
    // TODO: Wire live Google Calendar API v3 events.delete.
  }
}
