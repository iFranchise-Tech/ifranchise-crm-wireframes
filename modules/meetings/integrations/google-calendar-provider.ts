import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { getGoogleIntegrationConfig } from "@/config/integrations.google";
import type { CalendarConferenceProvider } from "./provider";
import type { CalendarEventPayload, CalendarSummaryDTO, ExternalEventResultDTO, IntegrationStatusDTO, UserCalendarIntegration } from "./types";
import { decryptGoogleToken, encryptGoogleToken } from "./token-crypto";
import { deleteCalendarChannel, getCalendarChannel, getUserCalendarIntegration, markGoogleTokenExpired, saveCalendarChannel, saveGoogleCalendarIntegration, updateCalendarSyncToken, upsertCalendarEventSnapshots, type CalendarEventSnapshot } from "./postgres";

type CalendarListResponse = { items?: Array<{ id: string; summary?: string; primary?: boolean; timeZone?: string; accessRole?: string }> };
type GoogleEvent = { id: string; hangoutLink?: string; conferenceData?: { conferenceId?: string; entryPoints?: Array<{ entryPointType?: string; uri?: string }> } };
type GoogleApiError = { error?: { message?: string } };
type EventListResponse = { items?: CalendarEventSnapshot[]; nextPageToken?: string; nextSyncToken?: string };
type WatchResponse = { id?: string; resourceId?: string; expiration?: string };
const api = "https://www.googleapis.com/calendar/v3";
const refreshLocks = new Map<string, Promise<string>>();
class GoogleCalendarRequestError extends Error { constructor(message: string, readonly status: number) { super(message); } }

export class GoogleCalendarProvider implements CalendarConferenceProvider {
  constructor(private readonly userId: string, private readonly workspaceId: string) {}

  async getAuthorizationUrl(userId: string, scopes: string[]): Promise<string> {
    if (userId !== this.userId) throw new Error("The provider cannot authorize a different Clerk user.");
    const { buildGoogleAuthorizationUrl, createOAuthState } = await import("./google-oauth");
    return buildGoogleAuthorizationUrl(createOAuthState(this.userId, this.workspaceId), scopes).toString();
  }

  async getConnectionStatus(_userId: string): Promise<IntegrationStatusDTO> {
    const [integration, entitlement] = await Promise.all([
      getUserCalendarIntegration(this.userId, this.workspaceId),
      import("./postgres").then(module => module.getWorkspaceIntegrationEntitlement(this.workspaceId)),
    ]);
    return {
      provider: "google", status: integration?.status ?? "not_connected", accountType: integration?.accountType ?? null,
      providerEmail: integration?.providerEmail ?? null, selectedCalendarId: integration?.selectedCalendarId ?? null,
      syncDirection: integration?.syncDirection ?? "one_way_crm_to_google", userTimezone: integration?.userTimezone ?? "Asia/Kolkata",
      canUseCalendarIntegration: entitlement.canUseCalendarIntegration, mode: "live",
    };
  }

  private async connectedIntegration(): Promise<UserCalendarIntegration> {
    const entitlement = await import("./postgres").then(module => module.getWorkspaceIntegrationEntitlement(this.workspaceId));
    if (!entitlement.canUseCalendarIntegration) throw new Error("Calendar integration is not enabled for this workspace plan.");
    if (entitlement.requiresAdminApproval) throw new Error("Workspace administrator approval is required before using Google Calendar.");
    const integration = await getUserCalendarIntegration(this.userId, this.workspaceId);
    if (!integration || integration.status !== "connected") throw new Error("Connect an approved Google Calendar account first.");
    return integration;
  }

  private async validAccessToken(integration: UserCalendarIntegration): Promise<string> {
    const lockKey = `${integration.workspaceId}:${integration.userId}`;
    const existing = refreshLocks.get(lockKey);
    if (existing) return existing;
    const refresh = this.refreshOrReadToken(integration);
    refreshLocks.set(lockKey, refresh);
    try { return await refresh; } finally { refreshLocks.delete(lockKey); }
  }

