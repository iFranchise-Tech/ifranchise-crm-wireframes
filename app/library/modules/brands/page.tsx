import { redirect } from "next/navigation";
import { brandPortalHref, brandPortalViewFromSlug } from "@/modules/brands/brand-routes";

export const metadata = { title: "Brand Portal · iFranchise CRM" };

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string; stage?: string; focus?: string }> }) {
  const { view, stage, focus } = await searchParams;
  const portalView = view ? brandPortalViewFromSlug(view) : "Overview";
  redirect(brandPortalHref("emori", portalView ?? "Overview", { stage, focus }));
}
