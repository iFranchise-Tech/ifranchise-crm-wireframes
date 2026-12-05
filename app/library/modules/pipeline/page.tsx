import { SalesPipelineWorkspace } from "@/modules/pipeline/components/sales-pipeline-workspace";

export const metadata = { title: "Sales Pipeline · iFranchise CRM" };

export default async function Page({ searchParams }: { searchParams: Promise<{ opportunity?: string }> }) {
  const { opportunity } = await searchParams;
  return <SalesPipelineWorkspace opportunityId={opportunity} />;
}
