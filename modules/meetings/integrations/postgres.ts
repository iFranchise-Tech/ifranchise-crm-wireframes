import "server-only";
import { Pool } from "pg";
import type { CalendarConnectionStatus, CalendarSyncDirection, UserCalendarIntegration, WorkspaceIntegrationEntitlements } from "./types";

let pool: Pool | undefined;
export function getIntegrationPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  pool = new Pool({ connectionString, max: 8, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000, allowExitOnIdle: true });
  return pool;
}

type IntegrationRow = {
  id: string; user_id: string; workspace_id: string; provider: string; status: CalendarConnectionStatus;
  account_type: UserCalendarIntegration["accountType"]; provider_email: string | null; selected_calendar_id: string | null;
  sync_direction: CalendarSyncDirection; user_timezone: string; access_token_ciphertext: string | null;
  refresh_token_ciphertext: string | null; token_expires_at: Date | string | null; granted_scopes: string[] | null;
  created_at: Date | string; updated_at: Date | string;
};
const iso = (value: Date | string | null) => value == null ? null : new Date(value).toISOString();
const toIntegration = (row: IntegrationRow): UserCalendarIntegration => ({
  id: row.id, userId: row.user_id, workspaceId: row.workspace_id, provider: row.provider, status: row.status,
  accountType: row.account_type, providerEmail: row.provider_email, selectedCalendarId: row.selected_calendar_id,
  syncDirection: row.sync_direction, userTimezone: row.user_timezone, accessTokenCiphertext: row.access_token_ciphertext,
  refreshTokenCiphertext: row.refresh_token_ciphertext, tokenExpiresAt: iso(row.token_expires_at),
  grantedScopes: row.granted_scopes ?? [], createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(),
});

export async function getWorkspaceIntegrationEntitlement(workspaceId: string): Promise<WorkspaceIntegrationEntitlements & { requiresAdminApproval: boolean }> {
  const result = await getIntegrationPool().query<{ can_use_calendar_integration: boolean; requires_admin_approval: boolean }>(
    'INSERT INTO workspace_integration_entitlements (workspace_id,can_use_calendar_integration) VALUES ($1,true) ON CONFLICT (workspace_id) DO UPDATE SET workspace_id = EXCLUDED.workspace_id RETURNING can_use_calendar_integration, requires_admin_approval', [workspaceId]);
  const row = result.rows[0];
  return { workspaceId, canUseCalendarIntegration: row.can_use_calendar_integration, requiresAdminApproval: row.requires_admin_approval };
}

export async function getUserCalendarIntegration(userId: string, workspaceId: string): Promise<UserCalendarIntegration | null> {
  const result = await getIntegrationPool().query<IntegrationRow>(
    "SELECT * FROM user_calendar_integrations WHERE user_id = $1 AND workspace_id = $2 AND provider = 'google'", [userId, workspaceId]);
  return result.rows[0] ? toIntegration(result.rows[0]) : null;
}

export async function saveGoogleCalendarIntegration(input: {
  userId: string; workspaceId: string; status: CalendarConnectionStatus; accountType: UserCalendarIntegration["accountType"];
  providerEmail: string | null; accessTokenCiphertext: string | null; refreshTokenCiphertext: string | null;
  tokenExpiresAt: string | null; grantedScopes: string[]; selectedCalendarId?: string | null;
}): Promise<UserCalendarIntegration> {
  const sql = 'INSERT INTO user_calendar_integrations (user_id, workspace_id, provider, status, account_type, provider_email, access_token_ciphertext, refresh_token_ciphertext, token_expires_at, granted_scopes, selected_calendar_id, connected_at) VALUES ($1,$2,\'google\',$3,$4,$5,$6,$7,$8,$9::jsonb,COALESCE($10,\'primary\'),now()) ON CONFLICT (user_id, workspace_id, provider) DO UPDATE SET status=EXCLUDED.status, account_type=EXCLUDED.account_type, provider_email=EXCLUDED.provider_email, access_token_ciphertext=EXCLUDED.access_token_ciphertext, refresh_token_ciphertext=COALESCE(EXCLUDED.refresh_token_ciphertext,user_calendar_integrations.refresh_token_ciphertext), token_expires_at=EXCLUDED.token_expires_at, granted_scopes=EXCLUDED.granted_scopes, selected_calendar_id=COALESCE($10,user_calendar_integrations.selected_calendar_id), connected_at=now(), last_error=NULL, updated_at=now() RETURNING *';
  const result = await getIntegrationPool().query<IntegrationRow>(sql, [input.userId,input.workspaceId,input.status,input.accountType,input.providerEmail,input.accessTokenCiphertext,input.refreshTokenCiphertext,input.tokenExpiresAt,JSON.stringify(input.grantedScopes),input.selectedCalendarId ?? null]);
  return toIntegration(result.rows[0]);
}

