import { MeetingsWorkspace } from "@/modules/meetings/components/meetings-workspace";

export const metadata = { title: "Meetings & Follow-ups · iFranchise CRM" };

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string; meeting?: string; followUp?: string }> }) {
  const query = await searchParams;
  return <MeetingsWorkspace initialView={query.view ?? "Meetings"} meetingId={query.meeting} followUpId={query.followUp} />;
}
