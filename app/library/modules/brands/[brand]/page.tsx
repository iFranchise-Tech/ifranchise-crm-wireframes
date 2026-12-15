import { notFound, redirect } from "next/navigation";
import { brandIdFromSlug, brandPortalHref } from "@/modules/brands/brand-routes";

export default async function BrandPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ stage?: string; focus?: string }> }) {
  const [{ brand }, query] = await Promise.all([params, searchParams]);
  const brandId = brandIdFromSlug(brand);
  if (!brandId) notFound();
  redirect(brandPortalHref(brandId, "Overview", query));
}
