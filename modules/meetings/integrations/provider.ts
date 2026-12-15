import type { CalendarEventPayload, CalendarSummaryDTO, ExternalEventResultDTO, IntegrationStatusDTO } from "./types";

/**
 * Port for Calendar and conferencing providers. OAuth callback handlers will
 * persist connection state, while webhook/cron workers call upsert/delete here.
 */
export interface CalendarConferenceProvider {
  getAuthorizationUrl(userId: string, scopes: string[]): Promise<string>;
  getConnectionStatus(userId: string): Promise<IntegrationStatusDTO>;
  listAvailableCalendars(userId: string): Promise<CalendarSummaryDTO[]>;
  upsertEvent(eventPayload: CalendarEventPayload): Promise<ExternalEventResultDTO>;
  deleteEvent(externalEventId: string): Promise<void>;
}
