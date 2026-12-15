import { notFound } from "next/navigation";
import { BrandWorkspace } from "@/modules/brands/components/brand-workspace";
import { brandIdFromSlug, brandPortalViewFromSlug } from "@/modules/brands/brand-routes";

export default async function BrandViewPage({ params, searchParams }: { params: Promise<{ brand: string; view: string }>; searchParams: Promise<{ stage?: string; focus?: string }> }) {
  const [{ brand, view }, query] = await Promise.all([params, searchParams]);
  const brandId = brandIdFromSlug(brand);
  const portalView = brandPortalViewFromSlug(view);
  if (!brandId || !portalView) notFound();
  return <BrandWorkspace brandId={brandId} view={portalView} stage={query.stage} focus={query.focus} />;
}
