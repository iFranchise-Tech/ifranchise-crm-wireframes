"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine, RiAlertLine, RiArrowDownSLine, RiArrowRightLine, RiBarChartBoxLine,
  RiCheckDoubleLine, RiCheckLine, RiClockwiseLine, RiDeleteBinLine, RiFileList3Line, RiLockLine,
  RiMailLine, RiMoreLine, RiNotification3Line, RiRefreshLine, RiSettings3Line, RiFilter3Line,
  RiToggleLine, RiToolsLine,
} from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { SearchField } from "@/components/base/search-field/search-field";
import { Select, SelectItem } from "@/components/base/select/select";
import { Textarea } from "@/components/base/textarea/textarea";
import { Dropdown, DropdownDivider, DropdownItem, DropdownPopover, DropdownTrigger } from "@/components/base/dropdown/dropdown";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import { ReviewShell } from "@/modules/screen-library/components/review-shell";
import { downloadXlsx } from "@/modules/shared/xlsx-export";
import { ListFilterButton, ListFilterDrawer } from "@/modules/shared/components/list-filter-drawer";
import { useMeetingProfile } from "@/modules/meetings/store";
import { canViewRecord } from "@/modules/meetings/records";
import { meetingProfiles } from "@/modules/meetings/records";
import type { AutomationRule, EventCategory, Execution, MessageTemplate, ModuleSection, Notice, NotificationPriority } from "../store";
import { updateNotifications, useNotifications } from "../store";
import "./notifications.css";

const sections: ModuleSection[] = ["Overview", "Notifications", "Automation Rules", "Execution Logs", "Templates", "Preferences", "Reports"];
const categories: EventCategory[] = ["Lead assignment", "Pipeline stage", "Follow-up", "Meeting", "Payment", "Invoice", "Marketing", "Recruitment", "HR", "Document", "System", "Security"];
const triggers = ["Lead created", "Lead assigned", "Lead reassigned", "Lead source received", "Lead qualified", "Lead converted", "Lead inactive", "Pipeline stage changed", "Opportunity enters RNR stage", "RNR attempt recorded", "Follow-up created", "Follow-up due", "Follow-up becomes overdue", "Meeting scheduled", "Meeting rescheduled", "Meeting cancelled", "Meeting starts soon", "Minutes of meeting submitted", "Payment submitted", "Payment status changes", "Payment proof submitted", "Payment proof rejected", "Partial payment received", "Payment refunded", "Invoice created", "Invoice approved", "Invoice delivered", "Invoice due", "Invoice overdue", "Marketing lead sync failed", "Conversion event delivery failed", "Campaign performance alert", "Integration disconnected", "Document uploaded", "Document approved", "Job application received", "Candidate status changed", "Interview reminder", "HR milestone due", "Employee access changed", "Suspicious login detected", "System failure", "Weekly schedule"];
const channels = ["In-app"];
const crmModules = ["Lead Management", "Lead Assignment", "Sales Pipeline", "Meetings & Follow-ups", "Marketing", "Finance & Invoices", "Recruitment", "HR", "IT & Security", "Data Management"];
const priorities: NotificationPriority[] = ["Low", "Normal", "High", "Critical"];
const placeholders = ["{{customer_name}}", "{{candidate_name}}", "{{employee_name}}", "{{actor_name}}", "{{brand}}", "{{enquiry_id}}", "{{job_title}}", "{{application_status}}", "{{meeting_type}}", "{{meeting_time}}", "{{meeting_link}}", "{{amount}}", "{{payment_status}}", "{{invoice_number}}", "{{due_date}}", "{{attempt_number}}", "{{module_name}}", "{{event_time}}", "{{record_link}}"];
const panel = "rounded-2xl border border-border-button-default bg-background-primary-default shadow-xs";
const muted = "text-text-secondary";

function displayDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(date);
}
function relativeDate(value: string) {
  const delta = Date.now() - Date.parse(value);
  if (!Number.isFinite(delta)) return "—";
  if (delta < 60_000) return "Just now";
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} min ago`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} hr ago`;
  return displayDate(value);
}
function metricIcon(section: ModuleSection) {
  switch (section) {
    case "Notifications": return RiNotification3Line;
    case "Automation Rules": return RiToggleLine;
    case "Execution Logs": return RiClockwiseLine;
    case "Templates": return RiMailLine;
    case "Preferences": return RiSettings3Line;
    default: return RiBarChartBoxLine;
  }
}

