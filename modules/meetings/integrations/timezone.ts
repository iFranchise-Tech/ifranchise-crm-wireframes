const fallbackTimezone = "Asia/Kolkata";

export function normalizeIanaTimezone(timezone?: string | null): string {
  if (!timezone) return fallbackTimezone;
  // Some runtimes still return the legacy IANA alias for Kolkata.
  const normalized = timezone === "Asia/Calcutta" ? "Asia/Kolkata" : timezone;
  try { new Intl.DateTimeFormat("en", { timeZone: normalized }); return normalized; }
  catch { return fallbackTimezone; }
}

export function detectSystemTimezone(): string {
  try { return normalizeIanaTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone); }
  catch { return fallbackTimezone; }
}

/** UTC instants are converted only when rendered, using the selected IANA zone. */
export function formatUtcMeetingInstant(value: string, timezone: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: normalizeIanaTimezone(timezone) }).format(new Date(value));
}

/** Client-only mock preference reader; the production equivalent belongs in the user settings repository. */
export function readMockMeetingTimezone(): string {
  if (typeof window === "undefined") return fallbackTimezone;
  try {
    const raw = window.localStorage.getItem("ifranchise:google-calendar-integration:mock:v1");
    const preferences = raw ? JSON.parse(raw) as { connection?: { userTimezone?: string } } : null;
    return normalizeIanaTimezone(preferences?.connection?.userTimezone);
  } catch { return detectSystemTimezone(); }
}
