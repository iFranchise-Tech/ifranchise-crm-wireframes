import { LeadsWorkspace } from "@/modules/leads/components/leads-workspace";

export const metadata = { title: "Lead Details · iFranchise CRM" };

export default async function LeadViewPage({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  return <LeadsWorkspace view="Franchise" leadUid={uid} />;
}