export function NotificationsWorkspace() {
  const { state, ready, loadError } = useNotifications();
  const [profile] = useMeetingProfile();
  const [section, setSection] = useState<ModuleSection>("Overview");
  const [sectionsOpen, setSectionsOpen] = useState(true);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All categories");
  const [ruleStatusFilter, setRuleStatusFilter] = useState("All statuses");
  const [executionStatusFilter, setExecutionStatusFilter] = useState("All statuses");
  const [channelFilter, setChannelFilter] = useState("All channels");
  const [priorityFilter, setPriorityFilter] = useState("All priorities");
  const [moduleFilter, setModuleFilter] = useState("All modules");
  const [dateFilter, setDateFilter] = useState("All time");
  const [readFilter, setReadFilter] = useState("All notifications");
  const [ruleFilter, setRuleFilter] = useState("All rules");
  const [reportCategory, setReportCategory] = useState("All categories");
  const [reportChannel, setReportChannel] = useState("All channels");
  const [selectedNotice, setSelectedNotice] = useState<Notice | null>(null);
  const [selectedRule, setSelectedRule] = useState<AutomationRule | null>(null);
  const [selectedExecution, setSelectedExecution] = useState<Execution | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "rule" | "execution"; id: string; label: string } | null>(null);
  const [ruleModal, setRuleModal] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<MessageTemplate | null>(null);
  const [templateDraft, setTemplateDraft] = useState<MessageTemplate | null>(null);
  const [templatePreview, setTemplatePreview] = useState(false);
  const [templateQuery, setTemplateQuery] = useState("");
  const [templateStatus, setTemplateStatus] = useState("All statuses");
  const [reportPeriod, setReportPeriod] = useState("Last 30 days");
  const pageFade = useScrollFade();
  const rulesFade = useScrollFade();
  const preferenceValues = { ...state.preferences, ...(state.preferencesByProfile?.[profile.id] ?? {}) };
  const reportDays = reportPeriod === "Last 7 days" ? 7 : reportPeriod === "Last 90 days" ? 90 : reportPeriod === "All time" ? Infinity : 30;

  const canManageRules = !profile.readOnly && (profile.admin || ["shakshay", "swetha", "shiwali", "assignment-coordinator"].includes(profile.id));
  const canManageTemplates = !profile.readOnly && (profile.admin || ["shakshay", "swetha", "shiwali"].includes(profile.id));
  const canExport = !!profile.admin;
  const scopedNotices = state.notices.filter(item => {
    if ((item.category === "Security" || item.category === "System") && !profile.admin) return false;
    if ((item.category === "HR" || item.category === "Recruitment") && !profile.admin && profile.id !== "hr") return false;
    const matchingProfile = meetingProfiles.find(person => person.name === item.recipient || person.members.includes(item.recipient));
    if (profile.scope === "organization") return true;
    if (item.recipient === "Account owner") return !!profile.admin;
    if (item.recipient === "HR team") return !!profile.admin || profile.id === "hr";
    if (item.recipient === "Finance team") return !!profile.admin;
    if (item.recipient === "Sales team") return ["Sales Manager", "Sales / BDA", "Lead Coordinator"].includes(profile.title);
    if (matchingProfile) return canViewRecord(profile, { id: item.recordId, name: item.title, owner: matchingProfile.name, email: "", brand: "", category: item.category });
    return item.recipient === profile.name || profile.members.some(member => item.recipient.includes(member));
  });
  const scopedExecutions = state.executions.filter(item => {
    const category = state.rules.find(rule => rule.id === item.ruleId)?.category;
    if (["Security", "System"].includes(category ?? "") && !profile.admin) return false;
    if (["HR", "Recruitment"].includes(category ?? "") && !profile.admin && profile.id !== "hr") return false;
    if (profile.scope === "organization") return true;
    return item.recipient.includes(profile.name) || profile.members.some(member => item.recipient.includes(member));
  });
  const scopedRules = state.rules.filter(rule => !["HR", "Recruitment", "Security"].includes(rule.category) || profile.admin || profile.id === "hr");
  const unread = scopedNotices.filter(item => item.unread).length;
  const failed = scopedExecutions.filter(item => item.status === "Failed").length;
  const delivered = scopedExecutions.filter(item => item.status === "Delivered").length;
  const pending = scopedExecutions.filter(item => ["Queued", "Processing", "Pending", "Retry scheduled"].includes(item.status)).length;
  const reportExecutions = scopedExecutions.filter(item => (reportDays === Infinity || Date.now() - Date.parse(item.at) <= reportDays * 86_400_000) && (reportCategory === "All categories" || state.rules.find(rule => rule.id === item.ruleId)?.category === reportCategory) && (reportChannel === "All channels" || item.channel === reportChannel));
  const reportDelivered = reportExecutions.filter(item => item.status === "Delivered").length;
  const reportFailed = reportExecutions.filter(item => item.status === "Failed").length;
  const reportProcessed = reportDelivered + reportFailed + reportExecutions.filter(item => item.status === "Skipped").length;
  const reportSuccessRate = reportProcessed ? `${Math.round((reportDelivered / reportProcessed) * 100)}%` : "—";
  const measuredDurations = reportExecutions.flatMap(item => item.durationMs ? [item.durationMs] : []);
  const averageExecutionMs = measuredDurations.length ? `${Math.round(measuredDurations.reduce((sum, value) => sum + value, 0) / measuredDurations.length)} ms` : "—";
  const visibleNotices = useMemo(() => scopedNotices.filter(item => (categoryFilter === "All categories" || item.category === categoryFilter) && (priorityFilter === "All priorities" || noticePriority(item) === priorityFilter) && (moduleFilter === "All modules" || noticeModule(item) === moduleFilter) && (readFilter === "All notifications" || (readFilter === "Unread" ? item.unread : !item.unread)) && inDateRange(item.at, dateFilter) && (item.title + item.body + item.recordId + item.recipient).toLowerCase().includes(query.toLowerCase())), [scopedNotices, categoryFilter, priorityFilter, moduleFilter, readFilter, dateFilter, query]);
  const visibleRules = useMemo(() => scopedRules.filter(rule => ((ruleStatusFilter !== "Active" && ruleStatusFilter !== "Inactive") || (ruleStatusFilter === "Active" ? rule.active : !rule.active)) && (categoryFilter === "All categories" || rule.category === categoryFilter) && (rule.name + rule.trigger + rule.action + rule.recipients).toLowerCase().includes(query.toLowerCase())), [scopedRules, ruleStatusFilter, categoryFilter, query]);
  const visibleExecutions = useMemo(() => scopedExecutions.filter(item => (executionStatusFilter === "All statuses" || item.status === executionStatusFilter) && (channelFilter === "All channels" || item.channel === channelFilter) && (moduleFilter === "All modules" || executionModule(item) === moduleFilter) && (ruleFilter === "All rules" || item.ruleId === ruleFilter) && inDateRange(item.at, dateFilter) && (item.event + item.eventId + item.recipient + item.ruleId).toLowerCase().includes(query.toLowerCase())), [scopedExecutions, executionStatusFilter, channelFilter, moduleFilter, ruleFilter, dateFilter, query]);
  const visibleTemplates = useMemo(() => state.templates.filter(item => (templateStatus === "All statuses" || item.status === templateStatus) && `${item.name} ${item.category} ${item.channel} ${item.module ?? ""}`.toLowerCase().includes(templateQuery.toLowerCase())), [state.templates, templateStatus, templateQuery]);

  function markNoticeRead(id: string, unread = false) {
    updateNotifications(current => ({ ...current, notices: current.notices.map(item => item.id === id ? { ...item, unread } : item) }));
    setSelectedNotice(current => current?.id === id ? { ...current, unread } : current);
  }
  function markAllRead() {
    const visibleIds = new Set(visibleNotices.map(item => item.id));
    updateNotifications(current => ({ ...current, notices: current.notices.map(item => visibleIds.has(item.id) ? { ...item, unread: false } : item) }));
    setMessage("All notifications marked as read.");
  }
  function retryExecution(item: Execution) {
    if (item.status !== "Failed" || item.attempts >= 3 || !canManageRules) return;
    updateNotifications(current => ({ ...current, executions: current.executions.map(row => row.id === item.id ? { ...row, status: "Retry scheduled", at: new Date().toISOString(), attempts: row.attempts + 1, error: "Retry queued in local preview; external delivery is not configured", history: [...row.history, `Retry ${row.attempts + 1} scheduled · ${displayDate(new Date().toISOString())}`] } : row) }));
    setSelectedExecution(current => current?.id === item.id ? { ...current, status: "Retry scheduled", attempts: current.attempts + 1 } : current);
    setMessage("Retry queued in the preview. No external request was sent.");
  }
  function exportReport() {
    const rows = [["Execution ID", "Rule", "Event", "Record", "Recipient", "Channel", "Status", "Time", "Attempts"], ...state.executions.map(row => [row.id, state.rules.find(rule => rule.id === row.ruleId)?.name ?? row.ruleId, row.event, row.eventId, row.recipient, row.channel, row.status, displayDate(row.at), row.attempts])];
    downloadXlsx("ifranchise-notification-execution-report.xlsx", "Notification report", rows);
    setMessage("Execution report exported.");
  }
  function saveRule(draft: AutomationRule) {
    if (!canManageRules) return;
    if (!draft.name.trim() || !draft.recipients.trim() || !draft.action.trim()) { setMessage("Add a rule name, action and recipient before saving."); return; }
    if (!editingRule?.id && state.rules.some(item => item.trigger === draft.trigger && item.category === draft.category && (item.module ?? "Lead Management") === (draft.module ?? "Lead Management"))) { setMessage("A rule already exists for this module and trigger. Choose a different trigger to prevent duplicate execution."); return; }
    if (draft.action === "Send approved customer message" && !state.templates.some(template => template.id === draft.templateId && template.status === "Approved")) { setMessage("Choose an approved customer message template before saving this rule."); return; }
    if (draft.active && draft.action === "Send approved customer message") { setMessage("Customer messaging can’t be activated until an external delivery connection is configured."); return; }
    if (draft.active && draft.action === "Update eligible CRM fields" && draft.condition === "Always") { setMessage("Add a condition to prevent this update from triggering itself."); return; }
    updateNotifications(current => ({ ...current, rules: editingRule?.id ? current.rules.map(row => row.id === editingRule.id ? { ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString() } : row) : [{ ...draft, id: `AR-${crypto.randomUUID().slice(0, 7).toUpperCase()}`, name: draft.name.trim(), protected: false, updatedAt: new Date().toISOString() }, ...current.rules] }));
    setRuleModal(false); setEditingRule(null); setMessage("Automation rule saved.");
  }
  function toggleRule(rule: AutomationRule) {
    if (!canManageRules || rule.protected) return;
    updateNotifications(current => ({ ...current, rules: current.rules.map(row => row.id === rule.id ? { ...row, active: !row.active, updatedAt: new Date().toISOString() } : row) }));
  }
  function deleteRule(rule: AutomationRule) {
    if (!canManageRules || rule.protected) return;
    setDeleteTarget({ kind: "rule", id: rule.id, label: rule.name });
  }
  function deleteExecution(execution: Execution) {
    if (!canManageRules) return;
    setDeleteTarget({ kind: "execution", id: execution.id, label: execution.event });
  }
  function confirmDelete() {
    if (!deleteTarget || !canManageRules) return;
    if (deleteTarget.kind === "rule") {
      updateNotifications(current => ({ ...current, rules: current.rules.filter(rule => rule.id !== deleteTarget.id) }));
      setSelectedRule(current => current?.id === deleteTarget.id ? null : current);
    } else {
      updateNotifications(current => ({ ...current, executions: current.executions.filter(item => item.id !== deleteTarget.id) }));
      setSelectedExecution(current => current?.id === deleteTarget.id ? null : current);
    }
    setMessage(`${deleteTarget.kind === "rule" ? "Automation rule" : "Execution record"} deleted.`);
    setDeleteTarget(null);
  }
  function openTemplate(template: MessageTemplate) { setSelectedTemplate(template); setTemplateDraft({ ...template }); setTemplatePreview(false); }
  function createTemplate() {
    if (!canManageTemplates) return;
    openTemplate({ id: `TPL-${crypto.randomUUID().slice(0, 7).toUpperCase()}`, name: "", category: "Lead assignment", channel: "In-app", subject: "", body: "", status: "Draft", version: 0, updatedAt: new Date().toISOString(), protected: false, module: "Lead Management" });
  }
  function saveTemplate() {
    if (!templateDraft || !canManageTemplates) return;
    if (!templateDraft.name.trim() || !templateDraft.body.trim()) { setMessage("Add a template name and message before saving."); return; }
    const invalid = templateVariables(templateDraft).filter(token => !placeholders.includes(token));
    if (invalid.length) { setMessage(`Unsupported template variable: ${invalid.join(", ")}`); return; }
    updateNotifications(current => ({ ...current, templates: current.templates.some(item => item.id === templateDraft.id) ? current.templates.map(item => item.id === templateDraft.id ? { ...templateDraft, history: [...(item.history ?? []), ...(item.version ? [{ version: item.version, subject: item.subject, body: item.body, updatedAt: item.updatedAt }] : [])], version: item.version + 1, status: "Draft", updatedAt: new Date().toISOString() } : item) : [{ ...templateDraft, name: templateDraft.name.trim(), version: 1, status: "Draft", updatedAt: new Date().toISOString() }, ...current.templates] }));
    setSelectedTemplate(null); setTemplateDraft(null); setMessage("New template version saved as a draft. It needs approval before use.");
  }
  function setPreference(name: string, value: boolean) {
    if (["Security alerts", "Financial alerts"].includes(name) && !profile.admin) return;
    updateNotifications(current => ({ ...current, preferencesByProfile: { ...current.preferencesByProfile, [profile.id]: { ...preferenceValues, [name]: value } } }));
  }
  function setQuietHours(patch: Partial<NonNullable<typeof state.quietHours>>) {
    if (!profile.admin) return;
    updateNotifications(current => ({ ...current, quietHours: { enabled: false, start: "21:00", end: "08:00", timezone: "Asia/Kolkata", digest: "Daily", ...current.quietHours, ...patch } }));
  }
  function setOrganizationPreference(name: string, value: boolean) {
    if (!profile.admin || ["Critical security alerts", "Financial verification alerts"].includes(name)) return;
    updateNotifications(current => ({ ...current, organizationPreferences: { ...current.organizationPreferences, [name]: value } }));
  }

  const navigation = <nav className="review-navigation" aria-label="Notifications workspace">
    <div className="flex flex-col gap-2">
      <div className="flex items-stretch gap-0 rounded-xl bg-button-primary p-1 text-text-white">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-start text-caption-2-semibold tracking-tight text-text-white outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" onClick={() => { setSection("Overview"); setMessage(""); }}>
          <RiNotification3Line className="size-4 shrink-0" /><span className="shrink-0 whitespace-nowrap">Notifications &amp; Automation</span>
        </button>
        <button type="button" className="flex w-6 shrink-0 items-center justify-center rounded-lg text-text-white hover:opacity-80 focus-visible:ring-2 focus-visible:ring-border-focus-ring" aria-label={sectionsOpen ? "Collapse notification sections" : "Expand notification sections"} aria-expanded={sectionsOpen} onClick={() => setSectionsOpen(open => !open)}>
          <RiArrowDownSLine className={`size-4 transition-transform ${sectionsOpen ? "" : "-rotate-90"}`} />
        </button>
      </div>
      {sectionsOpen && <div className="ms-3 flex flex-col gap-1 border-s border-separator-border ps-2">
        {sections.map(item => { const Icon = metricIcon(item); return <button key={item} type="button" className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-2 text-start text-body-2-regular text-text-secondary hover:bg-background-secondary-hover hover:text-text-primary ${section === item ? "bg-accent-50 text-accent-800" : ""}`} aria-current={section === item ? "page" : undefined} onClick={() => { setSection(item); setMessage(""); }}><Icon className="size-4 shrink-0" /><span className="min-w-0 flex-1">{item}</span>{item === "Notifications" && unread > 0 ? <span className="rounded-full bg-accent-100 px-2 py-0.5 text-caption-1-semibold text-accent-800">{unread}</span> : null}</button>; })}
      </div>}
    </div>
  </nav>;

  const filterControl = section === "Notifications"
    ? <FilterBar query={query} setQuery={setQuery} category={categoryFilter} setCategory={setCategoryFilter} priority={priorityFilter} setPriority={setPriorityFilter} module={moduleFilter} setModule={setModuleFilter} date={dateFilter} setDate={setDateFilter} read={readFilter} setRead={setReadFilter} />
    : section === "Automation Rules"
      ? <FilterBar query={query} setQuery={setQuery} category={categoryFilter} setCategory={setCategoryFilter} status={ruleStatusFilter} setStatus={setRuleStatusFilter} statusOptions={["Active", "Inactive"]} />
      : section === "Execution Logs"
        ? <FilterBar query={query} setQuery={setQuery} status={executionStatusFilter} setStatus={setExecutionStatusFilter} channel={channelFilter} setChannel={setChannelFilter} module={moduleFilter} setModule={setModuleFilter} date={dateFilter} setDate={setDateFilter} rule={ruleFilter} setRule={setRuleFilter} ruleOptions={scopedRules.map(rule => ({ id: rule.id, name: rule.name }))} />
        : null;

  return <ReviewShell moduleName="Notifications & Automation" icon="bell" subtitle="Events, alerts & delivery" sidebarAccount={<div className="h-2" aria-hidden="true" />} overviewHref="/library/modules/notifications" title={section} navigation={navigation} className="notification-shell">
    <div className="relative min-h-0 overflow-hidden"><main onScroll={pageFade.onScroll} className="flex h-full min-h-0 flex-col overflow-y-auto px-5 py-5 sm:px-8 sm:py-7"><div className="mx-auto flex min-h-full w-full max-w-[1480px] flex-1 flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h1 className="text-title-2-medium text-text-primary">{section === "Overview" ? "Notifications & Automation" : section}</h1><p className={`mt-1 max-w-3xl text-body-2-regular ${muted}`}>{sectionDescription(section)}</p></div><div className="flex shrink-0 flex-wrap items-center gap-2">{filterControl}{section === "Notifications" && <Button variant="secondary" size="small" leadingIcon={RiCheckDoubleLine} disabled={unread === 0} onClick={markAllRead}>Mark all read</Button>}{section === "Automation Rules" && <Button size="small" leadingIcon={RiAddLine} disabled={!canManageRules} onClick={() => { setEditingRule(null); setRuleModal(true); }}>Create rule</Button>}{section === "Templates" && <Button size="small" leadingIcon={RiAddLine} disabled={!canManageTemplates} onClick={createTemplate}>Add template</Button>}{section === "Reports" && <Button variant="secondary" size="small" leadingIcon={RiFileList3Line} disabled={!canExport} onClick={exportReport}>Export .xlsx</Button>}</div></header>
      {!ready && <p className="text-caption-1-regular text-text-tertiary">Loading saved settings…</p>}
      {loadError && <p role="status" className="text-caption-1-regular text-text-secondary">{loadError}</p>}

      {section === "Overview" && <>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"><Metric value={String(unread)} label="Unread notifications" hint={`${scopedNotices.length} in scope`} icon={RiNotification3Line} onClick={() => { setReadFilter("Unread"); setSection("Notifications"); }} /><Metric value={String(scopedRules.filter(rule => rule.active).length)} label="Active rules" hint={`${scopedRules.length} available`} icon={RiToggleLine} onClick={() => { setRuleStatusFilter("Active"); setSection("Automation Rules"); }} /><Metric value={String(delivered)} label="In-app delivered" hint="Alerts created" icon={RiCheckLine} onClick={() => { setExecutionStatusFilter("Delivered"); setSection("Execution Logs"); }} /><Metric value={String(failed)} label="Failed executions" hint="Eligible for review or retry" icon={RiAlertLine} alert={failed > 0} onClick={() => { setExecutionStatusFilter("Failed"); setSection("Execution Logs"); }} /><Metric value={String(pending)} label="Pending / queued" hint="No external delivery claimed" icon={RiClockwiseLine} onClick={() => { setExecutionStatusFilter("Pending"); setSection("Execution Logs"); }} /></div>
        <div className="grid gap-5 xl:grid-cols-2"><section className={`${panel} p-4 sm:p-5`}><div className="flex items-center justify-between gap-3"><h2 className="text-headline-medium text-text-primary">Delivery channel health</h2><Button variant="secondary" size="small" onClick={() => setSection("Preferences")}>Connections</Button></div><div className="mt-3 divide-y divide-separator-border">{[["In-app", true], ["Email", false], ["SMS", false], ["WhatsApp", false], ["Push", false]].map(([name, connected]) => <div key={String(name)} className="flex items-center justify-between gap-3 py-3"><div><p className="text-body-2-medium text-text-primary">{name}</p><p className="text-caption-1-regular text-text-tertiary">{name === "In-app" ? `${delivered} alerts created` : "No provider connection configured"}</p></div><StatusPill status={connected ? "Available" : "Not connected"} /></div>)}</div></section><section className={`${panel} p-4 sm:p-5`}><div className="flex items-center justify-between gap-3"><div><h2 className="text-headline-medium text-text-primary">Protected workflows</h2><p className="mt-1 text-caption-1-regular text-text-secondary">Required operational safeguards</p></div><Button variant="secondary" size="small" onClick={() => { setCategoryFilter("All categories"); setSection("Automation Rules"); }}>View rules</Button></div><div className="mt-3 divide-y divide-separator-border">{scopedRules.filter(rule => rule.protected).slice(0, 5).map(rule => <button key={rule.id} type="button" className="flex w-full items-center justify-between gap-3 py-3 text-start hover:bg-background-secondary-hover" onClick={() => { setQuery(rule.name); setSection("Automation Rules"); }}><span className="min-w-0"><span className="block truncate text-body-2-medium text-text-primary">{rule.name}</span><span className="block text-caption-1-regular text-text-tertiary">{rule.module ?? moduleForCategory(rule.category)} · {rule.trigger}</span></span><StatusPill status="Protected" /></button>)}</div></section></div>
        <div className="grid gap-5 xl:grid-cols-2"><section className={`${panel} min-w-0 p-4 sm:p-5`}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-headline-medium text-text-primary">Recent executions</h2><Button variant="secondary" size="small" onClick={() => setSection("Execution Logs")} trailingIcon={RiArrowRightLine}>Open logs</Button></div><div className="mt-2 divide-y divide-separator-border">{scopedExecutions.slice(0, 4).map(item => <ExecutionRow key={item.id} execution={item} rule={state.rules.find(rule => rule.id === item.ruleId)} onOpen={() => setSelectedExecution(item)} onRetry={() => retryExecution(item)} onDelete={() => deleteExecution(item)} canRetry={canManageRules} canDelete={canManageRules} compact />)}</div></section><section className={`${panel} min-w-0 p-4 sm:p-5`}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-headline-medium text-text-primary">Failures requiring attention</h2><p className="mt-1 text-caption-1-regular text-text-secondary">Retry only after checking the provider status.</p></div><Button variant="secondary" size="small" onClick={() => { setExecutionStatusFilter("Failed"); setSection("Execution Logs"); }}>View failures</Button></div><div className="mt-2 divide-y divide-separator-border">{scopedExecutions.filter(item => item.status === "Failed").slice(0, 3).map(item => <ExecutionRow key={item.id} execution={item} rule={state.rules.find(rule => rule.id === item.ruleId)} onOpen={() => setSelectedExecution(item)} onRetry={() => retryExecution(item)} onDelete={() => deleteExecution(item)} canRetry={canManageRules} canDelete={canManageRules} compact />)}{failed === 0 && <EmptyState title="No failures to review" body="New failures will appear here." />}</div></section></div>
        <section className={`${panel} min-w-0 flex-1 p-4 sm:p-5`}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-headline-medium text-text-primary">Recent notifications</h2><Button variant="secondary" size="small" onClick={() => setSection("Notifications")} trailingIcon={RiArrowRightLine}>View all</Button></div><div className="mt-2 divide-y divide-separator-border">{scopedNotices.slice(0, 5).map(item => <NoticeRow key={item.id} item={item} onOpen={setSelectedNotice} onRead={markNoticeRead} />)}</div></section>
      </>}

      {section === "Notifications" && <section className={`${panel} flex min-h-0 flex-1 flex-col overflow-hidden`}><div className="flex-1 divide-y divide-separator-border">{visibleNotices.map(item => <NoticeRow key={item.id} item={item} onOpen={setSelectedNotice} onRead={markNoticeRead} roomy />)}{visibleNotices.length === 0 && <EmptyState title="No notifications match" body="Change the search or filters to see more activity." />}</div></section>}

      {section === "Automation Rules" && <>
        <section className={`${panel} flex min-h-0 flex-1 flex-col overflow-hidden`}><div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator-border px-4 py-3 sm:px-5"><span className="inline-flex items-center gap-1.5 text-caption-1-regular text-text-tertiary"><RiLockLine className="size-4" /> Protected meeting, RNR, payment, invoice and security workflows</span></div><div className="relative flex min-h-0 flex-1 flex-col"><div onScroll={rulesFade.onScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className="divide-y divide-separator-border">{visibleRules.map(rule => <RuleRow key={rule.id} rule={rule} lastExecution={state.executions.find(item => item.ruleId === rule.id)} canManage={canManageRules} onView={() => setSelectedRule(rule)} onEdit={() => { setEditingRule(rule); setRuleModal(true); }} onToggle={() => toggleRule(rule)} onDuplicate={() => { if (!canManageRules) return; setEditingRule({ ...rule, id: "", name: `${rule.name} copy`, protected: false, active: false }); setRuleModal(true); }} onHistory={() => { setRuleFilter(rule.id); setSection("Execution Logs"); }} onDelete={() => deleteRule(rule)} />)}{visibleRules.length === 0 && <EmptyState title="No rules match" body="Try another status, category or search term." />}</div></div><ScrollFade progress={rulesFade.progress} surfaceClassName="from-background-primary-default" /></div></section>
      </>}

      {section === "Execution Logs" && <>
        <section className={`${panel} flex min-h-0 flex-1 flex-col overflow-hidden`}><div className="flex-1 divide-y divide-separator-border">{visibleExecutions.map(item => <ExecutionRow key={item.id} execution={item} rule={state.rules.find(rule => rule.id === item.ruleId)} onOpen={() => setSelectedExecution(item)} onRetry={() => retryExecution(item)} onDelete={() => deleteExecution(item)} canRetry={canManageRules} canDelete={canManageRules} />)}{visibleExecutions.length === 0 && <EmptyState title="No execution events match" body="Adjust the search or filters to review another status or channel." />}</div></section>
      </>}

      {section === "Templates" && <>
        <section className={`${panel} flex flex-1 flex-col overflow-hidden`}><div className="flex flex-wrap items-center gap-3 border-b border-separator-border p-4"><SearchField aria-label="Search templates" placeholder="Search template, module or event" value={templateQuery} onChange={setTemplateQuery} className="min-w-56 flex-1" /><Select aria-label="Filter templates by status" selectedKey={templateStatus} onSelectionChange={key => setTemplateStatus(String(key))} className="w-full sm:w-48"><SelectItem id="All statuses">All statuses</SelectItem><SelectItem id="Approved">Approved</SelectItem><SelectItem id="Draft">Draft</SelectItem><SelectItem id="Needs review">Needs review</SelectItem></Select></div><div className="grid flex-1 content-start gap-4 p-4 sm:grid-cols-2 sm:p-5">{visibleTemplates.map(template => <article key={template.id} className={`${panel} flex min-w-0 flex-col gap-3 p-4`}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-body-medium text-text-primary">{template.name}</h2><p className={`mt-1 text-caption-1-regular ${muted}`}>{template.module ?? moduleForTemplate(template.category)} · {template.category} · {template.channel}</p></div><StatusPill status={template.status} /></div><p className={`line-clamp-2 text-body-2-regular ${muted}`}>{template.subject || template.body.split("\n")[0]}</p><div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator-border pt-3"><p className="text-caption-1-regular text-text-tertiary">Version {template.version} · Updated {relativeDate(template.updatedAt)}{template.protected ? " · protected" : ""}</p><Button variant="secondary" size="small" onClick={() => openTemplate(template)}>View / edit</Button></div></article>)}{visibleTemplates.length === 0 && <div className="sm:col-span-2"><EmptyState title="No templates match" body="Change the search or status filter." /></div>}</div></section>
      </>}

      {section === "Preferences" && <div className="grid flex-1 gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(340px,.9fr)]"><section className={`${panel} p-4 sm:p-5`}><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-headline-medium text-text-primary">Personal preferences</h2><p className="mt-1 text-caption-1-regular text-text-secondary">Choose optional CRM updates. Critical security and finance alerts stay on.</p></div><span className="text-caption-1-regular text-text-tertiary">{profile.title}</span></div><div className="mt-3 divide-y divide-separator-border">{Object.entries(preferenceValues).map(([name, enabled]) => { const mandatory = ["Security alerts", "Financial alerts"].includes(name); const channel = name.replace(" channel", ""); const disconnected = ["Email", "SMS", "WhatsApp", "Push"].includes(channel); return <div key={name} className="flex items-center justify-between gap-4 py-3"><div><p className="text-body-2-medium text-text-primary">{name.replace(" channel", "")}</p>{mandatory && <p className="mt-0.5 text-caption-1-regular text-text-tertiary">Required by organization policy</p>}{disconnected && <p className="mt-0.5 text-caption-1-regular text-text-tertiary">Unavailable until connected</p>}</div><Checkbox aria-label={name} isSelected={mandatory ? true : enabled} isDisabled={!!profile.readOnly || mandatory || disconnected} onChange={value => setPreference(name, value)} /></div>; })}</div></section><div className="flex flex-col gap-5">{profile.admin && <section className={`${panel} p-4 sm:p-5`}><h2 className="text-headline-medium text-text-primary">Organization policy</h2><div className="mt-3 divide-y divide-separator-border">{["Critical security alerts", "Financial verification alerts"].map(name => <div key={name} className="flex items-center justify-between gap-3 py-3"><div><p className="text-body-2-medium text-text-primary">{name}</p><p className="mt-0.5 text-caption-1-regular text-text-tertiary">Mandatory · cannot be disabled</p></div><StatusPill status="Required" /></div>)}<div className="flex items-center justify-between gap-3 py-3"><div><p className="text-body-2-medium text-text-primary">Allow quiet hours</p><p className="mt-0.5 text-caption-1-regular text-text-tertiary">Mandatory financial and security alerts bypass quiet hours.</p></div><Checkbox aria-label="Allow quiet hours" isSelected={state.organizationPreferences?.["Allow quiet hours"] ?? false} onChange={value => setOrganizationPreference("Allow quiet hours", value)} /></div></div></section>}{(profile.admin || state.organizationPreferences?.["Allow quiet hours"]) && <section className={`${panel} p-4 sm:p-5`}><h2 className="text-headline-medium text-text-primary">Quiet hours & digest</h2><div className="mt-3 grid gap-4 sm:grid-cols-2"><Input label="Start" type="time" value={state.quietHours?.start ?? "21:00"} onChange={value => setQuietHours({ start: value })} isDisabled={!profile.admin} /><Input label="End" type="time" value={state.quietHours?.end ?? "08:00"} onChange={value => setQuietHours({ end: value })} isDisabled={!profile.admin} /><Select label="Digest frequency" selectedKey={state.quietHours?.digest ?? "Daily"} onSelectionChange={key => setQuietHours({ digest: String(key) })} isDisabled={!profile.admin}><SelectItem id="Off">Off</SelectItem><SelectItem id="Daily">Daily</SelectItem><SelectItem id="Weekly">Weekly</SelectItem></Select><div className="flex items-center gap-2 text-caption-1-regular text-text-secondary">Timezone <span className="text-text-primary">{state.quietHours?.timezone ?? "Asia/Kolkata"}</span></div></div></section>}<section className={`${panel} p-4 sm:p-5`}><h2 className="text-headline-medium text-text-primary">Delivery connections</h2><div className="mt-3 flex flex-col gap-3">{[["In-app", true], ["Email", false], ["SMS", false], ["WhatsApp", false], ["Push", false], ["Google Calendar / Meet", false], ["Meta Conversions API", false]].map(([name, ready]) => <div key={String(name)} className="flex items-center justify-between gap-3 border-b border-separator-border pb-3 last:border-0 last:pb-0"><p className="min-w-0 text-body-2-medium text-text-primary">{name}</p><StatusPill status={ready ? "Available" : "Not connected"} /></div>)}</div></section></div></div>}

      {section === "Reports" && <div className="flex min-h-full flex-1 flex-col gap-5">
        <div className="flex flex-wrap items-center gap-3"><Select aria-label="Report period" selectedKey={reportPeriod} onSelectionChange={key => setReportPeriod(String(key))} className="w-full sm:w-44"><SelectItem id="Last 7 days">Last 7 days</SelectItem><SelectItem id="Last 30 days">Last 30 days</SelectItem><SelectItem id="Last 90 days">Last 90 days</SelectItem><SelectItem id="All time">All time</SelectItem></Select><Select aria-label="Report category" selectedKey={reportCategory} onSelectionChange={key => setReportCategory(String(key))} className="w-full sm:w-48"><SelectItem id="All categories">All categories</SelectItem>{categories.map(category => <SelectItem id={category} key={category}>{category}</SelectItem>)}</Select><Select aria-label="Report channel" selectedKey={reportChannel} onSelectionChange={key => setReportChannel(String(key))} className="w-full sm:w-48"><SelectItem id="All channels">All channels</SelectItem>{["In-app", "Email", "SMS", "WhatsApp", "Push", "Google Calendar", "Google Meet", "Meta Conversions API"].map(channel => <SelectItem id={channel} key={channel}>{channel}</SelectItem>)}</Select></div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"><Metric value={String(reportExecutions.length)} label="Execution events" hint="Matching selected period and filters" icon={RiBarChartBoxLine} /><Metric value={String(reportDelivered)} label="In-app delivered" hint="Preview alerts created" icon={RiCheckLine} /><Metric value={String(reportFailed)} label="Failed executions" hint="Failed attempts, not unique events" icon={RiAlertLine} alert={reportFailed > 0} /><Metric value={reportSuccessRate} label="Delivery success rate" hint={`${reportDelivered} delivered / ${reportProcessed} completed`} icon={RiCheckLine} /><Metric value={averageExecutionMs} label="Average execution time" hint={measuredDurations.length ? `${measuredDurations.length} measured attempts` : "No runtime measurements"} icon={RiClockwiseLine} /></div>
        <div className="grid gap-5 xl:grid-cols-2"><section className={`${panel} p-4 sm:p-5`}><div><h2 className="text-headline-medium text-text-primary">Event category distribution</h2><p className="mt-1 text-caption-1-regular text-text-secondary">Count of executions by rule category.</p></div><div className="mt-4 flex flex-col gap-4">{categories.map(category => { const count = reportExecutions.filter(item => state.rules.find(rule => rule.id === item.ruleId)?.category === category).length; if (!count) return null; return <div key={category} className="grid grid-cols-[minmax(110px,.6fr)_minmax(100px,1fr)_32px] items-center gap-3"><span className="text-body-2-regular text-text-secondary">{category}</span><span className="h-2 overflow-hidden rounded-full bg-background-secondary-default"><span className="block h-full rounded-full bg-accent-500" style={{ width: `${Math.max(8, (count / Math.max(1, reportExecutions.length)) * 100)}%` }} /></span><span className="text-end text-caption-1-semibold text-text-primary">{count}</span></div>; })}{reportExecutions.length === 0 && <EmptyState title="No executions in this range" body="Try a longer date range or another filter." />}</div></section>
          <section className={`${panel} p-4 sm:p-5`}><div><h2 className="text-headline-medium text-text-primary">Channel performance</h2><p className="mt-1 text-caption-1-regular text-text-secondary">Delivered count reflects local in-app preview events only.</p></div><div className="mt-4 flex flex-col gap-3">{[...new Set(reportExecutions.map(item => item.channel))].map(channel => { const entries = reportExecutions.filter(item => item.channel === channel); const sent = entries.filter(item => item.status === "Delivered").length; return <div key={channel} className="flex flex-wrap items-center justify-between gap-3 border-b border-separator-border pb-3 last:border-0"><div><p className="text-body-2-medium text-text-primary">{channel}</p><p className={`mt-1 text-caption-1-regular ${muted}`}>{sent} delivered · {entries.filter(item => item.status === "Failed").length} failed · {entries.length} total</p></div><StatusPill status={channel === "In-app" ? "Available" : "Not connected"} /></div>; })}{reportExecutions.length === 0 && <EmptyState title="No channel activity" body="Channel performance appears when matching execution records exist." />}</div></section>
          <section className={`${panel} p-4 sm:p-5`}><h2 className="text-headline-medium text-text-primary">Most active rules</h2><div className="mt-3 divide-y divide-separator-border">{state.rules.map(rule => ({ rule, count: reportExecutions.filter(item => item.ruleId === rule.id).length })).filter(item => item.count).sort((a, b) => b.count - a.count).slice(0, 5).map(({ rule, count }) => <div key={rule.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-body-2-medium text-text-primary">{rule.name}</p><p className="text-caption-1-regular text-text-tertiary">{rule.module ?? moduleForCategory(rule.category)} · {rule.category}</p></div><span className="text-body-medium text-text-primary">{count}</span></div>)}</div></section>
          <section className={`${panel} p-4 sm:p-5`}><h2 className="text-headline-medium text-text-primary">Failure and retry analysis</h2><div className="mt-3 divide-y divide-separator-border">{reportExecutions.filter(item => ["Failed", "Retry scheduled", "Skipped"].includes(item.status)).slice(0, 6).map(item => <button key={item.id} type="button" className="flex w-full items-start justify-between gap-3 py-3 text-start hover:bg-background-secondary-hover" onClick={() => setSelectedExecution(item)}><span className="min-w-0"><span className="block text-body-2-medium text-text-primary">{item.error ?? item.event}</span><span className="mt-1 block text-caption-1-regular text-text-tertiary">{item.id} · {item.eventId} · {item.attempts} attempts</span></span><StatusPill status={item.status} /></button>)}{!reportExecutions.some(item => ["Failed", "Retry scheduled", "Skipped"].includes(item.status)) && <EmptyState title="No failures or retries" body="Nothing needs troubleshooting for this selection." />}</div></section></div>
        <section className={`${panel} flex-1 p-4 sm:p-5`}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-headline-medium text-text-primary">Execution records</h2><Button variant="secondary" size="small" onClick={() => setSection("Execution Logs")}>Open logs</Button></div><div className="mt-3 divide-y divide-separator-border">{reportExecutions.slice(0, 8).map(item => <ExecutionRow key={item.id} execution={item} rule={state.rules.find(rule => rule.id === item.ruleId)} onOpen={() => setSelectedExecution(item)} onRetry={() => retryExecution(item)} onDelete={() => deleteExecution(item)} canRetry={canManageRules} canDelete={canManageRules} />)}</div></section>
      </div>}

      {message && <p role="status" className="rounded-xl border border-separator-border bg-background-secondary-default px-4 py-3 text-body-2-medium text-text-secondary">{message}</p>}
    </div></main><ScrollFade progress={pageFade.progress} surfaceClassName="from-background-full" /></div>

    <RuleEditor isOpen={ruleModal} rule={editingRule} existingRules={state.rules} templates={state.templates} canManage={canManageRules} onClose={() => { setRuleModal(false); setEditingRule(null); }} onSave={saveRule} />
    <RuleDetails rule={selectedRule} lastExecution={selectedRule ? state.executions.find(item => item.ruleId === selectedRule.id) : undefined} onClose={() => setSelectedRule(null)} onHistory={() => { if (selectedRule) setRuleFilter(selectedRule.id); setSelectedRule(null); setSection("Execution Logs"); }} />
    <TemplateEditor isOpen={!!selectedTemplate} template={templateDraft} preview={templatePreview} canManage={canManageTemplates} onClose={() => { setSelectedTemplate(null); setTemplateDraft(null); }} onDraft={setTemplateDraft} onPreview={() => setTemplatePreview(true)} onSave={saveTemplate} />
    <Modal isOpen={!!selectedNotice} onOpenChange={open => { if (!open) setSelectedNotice(null); }} size="md">
      {selectedNotice && <><ModalHeader title={selectedNotice.title} description={`${selectedNotice.category} · ${displayDate(selectedNotice.at)}`} icon={RiNotification3Line} /><ModalBody><div className="flex flex-col gap-4 py-4"><p className="text-body-regular text-text-primary">{selectedNotice.body}</p><InfoLine label="Priority" value={noticePriority(selectedNotice)} /><InfoLine label="Source module" value={noticeModule(selectedNotice)} /><InfoLine label="Recipient" value={selectedNotice.recipient} /><InfoLine label="Related record" value={selectedNotice.recordId} /><InfoLine label="Source event" value={selectedNotice.sourceEventId ?? selectedNotice.id} /><InfoLine label="Delivery" value="In-app" /><InfoLine label="Read status" value={selectedNotice.unread ? "Unread" : "Read"} />{canSeeNoticeRecord(selectedNotice, profile) ? <Link className="inline-flex items-center gap-2 text-body-2-medium text-accent-700 hover:underline" href={selectedNotice.href}>Open related record <RiArrowRightLine className="size-4" /></Link> : <p className="text-caption-1-regular text-text-tertiary">Related record link is hidden outside this profile’s scope.</p>}</div></ModalBody><ModalFooter>{selectedNotice.unread && <Button variant="secondary" onClick={() => markNoticeRead(selectedNotice.id)}>Mark as read</Button>}<Button onClick={() => setSelectedNotice(null)}>Done</Button></ModalFooter></>}
    </Modal>
    <ExecutionDetails execution={selectedExecution} rule={state.rules.find(rule => rule.id === selectedExecution?.ruleId)} canRetry={canManageRules} onClose={() => setSelectedExecution(null)} onRetry={() => selectedExecution && retryExecution(selectedExecution)} />
    <Modal isOpen={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }} size="sm">
      {deleteTarget && <><ModalHeader title={`Delete ${deleteTarget.kind === "rule" ? "automation rule" : "execution record"}?`} description={`“${deleteTarget.label}” will be removed from this preview.`} icon={RiDeleteBinLine} /><ModalBody><p className="py-4 text-body-2-regular text-text-secondary">This action can’t be undone. Protected system workflows can’t be deleted.</p></ModalBody><ModalFooter><Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button><Button variant="danger" leadingIcon={RiDeleteBinLine} disabled={!canManageRules} onClick={confirmDelete}>Delete</Button></ModalFooter></>}
    </Modal>
  </ReviewShell>;
}

function sectionDescription(section: ModuleSection) {
  const descriptions: Record<ModuleSection, string> = { "Overview": "Operational status across CRM alerts, automation and delivery.", "Notifications": "Review, filter and acknowledge alerts in your permitted scope.", "Automation Rules": "Manage event triggers, conditions, actions and delivery timing.", "Execution Logs": "Trace outcomes, attempts and failures for each workflow.", "Templates": "Manage approved messages and version history.", "Preferences": "Set personal alerts and review organization delivery policies.", "Reports": "Measure delivery performance and workflow activity." };
  return descriptions[section];
}

function noticeModule(item: Notice) {
  if (item.module) return item.module;
  if (item.category === "Lead assignment") return "Lead Assignment";
  if (item.category === "Pipeline stage") return "Sales Pipeline";
  if (["Meeting", "Follow-up"].includes(item.category)) return "Meetings & Follow-ups";
  if (["Payment", "Invoice"].includes(item.category)) return "Finance & Invoices";
  if (item.category === "Marketing") return "Marketing";
  if (item.category === "HR" || item.category === "Recruitment") return item.category === "HR" ? "HR" : "Recruitment";
  if (item.category === "Security" || item.category === "System") return "IT & Security";
  return item.category === "Document" ? "Data Management" : "Lead Management";
}
function moduleForCategory(category: EventCategory) {
  if (category === "Lead assignment") return "Lead Assignment";
  if (category === "Pipeline stage") return "Sales Pipeline";
  if (category === "Meeting" || category === "Follow-up") return "Meetings & Follow-ups";
  if (category === "Payment" || category === "Invoice") return "Finance & Invoices";
  if (category === "Marketing") return "Marketing";
  if (category === "HR" || category === "Recruitment") return category;
  if (category === "Security" || category === "System") return "IT & Security";
  return category === "Document" ? "Data Management" : "Lead Management";
}
function moduleForTemplate(category: string) {
  if (category === "RNR follow-up") return "Sales Pipeline";
  if (category === "Recruitment") return "Recruitment";
  return moduleForCategory((categories.includes(category as EventCategory) ? category : "System") as EventCategory);
}
function templateVariables(template: MessageTemplate) {
  return [...new Set(`${template.subject}\n${template.body}`.match(/{{[^}]+}}/g) ?? [])];
}
function previewTemplateText(value: string) {
  const samples: Record<string, string> = { customer_name: "Asha Menon", candidate_name: "Nisha Rao", employee_name: "Himani Bhargava Tapadiya", actor_name: "Shakshay Gupta", brand: "Brew Theory", enquiry_id: "ENQ-2401", job_title: "Marketing manager", application_status: "Interview scheduled", meeting_type: "Franchise discovery", meeting_time: "24 Nov 2026, 3:30 PM IST", meeting_link: "Meeting link appears after connection", amount: "₹2,50,000", payment_status: "Under verification", invoice_number: "INV-2026-104", due_date: "30 Nov 2026", attempt_number: "3", module_name: "Sales Pipeline", event_time: "20 Nov 2026, 10:42 AM IST", record_link: "Open the related CRM record" };
  return value.replace(/{{([^}]+)}}/g, (token, key: string) => samples[key] ?? token);
}
function noticePriority(item: Notice): NotificationPriority {
  if (item.priority) return item.priority;
  if (item.category === "Security" || /security|suspicious|access/i.test(item.title)) return "Critical";
  if (["Payment", "Invoice"].includes(item.category) || /overdue|failed|failure/i.test(item.title)) return "High";
  return "Normal";
}
function executionModule(item: Execution) {
  if (item.module) return item.module;
  if (/meeting|follow-up|RNR/i.test(item.event)) return "Meetings & Follow-ups";
  if (/payment|invoice/i.test(item.event)) return "Finance & Invoices";
  if (/marketing|campaign/i.test(item.event)) return "Marketing";
  if (/security|access|system/i.test(item.event)) return "IT & Security";
  if (/lead assignment/i.test(item.event)) return "Lead Assignment";
  return "Sales Pipeline";
}
function inDateRange(value: string, range: string) {
  const days = range === "Last 7 days" ? 7 : range === "Last 30 days" ? 30 : range === "Last 90 days" ? 90 : Infinity;
  const age = Date.now() - Date.parse(value);
  return Number.isFinite(age) && age >= 0 && (days === Infinity || age <= days * 86_400_000);
}

function canSeeNoticeRecord(item: Notice, profile: ReturnType<typeof useMeetingProfile>[0]) {
  if (profile.scope === "organization") return true;
  const owner = meetingProfiles.find(person => person.name === item.recipient || person.members.includes(item.recipient));
  return !!owner && canViewRecord(profile, { id: item.recordId, name: item.title, owner: owner.name, email: "", brand: "", category: item.category });
}
function Metric({ value, label, icon: Icon, alert = false, onClick }: { value: string; label: string; hint: string; icon: React.ComponentType<{ className?: string }>; alert?: boolean; onClick?: () => void }) {
  const content = <><span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-50 text-foreground-icon-primary"><Icon className="size-5" /></span><span className="min-w-0"><span className={`block text-title-2-medium ${alert ? "text-text-error-primary" : "text-text-primary"}`}>{value}</span><span className="mt-0.5 block truncate text-body-2-medium text-text-primary">{label}</span></span></>;
  return onClick ? <button className={`${panel} flex min-w-0 items-center gap-4 p-4 text-start transition-colors hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring sm:p-5`} onClick={onClick}>{content}</button> : <article className={`${panel} flex min-w-0 items-center gap-4 p-4 sm:p-5`}>{content}</article>;
}
function NoticeRow({ item, onOpen, onRead, roomy = false }: { item: Notice; onOpen: (item: Notice) => void; onRead: (id: string, unread?: boolean) => void; roomy?: boolean }) {
  return <article className={`flex items-start gap-3 ${roomy ? "px-4 py-4 sm:px-5" : "py-3"}`}><span className={`mt-2 size-2.5 shrink-0 rounded-full ${item.unread ? "bg-accent-600" : "bg-background-tertiary-default"}`} aria-label={item.unread ? "Unread" : "Read"} /><button type="button" className="min-w-0 flex-1 text-start" onClick={() => onOpen(item)}><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-body-medium text-text-primary">{item.title}</span><PriorityPill priority={noticePriority(item)} /><span className="rounded-full bg-background-secondary-default px-2 py-0.5 text-caption-1-regular text-text-secondary">{noticeModule(item)}</span><span className={`text-caption-1-regular ${muted}`}>{relativeDate(item.at)}</span></span><span className={`mt-1 block text-body-2-regular ${muted}`}>{item.body}</span><span className="mt-1 block text-caption-1-regular text-text-tertiary">To {item.recipient} · {item.recordId}</span></button><Button variant="ghost" size="small" onClick={() => onRead(item.id, item.unread)}>{item.unread ? "Mark read" : "Mark unread"}</Button></article>;
}
function PriorityPill({ priority }: { priority: NotificationPriority }) { const styles: Record<NotificationPriority, string> = { Low: "bg-background-secondary-default text-text-tertiary", Normal: "bg-background-secondary-default text-text-secondary", High: "bg-notification-information-background text-notification-information-foreground", Critical: "bg-notification-error-background text-notification-error-foreground" }; return <span className={`rounded-full px-2 py-0.5 text-caption-1-semibold ${styles[priority]}`}>{priority}</span>; }
function FilterBar({ query, setQuery, category, setCategory, status, setStatus, statusOptions, channel, setChannel, priority, setPriority, module, setModule, date, setDate, read, setRead, rule, setRule, ruleOptions = [] }: { query: string; setQuery: (value: string) => void; category?: string; setCategory?: (value: string) => void; status?: string; setStatus?: (value: string) => void; statusOptions?: string[]; channel?: string; setChannel?: (value: string) => void; priority?: string; setPriority?: (value: string) => void; module?: string; setModule?: (value: string) => void; date?: string; setDate?: (value: string) => void; read?: string; setRead?: (value: string) => void; rule?: string; setRule?: (value: string) => void; ruleOptions?: { id: string; name: string }[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const activeCount = [Boolean(query.trim()), category && category !== "All categories", priority && priority !== "All priorities", read && read !== "All notifications", module && module !== "All modules", status && status !== "All statuses", channel && channel !== "All channels", date && date !== "All time", rule && rule !== "All rules"].filter(Boolean).length;
  const resetFilters = () => {
    setQuery("");
    setCategory?.("All categories");
    setPriority?.("All priorities");
    setRead?.("All notifications");
    setModule?.("All modules");
    setStatus?.("All statuses");
    setChannel?.("All channels");
    setDate?.("All time");
    setRule?.("All rules");
  };
  return <>
    <ListFilterButton isOpen={isOpen} activeCount={activeCount} onPress={() => setIsOpen(true)} />
    <ListFilterDrawer isOpen={isOpen} onOpenChange={setIsOpen} description="Filter this list using the fields shown in its records." onClear={resetFilters} onApply={() => setIsOpen(false)}>
      <SearchField aria-label="Search events, rules or recipients" placeholder="Search events, rules or recipients" value={query} onChange={setQuery} shape="rounded" className="w-full sm:col-span-2" />
        {category && setCategory && <Select aria-label="Filter by category" selectedKey={category} onSelectionChange={key => setCategory(String(key))} className="w-full"><SelectItem id="All categories">All categories</SelectItem>{categories.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>}
        {priority && setPriority && <Select aria-label="Filter by priority" selectedKey={priority} onSelectionChange={key => setPriority(String(key))} className="w-full"><SelectItem id="All priorities">All priorities</SelectItem>{priorities.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>}
        {read && setRead && <Select aria-label="Filter by read status" selectedKey={read} onSelectionChange={key => setRead(String(key))} className="w-full"><SelectItem id="All notifications">All notifications</SelectItem><SelectItem id="Unread">Unread</SelectItem><SelectItem id="Read">Read</SelectItem></Select>}
        {module && setModule && <Select aria-label="Filter by module" selectedKey={module} onSelectionChange={key => setModule(String(key))} className="w-full"><SelectItem id="All modules">All modules</SelectItem>{crmModules.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>}
        {status && setStatus && <Select aria-label="Filter by status" selectedKey={status} onSelectionChange={key => setStatus(String(key))} className="w-full"><SelectItem id="All statuses">All statuses</SelectItem>{(statusOptions ?? ["Queued", "Processing", "Delivered", "Pending", "Failed", "Retry scheduled", "Skipped"]).map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>}
        {channel && setChannel && <Select aria-label="Filter by channel" selectedKey={channel} onSelectionChange={key => setChannel(String(key))} className="w-full"><SelectItem id="All channels">All channels</SelectItem>{["In-app", "Email", "SMS", "WhatsApp", "Push", "Google Calendar", "Google Meet", "Meta Conversions API"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>}
        {date && setDate && <Select aria-label="Filter by date" selectedKey={date} onSelectionChange={key => setDate(String(key))} className="w-full"><SelectItem id="All time">All time</SelectItem><SelectItem id="Last 7 days">Last 7 days</SelectItem><SelectItem id="Last 30 days">Last 30 days</SelectItem><SelectItem id="Last 90 days">Last 90 days</SelectItem></Select>}
        {rule && setRule && <Select aria-label="Filter by automation rule" selectedKey={rule} onSelectionChange={key => setRule(String(key))} className="w-full"><SelectItem id="All rules">All rules</SelectItem>{ruleOptions.map(item => <SelectItem key={item.id} id={item.id}>{item.name}</SelectItem>)}</Select>}
    </ListFilterDrawer>
  </>;
}
function RuleRow({ rule, lastExecution, canManage, onView, onEdit, onToggle, onDuplicate, onHistory, onDelete }: { rule: AutomationRule; lastExecution?: Execution; canManage: boolean; onView: () => void; onEdit: () => void; onToggle: () => void; onDuplicate: () => void; onHistory: () => void; onDelete: () => void }) {
  return <article className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><button type="button" className="text-start text-body-medium text-text-primary hover:underline" onClick={onView}>{rule.name}</button>{rule.protected && <span className="inline-flex items-center gap-1 rounded-full bg-background-secondary-default px-2 py-0.5 text-caption-1-regular text-text-tertiary"><RiLockLine className="size-3" />Protected</span>}</div><p className={`mt-1 text-caption-1-regular ${muted}`}>{rule.module ?? moduleForCategory(rule.category)} · {rule.trigger}</p><p className="mt-2 line-clamp-1 text-body-2-regular text-text-secondary">{rule.action}</p><p className="mt-1 text-caption-1-regular text-text-tertiary">{rule.channel} · {rule.timing} · Last run {lastExecution ? relativeDate(lastExecution.at) : "not run yet"}</p></div><div className="flex shrink-0 items-center gap-2 self-end sm:self-center"><StatusPill status={rule.protected ? "Protected" : rule.active ? "Active" : "Inactive"} /><Dropdown><DropdownTrigger aria-label={`Actions for ${rule.name}`} className="inline-flex size-9 items-center justify-center rounded-xl text-foreground-icon-secondary hover:bg-background-secondary-hover"><RiMoreLine className="size-5" /></DropdownTrigger><DropdownPopover aria-label={`${rule.name} actions`} placement="bottom end" className="w-[210px]"><DropdownItem onSelect={onView}>View details</DropdownItem>{!rule.protected && canManage && <><DropdownItem onSelect={onEdit}>Edit rule</DropdownItem><DropdownItem onSelect={onDuplicate}>Duplicate</DropdownItem><DropdownItem onSelect={onToggle}>{rule.active ? "Pause rule" : "Resume rule"}</DropdownItem><DropdownDivider /><DropdownItem onSelect={onDelete} className="text-text-error-primary"><RiDeleteBinLine />Delete rule</DropdownItem></>}<DropdownItem onSelect={onHistory}>View history</DropdownItem></DropdownPopover></Dropdown></div></article>;
}
function ExecutionRow({ execution, rule, onOpen, onRetry, onDelete, canRetry, canDelete, compact = false }: { execution: Execution; rule?: AutomationRule; onOpen: () => void; onRetry: () => void; onDelete: () => void; canRetry: boolean; canDelete: boolean; compact?: boolean }) {
  return <article className={`flex flex-wrap items-center gap-x-5 gap-y-3 ${compact ? "py-3" : "px-5 py-4 sm:px-6"}`}><button type="button" className="min-w-48 flex-1 text-start" onClick={onOpen}><span className="block text-body-medium text-text-primary">{execution.event}</span><span className={`mt-1 block text-caption-1-regular ${muted}`}>{execution.id} · {execution.eventId} · {rule?.name ?? execution.ruleId}</span><span className="mt-1 block text-caption-1-regular text-text-tertiary">{executionModule(execution)}{execution.actor ? ` · ${execution.actor}` : ""}</span>{execution.error && <span className="mt-1 block line-clamp-1 text-caption-1-regular text-text-error-primary">{execution.error}</span>}</button><div className="min-w-40"><p className="text-body-2-regular text-text-primary">{execution.recipient}</p><p className={`mt-1 text-caption-1-regular ${muted}`}>{execution.channel} · {execution.attempts} attempt{execution.attempts === 1 ? "" : "s"}{execution.durationMs ? ` · ${execution.durationMs} ms` : ""}</p></div><div className="text-caption-1-regular text-text-secondary">{relativeDate(execution.at)}</div><StatusPill status={execution.status} /><Dropdown><DropdownTrigger aria-label={`Actions for execution ${execution.id}`} className="inline-flex size-9 items-center justify-center rounded-xl text-foreground-icon-secondary hover:bg-background-secondary-hover"><RiMoreLine className="size-5" /></DropdownTrigger><DropdownPopover aria-label={`Execution ${execution.id} actions`} placement="bottom end" className="w-[200px]"><DropdownItem onSelect={onOpen}>View details</DropdownItem>{execution.status === "Failed" && canRetry && execution.attempts < 3 && <DropdownItem onSelect={onRetry}><RiRefreshLine />Retry</DropdownItem>}{canDelete && <><DropdownDivider /><DropdownItem onSelect={onDelete} className="text-text-error-primary"><RiDeleteBinLine />Delete execution</DropdownItem></>}</DropdownPopover></Dropdown></article>;
}
function StatusPill({ status }: { status: string }) {
  const color = ["Delivered", "Active", "Approved", "Available"].includes(status) ? "bg-notification-success-background text-notification-success-foreground" : ["Failed", "Needs review"].includes(status) ? "bg-notification-error-background text-notification-error-foreground" : ["Pending", "Queued", "Processing", "Retry scheduled", "Not connected", "Preview only"].includes(status) ? "bg-notification-information-background text-notification-information-foreground" : "bg-background-secondary-default text-text-secondary";
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-caption-1-semibold ${color}`}>{status === "Delivered" || status === "Active" || status === "Approved" ? <RiCheckLine className="size-3.5" /> : null}{status}</span>;
}
function Banner({ tone, children }: { tone: "info" | "warning"; children: React.ReactNode }) { return <div role="note" className={`rounded-xl border px-4 py-3 text-body-2-regular ${tone === "warning" ? "border-separator-border bg-notification-information-background text-notification-information-foreground" : "border-separator-border bg-background-secondary-default text-text-secondary"}`}>{children}</div>; }
function EmptyState({ title, body }: { title: string; body: string }) { return <div className="px-4 py-8 text-center"><RiNotification3Line className="mx-auto size-8 text-foreground-icon-tertiary" /><h3 className="mt-3 text-body-medium text-text-primary">{title}</h3><p className={`mt-1 text-body-2-regular ${muted}`}>{body}</p></div>; }
function InfoLine({ label, value }: { label: string; value: string }) { return <div className="flex flex-wrap justify-between gap-2 border-b border-separator-border py-3"><span className="text-body-2-regular text-text-secondary">{label}</span><span className="text-body-2-medium text-text-primary">{value}</span></div>; }

function RuleEditor({ isOpen, rule, existingRules, templates, canManage, onClose, onSave }: { isOpen: boolean; rule: AutomationRule | null; existingRules: AutomationRule[]; templates: MessageTemplate[]; canManage: boolean; onClose: () => void; onSave: (rule: AutomationRule) => void }) {
  const blankRule = (): AutomationRule => ({ id: "", name: "", trigger: "Lead assigned", category: "Lead assignment", condition: "Always", action: "Create notification", recipients: "Assigned owner", channel: "In-app", timing: "Immediately", active: false, protected: false, updatedAt: new Date().toISOString(), module: "Lead Management", retryPolicy: "Up to 3 attempts · 5 minute backoff", businessHoursOnly: false });
  const [draft, setDraft] = useState<AutomationRule>(() => rule ?? blankRule());
  const [step, setStep] = useState(0);
  const [confirmActivate, setConfirmActivate] = useState(false);
  const [conditionLogic, setConditionLogic] = useState<"AND" | "OR">("AND");
  const [conditionRows, setConditionRows] = useState<{ field: string; operator: string; value: string }[]>([]);
  const [previewed, setPreviewed] = useState(false);
  const steps = ["Trigger", "Conditions", "Actions", "Recipients", "Timing", "Review"];
  useEffect(() => {
    if (!isOpen) return;
    const value = rule ?? blankRule();
    setDraft(value);
    setConditionLogic(value.condition.startsWith("Any conditions") ? "OR" : "AND");
    setConditionRows(value.condition === "Always" ? [] : [{ field: "Record condition", operator: "matches", value: value.condition.replace(/^(All|Any) conditions:\s*/, "") }]);
    setStep(0);
    setConfirmActivate(false);
    setPreviewed(false);
  }, [isOpen, rule]);
  function update<K extends keyof AutomationRule>(key: K, value: AutomationRule[K]) { setDraft(current => ({ ...current, [key]: value })); }
  function updateConditions(rows: typeof conditionRows, logic = conditionLogic) {
    setConditionRows(rows);
    update("condition", rows.length ? `${logic === "AND" ? "All" : "Any"} conditions: ${rows.map(row => `${row.field} ${row.operator} ${row.value || "…"}`).join(` ${logic} `)}` : "Always");
  }
  const duplicateTrigger = !rule?.id && existingRules.some(item => item.trigger === draft.trigger && item.category === draft.category && (item.module ?? "Lead Management") === (draft.module ?? "Lead Management"));
  const loopRisk = draft.action === "Update eligible CRM fields" && draft.condition === "Always";
  const templateReady = draft.action !== "Send approved customer message" || !!templates.find(item => item.id === draft.templateId && item.status === "Approved");
  const externalActionBlocked = draft.action === "Send approved customer message";
  return <Modal isOpen={isOpen} onOpenChange={open => { if (!open) { onClose(); setStep(0); setConfirmActivate(false); } }} size="xl">
    <ModalHeader title={rule?.id ? "Edit automation rule" : "Create automation rule"} description="Configure and review each step before saving." icon={RiToolsLine} />
    <ModalBody><div className="flex flex-col gap-5 py-4"><ol className="grid grid-cols-6 gap-2" aria-label="Rule setup steps">{steps.map((label, index) => <li key={label}><button type="button" className={`w-full rounded-lg px-1 py-2 text-caption-1-semibold ${step === index ? "bg-accent-100 text-accent-800" : "bg-background-secondary-default text-text-secondary"}`} aria-current={step === index ? "step" : undefined} onClick={() => setStep(index)}><span className="block">{index + 1}</span><span className="hidden sm:block">{label}</span></button></li>)}</ol>
      {step === 0 && <div className="grid gap-4 sm:grid-cols-2"><Input label="Rule name" value={draft.name} onChange={value => update("name", value)} placeholder="e.g. Alert owner when follow-up is overdue" /><Select label="CRM module" selectedKey={draft.module ?? "Lead Management"} onSelectionChange={key => update("module", String(key))} className="w-full">{crmModules.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Event trigger" selectedKey={draft.trigger} onSelectionChange={key => update("trigger", String(key))} className="w-full">{triggers.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Event category" selectedKey={draft.category} onSelectionChange={key => update("category", String(key) as EventCategory)} className="w-full">{categories.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select></div>}
      {step === 1 && <div className="flex flex-col gap-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-headline-medium text-text-primary">Run when conditions match</h3><p className="mt-1 text-caption-1-regular text-text-secondary">Leave empty to run on every matching event.</p></div><Select aria-label="Condition group logic" selectedKey={conditionLogic} onSelectionChange={key => { const logic = String(key) as "AND" | "OR"; setConditionLogic(logic); updateConditions(conditionRows, logic); }} className="w-52"><SelectItem id="AND">All conditions (AND)</SelectItem><SelectItem id="OR">Any condition (OR)</SelectItem></Select></div>{conditionRows.map((row, index) => <div key={index} className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]"><Select aria-label={`Condition ${index + 1} field`} selectedKey={row.field} onSelectionChange={key => updateConditions(conditionRows.map((item, rowIndex) => rowIndex === index ? { ...item, field: String(key) } : item))}><SelectItem id="Record status">Record status</SelectItem><SelectItem id="Pipeline stage">Pipeline stage</SelectItem><SelectItem id="Owner">Owner</SelectItem><SelectItem id="Priority">Priority</SelectItem><SelectItem id="Amount">Amount</SelectItem><SelectItem id="Due date">Due date</SelectItem></Select><Select aria-label={`Condition ${index + 1} operator`} selectedKey={row.operator} onSelectionChange={key => updateConditions(conditionRows.map((item, rowIndex) => rowIndex === index ? { ...item, operator: String(key) } : item))}><SelectItem id="is">is</SelectItem><SelectItem id="is not">is not</SelectItem><SelectItem id="contains">contains</SelectItem><SelectItem id="greater than">greater than</SelectItem><SelectItem id="less than">less than</SelectItem><SelectItem id="is empty">is empty</SelectItem></Select><Input aria-label={`Condition ${index + 1} value`} value={row.value} onChange={value => updateConditions(conditionRows.map((item, rowIndex) => rowIndex === index ? { ...item, value } : item))} placeholder="Value" /><Button variant="secondary" size="small" onClick={() => updateConditions(conditionRows.filter((_, rowIndex) => rowIndex !== index))}>Remove</Button></div>)}<div><Button variant="secondary" size="small" leadingIcon={RiAddLine} onClick={() => updateConditions([...conditionRows, { field: "Record status", operator: "is", value: "" }])}>Add condition</Button></div></div>}
      {step === 2 && <div className="grid gap-4"><Select label="Action" selectedKey={draft.action} onSelectionChange={key => update("action", String(key))} className="w-full"><SelectItem id="Create notification">Create notification</SelectItem><SelectItem id="Notify assigned owner">Notify assigned owner</SelectItem><SelectItem id="Notify reporting manager">Notify reporting manager</SelectItem><SelectItem id="Create follow-up">Create follow-up</SelectItem><SelectItem id="Update eligible CRM fields">Update eligible CRM fields</SelectItem><SelectItem id="Escalate to manager">Escalate to manager</SelectItem><SelectItem id="Send approved customer message">Send approved customer message</SelectItem><SelectItem id="Trigger approved integration action">Trigger approved integration action</SelectItem>{!new Set(["Create notification", "Notify assigned owner", "Notify reporting manager", "Create follow-up", "Update eligible CRM fields", "Escalate to manager", "Send approved customer message", "Trigger approved integration action"]).has(draft.action) && <SelectItem id={draft.action}>{draft.action}</SelectItem>}</Select><Input label="Action details" value={draft.action === "Create notification" ? "Create an in-app alert" : draft.action} onChange={value => update("action", value)} hint="Only actions supported by the current preview are simulated." />{draft.action === "Send approved customer message" && <Select label="Approved template" selectedKey={draft.templateId ?? undefined} onSelectionChange={key => update("templateId", String(key))} className="w-full">{templates.filter(item => item.status === "Approved").map(item => <SelectItem id={item.id} key={item.id}>{item.name} · {item.channel}</SelectItem>)}{templates.every(item => item.status !== "Approved") && <SelectItem id="__no-approved-template" isDisabled>No approved templates available</SelectItem>}</Select>}{!templateReady && <Banner tone="warning">Choose an approved template. Draft and unreviewed messages cannot be attached to an active rule.</Banner>}<p className="text-caption-1-regular text-text-tertiary">Customer contact requires consent and a configured delivery connection.</p></div>}
      {step === 3 && <div className="grid gap-4 sm:grid-cols-2"><Select label="Recipient group" selectedKey={["Assigned owner", "Reporting manager", "Sales team", "Finance team", "HR team", "Selected roles or teams"].includes(draft.recipients) ? draft.recipients : "Selected roles or teams"} onSelectionChange={key => update("recipients", String(key))} className="w-full"><SelectItem id="Assigned owner">Assigned owner</SelectItem><SelectItem id="Reporting manager">Reporting manager</SelectItem><SelectItem id="Sales team">Sales team</SelectItem><SelectItem id="Finance team">Finance team</SelectItem><SelectItem id="HR team">HR team</SelectItem><SelectItem id="Selected roles or teams">Selected roles or teams</SelectItem></Select><Input label="Recipient details" value={draft.recipients} onChange={value => update("recipients", value)} placeholder="Roles or team names" hint="Recipients are limited to users with access to the source record." /><Select label="Delivery channels" selectedKey={draft.channel} onSelectionChange={key => update("channel", String(key))} className="w-full"><SelectItem id="In-app">In-app · available in preview</SelectItem>{draft.channel !== "In-app" && <SelectItem id={draft.channel} isDisabled>{draft.channel} · not connected</SelectItem>}</Select><p className="sm:col-span-2 text-caption-1-regular text-text-tertiary">Email, SMS, WhatsApp, push and external integrations remain unavailable until configured.</p></div>}
      {step === 4 && <div className="grid gap-4 sm:grid-cols-2"><Select label="Schedule / timing" selectedKey={draft.timing} onSelectionChange={key => update("timing", String(key))} className="w-full"><SelectItem id="Immediately">Immediately</SelectItem><SelectItem id="5 minutes after event">5 minutes after event</SelectItem><SelectItem id="30 minutes after event">30 minutes after event</SelectItem><SelectItem id="Before due date">Before due date</SelectItem><SelectItem id="At due date">At due date</SelectItem><SelectItem id="Business hours only">Business hours only</SelectItem>{!new Set(["Immediately", "5 minutes after event", "30 minutes after event", "Before due date", "At due date", "Business hours only"]).has(draft.timing) && <SelectItem id={draft.timing}>{draft.timing}</SelectItem>}</Select><Input label="Retry policy" value={draft.retryPolicy ?? "Up to 3 attempts · 5 minute backoff"} onChange={value => update("retryPolicy", value)} placeholder="Up to 3 attempts · 5 minute backoff" /><Checkbox isSelected={!!draft.businessHoursOnly} onChange={value => update("businessHoursOnly", value)} isDisabled={!canManage}>Restrict delivery to business hours</Checkbox><p className="sm:col-span-2 text-caption-1-regular text-text-tertiary">Scheduled time uses Asia/Kolkata. External delivery is not run from this preview.</p></div>}
      {step === 5 && <div className="flex flex-col gap-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-headline-medium text-text-primary">Review before saving</h3><Button variant="secondary" size="small" onClick={() => setPreviewed(true)}>Test preview</Button></div><InfoLine label="Module and trigger" value={`${draft.module ?? "Lead Management"} · ${draft.trigger} · ${draft.category}`} /><InfoLine label="Conditions" value={draft.condition} /><InfoLine label="Action" value={draft.action} /><InfoLine label="Message template" value={draft.templateId ? templates.find(item => item.id === draft.templateId)?.name ?? "Template unavailable" : "Not applicable"} /><InfoLine label="Recipients" value={draft.recipients} /><InfoLine label="Channel and timing" value={`${draft.channel} · ${draft.timing}`} /><InfoLine label="Retry policy" value={draft.retryPolicy ?? "No retry policy configured"} /><p className="text-caption-1-regular text-text-tertiary"></p>{duplicateTrigger && <Banner tone="warning">A rule already exists for this module and trigger. Choose a different trigger to prevent duplicate execution.</Banner>}{loopRisk && <Banner tone="warning">This update action could retrigger itself. Add a condition that changes after the update before enabling the workflow.</Banner>}{externalActionBlocked && <Banner tone="warning">Customer messaging remains a draft until an external delivery connection is configured. No message can be sent from preview.</Banner>}{previewed && <Banner tone="info">Preview passed: this rule would create an in-app notification for {draft.recipients || "no recipient selected"}. No CRM record was changed and no external message was sent.</Banner>}<Checkbox isSelected={draft.active} onChange={value => update("active", value)} aria-label="Activate this rule after saving" isDisabled={!canManage || loopRisk || externalActionBlocked || !templateReady}>Activate this rule after saving</Checkbox>{confirmActivate && <Banner tone="warning">Confirm trigger, recipient access and duplicate-action safeguards before activating this preview rule.</Banner>}</div>}
    </div></ModalBody>
    <ModalFooter className="flex-row justify-end"><Button variant="secondary" onClick={step === 0 ? onClose : () => setStep(current => Math.max(0, current - 1))}>{step === 0 ? "Cancel" : "Back"}</Button>{step < steps.length - 1 ? <Button onClick={() => setStep(current => Math.min(steps.length - 1, current + 1))}>Continue</Button> : <Button disabled={!canManage || duplicateTrigger || !draft.name.trim() || !draft.action.trim() || !draft.recipients.trim()} onClick={() => { if (draft.active && !confirmActivate) setConfirmActivate(true); else onSave(draft); }}>{draft.active && !confirmActivate ? "Confirm & save" : "Save rule"}</Button>}</ModalFooter>
  </Modal>;
}

function TemplateEditor({ isOpen, template, preview, canManage, onClose, onDraft, onPreview, onSave }: { isOpen: boolean; template: MessageTemplate | null; preview: boolean; canManage: boolean; onClose: () => void; onDraft: (template: MessageTemplate) => void; onPreview: () => void; onSave: () => void }) {
  const sample = previewTemplateText(template?.body ?? "");
  const invalidVariables = template ? templateVariables(template).filter(token => !placeholders.includes(token)) : [];
  const malformedVariables = !!template && ((template.subject.includes("{{") && !/{{[^}]+}}/.test(template.subject)) || (template.body.includes("{{") && !/{{[^}]+}}/.test(template.body)));
  return <Modal isOpen={isOpen} onOpenChange={open => { if (!open) onClose(); }} size="xl"><ModalHeader title={template?.name || "New message template"} description="Create a versioned message and preview it with sample data." icon={RiMailLine} /><ModalBody>{template && <div className="grid gap-4 py-4"><Input label="Template name" value={template.name} onChange={value => onDraft({ ...template, name: value })} isDisabled={!canManage || template.protected} /><div className="grid gap-4 sm:grid-cols-2"><Input label="Module" value={template.module ?? moduleForTemplate(template.category)} onChange={value => onDraft({ ...template, module: value })} isDisabled={!canManage || template.protected} /><Input label="Category / event" value={template.category} onChange={value => onDraft({ ...template, category: value })} isDisabled={!canManage || template.protected} /></div><Input label="Channel" value={template.channel} onChange={value => onDraft({ ...template, channel: value })} isDisabled={!canManage || template.protected} /><Input label="Subject" value={template.subject} onChange={value => onDraft({ ...template, subject: value })} isDisabled={!canManage || template.protected} /><Textarea label="Message" value={template.body} onChange={value => onDraft({ ...template, body: value })} rows={6} resize="vertical" isDisabled={!canManage || template.protected} />{invalidVariables.length > 0 && <Banner tone="warning">Unsupported variables: {invalidVariables.join(", ")}. Insert a supported placeholder before saving.</Banner>}{malformedVariables && <Banner tone="warning">A placeholder is incomplete. Use the format {'{{variable_name}}'}.</Banner>}<div className="rounded-xl border border-separator-border p-4"><p className="text-body-2-medium text-text-primary">Insert supported placeholder</p><div className="mt-2 flex flex-wrap gap-2">{placeholders.map(token => <button type="button" key={token} className="rounded-full bg-background-secondary-default px-2.5 py-1 text-caption-1-regular text-text-secondary hover:bg-background-secondary-hover" disabled={!canManage || template.protected} onClick={() => onDraft({ ...template, body: `${template.body}${token}` })}>{token}</button>)}</div></div>{preview && <div className="rounded-xl border border-border-button-default bg-background-secondary-default p-4"><p className="text-caption-1-semibold uppercase text-text-tertiary">Sample preview · not sent</p><p className="mt-2 text-body-medium text-text-primary">{previewTemplateText(template.subject)}</p><p className="mt-2 whitespace-pre-line text-body-2-regular text-text-secondary">{sample}</p></div>}<div className="flex flex-wrap items-center justify-between gap-3"><p className="text-caption-1-regular text-text-tertiary">Version {template.version || 1} · {template.status}{template.protected ? " · protected system template (read only)" : ""}</p>{template.history?.length ? <span className="text-caption-1-regular text-text-secondary">{template.history.length} previous versions</span> : null}</div>{template.history?.length ? <div className="rounded-xl bg-background-secondary-default p-3"><p className="text-caption-1-semibold text-text-secondary">Version history</p><div className="mt-2 flex flex-wrap gap-2">{template.history.map(version => <span key={version.version} className="rounded-full bg-background-primary-default px-2.5 py-1 text-caption-1-regular text-text-secondary">v{version.version} · {displayDate(version.updatedAt)}</span>)}</div></div> : null}</div>}</ModalBody><ModalFooter><Button variant="secondary" onClick={onClose}>Close</Button><Button variant="secondary" onClick={onPreview}>Preview sample</Button><Button disabled={!canManage || !template || template.protected || !template.name.trim() || !template.body.trim() || invalidVariables.length > 0 || malformedVariables} onClick={onSave}>Save as draft</Button></ModalFooter></Modal>;
}
function RuleDetails({ rule, lastExecution, onClose, onHistory }: { rule: AutomationRule | null; lastExecution?: Execution; onClose: () => void; onHistory: () => void }) {
  return <Modal isOpen={!!rule} onOpenChange={open => { if (!open) onClose(); }} size="md">{rule && <><ModalHeader title={rule.name} description={`${rule.id} · ${rule.module ?? moduleForCategory(rule.category)}`} icon={RiToggleLine} /><ModalBody><div className="flex flex-col gap-3 py-4"><InfoLine label="Trigger" value={`${rule.trigger} · ${rule.category}`} /><InfoLine label="Conditions" value={rule.condition} /><InfoLine label="Action" value={rule.action} /><InfoLine label="Recipients" value={rule.recipients} /><InfoLine label="Delivery channel" value={rule.channel} /><InfoLine label="Timing" value={rule.timing} /><InfoLine label="Status" value={rule.protected ? "Protected system workflow" : rule.active ? "Active" : "Paused"} /><InfoLine label="Last execution" value={lastExecution ? `${relativeDate(lastExecution.at)} · ${lastExecution.status}` : "No execution yet"} />{rule.protected && <Banner tone="info">This system workflow is protected. Its safeguards can’t be changed here.</Banner>}</div></ModalBody><ModalFooter className="flex-row justify-end"><Button variant="secondary" onClick={onClose}>Done</Button><Button onClick={onHistory}>View execution history</Button></ModalFooter></>}</Modal>;
}
function ExecutionDetails({ execution, rule, canRetry, onClose, onRetry }: { execution: Execution | null; rule?: AutomationRule; canRetry: boolean; onClose: () => void; onRetry: () => void }) {
  return <Modal isOpen={!!execution} onOpenChange={open => { if (!open) onClose(); }} size="md">{execution && <><ModalHeader title={`Execution ${execution.id}`} description={`${execution.event} · ${displayDate(execution.at)}`} icon={RiClockwiseLine} /><ModalBody><div className="flex flex-col gap-3 py-4"><InfoLine label="Source module" value={executionModule(execution)} /><InfoLine label="Source record" value={execution.eventId} /><InfoLine label="Automation" value={rule?.name ?? execution.ruleId} /><InfoLine label="Trigger category" value={rule?.category ?? "—"} /><InfoLine label="Actor" value={execution.actor ?? "Preview workflow"} /><InfoLine label="Recipient" value={execution.recipient} /><InfoLine label="Channel" value={execution.channel} /><InfoLine label="Result" value={execution.status} /><InfoLine label="Attempts" value={String(execution.attempts)} /><InfoLine label="Execution time" value={execution.durationMs ? `${execution.durationMs} ms` : "Not measured"} /><InfoLine label="Idempotency key" value={execution.idempotencyKey ?? `${execution.ruleId}:${execution.eventId}`} /><div className="rounded-xl bg-background-secondary-default p-3"><p className="text-caption-1-semibold text-text-secondary">Trigger payload summary</p><p className="mt-1 text-body-2-regular text-text-primary">{execution.payloadSummary ?? `${execution.event} · ${execution.eventId}`}</p></div>{execution.error && <Banner tone="warning">{execution.error}</Banner>}<div><h3 className="text-body-medium text-text-primary">Attempt history</h3><ol className="mt-2 flex flex-col gap-2">{execution.history.map((entry, index) => <li key={`${index}-${entry}`} className="rounded-lg bg-background-secondary-default px-3 py-2 text-body-2-regular text-text-secondary">{entry}</li>)}</ol></div><p className="text-caption-1-regular text-text-tertiary">Preview history only. Retry queues a local preview entry and never repeats a completed delivery.</p></div></ModalBody><ModalFooter>{execution.status === "Failed" && <Button leadingIcon={RiRefreshLine} disabled={!canRetry || execution.attempts >= 3} onClick={onRetry}>Schedule retry</Button>}<Button variant="secondary" onClick={onClose}>Done</Button></ModalFooter></>}</Modal>;
}
