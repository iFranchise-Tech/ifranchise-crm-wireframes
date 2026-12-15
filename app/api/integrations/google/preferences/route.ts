import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { updateGoogleCalendarPreferences } from "@/modules/meetings/integrations/postgres";
import { GoogleCalendarProvider } from "@/modules/meetings/integrations/google-calendar-provider";
import { getUserCalendarIntegration } from "@/modules/meetings/integrations/postgres";
import type { CalendarSyncDirection } from "@/modules/meetings/integrations/types";

export const dynamic = "force-dynamic";
export async function PATCH(request: Request) {
  const context = await getClerkWorkspaceContext();
  if (!context) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!context.workspaceId) return Response.json({ error: "Select a Clerk organization." }, { status: 409 });
  const { userId, workspaceId: orgId } = context;
  let body: { selectedCalendarId?: unknown; syncDirection?: unknown; userTimezone?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid settings." }, { status: 400 }); }
  if (typeof body.selectedCalendarId !== "string" || !body.selectedCalendarId || !["one_way_crm_to_google", "two_way"].includes(String(body.syncDirection)) || typeof body.userTimezone !== "string") return Response.json({ error: "Choose a calendar, sync direction and valid IANA timezone." }, { status: 400 });
  try {
    new Intl.DateTimeFormat("en", { timeZone: body.userTimezone });
    const provider = new GoogleCalendarProvider(userId, orgId);
    const calendars = await provider.listAvailableCalendars(userId);
    if (!calendars.some(calendar => calendar.id === body.selectedCalendarId)) return Response.json({ error: "Select a calendar where this account has write access." }, { status: 400 });
    const previous = await getUserCalendarIntegration(userId, orgId);
    const previousDirection = previous?.syncDirection ?? "one_way_crm_to_google";
    const previousCalendar = previous?.selectedCalendarId ?? "primary";
    const nextDirection = body.syncDirection as CalendarSyncDirection;
    await updateGoogleCalendarPreferences({ userId, workspaceId: orgId, selectedCalendarId: body.selectedCalendarId, syncDirection: body.syncDirection as CalendarSyncDirection, userTimezone: body.userTimezone });
    try {
      if (previousDirection === "two_way" && (nextDirection !== "two_way" || previousCalendar !== body.selectedCalendarId)) await provider.stopCalendarWatch(previousCalendar);
      if (nextDirection === "two_way") await provider.watchCalendar();
    } catch (error) {
      if (previous) {
        await updateGoogleCalendarPreferences({ userId, workspaceId: orgId, selectedCalendarId: previousCalendar, syncDirection: previousDirection, userTimezone: previous.userTimezone }).catch(() => undefined);
        if (previousDirection === "two_way") await provider.watchCalendar().catch(() => undefined);
      }
      throw error;
    }
    return Response.json({ saved: true });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Could not save integration settings." }, { status: 400 }); }
}
