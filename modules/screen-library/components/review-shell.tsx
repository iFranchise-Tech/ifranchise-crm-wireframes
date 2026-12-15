"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { RiArrowDownSLine, RiSidebarFoldLine, RiSidebarUnfoldLine } from "@remixicon/react";
import { Breadcrumb, BreadcrumbItem } from "@/components/base/breadcrumb/breadcrumb";
import { Avatar } from "@/components/base/avatar/avatar";
import { Dropdown, DropdownItem, DropdownPopover, DropdownTrigger } from "@/components/base/dropdown/dropdown";
import { IconButton } from "@/components/base/buttons/icon-button";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import { BrandMark } from "@/components/layout/brand-mark";
import { Icon, type IconName } from "@/modules/auth/components/icon";
import { activeCrmProfiles, readActiveCrmRole, saveActiveCrmRole, type ActiveCrmProfile } from "@/modules/screen-library/lib/table-columns";

const profileSwitcherRoles = [
  { label: "Super Admin", initials: "SA", profileId: "ceo", title: "Superadmin" },
  { label: "CEO", initials: "C", profileId: "sumanth", title: "CEO" },
  { label: "MIS", initials: "M", profileId: "hr", title: "MIS / Operations" },
  { label: "Reporting Manager", initials: "RM", profileId: "shakshay", title: "Reporting Manager" },
  { label: "BDA / Sales Employee", initials: "AS", profileId: "sales", title: "BDA / Sales Employee" },
  { label: "Marketing", initials: "M", profileId: "swetha", title: "Marketing" },
  { label: "Finance", initials: "F", profileId: "shiwali", title: "Finance" },
  { label: "Brand User", initials: "BU", profileId: "assignment-coordinator", title: "Brand User" },
] as const;
type ProfileSwitcherRole = (typeof profileSwitcherRoles)[number];

function CrmProfileSwitcher({ className = "" }: { className?: string }) {
  const [profile, setProfile] = useState<ProfileSwitcherRole>(profileSwitcherRoles[0]);
  const roleMenuFade = useScrollFade();

  useEffect(() => {
    const syncProfile = () => {
      const active = readActiveCrmRole();
      const selected = profileSwitcherRoles.find(item => item.label === active.label)
        ?? profileSwitcherRoles.find(item => item.profileId === active.id)
        ?? profileSwitcherRoles[0];
      setProfile(selected);
    };
    syncProfile();
    window.addEventListener("crm-profile-change", syncProfile);
    window.addEventListener("storage", syncProfile);
    return () => {
      window.removeEventListener("crm-profile-change", syncProfile);
      window.removeEventListener("storage", syncProfile);
    };
  }, []);

  return <Dropdown>
    <DropdownTrigger className={`review-profile-trigger ${className}`} aria-label={`Switch role, current role ${profile.label}`}>
      <Avatar size="sm" personName={activeCrmProfiles.find(candidate => candidate.id === profile.profileId)?.name ?? profile.label} alt="" />
      <span className="review-profile-copy"><strong>{profile.label}</strong></span>
      <RiArrowDownSLine aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
    </DropdownTrigger>
    <DropdownPopover aria-label="Preview role" placement="bottom end" className="role-switcher-popover w-[260px]" dialogClassName="role-switcher-dialog">
      <div className="relative min-h-0">
        <div className="role-switcher-options" onScroll={roleMenuFade.onScroll}>
          {profileSwitcherRoles.map(item => <DropdownItem key={item.label} className="role-switcher-option" onSelect={() => {
            const backingProfile: ActiveCrmProfile | undefined = activeCrmProfiles.find(candidate => candidate.id === item.profileId);
            if (!backingProfile) return;
            const selection = { ...backingProfile, title: item.title, label: item.label };
            setProfile(item);
            saveActiveCrmRole(selection);
          }}>
            <Avatar size="sm" personName={activeCrmProfiles.find(candidate => candidate.id === item.profileId)?.name ?? item.label} alt="" />
            <span className="min-w-0 truncate text-body-medium text-text-primary">{item.label}</span>
          </DropdownItem>)}
        </div>
        <ScrollFade progress={roleMenuFade.progress} />
      </div>
    </DropdownPopover>
  </Dropdown>;
}

type ReviewShellProps = {
  moduleName: string;
  icon: IconName;
  subtitle: string;
  overviewHref: string;
  title: string;
  navigation: ReactNode;
  toolbarStart?: ReactNode;
  controls?: ReactNode;
  sidebarAccount?: ReactNode;
  sidebarFooter?: ReactNode;
  moduleDropdown?: boolean;
  moduleDropdownLabelClassName?: string;
  headerTitleOnly?: boolean;
  hideSidebarHeading?: boolean;
  hideSidebarSubtitle?: boolean;
  hideToolbarTitle?: boolean;
  hideToolbar?: boolean;
  hideProfileSwitcher?: boolean;
  hideAllModulesLink?: boolean;
  className?: string;
  children: ReactNode;
};