export async function updateGoogleCalendarPreferences(input: { userId: string; workspaceId: string; selectedCalendarId: string; syncDirection: CalendarSyncDirection; userTimezone: string }): Promise<void> {
  const result = await getIntegrationPool().query('UPDATE user_calendar_integrations SET selected_calendar_id=$3,sync_direction=$4,user_timezone=$5,updated_at=now() WHERE user_id=$1 AND workspace_id=$2 AND provider=\'google\' AND status=\'connected\'', [input.userId,input.workspaceId,input.selectedCalendarId,input.syncDirection,input.userTimezone]);
  if (!result.rowCount) throw new Error("No connected Google Calendar account was found.");
}

export async function deleteGoogleCalendarIntegration(userId: string, workspaceId: string): Promise<UserCalendarIntegration | null> {
  const result = await getIntegrationPool().query<IntegrationRow>("DELETE FROM user_calendar_integrations WHERE user_id=$1 AND workspace_id=$2 AND provider='google' RETURNING *", [userId,workspaceId]);
  return result.rows[0] ? toIntegration(result.rows[0]) : null;
}

export async function markGoogleTokenExpired(userId: string, workspaceId: string): Promise<void> {
  await getIntegrationPool().query("UPDATE user_calendar_integrations SET status='token_expired',last_error='Google token refresh failed',updated_at=now() WHERE user_id=$1 AND workspace_id=$2 AND provider='google'", [userId,workspaceId]);
}

export async function saveMeetingSync(input: { workspaceId: string; userId: string; meetingId: string; calendarId: string; externalEventId: string; externalConferenceId: string | null; meetingLink: string | null; conferenceProvider: "google_meet" | "none"; syncState: "synced" | "sync_failed" }): Promise<void> {
  const sql = 'INSERT INTO meeting_calendar_sync (workspace_id,user_id,calendar_id,meeting_id,external_event_id,external_conference_id,meeting_link,conference_provider,sync_state,last_synced_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $9=\'synced\' THEN now() ELSE NULL END,now()) ON CONFLICT (workspace_id,meeting_id) DO UPDATE SET calendar_id=EXCLUDED.calendar_id,external_event_id=EXCLUDED.external_event_id,external_conference_id=EXCLUDED.external_conference_id,meeting_link=EXCLUDED.meeting_link,conference_provider=EXCLUDED.conference_provider,sync_state=EXCLUDED.sync_state,last_synced_at=CASE WHEN EXCLUDED.sync_state=\'synced\' THEN now() ELSE meeting_calendar_sync.last_synced_at END,updated_at=now() WHERE meeting_calendar_sync.user_id=EXCLUDED.user_id';
  const result = await getIntegrationPool().query(sql, [input.workspaceId,input.userId,input.calendarId,input.meetingId,input.externalEventId,input.externalConferenceId,input.meetingLink,input.conferenceProvider,input.syncState]);
  if (!result.rowCount) throw new Error("This meeting is already connected to another user's calendar.");
}

export async function getMeetingSync(workspaceId: string, meetingId: string, userId: string): Promise<string | null> {
  const result = await getIntegrationPool().query<{ external_event_id: string | null }>("SELECT external_event_id FROM meeting_calendar_sync WHERE workspace_id=$1 AND meeting_id=$2 AND user_id=$3", [workspaceId,meetingId,userId]);
  return result.rows[0]?.external_event_id ?? null;
}

export async function removeMeetingSync(workspaceId: string, meetingId: string, userId: string): Promise<void> {
  await getIntegrationPool().query("DELETE FROM meeting_calendar_sync WHERE workspace_id=$1 AND meeting_id=$2 AND user_id=$3", [workspaceId,meetingId,userId]);
}

