import { getClerkWorkspaceContext } from "@/lib/auth/clerk-context";
import { getMappedCalendarChanges, getUserCalendarIntegration } from "@/modules/meetings/integrations/postgres";

export const dynamic = "force-dynamic";

/**
 * Webhooks persist snapshots server-side; open CRM clients poll this tenant-scoped
 * projection so the browser-local meeting store reflects mapped Google edits.
 */
export async function GET(request: Request) {
  const context = await getClerkWorkspaceContext();
  if (!context) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!context.workspaceId) return Response.json({ error: "Select a Clerk organization." }, { status: 409 });
  const url = new URL(request.url);
  const rawSince = url.searchParams.get("since");
  const rawAfter = url.searchParams.get("after");
  if ((rawSince && !Number.isFinite(Date.parse(rawSince))) || (rawAfter && !/^[a-z0-9]+$/i.test(rawAfter))) return Response.json({ error: "The sync cursor is invalid." }, { status: 400 });
  const cursor = rawSince && rawAfter ? { observedAt: new Date(rawSince).toISOString(), externalEventId: rawAfter } : null;
  try {
    const integration = await getUserCalendarIntegration(context.userId, context.workspaceId);
    if (integration?.status !== "connected" || integration.syncDirection !== "two_way") {
      return Response.json({ changes: [], cursor, enabled: false }, { headers: { "cache-control": "no-store" } });
    }
    const changes = await getMappedCalendarChanges(context.workspaceId, context.userId, cursor);
    const last = changes.at(-1);
    const nextCursor = last ? { observedAt: last.observedAt, externalEventId: last.externalEventId } : cursor;
    return Response.json({ changes, cursor: nextCursor, enabled: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Google Calendar changes are unavailable." }, { status: 503 });
  }
}
