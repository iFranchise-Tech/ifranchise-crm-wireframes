"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RiCalendarLine, RiCheckLine, RiGoogleFill, RiInformationLine, RiRefreshLine, RiShieldCheckLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Select, SelectItem } from "@/components/base/select/select";
import { cx } from "@/utils/cx";
import type { CalendarConnectionStatus, CalendarSummaryDTO, CalendarSyncDirection, IntegrationStatusDTO } from "../integrations/types";
import { detectSystemTimezone } from "../integrations/timezone";

type ConnectionDTO = IntegrationStatusDTO & { requiresAdminApproval: boolean };
type SettingsResponse = { connection: ConnectionDTO; ready: boolean; entitlement: { workspaceId: string; canUseCalendarIntegration: boolean; requiresAdminApproval: boolean } };
type HealthResponse = { ready: boolean; twoWayReady: boolean; missing: string[]; redirectUri: string | null; redirectUriValid: boolean };
const initialConnection: ConnectionDTO = { provider: "google", status: "not_connected", accountType: null, providerEmail: null, selectedCalendarId: null, syncDirection: "one_way_crm_to_google", userTimezone: "Asia/Kolkata", canUseCalendarIntegration: false, mode: "live", requiresAdminApproval: false };
const statusCopy: Record<CalendarConnectionStatus, { title: string; detail: string }> = {
  not_connected: { title: "Not connected", detail: "Connect a Google account to select a writable calendar and enable event sync." },
  pending_admin_approval: { title: "Workspace admin approval required", detail: "Your organization requires administrator approval before members can connect Google Calendar." },
  connected: { title: "Connected", detail: "Calendar sync and Google Meet link creation are ready for this account." },
  token_expired: { title: "Reconnect required", detail: "Google authorization expired. Reconnect to resume calendar sync." },
  error: { title: "Connection needs attention", detail: "The last calendar operation failed. Reconnect the account to try again." },
};

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store", headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers } });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