/** One workspace for screens, module information and future CRM experiences. */
export function ReviewShell({ moduleName, icon, subtitle, overviewHref, title, navigation, toolbarStart, controls, sidebarAccount, sidebarFooter, moduleDropdown = false, moduleDropdownLabelClassName = "truncate whitespace-nowrap", headerTitleOnly = false, hideSidebarHeading = false, hideSidebarSubtitle = false, hideToolbarTitle = true, hideToolbar = false, hideProfileSwitcher = false, hideAllModulesLink = false, className, children }: ReviewShellProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(true);

  useEffect(() => {
    setSidebarCollapsed(window.localStorage.getItem("ifranchise-sidebar-collapsed") === "true");
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed(current => {
      const next = !current;
      window.localStorage.setItem("ifranchise-sidebar-collapsed", String(next));
      return next;
    });
  };

  const collapsedLayout = sidebarCollapsed;
  const hasToolbarControls = Boolean(toolbarStart || controls);
  return <div className={className ? `review-shell ${className}` : "review-shell"} data-sidebar-collapsed={collapsedLayout} style={collapsedLayout ? { gridTemplateColumns: "64px minmax(0, 1fr)" } : undefined}>
    <aside className="review-sidebar" aria-label="Module sidebar" data-collapsed={collapsedLayout}>
      <div className="review-sidebar-top">
        <Link className="review-brand" href="/library" aria-label="iFranchise home"><BrandMark /></Link>
        <IconButton className="review-sidebar-toggle" icon={sidebarCollapsed ? RiSidebarUnfoldLine : RiSidebarFoldLine} aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!sidebarCollapsed} onClick={toggleSidebar} />
      </div>
      <div className="review-sidebar-content">
        <>
        {moduleDropdown && <div className="mx-3 mt-3 flex min-h-9 items-stretch gap-0 rounded-xl bg-button-primary p-0 text-text-white">
          <Link className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-start text-caption-1-semibold tracking-tight text-text-white outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" href={overviewHref}><span className="size-5 shrink-0"><Icon name={icon} className="size-full" /></span><span className={moduleDropdownLabelClassName}>{moduleName}</span></Link>
          <button type="button" className="flex w-9 shrink-0 items-center justify-center rounded-lg text-text-white hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" aria-label={navigationOpen ? `Collapse ${moduleName} sections` : `Expand ${moduleName} sections`} aria-expanded={navigationOpen} aria-controls="review-module-navigation" onClick={() => setNavigationOpen(open => !open)}><RiArrowDownSLine className={`size-4 transition-transform ${navigationOpen ? "" : "-rotate-90"}`} /></button>
        </div>}
        {sidebarAccount ?? (!moduleDropdown && !hideSidebarHeading && <div className="review-sidebar-heading"><span className="review-module-icon"><Icon name={icon} /></span><div><strong>{moduleName}</strong>{!hideSidebarSubtitle && <span>{subtitle}</span>}</div></div>)}
        {moduleDropdown ? <div id="review-module-navigation" className="review-module-navigation flex min-h-0 flex-1 flex-col" hidden={!navigationOpen}>{navigation}</div> : navigation}
        {sidebarFooter}
        {!hideProfileSwitcher && <div className="review-sidebar-account"><CrmProfileSwitcher /></div>}
        {!hideAllModulesLink && <Link className="review-all-modules-card" href="/library"><Icon name="grid" /><span>All modules</span><Icon name="arrow" /></Link>}
        </>
      </div>
    </aside>
    <main className={hideToolbar || !hasToolbarControls ? "review-workspace review-workspace-no-toolbar" : "review-workspace"}>
      {!hideToolbar && <header className={hasToolbarControls ? "review-toolbar" : "review-toolbar review-toolbar-nav-only"}>
        <button className="icon-button review-menu-button" aria-label="Browse module navigation" onClick={() => dialog.current?.showModal()}><Icon name="menu" /></button>
        {toolbarStart && <div className="review-toolbar-start">{toolbarStart}</div>}
        {!hideToolbarTitle && (headerTitleOnly ? <div className="review-breadcrumb fin-header-title min-w-0 flex-1"><span><Icon name={icon} /></span><h1 className="review-breadcrumb-title">{moduleName}</h1></div> : <Breadcrumb className="review-breadcrumb min-w-0 flex-1" aria-label="Breadcrumb">
          <BreadcrumbItem href={overviewHref}>{moduleName}</BreadcrumbItem>
          <BreadcrumbItem current><h1 className="review-breadcrumb-title">{title}</h1></BreadcrumbItem>
        </Breadcrumb>)}
        <div className="ml-auto flex min-w-0 max-w-full items-center gap-3 pe-2">{controls}{!hideProfileSwitcher && <CrmProfileSwitcher className="review-toolbar-profile" />}</div>
      </header>}
      {children}
    </main>
    <dialog className="review-nav-dialog" ref={dialog} aria-labelledby="review-navigation-title">
      <div className="dialog-heading"><strong id="review-navigation-title">{moduleName}</strong><button className="icon-button" aria-label="Close module navigation" onClick={() => dialog.current?.close()}><Icon name="close" /></button></div>
      <div className="review-nav-dialog-content" onClick={event => { if ((event.target as HTMLElement).closest("a")) dialog.current?.close(); }}>
        {navigation}
        {!hideAllModulesLink && <Link className="review-all-modules-card" href="/library"><Icon name="grid" /><span>All modules</span><Icon name="arrow" /></Link>}
      </div>
    </dialog>
  </div>;
}