  private async refreshOrReadToken(integration: UserCalendarIntegration): Promise<string> {
    if (integration.accessTokenCiphertext && integration.tokenExpiresAt && Date.parse(integration.tokenExpiresAt) > Date.now() + 120_000) {
      return decryptGoogleToken(integration.accessTokenCiphertext);
    }
    if (!integration.refreshTokenCiphertext) {
      await markGoogleTokenExpired(this.userId, this.workspaceId);
      throw new Error("Google access expired. Reconnect the Google account.");
    }
    const config = getGoogleIntegrationConfig();
    if (!config) throw new Error("Google OAuth credentials are not configured.");
    try {
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: decryptGoogleToken(integration.refreshTokenCiphertext), grant_type: "refresh_token" }), cache: "no-store",
      });
      const body = await response.json() as { access_token?: string; expires_in?: number };
      if (!response.ok || !body.access_token || !body.expires_in) throw new Error("Google token refresh failed.");
      await saveGoogleCalendarIntegration({ userId: this.userId, workspaceId: this.workspaceId, status: "connected", accountType: integration.accountType, providerEmail: integration.providerEmail, accessTokenCiphertext: encryptGoogleToken(body.access_token), refreshTokenCiphertext: null, tokenExpiresAt: new Date(Date.now() + body.expires_in * 1000).toISOString(), grantedScopes: integration.grantedScopes ?? [], selectedCalendarId: integration.selectedCalendarId });
      return body.access_token;
    } catch (error) {
      await markGoogleTokenExpired(this.userId, this.workspaceId);
      throw error;
    }
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const integration = await this.connectedIntegration();
    const token = await this.validAccessToken(integration);
    const response = await fetch(`${api}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers }, cache: "no-store" });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as GoogleApiError;
      throw new GoogleCalendarRequestError(body.error?.message || `Google Calendar request failed (${response.status}).`, response.status);
    }
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  async listAvailableCalendars(_userId: string): Promise<CalendarSummaryDTO[]> {
    const result = await this.request<CalendarListResponse>("/users/me/calendarList?minAccessRole=writer&maxResults=250");
    return (result.items ?? []).filter(item => item.accessRole === "owner" || item.accessRole === "writer").map(item => ({ id: item.id, name: item.summary || item.id, primary: Boolean(item.primary), timezone: item.timeZone || "UTC" }));
  }

  async upsertEvent(payload: CalendarEventPayload): Promise<ExternalEventResultDTO> {
    const integration = await this.connectedIntegration();
    const calendarId = payload.calendarId || integration.selectedCalendarId || "primary";
    const stableId = createHash("sha256").update(`${this.workspaceId}:${this.userId}:${payload.meetingId}`).digest("hex");
    const eventId = payload.externalEventId || stableId;
    const eventBody = {
      id: eventId, summary: payload.title, description: payload.description, location: payload.location,
      start: { dateTime: new Date(payload.startAtUtc).toISOString(), timeZone: payload.timezone },
      end: { dateTime: new Date(payload.endAtUtc).toISOString(), timeZone: payload.timezone },
      attendees: payload.attendees.map(email => ({ email })),
      ...(payload.createMeetConference ? { conferenceData: { createRequest: { requestId: stableId, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
    };
    const updatePath = `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1&sendUpdates=all`;
    let result: GoogleEvent;
    if (payload.externalEventId) result = await this.request<GoogleEvent>(updatePath, { method: "PUT", body: JSON.stringify(eventBody) });
    else {
      try { result = await this.request<GoogleEvent>(`/calendars/${encodeURIComponent(calendarId)}/events?conferenceDataVersion=1&sendUpdates=all`, { method: "POST", body: JSON.stringify(eventBody) }); }
      catch (error) {
        if (!(error instanceof GoogleCalendarRequestError) || error.status !== 409) throw error;
        result = await this.request<GoogleEvent>(updatePath, { method: "PUT", body: JSON.stringify(eventBody) });
      }
    }
    const video = result.conferenceData?.entryPoints?.find(point => point.entryPointType === "video")?.uri ?? result.hangoutLink ?? null;
    return { externalEventId: result.id, externalConferenceId: result.conferenceData?.conferenceId ?? null, meetingLink: video, syncState: "synced", lastSyncedAt: new Date().toISOString() };
  }

  async deleteEvent(externalEventId: string): Promise<void> {
    const integration = await this.connectedIntegration();
    try { await this.request<void>(`/calendars/${encodeURIComponent(integration.selectedCalendarId || "primary")}/events/${encodeURIComponent(externalEventId)}?sendUpdates=all`, { method: "DELETE" }); }
    catch (error) { if (!(error instanceof GoogleCalendarRequestError) || error.status !== 404) throw error; }
  }

  async watchCalendar(): Promise<void> {
    const integration = await this.connectedIntegration();
    const address = process.env.GOOGLE_WEBHOOK_URI;
    if (!address) throw new Error("GOOGLE_WEBHOOK_URI is required to enable two-way Calendar sync.");
    const webhook = new URL(address);
    if (webhook.protocol !== "https:") throw new Error("GOOGLE_WEBHOOK_URI must be a public HTTPS endpoint.");
    const calendarId = integration.selectedCalendarId || "primary";
    const previous = await getCalendarChannel(this.workspaceId, this.userId, calendarId);
    const channelToken = randomBytes(32).toString("base64url");
    const requestedExpiry = Date.now() + 6 * 24 * 60 * 60_000;
    const created = await this.request<WatchResponse>(`/calendars/${encodeURIComponent(calendarId)}/events/watch`, {
      method: "POST", body: JSON.stringify({ id: randomUUID(), type: "web_hook", address: webhook.toString(), token: channelToken, expiration: String(requestedExpiry) }),
    });
    if (!created.id || !created.resourceId) throw new Error("Google did not create a Calendar change-notification channel.");
    await saveCalendarChannel({ workspaceId: this.workspaceId, userId: this.userId, calendarId, channelId: created.id, resourceId: created.resourceId, tokenHash: createHash("sha256").update(channelToken).digest("hex"), expiresAt: new Date(Number(created.expiration) || requestedExpiry).toISOString(), syncTokenCiphertext: previous?.syncTokenCiphertext ?? null });
    if (previous) void this.stopRemoteChannel(previous.channelId, previous.resourceId).catch(() => undefined);
    await this.syncIncremental(calendarId);
  }

  private async stopRemoteChannel(channelId: string, resourceId: string): Promise<void> {
    await this.request<void>("/channels/stop", { method: "POST", body: JSON.stringify({ id: channelId, resourceId }) });
  }

  async stopCalendarWatch(requestedCalendarId?: string): Promise<void> {
    const integration = await getUserCalendarIntegration(this.userId, this.workspaceId);
    const calendarId = requestedCalendarId || integration?.selectedCalendarId || "primary";
    const channel = await deleteCalendarChannel(this.workspaceId, this.userId, calendarId);
    if (channel && integration?.status === "connected") await this.stopRemoteChannel(channel.channelId, channel.resourceId).catch(() => undefined);
  }

  async syncIncremental(calendarId?: string): Promise<void> {
    const integration = await this.connectedIntegration();
    const targetCalendar = calendarId || integration.selectedCalendarId || "primary";
    let channel = await getCalendarChannel(this.workspaceId, this.userId, targetCalendar);
    if (!channel) throw new Error("No Google Calendar change channel is active for this calendar.");
    const runSync = async (syncTokenCiphertext: string | null) => {
      const syncToken = syncTokenCiphertext ? decryptGoogleToken(syncTokenCiphertext) : null;
      const changed: CalendarEventSnapshot[] = [];
      let pageToken: string | undefined;
      let nextSyncToken: string | undefined;
      do {
        const query = new URLSearchParams({ maxResults: "2500", showDeleted: "true", singleEvents: "true" });
        if (syncToken) query.set("syncToken", syncToken);
        if (pageToken) query.set("pageToken", pageToken);
        const result = await this.request<EventListResponse>(`/calendars/${encodeURIComponent(targetCalendar)}/events?${query.toString()}`);
        changed.push(...(result.items ?? []));
        pageToken = result.nextPageToken;
        nextSyncToken = result.nextSyncToken;
      } while (pageToken);
      await upsertCalendarEventSnapshots(this.workspaceId, this.userId, targetCalendar, changed);
      if (nextSyncToken) await updateCalendarSyncToken(this.workspaceId, this.userId, targetCalendar, encryptGoogleToken(nextSyncToken));
    };
    try { await runSync(channel.syncTokenCiphertext); }
    catch (error) {
      if (!(error instanceof GoogleCalendarRequestError) || error.status !== 410 || !channel.syncTokenCiphertext) throw error;
      await updateCalendarSyncToken(this.workspaceId, this.userId, targetCalendar, null);
      await runSync(null);
    }
  }

  static verifyWebhookToken(savedHash: string, receivedToken: string): boolean {
    const expected = Buffer.from(savedHash, "hex");
    const actual = createHash("sha256").update(receivedToken).digest();
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
