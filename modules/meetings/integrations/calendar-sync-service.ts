import type { Meeting } from "../types";
import type { CalendarConferenceProvider } from "./provider";
import type { CalendarEventPayload, ExternalEventResultDTO, IntegrationStatusDTO, WorkspaceIntegrationEntitlements } from "./types";

/** Maps the CRM's UTC meeting instant to the provider contract at the adapter boundary. */
export function toCalendarEventPayload(meeting: Meeting, attendeeEmails: string[], timezone: string): CalendarEventPayload {
  const start = Date.parse(meeting.startAt);
  if (!Number.isFinite(start)) throw new Error("Meeting startAt must be a valid UTC instant.");
  return {
    meetingId: meeting.id,
    title: meeting.title,
    description: meeting.agenda,
    location: [meeting.location, meeting.address].filter(Boolean).join(", "),
    startAtUtc: new Date(start).toISOString(),
    endAtUtc: new Date(start + meeting.duration * 60_000).toISOString(),
    timezone,
    attendees: [...new Set(attendeeEmails.filter(email => email.trim()))],
    createMeetConference: meeting.format === "Virtual" && meeting.addGoogleMeetConference,
  };
}

/** Application service enforces the tenant plan and connection before using a provider port. */
export class CalendarSyncService {
  constructor(
    private readonly provider: CalendarConferenceProvider,
    private readonly entitlement: WorkspaceIntegrationEntitlements,
    private readonly connection: IntegrationStatusDTO,
  ) {}

  async upsertMeeting(meeting: Meeting, attendeeEmails: string[]): Promise<ExternalEventResultDTO> {
    if (!this.entitlement.canUseCalendarIntegration || !this.connection.canUseCalendarIntegration) {
      throw new Error("Calendar integration is not enabled for this workspace plan.");
    }
    if (this.connection.status !== "connected") {
      throw new Error("Connect an approved calendar before syncing this meeting.");
    }
    return this.provider.upsertEvent(toCalendarEventPayload(meeting, attendeeEmails, this.connection.userTimezone));
  }

  async deleteMeetingEvent(externalEventId: string): Promise<void> {
    if (!this.entitlement.canUseCalendarIntegration || !this.connection.canUseCalendarIntegration) {
      throw new Error("Calendar integration is not enabled for this workspace plan.");
    }
    if (this.connection.status !== "connected") {
      throw new Error("Connect an approved calendar before deleting its event.");
    }
    await this.provider.deleteEvent(externalEventId);
  }
}
