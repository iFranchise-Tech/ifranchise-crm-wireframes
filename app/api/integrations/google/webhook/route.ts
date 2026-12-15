import { findCalendarChannel } from "@/modules/meetings/integrations/postgres";
import { GoogleCalendarProvider } from "@/modules/meetings/integrations/google-calendar-provider";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const channelId = request.headers.get("x-goog-channel-id");
  const resourceId = request.headers.get("x-goog-resource-id");
  const token = request.headers.get("x-goog-channel-token");
  if (!channelId || !resourceId || !token) return new Response(null, { status: 400 });
  try {
    const channel = await findCalendarChannel(channelId);
    if (!channel || channel.resourceId !== resourceId || !GoogleCalendarProvider.verifyWebhookToken(channel.tokenHash, token)) return new Response(null, { status: 404 });
    if (Date.parse(channel.expiresAt) <= Date.now()) return new Response(null, { status: 410 });
    await new GoogleCalendarProvider(channel.userId, channel.workspaceId).syncIncremental(channel.calendarId);
    return new Response(null, { status: 202 });
  } catch {
    // A non-2xx response lets Google retry delivery after transient DB or API failures.
    return new Response(null, { status: 503 });
  }
}
