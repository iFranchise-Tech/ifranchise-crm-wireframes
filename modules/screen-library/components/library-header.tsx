import Link from "next/link";
import { BrandMark } from "@/components/layout/brand-mark";
import { moduleCards, moduleCategories, type ModuleCategory } from "@/modules/screen-library/config/modules";

export function LibraryHeader({ category, onCategoryChange }: { category: ModuleCategory; onCategoryChange: (value: ModuleCategory) => void }) {
  return <header className="library-header">
    <Link href="/library" aria-label="iFranchise screen library"><BrandMark /></Link>
    <nav className="filter-tabs library-category-nav" aria-label="Filter modules">{moduleCategories.map(item => <button key={item} type="button" aria-pressed={category === item} onClick={() => onCategoryChange(item)}>{item}</button>)}</nav>
    <span className="library-module-count">{moduleCards.length} modules</span>
  </header>;
}
