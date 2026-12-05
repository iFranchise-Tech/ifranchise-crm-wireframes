"use client";

import { useState } from "react";
import { LibraryHeader } from "@/modules/screen-library/components/library-header";
import { ModuleCatalog } from "@/modules/screen-library/components/module-catalog";
import type { ModuleCategory } from "@/modules/screen-library/config/modules";

export function LibraryExperience() {
  const [category, setCategory] = useState<ModuleCategory>("All modules");

  return <div className="library-page">
    <LibraryHeader category={category} onCategoryChange={setCategory} />
    <main className="library-main"><ModuleCatalog category={category} onCategoryChange={setCategory} /></main>
  </div>;
}
