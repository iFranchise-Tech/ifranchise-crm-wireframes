"use client";
import Link from "next/link";
import { Icon } from "@/modules/auth/components/icon";
import { moduleCards, type ModuleCategory } from "@/modules/screen-library/config/modules";
import { authScreens } from "@/modules/screen-library/config/auth-screens";

export function ModuleCatalog({ category, onCategoryChange }: { category: ModuleCategory; onCategoryChange: (value: ModuleCategory) => void }) {
  const modules = moduleCards.filter(module => category === "All modules" || module.category === category);
  return <section className="module-catalog" aria-label="CRM modules">
    <div className="module-grid">{modules.map(module => <Link className="module-card" data-available={module.available || undefined} href={module.href} key={module.id}>
      <div className="module-card-top"><span className="module-icon"><Icon name={module.icon} /></span><span className="module-section">{module.section}</span></div>
      <h2>{module.name}</h2><p>{module.description}</p>
      <div className="module-card-bottom"><span>{module.id === "roles" ? "Users, roles & access" : module.id === "leads" ? "Enquiries, activity & sources" : module.id === "brands" ? "Overview, deals & meetings" : module.id === "pipeline" ? "Board, stages & opportunity control" : module.id === "meetings" ? "Meetings, follow-ups & activity history" : module.id === "notifications" ? "Inbox, automations & delivery" : module.available ? `${authScreens.length} screens & states` : "PRD scope"}</span><Icon name="arrow" /></div>
    </Link>)}</div>
    {modules.length === 0 ? <div className="catalog-empty"><Icon name="search" /><h3>No modules in this category</h3><button className="text-action" onClick={() => onCategoryChange("All modules")}>Show all modules</button></div> : null}
  </section>;
}