export function GoogleIntegrationSettings({ compact = false }: { compact?: boolean }) {
  const [connection, setConnection] = useState<ConnectionDTO>(initialConnection);
  const [calendars, setCalendars] = useState<CalendarSummaryDTO[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const browserTimezone = useMemo(detectSystemTimezone, []);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [healthResult, settings] = await Promise.all([jsonRequest<HealthResponse>("/api/integrations/google/health"), jsonRequest<SettingsResponse>("/api/integrations/google/status")]);
      setHealth(healthResult);
      setConnection(settings.connection);
      if (settings.connection.status === "connected") {
        const calendarResult = await jsonRequest<{ calendars: CalendarSummaryDTO[] }>("/api/integrations/google/calendars");
        setCalendars(calendarResult.calendars);
      } else setCalendars([]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Google integration could not be loaded."); }
    finally { setReady(true); setBusy(false); }
  }, []);

  useEffect(() => {
    void load();
    const params = new URLSearchParams(window.location.search);
    if (params.has("connected")) setMessage("Google Calendar connected.");
    else if (params.has("integrationError")) setMessage(params.get("integrationError") || "Google authorization was not completed.");
  }, [load]);

  function patchConnection(patch: Partial<ConnectionDTO>) { setConnection(current => ({ ...current, ...patch })); setMessage(""); }
  async function savePreferences() {
    if (!connection.selectedCalendarId) { setMessage("Choose a target calendar first."); return; }
    setBusy(true);
    try {
      await jsonRequest("/api/integrations/google/preferences", { method: "PATCH", body: JSON.stringify({ selectedCalendarId: connection.selectedCalendarId, syncDirection: connection.syncDirection, userTimezone: connection.userTimezone }) });
      setMessage("Calendar settings saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save calendar settings."); }
    finally { setBusy(false); }
  }
  async function disconnect() {
    setBusy(true);
    try { await jsonRequest("/api/integrations/google/disconnect", { method: "POST" }); setMessage("Google Calendar disconnected."); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not disconnect Google."); }
    finally { setBusy(false); }
  }

  const status = statusCopy[connection.status];
  const isConnected = connection.status === "connected";
  const canConnect = ready && Boolean(health?.ready) && connection.canUseCalendarIntegration && !connection.requiresAdminApproval;
  return <section className={cx("flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-5", compact && "p-4")} aria-labelledby="google-calendar-heading">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-separator-border bg-background-secondary-default text-foreground-icon-primary"><RiGoogleFill className="size-5" aria-hidden="true" /></span>
        <div className="min-w-0"><p className="text-caption-1-semibold text-text-tertiary">CALENDAR &amp; VIDEO INTEGRATION</p><h2 id="google-calendar-heading" className="mt-1 text-title-3-semibold text-text-primary">Google Calendar &amp; Google Meet</h2><p className="mt-1 max-w-3xl text-body-2-regular text-text-secondary">Connect a calendar, choose how meetings sync, and keep times aligned with your timezone.</p></div>
      </div>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-background-secondary-default px-3 py-1.5 text-caption-1-semibold text-text-secondary"><RiShieldCheckLine className="size-4" aria-hidden="true" />Live connection</span>
    </header>

    <div className="flex flex-col gap-3 rounded-2xl border border-separator-border bg-background-secondary-default p-4" role="status">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-headline-medium text-text-primary">{status.title}</h3>{isConnected && <span className="rounded-full bg-accent-50 px-2.5 py-1 text-caption-1-semibold text-accent-800">{connection.providerEmail}</span>}</div>
      <p className="text-body-2-regular text-text-secondary">{status.detail}</p>
      {connection.requiresAdminApproval && <p className="flex items-start gap-2 rounded-xl border border-separator-border bg-background-primary-default p-3 text-body-2-regular text-text-secondary"><RiInformationLine className="mt-0.5 size-4 shrink-0 text-foreground-icon-secondary" />A workspace administrator must enable this integration before members can continue.</p>}
      {!connection.canUseCalendarIntegration && <p className="text-body-2-medium text-text-secondary">Calendar integration is not enabled for this workspace plan.</p>}
      {health && !health.ready && <p className="rounded-xl border border-separator-border bg-background-primary-default p-3 text-body-2-regular text-text-secondary">Integration setup is incomplete. Configure: {health.missing.join(", ") || "a valid HTTPS redirect URI"}.</p>}
      <div className="flex flex-wrap gap-2">
        {(connection.status === "not_connected" || connection.status === "pending_admin_approval") && <Button size="small" disabled={!canConnect || busy} onClick={() => { window.location.assign("/api/integrations/google/connect"); }}>{busy ? "Loading connection…" : "Connect Google account"}</Button>}
        {isConnected && <Button size="small" variant="secondary" leadingIcon={RiRefreshLine} disabled={busy} onClick={() => void disconnect()}>Disconnect Google account</Button>}
        {(connection.status === "token_expired" || connection.status === "error") && <Button size="small" leadingIcon={RiRefreshLine} disabled={!canConnect || busy} onClick={() => { window.location.assign("/api/integrations/google/connect"); }}>Reconnect Google account</Button>}
        <Button size="small" variant="secondary" disabled={busy} onClick={() => void load()}>Refresh status</Button>
      </div>
    </div>

    <div className="grid gap-4 lg:grid-cols-2">
      <Select label="Target calendar" aria-label="Target Google calendar" selectedKey={connection.selectedCalendarId ?? undefined} onSelectionChange={key => patchConnection({ selectedCalendarId: key == null ? null : String(key) })} isDisabled={!isConnected || busy}>
        {calendars.map(calendar => <SelectItem key={calendar.id} id={calendar.id}>{calendar.name}{calendar.primary ? " · Primary" : ""}</SelectItem>)}
      </Select>
      <Select label="Sync direction" aria-label="Calendar sync direction" selectedKey={connection.syncDirection} onSelectionChange={key => { if (String(key) === "two_way" && !health?.twoWayReady) { setMessage("Configure a public HTTPS Calendar webhook and CRON_SECRET before enabling two-way sync."); return; } patchConnection({ syncDirection: String(key) as CalendarSyncDirection }); }} isDisabled={!isConnected || busy}>
        <SelectItem id="one_way_crm_to_google">One-way · CRM to Google</SelectItem><SelectItem id="two_way">Two-way sync</SelectItem>
      </Select>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-separator-border p-4">
      <div><h3 className="text-headline-medium text-text-primary">Timezone alignment</h3><p className="mt-1 text-body-2-regular text-text-secondary">CRM: <bdi>{connection.userTimezone}</bdi> <span aria-hidden="true">·</span> This device: <bdi>{browserTimezone}</bdi></p></div>
      {connection.userTimezone === browserTimezone ? <span className="inline-flex items-center gap-1.5 text-body-2-medium text-text-secondary"><RiCheckLine className="size-4" aria-hidden="true" />Aligned</span> : <Button size="small" variant="secondary" disabled={!isConnected} onClick={() => patchConnection({ userTimezone: browserTimezone })}>Use device timezone</Button>}
    </div>
    {connection.syncDirection === "two_way" && !health?.twoWayReady && <p className="text-body-2-regular text-text-secondary">Two-way sync needs a public HTTPS Calendar webhook and a scheduled watch-renewal job.</p>}
    {isConnected && <Button className="self-start" disabled={busy} onClick={() => void savePreferences()}>Save integration settings</Button>}
    <p className="text-caption-1-regular text-text-tertiary"><RiCalendarLine className="me-1 inline size-3.5 align-[-2px]" aria-hidden="true" />Meeting timestamps remain UTC in storage and are displayed using the selected IANA timezone.</p>
    {message && <p role="status" aria-live="polite" className="text-body-2-regular text-text-secondary">{message}</p>}
  </section>;
}

export function IntegrationSettingsPage() {
  return <main className="min-h-svh bg-background-full p-4 text-text-primary sm:p-8"><div className="mx-auto flex w-full max-w-6xl flex-col gap-6"><header><p className="text-caption-1-semibold text-text-tertiary">SETTINGS</p><h1 className="mt-1 text-title-1-medium">Integrations</h1><p className="mt-2 text-body-regular text-text-secondary">Manage Google Calendar and Meet for your current Clerk organization.</p></header><GoogleIntegrationSettings /><section className="rounded-3xl border border-border-button-default bg-background-primary-default p-5"><h2 className="text-headline-medium text-text-primary">Setup checklist</h2><ol className="mt-4 grid gap-3 sm:grid-cols-2">{["A CRM plan with calendar integration access", "A Google account; Workspace is recommended for business use", "Google consent for Calendar event access and Meet creation", "Matching CRM and Google Calendar timezone settings", "A writable calendar and one-way or two-way sync preference", "Google OAuth client ID, secret and registered callback URL", "A public HTTPS webhook and scheduled watch renewal for two-way sync", "Workspace administrator approval if third-party app access is restricted"].map((item, index) => <li key={item} className="flex items-start gap-3 rounded-2xl border border-separator-border p-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-50 text-caption-1-semibold text-accent-800">{String(index + 1).padStart(2, "0")}</span><span className="text-body-2-regular text-text-secondary">{item}</span></li>)}</ol></section></div></main>;
}