export type CalendarChannelRecord = { workspaceId: string; userId: string; calendarId: string; channelId: string; resourceId: string; tokenHash: string; expiresAt: string; syncTokenCiphertext: string | null };
export async function saveCalendarChannel(record: CalendarChannelRecord): Promise<void> {
  await getIntegrationPool().query(
    "INSERT INTO google_calendar_sync_channels (workspace_id,user_id,calendar_id,channel_id,resource_id,channel_token_hash,channel_expires_at,sync_token_ciphertext,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now()) ON CONFLICT (workspace_id,user_id,calendar_id) DO UPDATE SET channel_id=EXCLUDED.channel_id,resource_id=EXCLUDED.resource_id,channel_token_hash=EXCLUDED.channel_token_hash,channel_expires_at=EXCLUDED.channel_expires_at,sync_token_ciphertext=COALESCE(EXCLUDED.sync_token_ciphertext,google_calendar_sync_channels.sync_token_ciphertext),updated_at=now()",
    [record.workspaceId,record.userId,record.calendarId,record.channelId,record.resourceId,record.tokenHash,record.expiresAt,record.syncTokenCiphertext]);
}
export async function getCalendarChannel(workspaceId: string, userId: string, calendarId: string): Promise<CalendarChannelRecord | null> {
  const result = await getIntegrationPool().query<{ workspace_id:string; user_id:string; calendar_id:string; channel_id:string; resource_id:string; channel_token_hash:string; channel_expires_at:Date|string; sync_token_ciphertext:string|null }>("SELECT * FROM google_calendar_sync_channels WHERE workspace_id=$1 AND user_id=$2 AND calendar_id=$3", [workspaceId,userId,calendarId]);
  const row=result.rows[0]; return row ? { workspaceId:row.workspace_id,userId:row.user_id,calendarId:row.calendar_id,channelId:row.channel_id,resourceId:row.resource_id,tokenHash:row.channel_token_hash,expiresAt:new Date(row.channel_expires_at).toISOString(),syncTokenCiphertext:row.sync_token_ciphertext } : null;
}
export async function findCalendarChannel(channelId: string): Promise<CalendarChannelRecord | null> {
  const result = await getIntegrationPool().query<{ workspace_id:string; user_id:string; calendar_id:string; channel_id:string; resource_id:string; channel_token_hash:string; channel_expires_at:Date|string; sync_token_ciphertext:string|null }>("SELECT * FROM google_calendar_sync_channels WHERE channel_id=$1", [channelId]);
  const row=result.rows[0]; return row ? { workspaceId:row.workspace_id,userId:row.user_id,calendarId:row.calendar_id,channelId:row.channel_id,resourceId:row.resource_id,tokenHash:row.channel_token_hash,expiresAt:new Date(row.channel_expires_at).toISOString(),syncTokenCiphertext:row.sync_token_ciphertext } : null;
}
export async function updateCalendarSyncToken(workspaceId: string, userId: string, calendarId: string, syncTokenCiphertext: string | null): Promise<void> {
  await getIntegrationPool().query("UPDATE google_calendar_sync_channels SET sync_token_ciphertext=$4,updated_at=now() WHERE workspace_id=$1 AND user_id=$2 AND calendar_id=$3", [workspaceId,userId,calendarId,syncTokenCiphertext]);
}
export async function deleteCalendarChannel(workspaceId: string, userId: string, calendarId: string): Promise<CalendarChannelRecord | null> {
  const result = await getIntegrationPool().query<{ workspace_id:string; user_id:string; calendar_id:string; channel_id:string; resource_id:string; channel_token_hash:string; channel_expires_at:Date|string; sync_token_ciphertext:string|null }>("DELETE FROM google_calendar_sync_channels WHERE workspace_id=$1 AND user_id=$2 AND calendar_id=$3 RETURNING *", [workspaceId,userId,calendarId]);
  const row=result.rows[0]; return row ? { workspaceId:row.workspace_id,userId:row.user_id,calendarId:row.calendar_id,channelId:row.channel_id,resourceId:row.resource_id,tokenHash:row.channel_token_hash,expiresAt:new Date(row.channel_expires_at).toISOString(),syncTokenCiphertext:row.sync_token_ciphertext } : null;
}
export async function listCalendarChannelsToRenew(before: Date): Promise<CalendarChannelRecord[]> {
  const result = await getIntegrationPool().query<{ workspace_id:string; user_id:string; calendar_id:string; channel_id:string; resource_id:string; channel_token_hash:string; channel_expires_at:Date|string; sync_token_ciphertext:string|null }>("SELECT * FROM google_calendar_sync_channels WHERE channel_expires_at <= $1 ORDER BY channel_expires_at LIMIT 100", [before]);
  return result.rows.map(row=>({workspaceId:row.workspace_id,userId:row.user_id,calendarId:row.calendar_id,channelId:row.channel_id,resourceId:row.resource_id,tokenHash:row.channel_token_hash,expiresAt:new Date(row.channel_expires_at).toISOString(),syncTokenCiphertext:row.sync_token_ciphertext}));
}
export type CalendarEventSnapshot = { id: string; status?: string; summary?: string; description?: string; location?: string; start?: { dateTime?: string; date?: string; timeZone?: string }; end?: { dateTime?: string; date?: string; timeZone?: string }; hangoutLink?: string; conferenceData?: { conferenceId?: string; entryPoints?: Array<{ entryPointType?: string; uri?: string }> } };
export async function upsertCalendarEventSnapshots(workspaceId: string, userId: string, calendarId: string, events: CalendarEventSnapshot[]): Promise<void> {
  const client = await getIntegrationPool().connect();
  try {
    await client.query("BEGIN");
    for (const event of events) {
      if (!event.id) continue;
      const start = event.start?.dateTime ?? (event.start?.date ? `${event.start.date}T00:00:00Z` : null);
      const end = event.end?.dateTime ?? (event.end?.date ? `${event.end.date}T00:00:00Z` : null);
      const meetingLink = event.conferenceData?.entryPoints?.find(item=>item.entryPointType === "video")?.uri ?? event.hangoutLink ?? null;
      const safeSnapshot = { id: event.id, status: event.status, summary: event.summary, description: event.description, location: event.location, start: event.start, end: event.end, hangoutLink: event.hangoutLink, conferenceData: event.conferenceData };
      await client.query("INSERT INTO google_calendar_event_snapshots (workspace_id,user_id,calendar_id,external_event_id,event_status,summary,description,location,starts_at,ends_at,timezone,meeting_link,external_conference_id,event_payload,observed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,now()) ON CONFLICT (workspace_id,user_id,calendar_id,external_event_id) DO UPDATE SET event_status=EXCLUDED.event_status,summary=EXCLUDED.summary,description=EXCLUDED.description,location=EXCLUDED.location,starts_at=EXCLUDED.starts_at,ends_at=EXCLUDED.ends_at,timezone=EXCLUDED.timezone,meeting_link=EXCLUDED.meeting_link,external_conference_id=EXCLUDED.external_conference_id,event_payload=EXCLUDED.event_payload,observed_at=now()", [workspaceId,userId,calendarId,event.id,event.status ?? "confirmed",event.summary ?? "",event.description ?? "",event.location ?? "",start,end,event.start?.timeZone ?? event.end?.timeZone ?? null,meetingLink,event.conferenceData?.conferenceId ?? null,JSON.stringify(safeSnapshot)]);
    }
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

export async function getMappedCalendarChanges(workspaceId: string, userId: string, cursor: { observedAt: string; externalEventId: string } | null) {
  const result = await getIntegrationPool().query<{
    meeting_id: string; external_event_id: string; event_status: "confirmed" | "cancelled" | "tentative";
    summary: string; description: string; location: string; starts_at: Date | string | null; ends_at: Date | string | null;
    meeting_link: string | null; external_conference_id: string | null; observed_at: Date | string;
  }>("SELECT m.meeting_id,m.external_event_id,s.event_status,s.summary,s.description,s.location,s.starts_at,s.ends_at,s.meeting_link,s.external_conference_id,s.observed_at FROM meeting_calendar_sync m JOIN google_calendar_event_snapshots s ON s.workspace_id=m.workspace_id AND s.user_id=m.user_id AND s.calendar_id=m.calendar_id AND s.external_event_id=m.external_event_id WHERE m.workspace_id=$1 AND m.user_id=$2 AND ($3::timestamptz IS NULL OR s.observed_at > $3::timestamptz OR (s.observed_at = $3::timestamptz AND s.external_event_id > $4)) ORDER BY s.observed_at ASC,s.external_event_id ASC LIMIT 5000", [workspaceId,userId,cursor?.observedAt ?? null,cursor?.externalEventId ?? null]);
  return result.rows.map(row => ({ meetingId: row.meeting_id, externalEventId: row.external_event_id, status: row.event_status, title: row.summary, description: row.description, location: row.location, startAtUtc: iso(row.starts_at), endAtUtc: iso(row.ends_at), meetingLink: row.meeting_link, externalConferenceId: row.external_conference_id, observedAt: new Date(row.observed_at).toISOString() }));
}
