import { timingSafeEqual } from "node:crypto";
import { listCalendarChannelsToRenew } from "@/modules/meetings/integrations/postgres";
import { GoogleCalendarProvider } from "@/modules/meetings/integrations/google-calendar-provider";

export const dynamic = "force-dynamic";
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !provided) return false;
  const expectedBytes = Buffer.from(secret);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

export async function POST(request: Request) {
  if (!authorized(request)) return new Response(null, { status: 401 });
  try {
    const due = await listCalendarChannelsToRenew(new Date(Date.now() + 24 * 60 * 60_000));
    const results = await Promise.allSettled(due.map(channel => new GoogleCalendarProvider(channel.userId, channel.workspaceId).watchCalendar()));
    return Response.json({ considered: due.length, renewed: results.filter(result => result.status === "fulfilled").length, failed: results.filter(result => result.status === "rejected").length });
  } catch {
    return Response.json({ error: "Calendar notification renewal is unavailable." }, { status: 503 });
  }
}
