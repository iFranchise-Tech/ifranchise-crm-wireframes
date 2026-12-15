import type { BrandId } from "./types";

export const brandPortalViewSlugs = {
  Overview: "overview",
  Opportunities: "opportunities",
  Meetings: "meetings",
  Deals: "deals",
  Invoices: "payouts",
  Reports: "reports",
  Notifications: "notifications",
  Users: "users",
} as const;

export type BrandPortalView = keyof typeof brandPortalViewSlugs;

const brandSlugs: Record<BrandId, string> = {
  emori: "emori",
  brew: "brew-theory",
  odette: "odette-paris",
  franco: "franco-menswear",
  rasturi: "kasturi-creations",
  original: "original-burger-co",
  biggies: "biggies-burger",
  g: "bigguys-wings-more",
  downing: "10-downing-street",
  freshco: "freshco-goli-soda",
  fusion: "fusion-pizza-big-burger-co",
  avenue: "brand-avenue",
  lassi: "lassi-n-cafe",
};

export function brandPortalHref(brandId: BrandId, view: BrandPortalView, extra?: { stage?: string; focus?: string }) {
  const params = new URLSearchParams();
  if (extra?.stage) params.set("stage", extra.stage);
  if (extra?.focus) params.set("focus", extra.focus);
  const query = params.size ? `?${params}` : "";
  return `/library/modules/brands/${brandSlugs[brandId]}/${brandPortalViewSlugs[view]}${query}`;
}

export function brandIdFromSlug(slug: string): BrandId | undefined {
  return (Object.entries(brandSlugs).find(([, value]) => value === slug)?.[0] as BrandId | undefined);
}

export function brandPortalViewFromSlug(slug: string): BrandPortalView | undefined {
  const normalized = slug.toLowerCase();
  return Object.entries(brandPortalViewSlugs).find(([view, value]) => value === normalized || view.toLowerCase() === normalized)?.[0] as BrandPortalView | undefined;
}
