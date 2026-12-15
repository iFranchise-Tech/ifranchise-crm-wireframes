/** Provider names stay open to future adapters without changing meeting records. */
export type CalendarProviderId = "google" | (string & {});
export type CalendarConnectionStatus = "not_connected" | "pending_admin_approval" | "connected" | "token_expired" | "error";
export type CalendarAccountType = "google_workspace" | "personal_gmail" | null;
export type CalendarSyncDirection = "one_way_crm_to_google" | "two_way";
export type MeetingConferenceProvider = "google_meet" | "none";
export type MeetingSyncState = "not_applicable" | "pending_sync" | "synced" | "sync_failed";

/** Workspace/organization entitlements are checked before any provider operation. */
export type WorkspaceIntegrationEntitlements = {
  workspaceId: string;
  canUseCalendarIntegration: boolean;
};

/** Persist encrypted token ciphertext only on the server; never expose this record to UI code. */
export type UserCalendarIntegration = {
  id: string;
  userId: string;
  workspaceId: string;
  provider: CalendarProviderId;
  status: CalendarConnectionStatus;
  accountType: CalendarAccountType;
  providerEmail: string | null;
  selectedCalendarId: string | null;
  syncDirection: CalendarSyncDirection;
  userTimezone: string;
  // Future server-only encrypted fields. Never store plaintext tokens or put these in a client DTO.
  accessTokenCiphertext?: string | null;
  refreshTokenCiphertext?: string | null;
  tokenExpiresAt?: string | null;
  grantedScopes?: string[] | null;
  createdAt: string;
  updatedAt: string;
};

/** Safe view model; excludes token material by construction. */
export type IntegrationStatusDTO = Pick<UserCalendarIntegration,
  "provider" | "status" | "accountType" | "providerEmail" | "selectedCalendarId" | "syncDirection" | "userTimezone"
> & { canUseCalendarIntegration: boolean; mode: "mock" | "live" };

export type CalendarSummaryDTO = { id: string; name: string; primary: boolean; timezone: string };
export type CalendarEventPayload = {
  meetingId: string;
  externalEventId?: string | null;
  calendarId?: string;
  title: string;
  description: string;
  location?: string;
  startAtUtc: string;
  endAtUtc: string;
  timezone: string;
  attendees: string[];
  createMeetConference: boolean;
};
export type ExternalEventResultDTO = {
  externalEventId: string;
  externalConferenceId: string | null;
  meetingLink: string | null;
  syncState: Exclude<MeetingSyncState, "not_applicable">;
  lastSyncedAt: string;
};

/** A Google event already mapped to a CRM meeting. Delivered to the browser store after webhook sync. */
export type CalendarMeetingChangeDTO = {
  meetingId: string;
  externalEventId: string;
  status: "confirmed" | "cancelled" | "tentative";
  title: string;
  description: string;
  location: string;
  startAtUtc: string | null;
  endAtUtc: string | null;
  meetingLink: string | null;
  externalConferenceId: string | null;
  observedAt: string;
};
export type CalendarSyncCursorDTO = { observedAt: string; externalEventId: string } | null;

export type CalendarIntegrationPreferences = {
  entitlement: WorkspaceIntegrationEntitlements;
  connection: IntegrationStatusDTO;
  calendars: CalendarSummaryDTO[];
};
