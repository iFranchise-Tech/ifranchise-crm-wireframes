"use client";

import { downloadXlsx } from "@/modules/shared/xlsx-export";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { RiArrowDownSLine, RiArrowRightSLine, RiBarChartBoxLine, RiBriefcaseLine, RiBuildingLine, RiDownloadLine, RiFacebookFill, RiFilter3Line, RiInformationLine, RiMetaFill, RiPhoneLine, RiSearchLine, RiUserHeartLine, RiUserLine, RiUserSearchLine, RiWalkLine, RiWallet3Line, RiWhatsappFill } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Dropdown, DropdownPopover, DropdownTrigger } from "@/components/base/dropdown/dropdown";
import { Input } from "@/components/base/input/input";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { Select, SelectItem } from "@/components/base/select/select";
import { DateRangeCalendar } from "@/components/base/date-picker/date-calendar";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import { parseDate } from "@internationalized/date";
import type { CalendarDate } from "@internationalized/date";
import { initialActivities, initialEnquiries } from "@/modules/leads/data";
import { initialOpportunities, initialStages } from "@/modules/pipeline/data";
import { initialUsers } from "@/modules/users-roles/data";
import { readActiveCrmRole } from "@/modules/screen-library/lib/table-columns";
import { findReportAccessRule, readReportAccessRules, writeReportAccessRules, type ReportAccessRule } from "@/modules/users-roles/report-access";
import { createAudit, createInitialFinanceState, invoiceBalance, paymentTotals, readFinanceState, writeFinanceState } from "../store";
import type { FinancialState } from "../types";
import { DataTable, ModuleFrame, PageHeading, StatusLabel } from "./shared";
import { cx } from "@/utils/cx";

const views = ["Overview", "Lead generation", "Lead assignment", "Sales pipeline", "Sales performance", "Meetings", "Calling", "Marketing & campaigns", "Meta conversions", "Finance", "Brand performance", "Lost opportunities", "Employee productivity"];
const reportNames = [...views];
const calendarYears = Array.from({ length: 16 }, (_, index) => String(2020 + index));
const squareDownIcon: IconDefinition = {
  prefix: "fas",
  iconName: "square-down",
  icon: [512, 512, [], "e001", "M96 0H416A96 96 0 0 1 512 96V416A96 96 0 0 1 416 512H96A96 96 0 0 1 0 416V96A96 96 0 0 1 96 0ZM256 375L375 256C390 241 379 216 358 216H304V128C304 106 286 88 264 88H248C226 88 208 106 208 128V216H154C133 216 122 241 137 256L256 375Z"],
};
const byPrefixAndName = { fas: { "square-down": squareDownIcon } };
function SquareDownLeadingIcon({ className, "aria-hidden": ariaHidden }: { className?: string; "aria-hidden"?: boolean | "true" | "false" }) {
  return <FontAwesomeIcon className={cx("mis-square-down-leading", className)} icon={byPrefixAndName.fas["square-down"]} aria-hidden={ariaHidden} />;
}
const reportingManagerReports = ["Overview", "Lead generation", "Lead assignment", "Sales pipeline", "Sales performance", "Meetings", "Calling", "Employee productivity"];
const reportRoles = ["Super Admin", "CEO", "MIS", "Reporting Manager", "BDA / Sales Employee", "Marketing", "Finance", "Brand User"];
function reportRoleForUser(user: (typeof initialUsers)[number]) {
  if (user.roleId === "ceo") return "Super Admin";
  if (user.roleId === "finance") return "Finance";
  if (user.roleId === "marketing") return "Marketing";
  if (user.roleId === "manager") return "Reporting Manager";
  if (user.roleId === "bda") return "BDA / Sales Employee";
  if (user.roleId === "brand") return "Brand User";
  return "MIS";
}
const reportRoleProfiles: Record<string, { id: string; name: string; title: string }> = {
  "Super Admin": { id: "super-admin", name: "Super Admin", title: "Super Admin" },
  CEO: { id: "ceo-role", name: "CEO", title: "CEO" },
  MIS: { id: "mis", name: "MIS", title: "MIS" },
  "Reporting Manager": { id: "manager", name: "Reporting Manager", title: "Reporting Manager" },
  "BDA / Sales Employee": { id: "bda", name: "BDA / Sales Employee", title: "BDA / Sales Employee" },
  Marketing: { id: "marketing", name: "Marketing", title: "Marketing" },
  Finance: { id: "finance", name: "Finance", title: "Finance" },
  "Brand User": { id: "brand", name: "Brand User", title: "Brand User" },
};
function reportRoleForProfile(profile: { id: string; name: string; title: string }) {
  if (profile.id === "super-admin" || /super.?admin/i.test(`${profile.name} ${profile.title}`)) return "Super Admin";
  if (profile.id === "ceo-role" || profile.title === "CEO") return "CEO";
  const user = initialUsers.find(item => item.id === profile.id || item.name === profile.name);
  if (user) return reportRoleForUser(user);
  if (profile.id === "ceo") return "Super Admin";
  if (/finance/i.test(profile.title)) return "Finance";
  if (/marketing/i.test(profile.title)) return "Marketing";
  if (/manager|coordinator/i.test(profile.title)) return "Reporting Manager";
  if (/sales|business development/i.test(profile.title)) return "BDA / Sales Employee";
  if (/brand/i.test(profile.title)) return "Brand User";
  if (/mis|operation/i.test(profile.title)) return "MIS";
  return "MIS";
}
const reportStages = [...initialStages.map(item => item.name), "New", "Qualified", "Converted", "Pending Verification", "Verified", "Rejected", "Paid", "Partially Paid"];
const reportTimeZone = "Asia/Kolkata";
const dateKey = (year: number, month: number, day: number) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
const datePartsInReportZone = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en", { timeZone: reportTimeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  return { year: Number(parts.find(part => part.type === "year")?.value), month: Number(parts.find(part => part.type === "month")?.value), day: Number(parts.find(part => part.type === "day")?.value) };
};
const reportTodayKey = () => { const { year, month, day } = datePartsInReportZone(new Date()); return dateKey(year, month, day); };
const shiftDateKey = (key: string, amount: number) => {
  const [year, month, day] = key.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + amount));
  return dateKey(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
};
const reportDateKey = (value: string) => {
  const normalized = value.trim();
  const dateOnly = normalized.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})$/);
  if (dateOnly) {
    const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(dateOnly[2].slice(0, 3).toLowerCase()) + 1;
    if (month >= 1 && month <= 12) return dateKey(Number(dateOnly[3]), month, Number(dateOnly[1]));
  }
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  const { year, month, day } = datePartsInReportZone(parsed);
  return dateKey(year, month, day);
};
const isDateInRange = (value: string, range: string, from: string, to: string) => {
  if (range === "All time" || !value) return true;
  const key = reportDateKey(value);
  if (!key) return true;
  const today = reportTodayKey();
  const [year, month, day] = today.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekStart = shiftDateKey(today, -((weekday + 6) % 7));
  if (range === "Today") return key === today;
  if (range === "Yesterday") return key === shiftDateKey(today, -1);
  if (range === "Custom range") return (!from || key >= from) && (!to || key <= to);
  if (range === "This week") return key >= weekStart && key <= today;
  if (range === "Last week") return key >= shiftDateKey(weekStart, -7) && key < weekStart;
  if (range === "This month") return key >= dateKey(year, month, 1) && key <= today;
  if (range === "Last month") return key >= shiftDateKey(dateKey(year, month, 1), -1) && key < dateKey(year, month, 1);
  const quarterStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
  return key >= dateKey(year, quarterStartMonth, 1) && key <= today;
};
type ReportRecord = { id: string; label: string; brand: string; employee: string; source: string; stage: string; status: string; date: string; value: number; notes?: string; target: { kind: "lead" | "opportunity"; id: string } };

function monthRangeLabel() {
  const { year, month } = datePartsInReportZone(new Date());
  const start = new Date(Date.UTC(year, month - 2, 1));
  const end = new Date(Date.UTC(year, month - 1, 0));
  const monthLabel = new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "short" }).format(start);
  return `01–${String(end.getUTCDate()).padStart(2, "0")} ${monthLabel} ${start.getUTCFullYear()}`;
}

function lastMonthRange() {
  const today = reportTodayKey();
  const [year, month] = today.split("-").map(Number);
  const firstOfThisMonth = dateKey(year, month, 1);
  const from = shiftDateKey(firstOfThisMonth, -1);
  const previousMonthLastDay = new Date(Date.UTC(year, month - 1, 0));
  return { from: dateKey(previousMonthLastDay.getUTCFullYear(), previousMonthLastDay.getUTCMonth() + 1, 1), to: from };
}

function dateRangeLabel(from: string, to: string) {
  if (!from || !to) return "Choose a start and end date";
  const formatter = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  return `${formatter.format(parseDate(from).toDate("UTC"))} – ${formatter.format(parseDate(to).toDate("UTC"))}`;
}

function reportDateLabel(value: string, includeTime = false) {
  const key = reportDateKey(value);
  if (key && !value.includes("T")) {
    return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "numeric", year: "numeric" }).format(parseDate(key).toDate("UTC"));
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { timeZone: reportTimeZone, ...(includeTime ? { dateStyle: "medium", timeStyle: "short" } : { day: "numeric", month: "numeric", year: "numeric" }) }).format(date);
}

function formatReportMoney(amount: number) {
  const absoluteAmount = Math.abs(amount);
  const compact = (value: number) => value.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  if (absoluteAmount >= 10_000_000) {
    const value = compact(absoluteAmount / 10_000_000);
    return `${amount < 0 ? "−" : ""}₹${value} ${Number(value) === 1 ? "Crore" : "Crores"}`;
  }
  if (absoluteAmount >= 100_000) {
    const value = compact(absoluteAmount / 100_000);
    return `${amount < 0 ? "−" : ""}₹${value} ${Number(value) === 1 ? "Lakh" : "Lakhs"}`;
  }
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

function SourceLogo({ source }: { source: string }) {
  if (source === "Website") return <img className="source-website-mark" src="/brand/ifranchise-source-symbol.png" alt="" />;
  if (/google/i.test(source)) return <img src="/brand/providers/google-mark.svg" alt="" />;
  if (/facebook/i.test(source)) return <RiFacebookFill className="source-facebook" aria-hidden="true" />;
  if (/instagram/i.test(source)) return <InstagramSourceLogo />;
  if (/meta/i.test(source)) return <RiMetaFill className="source-meta" aria-hidden="true" />;
  if (/whatsapp/i.test(source)) return <RiWhatsappFill className="source-whatsapp" aria-hidden="true" />;
  if (/phone|call/i.test(source)) return <RiPhoneLine aria-hidden="true" />;
  if (/referral/i.test(source)) return <RiUserHeartLine aria-hidden="true" />;
  if (/walk.?in/i.test(source)) return <RiWalkLine aria-hidden="true" />;
  return <RiUserSearchLine aria-hidden="true" />;
}

function InstagramSourceLogo() {
  const gradientId = useId();
  return <svg className="source-instagram-mark" viewBox="0 0 24 24" aria-hidden="true">
    <defs><radialGradient id={gradientId} cx="30%" cy="107%" r="150%"><stop offset="0%" stopColor="#fdf497"/><stop offset="35%" stopColor="#fd5949"/><stop offset="60%" stopColor="#d6249f"/><stop offset="100%" stopColor="#285AEB"/></radialGradient></defs>
    <rect width="24" height="24" rx="6" fill={`url(#${gradientId})`} />
    <rect x="5.2" y="5.2" width="13.6" height="13.6" rx="4" fill="none" stroke="white" strokeWidth="1.7" />
    <circle cx="12" cy="12" r="3.1" fill="none" stroke="white" strokeWidth="1.7" />
    <circle cx="16.7" cy="7.35" r="1" fill="white" />
  </svg>;
}

function DashboardTrend({ enquiries, opportunities }: { enquiries: typeof initialEnquiries; opportunities: typeof initialOpportunities }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, "");
  const points = Array.from({ length: 8 }, (_, index) => {
    const start = Math.floor(index * enquiries.length / 8);
    const end = Math.floor((index + 1) * enquiries.length / 8);
    const leadCount = Math.max(0, end - start);
    const opportunityCount = opportunities.filter(item => enquiries.slice(start, end).some(enquiry => enquiry.id === item.enquiryId)).length;
    return { label: `W${index + 1}`, leads: leadCount, opportunities: opportunityCount };
  });
  const width = 720;
  const height = 210;
  const plotTop = 14;
  const plotBottom = height - 31;
  const plotHeight = plotBottom - plotTop;
  const scaleMax = Math.max(1, ...points.flatMap(point => [point.leads, point.opportunities]));
  const x = (index: number) => 50 + index * ((width - 86) / (points.length - 1));
  const y = (value: number) => plotBottom - value / scaleMax * plotHeight;
  const leadCoordinates = points.map((point, index) => [x(index), y(point.leads)] as const);
  const opportunityCoordinates = points.map((point, index) => [x(index), y(point.opportunities)] as const);
  const smoothPath = (coordinates: readonly (readonly [number, number])[]) => coordinates.reduce((path, point, index) => {
    if (index === 0) return `M ${point[0]} ${point[1]}`;
    const previous = coordinates[index - 1];
    const control = (point[0] - previous[0]) * 0.42;
    return `${path} C ${previous[0] + control} ${previous[1]}, ${point[0] - control} ${point[1]}, ${point[0]} ${point[1]}`;
  }, "");
  const leadLine = smoothPath(leadCoordinates);
  const opportunityLine = smoothPath(opportunityCoordinates);
  const leadArea = `${leadLine} L ${x(points.length - 1)} ${plotBottom} L ${x(0)} ${plotBottom} Z`;
  const activePoint = activeIndex === null ? null : points[activeIndex];
  const tooltipX = activeIndex === null ? 0 : Math.max(46, Math.min(width - 202, x(activeIndex) - 92));
  const activeTotal = activePoint ? activePoint.leads + activePoint.opportunities : 0;
  const tooltipY = activeIndex === null || !activePoint ? 0 : Math.max(4, Math.min(plotBottom - 62, y(Math.max(activePoint.leads, activePoint.opportunities)) - 62));
  return <div className="mis-trend-chart">
    <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Lead and opportunity counts by week. Focus or hover over a point to see its details.">
      <defs>
        <linearGradient id={`${gradientId}-lead-area`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" className="mis-chart-gradient-lead-start" /><stop offset="100%" className="mis-chart-gradient-lead-end" /></linearGradient>
      </defs>
      {[0, 1, 2, 3].map(index => { const lineY = plotTop + index * (plotHeight / 3); return <g key={index}><line x1="42" x2={width - 22} y1={lineY} y2={lineY} className="mis-chart-gridline" /><text x="30" y={lineY + 4} textAnchor="end" className="mis-chart-axis-label">{Math.round(scaleMax * (1 - index / 3))}</text></g>; })}
      <path d={leadArea} fill={`url(#${gradientId}-lead-area)`} className="mis-chart-area" />
      <path d={opportunityLine} className="mis-chart-line mis-chart-line-opportunities" pathLength="1" />
      <path d={leadLine} className="mis-chart-line mis-chart-line-leads" pathLength="1" />
      {points.map((point, index) => {
        const isActive = activeIndex === index;
        const description = `${point.label}: ${point.leads} leads generated and ${point.opportunities} opportunities created.`;
        return <g key={point.label}>
          <g className={`mis-chart-point-group ${isActive ? "is-active" : ""}`} role="img" tabIndex={0} aria-label={description} onPointerEnter={() => setActiveIndex(index)} onPointerLeave={() => setActiveIndex(current => current === index ? null : current)} onFocus={() => setActiveIndex(index)} onBlur={() => setActiveIndex(current => current === index ? null : current)}>
            <circle cx={x(index)} cy={y(point.leads)} r={isActive ? 6 : 4.5} className="mis-chart-point mis-chart-point-leads" />
            <circle cx={x(index)} cy={y(point.opportunities)} r={isActive ? 5 : 3.5} className="mis-chart-point mis-chart-point-opportunities" />
            <circle cx={x(index)} cy={Math.min(y(point.leads), y(point.opportunities))} r="15" className="mis-chart-hit-area" />
          </g>
          <text x={x(index)} y={height - 7} textAnchor="middle" className="mis-chart-axis-label">W{index + 1}</text>
        </g>;
      })}
      {activePoint ? <g className="mis-chart-tooltip" aria-hidden="true" pointerEvents="none" transform={`translate(${tooltipX} ${tooltipY})`}>
        <rect width="184" height="56" rx="8" />
        <text x="10" y="17" className="mis-chart-tooltip-title">{activePoint.label} · {activeTotal} total</text>
        <text x="10" y="34">Leads generated: {activePoint.leads}</text>
        <text x="10" y="48">Opportunities: {activePoint.opportunities}</text>
      </g> : null}
    </svg>
    <div className="mis-trend-legend"><span><i />Leads generated</span><span><i />Opportunities created</span><strong>{enquiries.length} leads · {opportunities.length} opportunities</strong></div>
  </div>;
}

function SourceDonut({ sources, total }: { sources: { name: string; count: number }[]; total: number }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const maxSourceCount = Math.max(1, ...sources.map(source => source.count));
  let offset = 0;
  return <div className="mis-source-visual">
    <svg className="mis-source-donut" viewBox="0 0 112 112" role="img" aria-label={`${total} leads across ${sources.length} lead sources`}>
      <circle className="mis-source-donut-track" cx="56" cy="56" r={radius} />
      {sources.map((source, index) => {
        const length = total ? source.count / total * circumference : 0;
        const segment = <circle key={source.name} className={`mis-source-donut-segment mis-source-donut-segment-${index % 5}`} cx="56" cy="56" r={radius} strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} />;
        offset += length;
        return segment;
      })}
      <text className="mis-source-donut-total" x="56" y="53" textAnchor="middle">{total}</text>
      <text className="mis-source-donut-label" x="56" y="69" textAnchor="middle">total leads</text>
    </svg>
    <div className="mis-source-columns" role="list" aria-label="Lead counts by source">{sources.map((source, index) => <div className="mis-source-column" key={source.name} role="listitem" aria-label={`${source.name}: ${source.count} leads`} style={{ animationDelay: `${index * 75}ms` }}>
      <strong>{source.count}</strong>
      <span className="mis-source-column-track"><i className={`mis-source-column-bar mis-source-column-bar-${index % 5}`} style={{ height: `${Math.max(4, source.count / maxSourceCount * 100)}%`, animationDelay: `${index * 75}ms` }} /></span>
      <span className="mis-source-brand-logo" aria-hidden="true"><SourceLogo source={source.name} /></span>
    </div>)}</div>
  </div>;
}

export function ReportsWorkspace({ view = "Overview" }: { view?: string }) {
  const [finance, setFinance] = useState<FinancialState>(() => createInitialFinanceState());
  const [hydrated, setHydrated] = useState(false);
  const [search, setSearch] = useState("");
  const [range, setRange] = useState("All time");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [calendarRange, setCalendarRange] = useState<{ start: CalendarDate; end: CalendarDate } | null>(null);
  const [calendarFocus, setCalendarFocus] = useState<CalendarDate>(() => parseDate(reportTodayKey()));
  const [brand, setBrand] = useState("All brands");
  const [employee, setEmployee] = useState("All employees");
  const [team, setTeam] = useState("All teams");
  const [stage, setStage] = useState("All stages");
  const [reportPage, setReportPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [overviewVisibility, setOverviewVisibility] = useState<Record<string, boolean>>({});
  const [definitionsOpen, setDefinitionsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportCalendarOpen, setExportCalendarOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv" | "pdf">("xlsx");
  const [exportedColumnIds, setExportedColumnIds] = useState<string[]>([]);
  const [performanceTab, setPerformanceTab] = useState("Employees");
  const [marketingView, setMarketingView] = useState<"Lead sources" | "Leads">("Lead sources");
  const [pairedReportView, setPairedReportView] = useState<"summary" | "records">("summary");
  const [selectedLeadSource, setSelectedLeadSource] = useState<string | null>(null);
  const [role, setRole] = useState("MIS");
  const [reportAccessRules, setReportAccessRules] = useState<ReportAccessRule[]>([]);
  const [accessTargetType, setAccessTargetType] = useState<"Designation" | "Person">("Designation");
  const [accessTargetId, setAccessTargetId] = useState(initialUsers[0]?.designation ?? "");
  const [accessReports, setAccessReports] = useState<string[]>([]);
  const [exportReports, setExportReports] = useState<string[]>([]);
  const accessReportFade = useScrollFade();
  const reportTableFade = useScrollFade();
  useEffect(() => {
    const syncProfile = () => {
      const profile = readActiveCrmRole();
      setRole(reportRoleForProfile(profile));
    };
    setReportAccessRules(readReportAccessRules());
    syncProfile();
    const syncAccess = () => setReportAccessRules(readReportAccessRules());
    window.addEventListener("crm-profile-change", syncProfile);
    window.addEventListener("crm-access-change", syncAccess);
    return () => {
      window.removeEventListener("crm-profile-change", syncProfile);
      window.removeEventListener("crm-access-change", syncAccess);
    };
  }, []);
  const employeeRole = role === "BDA / Sales Employee";
  const accessRoleId: Record<string, string> = { "Super Admin": "ceo", CEO: "ceo", MIS: "mis", "Reporting Manager": "manager", "BDA / Sales Employee": "bda", Marketing: "marketing", Finance: "finance", "Brand User": "brand" };
  const roleUser = initialUsers.find(user => user.roleId === accessRoleId[role]);
  const accessProfile = roleUser ? { id: roleUser.id, name: roleUser.name, title: roleUser.designation } : reportRoleProfiles[role];
  const configuredAccess = role === "Super Admin" ? undefined : findReportAccessRule(reportAccessRules, accessProfile);
  const isAccessManager = role === "CEO" || role === "Super Admin";
  const roleViews = employeeRole ? ["Overview", "Lead generation", "Sales performance", "Meetings", "Employee productivity"] : role === "Reporting Manager" ? reportingManagerReports : views;
  const accessibleReports = configuredAccess
    ? roleViews.filter(report => configuredAccess.reports.includes(report))
    : roleViews;
  const allowedViews = isAccessManager ? [...accessibleReports, "Access management"] : accessibleReports;
  const current = allowedViews.includes(view) ? view : allowedViews[0] ?? "Overview";
  const canExport = role === "Super Admin" || !!configuredAccess?.exportReports.includes(current);
  const overviewOpen = overviewVisibility[current] ?? true;
  const toggleOverview = () => setOverviewVisibility(visibility => ({ ...visibility, [current]: !(visibility[current] ?? true) }));
  useEffect(() => { setReportPage(1); }, [current, search, brand, employee, team, range, stage]);
  useEffect(() => { setPairedReportView("summary"); }, [current]);
  const orderedViews = allowedViews;
  const navigationViews = orderedViews.map(id => ({
    id,
    label: employeeRole ? ({ Overview: "MIS Dashboard", "Lead generation": "Lead Reports", "Sales performance": "Sales Reports", Meetings: "Meetings & Calls", "Employee productivity": "Employee Productivity" }[id] ?? id) : id,
  }));
  const [notice, setNotice] = useState("");
  const [meetings, setMeetings] = useState<{ id: string; title: string; assignedTo: string; status: string; startAt: string; recordId: string; opportunityId?: string; outcome?: string }[]>([]);
  const actor = typeof window === "undefined" ? "MIS preview" : readActiveCrmRole().name;
  useEffect(() => {
    setFinance(readFinanceState());
    try { const stored = JSON.parse(window.localStorage.getItem("ifranchise:meetings-followups:v1") || "null"); if (Array.isArray(stored?.meetings)) setMeetings(stored.meetings); } catch { /* Keep the report empty when there is no meeting record store. */ }
    setHydrated(true);
  }, []);
  useEffect(() => { if (hydrated) writeFinanceState(finance); }, [hydrated, finance]);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 3600); return () => window.clearTimeout(timer); }, [notice]);

  const brands = useMemo(() => Array.from(new Set(initialOpportunities.map(item => item.brand))).sort(), []);
  const employees = useMemo(() => Array.from(new Set(initialOpportunities.map(item => item.owner))).sort(), []);
  const employeeTeamMap = useMemo(() => new Map(initialUsers.map(user => [user.name, user.team || user.department])), []);
  const accessTargets = accessTargetType === "Designation"
    ? Array.from(new Set(initialUsers.map(user => user.designation).filter(Boolean))).sort().map(value => ({ id: value, label: value }))
    : initialUsers.map(user => ({ id: user.id, label: `${user.name} · ${user.id}` }));
  const selectedAccessRule = reportAccessRules.find(rule => rule.targetType === accessTargetType && rule.targetId === accessTargetId);
  useEffect(() => {
    setAccessReports(selectedAccessRule?.reports ?? []);
    setExportReports(selectedAccessRule?.exportReports ?? []);
  }, [accessTargetType, accessTargetId, selectedAccessRule]);
  const saveAccessRule = () => {
    if (!accessTargetId) return;
    const rules = reportAccessRules.filter(rule => rule.targetType !== accessTargetType || rule.targetId !== accessTargetId);
    rules.push({ id: `${accessTargetType}:${accessTargetId}`, targetType: accessTargetType, targetId: accessTargetId, modules: selectedAccessRule?.modules ?? [], reports: accessReports, exportReports: exportReports.filter(name => accessReports.includes(name)) });
    setReportAccessRules(rules);
    writeReportAccessRules(rules);
    setNotice("Access settings saved.");
  };
  const teams = useMemo(() => Array.from(new Set(employees.map(name => employeeTeamMap.get(name)).filter((value): value is string => Boolean(value)))).sort(), [employees, employeeTeamMap]);
  const reportRows = useMemo<ReportRecord[]>(() => {
    if (current === "Lead generation" || (current === "Marketing & campaigns" && marketingView === "Leads")) return initialEnquiries.filter(item => item.category !== "Job").map(item => ({ id: item.id, label: item.name, brand: item.brand, employee: item.owner, source: item.originalSource, stage: item.stage ?? "New", status: item.status, date: item.received, value: Number(item.investment.replace(/[^\d]/g, "")) || 0, notes: item.category, target: { kind: "lead" as const, id: item.id } }));
    if (current === "Meetings") return meetings.map(item => ({ id: item.id, label: item.title, brand: initialOpportunities.find(opp => opp.id === item.opportunityId)?.brand ?? "", employee: item.assignedTo, source: "CRM meeting", stage: "Meeting", status: item.status, date: item.startAt, value: 0, notes: item.outcome ?? "", target: item.opportunityId ? { kind: "opportunity" as const, id: item.opportunityId } : { kind: "lead" as const, id: item.recordId } }));
    if (current === "Finance") return finance.payments.map(payment => { const opp = initialOpportunities.find(item => item.id === payment.opportunityId); return { id: payment.id, label: opp?.name ?? payment.opportunityId, brand: opp?.brand ?? "", employee: payment.submittedBy, source: payment.mode, stage: "Payment", status: payment.status, date: payment.date, value: payment.status === "Verified" ? payment.amount : 0, notes: payment.reference, target: { kind: "opportunity" as const, id: payment.opportunityId } }; });
    if (current === "Invoice performance") return finance.invoices.map(invoice => ({ id: invoice.id, label: invoice.parties[0]?.name ?? invoice.id, brand: invoice.brand, employee: invoice.approvalBy, source: invoice.number, stage: "Invoice", status: invoice.status, date: invoice.invoiceDate, value: invoiceBalance(invoice), notes: invoice.opportunityId, target: { kind: "opportunity" as const, id: invoice.opportunityId } }));
    return initialOpportunities.map(item => ({ id: item.id, label: item.name, brand: item.brand, employee: item.owner, source: item.source, stage: initialStages.find(candidate => candidate.id === item.stageId)?.name ?? item.stageId, status: item.stageId === "lost" ? item.lostReason ?? "Lost" : item.stageId === "won" ? "Won" : "Active", date: item.createdAt, value: item.value, notes: item.nextAction, target: { kind: "opportunity" as const, id: item.id } }));
  }, [current, finance, marketingView, meetings]);
  const filtered = reportRows.filter(item => {
    const searchable = `${item.id} ${item.label} ${item.brand} ${item.employee} ${item.source} ${item.stage} ${item.status} ${item.notes ?? ""}`.toLowerCase();
    const sourceMatches = current !== "Marketing & campaigns" || marketingView !== "Leads" || !selectedLeadSource || item.source === selectedLeadSource;
    return sourceMatches && searchable.includes(search.toLowerCase()) && (brand === "All brands" || item.brand === brand) && (employee === "All employees" || item.employee === employee) && (team === "All teams" || employeeTeamMap.get(item.employee) === team) && (stage === "All stages" || item.stage === stage || item.status === stage) && isDateInRange(item.date, range, from, to);
  });
  const selectedRows = filtered;
  const selectedOpportunityIds = new Set(selectedRows.filter(item => item.target.kind === "opportunity").map(item => item.target.id));
  const selectedOpportunities = initialOpportunities.filter(item => selectedOpportunityIds.has(item.id));
  const selectedPayments = current === "Finance"
    ? finance.payments.filter(payment => selectedRows.some(item => item.id === payment.id))
    : finance.payments.filter(payment => selectedOpportunityIds.has(payment.opportunityId));
  const selectedVerifiedCollections = selectedPayments.filter(item => item.status === "Verified").reduce((sum, item) => sum + item.amount, 0);
  const selectedOutstanding = selectedOpportunities.reduce((sum, item) => sum + Math.max(0, item.value - paymentTotals(finance, item.id).verified), 0);
  const selectedActiveOpportunities = selectedOpportunities.filter(item => !["won", "lost"].includes(item.stageId));
  const selectedWonOpportunities = selectedOpportunities.filter(item => item.stageId === "won");
  const selectedLostOpportunities = selectedOpportunities.filter(item => item.stageId === "lost");
  const marketingMetricLeads: (ReportRecord | (typeof initialEnquiries)[number])[] = current === "Marketing & campaigns" && marketingView === "Leads"
    ? selectedRows
    : initialEnquiries.filter(item => item.category !== "Job" && (brand === "All brands" || item.brand === brand) && (employee === "All employees" || item.owner === employee) && (team === "All teams" || employeeTeamMap.get(item.owner) === team) && isDateInRange(item.received, range, from, to) && `${item.id} ${item.name} ${item.brand} ${item.owner} ${item.originalSource} ${item.status}`.toLowerCase().includes(search.toLowerCase()));
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(selectedRows.length / pageSize));
  const visiblePage = Math.min(reportPage, pageCount);
  const pageStart = (visiblePage - 1) * pageSize;
  const pageRows = selectedRows.slice(pageStart, pageStart + pageSize);
  const reportRecordHref = (item: ReportRecord) => item.target.kind === "lead"
    ? `/library/modules/leads?enquiry=${encodeURIComponent(item.target.id)}`
    : `/library/modules/pipeline?opportunity=${encodeURIComponent(item.target.id)}`;
  const teamRollup = employees.map(name => ({ name, team: employeeTeamMap.get(name) ?? "Team not assigned", leads: initialOpportunities.filter(item => item.owner === name).length, active: initialOpportunities.filter(item => item.owner === name && !["won", "lost"].includes(item.stageId)).length, won: initialOpportunities.filter(item => item.owner === name && item.stageId === "won").length, value: initialOpportunities.filter(item => item.owner === name && item.stageId === "won").reduce((sum, item) => sum + item.value, 0) }));
  const dashboardEnquiries = initialEnquiries.filter(item => item.category !== "Job" && (brand === "All brands" || item.brand === brand) && (employee === "All employees" || item.owner === employee) && (team === "All teams" || employeeTeamMap.get(item.owner) === team) && isDateInRange(item.received, range, from, to));
  const dashboardOpportunities = initialOpportunities.filter(item => (brand === "All brands" || item.brand === brand) && (employee === "All employees" || item.owner === employee) && (team === "All teams" || employeeTeamMap.get(item.owner) === team) && (stage === "All stages" || initialStages.find(candidate => candidate.id === item.stageId)?.name === stage || item.stageId === stage.toLowerCase()) && isDateInRange(item.createdAt, range, from, to));
  const dashboardWon = dashboardOpportunities.filter(item => item.stageId === "won");
  const dashboardActive = dashboardOpportunities.filter(item => !["won", "lost"].includes(item.stageId));
  const dashboardCollections = finance.payments.filter(payment => payment.status === "Verified" && dashboardOpportunities.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0);
  const sampleMeetings = initialActivities.filter(item => item.kind === "meeting" && isDateInRange(item.createdAt, range, from, to) && (employee === "All employees" || item.createdBy === employee) && (team === "All teams" || employeeTeamMap.get(item.createdBy) === team));
  const recordedMeetingCount = Math.max(meetings.length, sampleMeetings.length);
  const completedMeetingCount = Math.min(recordedMeetingCount, Math.max(meetings.filter(item => /complete|conduct/i.test(item.status)).length, sampleMeetings.filter(item => /complete|conduct/i.test(item.status)).length));
  const awaitingMeetingCount = Math.max(0, recordedMeetingCount - completedMeetingCount);
  const completedMeetingRatio = recordedMeetingCount ? completedMeetingCount / recordedMeetingCount : 0;
  const sourceRollup = Array.from(new Set(dashboardEnquiries.map(item => item.originalSource))).map(name => ({ name, count: dashboardEnquiries.filter(item => item.originalSource === name).length })).sort((a, b) => b.count - a.count);
  const bookedDealValue = dashboardWon.reduce((sum, item) => sum + item.value, 0);
  const outstandingBalance = dashboardOpportunities.reduce((sum, item) => sum + Math.max(0, item.value - paymentTotals(finance, item.id).verified), 0);
  const pendingVerification = finance.payments.filter(payment => payment.status !== "Verified" && dashboardOpportunities.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0);
  const financialMetrics = [
    { label: "Booked deal value", value: bookedDealValue },
    { label: "Verified collections", value: dashboardCollections },
    { label: "Outstanding balance", value: outstandingBalance },
    { label: "Pending verification", value: pendingVerification },
  ];
  const financialScale = Math.max(1, ...financialMetrics.map(item => item.value));
  const overviewMetrics = [
    { label: "Leads generated", value: String(dashboardEnquiries.length), note: `${dashboardEnquiries.filter(item => item.owner).length} assigned · ${dashboardEnquiries.filter(item => !item.owner).length} unassigned`, icon: RiUserLine },
    { label: "Active opportunities", value: String(dashboardActive.length), note: `${dashboardOpportunities.filter(item => item.stageId === "new").length} new · ${dashboardOpportunities.filter(item => item.stageId === "hot").length} hot opportunities`, icon: RiBriefcaseLine },
    { label: "Total booked deal value", value: formatReportMoney(dashboardWon.reduce((sum, item) => sum + item.value, 0)), note: `${dashboardWon.length} won · ${dashboardWon.filter(item => (item.verifiedAmount ?? 0) > 0).length} with verified collection`, icon: RiBuildingLine },
    { label: "Verified collections", value: formatReportMoney(dashboardCollections), note: `${formatReportMoney(dashboardOpportunities.reduce((sum, item) => sum + Math.max(0, item.value - paymentTotals(finance, item.id).verified), 0))} outstanding across opportunities`, icon: RiWallet3Line },
  ];
  const metricIcons = [RiUserSearchLine, RiUserLine, RiBriefcaseLine, RiBarChartBoxLine];
  const marketingSourceFor = (item: ReportRecord | (typeof initialEnquiries)[number]) => "source" in item ? item.source : item.originalSource;
  const metricItems = current === "Lead generation" ? [
    { label: "Enquiries", value: String(selectedRows.length), note: "Lead records in current filter" },
    { label: "Unique contacts", value: String(new Set(selectedRows.map(item => item.id)).size), note: "Unique enquiry references" },
    { label: "Converted to opportunity", value: String(initialOpportunities.filter(item => selectedRows.some(row => row.target.kind === "lead" && row.id === item.enquiryId)).length), note: "Linked opportunity records in this filter" },
    { label: "Duplicate attempts", value: "Not tracked", note: "No duplicate-submission event feed" },
  ] : current === "Lead assignment" ? [
    { label: "Current assigned leads", value: String(selectedRows.length), note: "Current opportunity owner" },
    { label: "Unassigned", value: "Not available", note: "Unassigned-lead history is not connected" },
    { label: "Reassigned", value: "Not tracked", note: "Assignment event history is not connected" },
    { label: "Assignment delays", value: "Not tracked", note: "Received and accepted timestamps are not connected" },
  ] : current === "Sales pipeline" ? [
    { label: "Active opportunities", value: String(selectedActiveOpportunities.length) },
    { label: "Won", value: String(selectedWonOpportunities.length) },
    { label: "Lost", value: String(selectedLostOpportunities.length) },
    { label: "Pipeline value", value: formatReportMoney(selectedActiveOpportunities.reduce((sum, item) => sum + item.value, 0)) },
  ] : current === "Sales performance" ? [
    { label: "Employees with opportunity records", value: String(new Set(selectedRows.map(item => item.employee).filter(Boolean)).size) },
    { label: "Total assigned opportunities", value: String(selectedRows.length) },
    { label: "Won deal value", value: formatReportMoney(selectedWonOpportunities.reduce((sum, item) => sum + item.value, 0)) },
    { label: "Verified collections", value: formatReportMoney(selectedVerifiedCollections) },
  ] : current === "Meetings" ? [
    { label: "Meetings in report", value: String(selectedRows.length), note: selectedRows.length ? "Stored preview meeting records" : "No matching meeting records" },
    { label: "Completed", value: String(selectedRows.filter(item => /complete|conduct/i.test(item.status)).length) },
    { label: "Awaiting outcome", value: String(selectedRows.filter(item => /await|pending/i.test(item.status)).length) },
    { label: "Call reports", value: "Not applicable" },
  ] : current === "Calling" ? [
    { label: "Call records", value: "Not connected", note: "No call-provider event feed is configured" },
    { label: "Talk time", value: "Not available" },
    { label: "Call recordings", value: "Restricted", note: "No recording store is connected" },
    { label: "MIS access", value: "Summary only", note: "No private recordings exposed" },
  ] : current === "Marketing & campaigns" ? [
    { label: "Lead sources", value: String(new Set(marketingMetricLeads.map(marketingSourceFor).filter(Boolean)).size) },
    { label: "Attributed enquiries", value: String(marketingMetricLeads.filter(item => marketingSourceFor(item)).length) },
    { label: "Campaign attribution", value: "Partial", note: "Original source available; campaign spend is not connected" },
    { label: "Cost per lead", value: "Not available", note: "Ad spend is not configured" },
  ] : current === "Meta conversions" ? [
    { label: "CRM events", value: "Not connected" },
    { label: "Delivered", value: "—" },
    { label: "Failed / delayed", value: "—" },
    { label: "Meta API", value: "Not configured", note: "No successful platform delivery is claimed" },
  ] : current === "Finance" ? [
    { label: "Deal value", value: formatReportMoney(selectedOpportunities.reduce((sum, item) => sum + item.value, 0)) },
    { label: "Submitted", value: formatReportMoney(selectedPayments.reduce((sum, item) => sum + item.amount, 0)) },
    { label: "Verified collections", value: formatReportMoney(selectedVerifiedCollections), note: "Verified records only" },
    { label: "Outstanding", value: formatReportMoney(selectedOutstanding) },
  ] : current === "Brand performance" ? [
    { label: "Brands", value: String(new Set(selectedOpportunities.map(item => item.brand)).size) },
    { label: "Active opportunities", value: String(selectedActiveOpportunities.length) },
    { label: "Won opportunities", value: String(selectedWonOpportunities.length) },
    { label: "Verified collections", value: formatReportMoney(selectedVerifiedCollections) },
  ] : current === "Lost opportunities" ? [
    { label: "Lost opportunities", value: String(selectedLostOpportunities.length) },
    { label: "Lost with a reason", value: String(selectedLostOpportunities.filter(item => item.lostReason).length) },
    { label: "Reason values", value: String(new Set(selectedLostOpportunities.map(item => item.lostReason).filter(Boolean)).size) },
    { label: "Reopened", value: "History not available", note: "Reopen event history is not connected" },
  ] : current === "Employee productivity" ? [
    { label: "Employees", value: String(new Set(selectedRows.map(item => item.employee).filter(Boolean)).size) },
    { label: "Opportunity records", value: String(selectedRows.length) },
    { label: "Recorded activity", value: "Limited", note: "Pipeline next actions only" },
    { label: "Login / call telemetry", value: "Not connected", note: "No inferred productivity score is shown" },
  ] : [
    { label: "Leads generated", value: String(dashboardEnquiries.length) },
    { label: "Active opportunities", value: String(selectedActiveOpportunities.length) },
    { label: "Won opportunities", value: String(selectedWonOpportunities.length) },
    { label: "Verified payments", value: formatReportMoney(selectedVerifiedCollections) },
  ];

  function downloadBlob(filename: string, content: BlobPart, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function makePdf(lines: string[]) {
    const wrapped = lines.flatMap(line => {
      const words = line.replace(/[^\x20-\x7E]/g, "?").split(/\s+/);
      const output: string[] = [];
      let currentLine = "";
      for (const word of words) {
        if (currentLine && `${currentLine} ${word}`.length > 92) { output.push(currentLine); currentLine = word; }
        else currentLine = currentLine ? `${currentLine} ${word}` : word;
      }
      if (currentLine) output.push(currentLine);
      return output;
    });
    const pages = Array.from({ length: Math.max(1, Math.ceil(wrapped.length / 48)) }, (_, index) => wrapped.slice(index * 48, index * 48 + 48));
    const objects: string[] = ["", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
    const pageRefs: number[] = [];
    pages.forEach((page, index) => {
      const pageObject = 4 + index * 2;
      const streamObject = pageObject + 1;
      pageRefs.push(pageObject);
      const stream = ["BT", "/F1 9 Tf", "42 800 Td", "13 TL", ...page.map((line, lineIndex) => `${lineIndex ? "T* " : ""}(${line.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)")}) Tj`), "ET"].join("\n");
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamObject} 0 R >>`);
      objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    });
    objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
    objects[1] = `<< /Type /Pages /Kids [${pageRefs.map(ref => `${ref} 0 R`).join(" ")}] /Count ${pageRefs.length} >>`;
    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.slice(1).forEach(offset => { pdf += `${String(offset).padStart(10, "0")} 00000 n \n`; });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return pdf;
  }

  function downloadReport() {
    if (!canExport || !selectedExportColumns.length) return;
    const headers = selectedExportColumns.map(column => column.label);
    const rows = exportRows.map(row => selectedExportColumns.map(column => row[column.id] ?? ""));
    const base = `ifranchise-${current.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    if (exportFormat === "xlsx") downloadXlsx(`${base}.xlsx`, "Report", [headers, ...rows]);
    else if (exportFormat === "csv") {
      const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
      downloadBlob(`${base}.csv`, [headers, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
    } else {
      const pdfLines = [current === "Overview" ? `Performance overview · ${performanceTab}` : current, `Date range: ${range === "Custom range" ? dateRangeLabel(from, to) : range === "Last month" ? monthRangeLabel() : range}`, "", headers.join("  |  "), ...rows.map(row => row.join("  |  "))];
      downloadBlob(`${base}.pdf`, makePdf(pdfLines), "application/pdf");
    }
    const entry = createAudit("REPORT-EXPORT", "", `Filtered report ${exportFormat.toUpperCase()} exported`, "—", "Complete", actor, `${current} · ${exportRows.length} rows · ${selectedExportColumns.map(column => column.label).join(", ")} · ${range}`);
    const next = { ...finance, audit: [entry, ...finance.audit] }; setFinance(next); writeFinanceState(next); setNotice(`Filtered ${exportFormat.toUpperCase()} report downloaded. Export action recorded in the preview audit.`); setExportOpen(false);
  }

  const headings = current === "Finance" ? ["Customer / opportunity", "Brand", "Submitted by", "Mode", "Status", "Date", "Verified amount", "Reference"] : current === "Meetings" ? ["Title", "Brand", "Employee", "Category", "Status", "Scheduled", "Outcome"] : ["Customer / opportunity", "Brand", "Employee", "Source", "Stage", "Status", "Date", "Value"];
  const activeFilterCount = [Boolean(search.trim()), brand !== "All brands", employee !== "All employees", team !== "All teams", range !== "All time", stage !== "All stages"].filter(Boolean).length;
  const dashboardExportFields = performanceTab === "Employees" ? ["Employee", "Team", "Leads", "Active", "Won", "Conversion", "Collections"] : performanceTab === "Teams" ? ["Team", "Employees", "Leads", "Active", "Won", "Collections"] : performanceTab === "Brands" ? ["Brand", "Leads", "Active", "Won", "Booked value", "Collections"] : ["Source", "Leads", "Opportunities", "Won", "Collections"];
  const dashboardExportRows = performanceTab === "Employees" ? employees.filter(name => team === "All teams" || employeeTeamMap.get(name) === team).map(name => {
    const rows = dashboardOpportunities.filter(item => item.owner === name);
    const won = rows.filter(item => item.stageId === "won").length;
    const collections = finance.payments.filter(payment => payment.status === "Verified" && rows.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0);
    return { Employee: name, Team: employeeTeamMap.get(name) ?? "Team not assigned", Leads: rows.length, Active: rows.filter(item => !["won", "lost"].includes(item.stageId)).length, Won: won, Conversion: `${rows.length ? (won / rows.length * 100).toFixed(1) : "0.0"}%`, Collections: formatReportMoney(collections) };
  }) : performanceTab === "Teams" ? teams.filter(name => team === "All teams" || name === team).map(name => {
    const people = employees.filter(employeeName => employeeTeamMap.get(employeeName) === name);
    const rows = dashboardOpportunities.filter(item => people.includes(item.owner));
    const won = rows.filter(item => item.stageId === "won").length;
    const collections = finance.payments.filter(payment => payment.status === "Verified" && rows.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0);
    return { Team: name, Employees: people.length, Leads: rows.length, Active: rows.filter(item => !["won", "lost"].includes(item.stageId)).length, Won: won, Collections: formatReportMoney(collections) };
  }) : performanceTab === "Brands" ? brands.filter(name => brand === "All brands" || name === brand).map(name => {
    const rows = dashboardOpportunities.filter(item => item.brand === name);
    const won = rows.filter(item => item.stageId === "won");
    const collections = finance.payments.filter(payment => payment.status === "Verified" && rows.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0);
    return { Brand: name, Leads: dashboardEnquiries.filter(item => item.brand === name).length, Active: rows.filter(item => !["won", "lost"].includes(item.stageId)).length, Won: won.length, "Booked value": formatReportMoney(won.reduce((sum, item) => sum + item.value, 0)), Collections: formatReportMoney(collections) };
  }) : sourceRollup.map(source => {
    const leads = dashboardEnquiries.filter(item => item.originalSource === source.name);
    const rows = dashboardOpportunities.filter(item => item.source === source.name);
    const collections = finance.payments.filter(payment => payment.status === "Verified" && rows.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0);
    return { Source: source.name, Leads: leads.length, Opportunities: rows.length, Won: rows.filter(item => item.stageId === "won").length, Collections: formatReportMoney(collections) };
  });
  const reportExportFields = current === "Meetings" ? ["Meeting", "Title", "Brand", "Employee", "Category", "Status", "Scheduled", "Outcome"] : current === "Finance" ? ["Payment", "Customer / opportunity", "Brand", "Submitted by", "Mode", "Status", "Date", "Verified amount", "Reference"] : ["Customer / opportunity", "Brand", "Employee", "Source", "Stage", "Status", "Date", "Value"];
  const exportColumns = (current === "Overview" ? dashboardExportFields : reportExportFields).map(label => ({ id: label, label }));
  const exportRows: Record<string, string | number>[] = current === "Overview" ? dashboardExportRows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value]))) : selectedRows.map((item): Record<string, string | number> => current === "Meetings" ? ({ Meeting: item.id, Title: item.label, Brand: item.brand, Employee: item.employee, Category: item.source, Status: item.status, Scheduled: reportDateLabel(item.date, true), Outcome: item.notes ?? "" }) : current === "Finance" ? ({ Payment: item.id, "Customer / opportunity": item.label, Brand: item.brand, "Submitted by": item.employee, Mode: item.source, Status: item.status, Date: item.date, "Verified amount": formatReportMoney(item.value), Reference: item.notes ?? "" }) : ({ "Customer / opportunity": item.label, Brand: item.brand, Employee: item.employee, Source: item.source, Stage: item.stage, Status: item.status, Date: reportDateLabel(item.date), Value: item.value ? formatReportMoney(item.value) : "—" }));
  const selectedExportColumns = exportColumns.filter(column => exportedColumnIds.includes(column.id));
  const allExportColumnsSelected = Boolean(exportColumns.length && selectedExportColumns.length === exportColumns.length);
  function openExport() {
    if (!canExport) return;
    setExportedColumnIds(exportColumns.map(column => column.id));
    setExportFormat("xlsx");
    setExportOpen(true);
  }
  const exportModal = canExport ? <Modal isOpen={exportOpen} onOpenChange={setExportOpen} size="lg" className="mis-export-modal">
    <ModalHeader className="mis-export-header" title="Export report" description={`${current === "Overview" ? `Performance overview · ${performanceTab}` : current} · ${range === "Custom range" ? dateRangeLabel(from, to) : range === "Last month" ? monthRangeLabel() : range}`} />
    <ModalBody className="mis-export-body">
      <section className="mis-export-formats"><h3>File format</h3><div role="radiogroup" aria-label="File format">{(["xlsx", "csv", "pdf"] as const).map((format, index) => <button key={format} type="button" role="radio" aria-checked={exportFormat === format} tabIndex={exportFormat === format ? 0 : -1} className={exportFormat === format ? "is-selected" : ""} onClick={() => setExportFormat(format)} onKeyDown={event => { if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "ArrowLeft" || event.key === "ArrowUp") { event.preventDefault(); const direction = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1; const next = (["xlsx", "csv", "pdf"] as const)[(index + direction + 3) % 3]; setExportFormat(next); document.getElementById(`mis-export-format-${next}`)?.focus(); } }} id={`mis-export-format-${format}`}><FontAwesomeIcon icon={byPrefixAndName.fas["square-down"]} aria-hidden="true" /><span><strong>{format === "xlsx" ? "Excel" : format.toUpperCase()}</strong><small>.{format}</small></span></button>)}</div></section>
      <section className="mis-export-summary"><strong>{exportRows.length} matching records</strong><p>All matching records across every page will be included, with only your selected columns.</p><div className="mis-export-summary-meta"><span><small>Date range</small><span className="mis-export-date-control"><Dropdown isOpen={exportCalendarOpen} onOpenChange={setExportCalendarOpen}>
        <DropdownTrigger className="mis-export-date-trigger" aria-label={`Choose date range, ${range === "Custom range" ? dateRangeLabel(from, to) : range === "Last month" ? monthRangeLabel() : range}`} aria-expanded={exportCalendarOpen}>
          <span>{range === "All time" ? "All dates" : range === "Custom range" ? dateRangeLabel(from, to) : range === "Last month" ? monthRangeLabel() : range}</span><RiArrowDownSLine aria-hidden="true" />
        </DropdownTrigger>
        <DropdownPopover aria-label="Choose export date range" placement="bottom start" shouldFlip={false} className="mis-export-date-popover w-[346px]">
          <DateRangeCalendar aria-label="Choose export date range" visibleMonths={1} yearPicker={<Select aria-label="Calendar year" selectedKey={String(calendarFocus.year)} className="mis-calendar-year" triggerClassName="mis-calendar-year-trigger" onSelectionChange={key => setCalendarFocus(parseDate(`${String(key)}-${String(calendarFocus.month).padStart(2, "0")}-01`))}>{calendarYears.map(year => <SelectItem key={year} id={year}>{year}</SelectItem>)}</Select>} value={calendarRange} focusedValue={calendarFocus} onFocusChange={setCalendarFocus} onChange={value => { setCalendarRange(value); if (!value) return; setCalendarFocus(value.start); setRange("Custom range"); setFrom(value.start.toString()); setTo(value.end.toString()); setExportCalendarOpen(false); }} />
          <Button variant="ghost" size="small" onClick={() => { setRange("All time"); setFrom(""); setTo(""); setCalendarRange(null); setExportCalendarOpen(false); }}>All dates</Button>
        </DropdownPopover>
      </Dropdown></span></span></div></section>
      <section className="mis-export-columns"><header><div><h3>Select columns</h3><p>{selectedExportColumns.length} of {exportColumns.length} selected</p></div><Checkbox isSelected={allExportColumnsSelected} onChange={checked => setExportedColumnIds(checked ? exportColumns.map(column => column.id) : [])}>Select all</Checkbox></header><div>{exportColumns.map(column => <Checkbox key={column.id} isSelected={exportedColumnIds.includes(column.id)} onChange={checked => setExportedColumnIds(previous => checked ? Array.from(new Set([...previous, column.id])) : previous.filter(id => id !== column.id))}>{column.label}</Checkbox>)}</div></section>
    </ModalBody>
    <ModalFooter className="mis-export-footer"><span>{exportRows.length} records · {selectedExportColumns.length} columns</span><div><Button variant="secondary" onClick={() => setExportOpen(false)}>Cancel</Button><Button leadingIcon={SquareDownLeadingIcon} onClick={downloadReport} disabled={!selectedExportColumns.length}>{`Download ${exportFormat.toUpperCase()}`}</Button></div></ModalFooter>
  </Modal> : null;
  const clearFilters = () => { setSearch(""); setBrand("All brands"); setEmployee("All employees"); setTeam("All teams"); setRange("All time"); setFrom(""); setTo(""); setCalendarRange(null); setStage("All stages"); };
  const reportFilterControl = <span className="mis-filter-button-wrap"><Button variant="secondary" iconOnly leadingIcon={RiFilter3Line} className="mis-filter-button" aria-label="Report filters" title="Filters" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)} />{activeFilterCount ? <span className="fin-report-filter-count" aria-label={`${activeFilterCount} active filters`}>{activeFilterCount}</span> : null}</span>;
  const reportOverviewControl = <Button variant="secondary" iconOnly leadingIcon={RiBarChartBoxLine} aria-label={overviewOpen ? "Hide overview KPIs" : "Show overview KPIs"} title={overviewOpen ? "Hide overview KPIs" : "Show overview KPIs"} aria-pressed={overviewOpen} aria-controls="mis-overview-metrics" onClick={toggleOverview} />;
  const reportHeadingControls = <div className="mis-heading-actions">{reportOverviewControl}{reportFilterControl}{canExport ? <Button variant="secondary" leadingIcon={RiDownloadLine} onClick={openExport}>Export</Button> : null}</div>;
  const filtersPanel = <Modal isOpen={filtersOpen} onOpenChange={setFiltersOpen} size="md" overlayClassName="mis-filter-overlay" className="mis-filter-drawer">
    <ModalHeader className="mis-filter-header" title="Filters" description="Choose a date range and narrow the report results." />
    <ModalBody className="mis-filter-body"><div className="mis-filter-fields">
      <Input label="Search records" aria-label="Search report records" placeholder="Name, opportunity or source" leadingIcon={RiSearchLine} value={search} onChange={setSearch} fieldClassName="fin-input" />
      <section className="mis-filter-date-card" aria-label="Date range filter">
        <div className="mis-filter-date-heading"><div><strong>Date range</strong><span>{range === "All time" ? "All dates" : range === "Custom range" ? dateRangeLabel(from, to) : monthRangeLabel()}</span></div><div className="mis-filter-date-controls"><Select aria-label="Calendar year" selectedKey={String(calendarFocus.year)} className="mis-calendar-year" triggerClassName="mis-calendar-year-trigger" onSelectionChange={key => setCalendarFocus(parseDate(`${String(key)}-${String(calendarFocus.month).padStart(2, "0")}-01`))}>{calendarYears.map(year => <SelectItem key={year} id={year}>{year}</SelectItem>)}</Select><Button variant="ghost" size="small" onClick={() => { setRange("All time"); setFrom(""); setTo(""); setCalendarRange(null); }}>All dates</Button></div></div>
        <DateRangeCalendar aria-label="Choose report date range" visibleMonths={1} value={calendarRange} focusedValue={calendarFocus} onFocusChange={setCalendarFocus} onChange={value => { setCalendarRange(value); if (!value) return; setCalendarFocus(value.start); setRange("Custom range"); setFrom(value.start.toString()); setTo(value.end.toString()); }} />
      </section>
      <div className="mis-filter-select-grid">
        <Select label="Team" aria-label="Filter team" selectedKey={team} className="mis-filter-select" onSelectionChange={key => setTeam(String(key))}><SelectItem id="All teams">All teams</SelectItem>{teams.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
        <Select label="Employee" aria-label="Filter employee" selectedKey={employee} className="mis-filter-select" onSelectionChange={key => setEmployee(String(key))}><SelectItem id="All employees">All employees</SelectItem>{employees.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
        <Select label="Brand" aria-label="Filter brand" selectedKey={brand} className="mis-filter-select" onSelectionChange={key => setBrand(String(key))}><SelectItem id="All brands">All brands</SelectItem>{brands.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
        <Select label="Pipeline stage" aria-label="Filter pipeline stage" selectedKey={stage} className="mis-filter-select" onSelectionChange={key => setStage(String(key))}><SelectItem id="All stages">All stages</SelectItem>{reportStages.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
      </div>
      <p className="mis-filter-result-count">{activeFilterCount ? `${activeFilterCount} filters active` : "No filters applied"} · {selectedRows.length} matching rows</p>
    </div></ModalBody>
    <ModalFooter className="mis-filter-footer"><Button variant="secondary" onClick={clearFilters}>Clear filters</Button><Button onClick={() => setFiltersOpen(false)}>Show results</Button></ModalFooter>
  </Modal>;
  const pairedReportTabs = current === "Lead assignment"
    ? { summary: "Owner summary", records: "Opportunity records" }
    : current === "Sales performance"
      ? { summary: "Employee performance", records: "Opportunity records" }
      : current === "Brand performance"
        ? { summary: "Brand performance", records: "Opportunity records" }
        : null;
  const reportViewTabs = pairedReportTabs ? <div className="mis-marketing-tabs mis-heading-view-tabs" role="tablist" aria-label={`${current} report view`}><button type="button" role="tab" aria-selected={pairedReportView === "summary"} className={pairedReportView === "summary" ? "is-active" : ""} onClick={() => { setPairedReportView("summary"); reportTableFade.reset(); }}>{pairedReportTabs.summary}</button><button type="button" role="tab" aria-selected={pairedReportView === "records"} className={pairedReportView === "records" ? "is-active" : ""} onClick={() => { setPairedReportView("records"); reportTableFade.reset(); }}>{pairedReportTabs.records}</button></div>
    : current === "Marketing & campaigns" ? <div className="mis-marketing-tabs mis-heading-view-tabs" role="tablist" aria-label="Marketing report view"><button type="button" role="tab" aria-selected={marketingView === "Lead sources"} className={marketingView === "Lead sources" ? "is-active" : ""} onClick={() => { setMarketingView("Lead sources"); reportTableFade.reset(); }}>Lead sources</button><button type="button" role="tab" aria-selected={marketingView === "Leads"} className={marketingView === "Leads" ? "is-active" : ""} onClick={() => { setMarketingView("Leads"); reportTableFade.reset(); }}>Leads</button></div>
      : null;
  const selectedSourcePill = current === "Marketing & campaigns" && marketingView === "Leads" && selectedLeadSource ? <div className="mis-selected-source-pill"><span className="mis-source-brand-logo" aria-hidden="true"><SourceLogo source={selectedLeadSource} /></span><span>Source: <strong>{selectedLeadSource === "Website" ? "iFranchise.in" : selectedLeadSource}</strong></span><button type="button" aria-label="Clear selected source" onClick={() => { setSelectedLeadSource(null); setReportPage(1); }}>×</button></div> : null;
  const showOpportunityRecords = (filter: "employee" | "brand", value: string) => {
    if (filter === "employee") setEmployee(value);
    else setBrand(value);
    setSearch("");
    setReportPage(1);
    setPairedReportView("records");
    reportTableFade.reset();
  };
  const dashboardTableHeaders = performanceTab === "Employees" ? ["Employee", "Team", "Leads", "Active", "Won", "Conversion", "Collections"] : performanceTab === "Teams" ? ["Team", "Employees", "Leads", "Active", "Won", "Collections"] : performanceTab === "Brands" ? ["Brand", "Leads", "Active", "Won", "Booked value", "Collections"] : ["Source", "Leads", "Opportunities", "Won", "Collections"];
  const dashboardTable = <DataTable headers={dashboardTableHeaders} empty={!dashboardOpportunities.length}>
    {performanceTab === "Employees" ? employees.filter(name => team === "All teams" || employeeTeamMap.get(name) === team).map(name => {
      const rows = dashboardOpportunities.filter(item => item.owner === name);
      const active = rows.filter(item => !["won", "lost"].includes(item.stageId)).length;
      const won = rows.filter(item => item.stageId === "won").length;
      const collections = finance.payments.filter(payment => payment.status === "Verified" && rows.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0);
      return <tr key={name}><td><strong>{name}</strong></td><td>{employeeTeamMap.get(name) ?? "Team not assigned"}</td><td>{rows.length}</td><td>{active}</td><td>{won}</td><td>{rows.length ? `${(won / rows.length * 100).toFixed(1)}%` : "0%"}</td><td>{formatReportMoney(collections)}</td></tr>;
    }) : performanceTab === "Teams" ? teams.filter(name => team === "All teams" || name === team).map(name => {
      const people = employees.filter(employeeName => employeeTeamMap.get(employeeName) === name);
      const rows = dashboardOpportunities.filter(item => people.includes(item.owner));
      const won = rows.filter(item => item.stageId === "won");
      return <tr key={name}><td><strong>{name}</strong></td><td>{people.length}</td><td>{rows.length}</td><td>{rows.filter(item => !["won", "lost"].includes(item.stageId)).length}</td><td>{won.length}</td><td>{formatReportMoney(finance.payments.filter(payment => payment.status === "Verified" && rows.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0))}</td></tr>;
    }) : performanceTab === "Brands" ? brands.filter(name => brand === "All brands" || name === brand).map(name => {
      const rows = dashboardOpportunities.filter(item => item.brand === name);
      const won = rows.filter(item => item.stageId === "won");
      return <tr key={name}><td><strong>{name}</strong></td><td>{dashboardEnquiries.filter(item => item.brand === name).length}</td><td>{rows.filter(item => !["won", "lost"].includes(item.stageId)).length}</td><td>{won.length}</td><td>{formatReportMoney(won.reduce((sum, item) => sum + item.value, 0))}</td><td>{formatReportMoney(finance.payments.filter(payment => payment.status === "Verified" && rows.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0))}</td></tr>;
    }) : sourceRollup.map(source => {
      const leads = dashboardEnquiries.filter(item => item.originalSource === source.name);
      const rows = dashboardOpportunities.filter(item => item.source === source.name);
      return <tr key={source.name}><td><strong>{source.name}</strong></td><td>{leads.length}</td><td>{rows.length}</td><td>{rows.filter(item => item.stageId === "won").length}</td><td>{formatReportMoney(finance.payments.filter(payment => payment.status === "Verified" && rows.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0))}</td></tr>;
    })}
  </DataTable>;
  const overview = <>
    <PageHeading title="MIS Dashboard" titleExtra={<Dropdown isOpen={definitionsOpen} onOpenChange={setDefinitionsOpen}><DropdownTrigger className="mis-title-info-trigger" aria-label="Report information" aria-expanded={definitionsOpen}><RiInformationLine aria-hidden="true" /></DropdownTrigger><DropdownPopover aria-label="Report information" placement="bottom start" offset={8} className="mis-definitions-popover"><strong>How dashboard figures are calculated</strong><p>Leads use non-job enquiries. Active opportunities exclude won and lost stages. Booked deal value uses won opportunities. Collections include verified payments only.</p></DropdownPopover></Dropdown>} actions={reportHeadingControls} />

    <div className="mis-kpi-grid" id="mis-overview-metrics" hidden={!overviewOpen}>{overviewMetrics.map(({ label, value, icon: Icon }) => <article className="mis-kpi-card" key={label}><svg className="mis-kpi-flow" viewBox="0 0 360 80" preserveAspectRatio="none" aria-hidden="true"><path className="mis-kpi-flow-back" d="M-8 48 C38 22 66 60 112 44 S190 26 236 45 S312 59 368 30 V88 H-8Z" /><path className="mis-kpi-flow-front" d="M-8 59 C40 42 74 67 124 54 S200 40 250 55 S322 65 368 48 V88 H-8Z" /></svg><div className="mis-kpi-label"><span>{label}</span><i><Icon aria-hidden="true" /></i></div><strong>{value}</strong></article>)}</div>
    <div className="mis-overview-grid"><section className="mis-dashboard-card mis-trend-card"><header><div><h3>Lead &amp; opportunity generation</h3><p>New enquiries and opportunities over the selected period</p></div><span>{range === "Last month" ? "Last month" : range}</span></header><DashboardTrend enquiries={dashboardEnquiries} opportunities={dashboardOpportunities} /></section>
      <section className="mis-dashboard-card mis-source-card"><header><div><h3>Lead sources</h3><p>Where your enquiries come from</p></div><a href="/library/modules/reports?view=Marketing%20%26%20campaigns">View report <RiArrowRightSLine aria-hidden="true" /></a></header>{sourceRollup.length ? <SourceDonut sources={sourceRollup.slice(0, 5)} total={dashboardEnquiries.length} /> : <div className="mis-source-empty" role="status"><span><RiSearchLine aria-hidden="true" /></span><strong>No lead sources yet</strong><p>Source activity will appear here when matching enquiries are available.</p></div>}<p className="mis-source-note"><strong>{dashboardEnquiries.length} enquiries</strong> in this period. Counts use the original CRM source field.</p></section></div>
    {!employeeRole ? <div className="mis-bottom-grid">
      <section className="mis-dashboard-card mis-insight-card mis-meetings-card"><header><div><h3>Meetings &amp; conversations</h3><p>Recorded activity across your authorized scope</p></div><a href="/library/modules/reports?view=Meetings">View report <RiArrowRightSLine aria-hidden="true" /></a></header>
        <div className="mis-meeting-visual">
          <div className="mis-meeting-ring-wrap">
            <svg className="mis-meeting-ring" viewBox="0 0 112 112" role="img" aria-label={`${completedMeetingCount} of ${recordedMeetingCount} recorded meetings completed`}>
              <circle className="mis-meeting-ring-track" cx="56" cy="56" r="43" />
              <circle className="mis-meeting-ring-progress" cx="56" cy="56" r="43" strokeDasharray={2 * Math.PI * 43} strokeDashoffset={2 * Math.PI * 43 * (1 - completedMeetingRatio)} />
              <text className="mis-meeting-ring-value" x="56" y="53" textAnchor="middle">{Math.round(completedMeetingRatio * 100)}%</text>
              <text className="mis-meeting-ring-label" x="56" y="69" textAnchor="middle">completed</text>
            </svg>
            <span className="mis-meeting-total"><strong>{recordedMeetingCount}</strong><span>recorded</span></span>
          </div>
          <div className="mis-meeting-details">
            <div className="mis-meeting-stat"><span><i className="is-complete" />Completed</span><strong>{completedMeetingCount}</strong></div>
            <div className="mis-meeting-stat"><span><i className="is-awaiting" />Awaiting outcome</span><strong>{awaitingMeetingCount}</strong></div>
            <div className="mis-meeting-connection"><span className="mis-connection-pulse" /><div><strong>Calling provider</strong><span>Not connected · talk time unavailable</span></div></div>
          </div>
        </div>
      </section>
      <section className="mis-dashboard-card mis-insight-card mis-financial-card"><header><div><h3>Financial position</h3><p>Verified financial records · selected cohort</p></div></header>
        <div className="mis-finance-chart" role="img" aria-label={`Financial position comparison. Largest value ${formatReportMoney(financialScale)}.`}>
          {financialMetrics.map((metric, index) => <div className="mis-finance-chart-row" key={metric.label}>
            <div><span>{metric.label}</span><strong>{formatReportMoney(metric.value)}</strong></div>
            <span className="mis-finance-track"><i className={`mis-finance-bar mis-finance-bar-${index + 1}`} style={{ width: `${metric.value > 0 ? Math.max(3, metric.value / financialScale * 100) : 0}%`, animationDelay: `${index * 90}ms` }} /></span>
          </div>)}
        </div>
      </section>
    </div> : null}
    <section className="mis-dashboard-card mis-performance-card"><header><div className="mis-performance-title"><h3>Performance overview</h3><span>{performanceTab === "Employees" ? employees.length : performanceTab === "Teams" ? teams.length : performanceTab === "Brands" ? brands.length : sourceRollup.length}</span></div><div className="mis-performance-tabs" role="tablist" aria-label="Performance breakdown">{["Employees", "Teams", "Brands", "Sources"].map(tab => <button key={tab} role="tab" aria-selected={performanceTab === tab} className={performanceTab === tab ? "is-active" : ""} onClick={() => setPerformanceTab(tab)}>{tab}</button>)}</div></header>{dashboardTable}</section>
  </>;
  const accessManagement = <div className="mis-access-management">
    <PageHeading title="Access management" description="Choose which MIS reports each designation or person can view and export." actions={<Button onClick={saveAccessRule}>Save access</Button>} />
    <section className="fin-panel mis-access-panel p-5">
      <div className="mis-access-targets grid grid-cols-1 gap-4 md:grid-cols-2">
        <Select label="Assign access by" selectedKey={accessTargetType} onSelectionChange={key => {
          const nextType = String(key) as "Designation" | "Person";
          setAccessTargetType(nextType);
          const options = nextType === "Designation" ? Array.from(new Set(initialUsers.map(user => user.designation).filter(Boolean))).sort() : initialUsers.map(user => user.id);
          setAccessTargetId(options[0] ?? "");
          accessReportFade.reset();
        }} className="w-full">
          <SelectItem id="Designation">Designation</SelectItem>
          <SelectItem id="Person">Person</SelectItem>
        </Select>
        <Select label={accessTargetType} selectedKey={accessTargetId} onSelectionChange={key => { setAccessTargetId(String(key)); accessReportFade.reset(); }} className="w-full">
          {accessTargets.map(target => <SelectItem key={target.id} id={target.id}>{target.label}</SelectItem>)}
        </Select>
      </div>
      <div className="mis-access-report-section flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-headline-medium text-text-primary">Report permissions</h2><p className="mt-1 text-body-2-regular text-text-secondary">Set viewing and export rights separately for each report.</p></div><span className="text-caption-1-regular text-text-tertiary">{accessReports.length} reports · {exportReports.length} exports selected</span></div>
        <div className="mis-access-report-grid grid grid-cols-[minmax(0,1fr)_7rem_7rem] items-center gap-3 border-b border-separator-border px-3 py-2 text-caption-1-semibold text-text-tertiary"><span>Report</span><Checkbox size="sm" aria-label="Select all reports to view" isSelected={accessReports.length === reportNames.length} onChange={checked => { setAccessReports(checked ? [...reportNames] : []); if (!checked) setExportReports([]); }}>Can view all</Checkbox><Checkbox size="sm" aria-label="Select all reports to export" isSelected={exportReports.length === reportNames.length} onChange={checked => { setAccessReports(checked ? [...reportNames] : accessReports); setExportReports(checked ? [...reportNames] : []); }}>Can export all</Checkbox></div>
        <div className="mis-access-report-scroll-wrap">
          <div className="mis-access-report-scroll rounded-xl border border-separator-border" onScroll={accessReportFade.onScroll}>
            {reportNames.map(name => <div key={name} className="mis-access-report-grid grid grid-cols-[minmax(0,1fr)_7rem_7rem] items-center gap-3 border-b border-separator-border px-3 py-3 last:border-0">
            <span className="text-body-medium text-text-primary">{name}</span>
            <Checkbox size="sm" aria-label={`Allow viewing ${name}`} isSelected={accessReports.includes(name)} onChange={checked => {
              setAccessReports(list => checked ? [...list, name] : list.filter(item => item !== name));
              if (!checked) setExportReports(list => list.filter(item => item !== name));
            }} />
            <Checkbox size="sm" aria-label={`Allow exporting ${name}`} isSelected={exportReports.includes(name)} isDisabled={!accessReports.includes(name)} onChange={checked => setExportReports(list => checked ? [...list, name] : list.filter(item => item !== name))} />
            </div>)}
          </div>
          <ScrollFade progress={accessReportFade.progress} />
        </div>
      </div>
    </section>
  </div>;
  return <ModuleFrame moduleId="reports" moduleName="Reports & MIS" icon="chart" current={current} views={navigationViews} className={current === "Access management" ? "mis-workspace mis-access-view" : current === "Overview" ? `mis-workspace mis-overview-view${employeeRole ? " mis-employee-overview" : ""}` : "mis-workspace mis-record-view"}>
    {notice ? <div className="fin-toast" role="status">{notice}</div> : null}
    {allowedViews.length === 0 ? <section className="fin-panel p-6"><h2 className="text-headline-medium text-text-primary">No reports assigned</h2><p className="mt-2 text-body-regular text-text-secondary">Ask a CEO or Super Admin to grant report access for your designation or account.</p></section> : current === "Overview" ? overview : current === "Access management" && isAccessManager ? accessManagement : <>
    <PageHeading title={current} actions={<>{reportViewTabs}{selectedSourcePill}{reportHeadingControls}</>} />
    <div className="mis-kpi-grid" id="mis-overview-metrics" hidden={!overviewOpen}>{metricItems.map(({ label, value }, index) => { const Icon = metricIcons[index % metricIcons.length]; const isTextValue = !/^\s*(?:₹|[-−]?\d)/.test(String(value)); return <article className="mis-kpi-card" key={label}><svg className="mis-kpi-flow" viewBox="0 0 360 80" preserveAspectRatio="none" aria-hidden="true"><path className="mis-kpi-flow-back" d="M-8 48 C38 22 66 60 112 44 S190 26 236 45 S312 59 368 30 V88 H-8Z" /><path className="mis-kpi-flow-front" d="M-8 59 C40 42 74 67 124 54 S200 40 250 55 S322 65 368 48 V88 H-8Z" /></svg><div className="mis-kpi-label"><span>{label}</span><i><Icon aria-hidden="true" /></i></div><strong className={isTextValue ? "is-text-value" : undefined}>{value}</strong></article>; })}</div>
    {current === "Lead assignment" && pairedReportView === "summary" ? <section className="fin-panel mis-summary-panel"><DataTable headers={["Owner", "Assigned", "Active", "Brands"]}>{employees.map(name => <tr key={name} className="mis-report-row-clickable"><td><button type="button" className="mis-summary-row-link" aria-label={`View opportunities assigned to ${name}`} onClick={() => showOpportunityRecords("employee", name)}><strong>{name}</strong></button></td><td>{initialOpportunities.filter(item => item.owner === name).length}</td><td>{initialOpportunities.filter(item => item.owner === name && !["won", "lost"].includes(item.stageId)).length}</td><td>{Array.from(new Set(initialOpportunities.filter(item => item.owner === name).map(item => item.brand))).join(", ")}</td></tr>)}</DataTable></section> : null}
    {current === "Sales performance" && pairedReportView === "summary" ? <section className="fin-panel mis-summary-panel"><DataTable headers={["Employee", "Team", "Assigned", "Active", "Won", "Won deal value", "Collections"]}>{Array.from(new Set(selectedRows.map(item => item.employee).filter(Boolean))).sort().map(name => { const records = selectedRows.filter(item => item.employee === name); const won = records.filter(item => item.status === "Won"); const active = records.filter(item => !["Won", "Lost"].includes(item.status)); const collections = finance.payments.filter(payment => payment.status === "Verified" && records.some(item => item.id === payment.opportunityId)).reduce((sum, payment) => sum + payment.amount, 0); return <tr key={name} className="mis-report-row-clickable"><td><button type="button" className="mis-summary-row-link" aria-label={`View opportunities assigned to ${name}`} onClick={() => showOpportunityRecords("employee", name)}><strong>{name}</strong></button></td><td>{employeeTeamMap.get(name) ?? "Team not assigned"}</td><td>{records.length}</td><td>{active.length}</td><td>{won.length}</td><td>{formatReportMoney(won.reduce((sum, item) => sum + item.value, 0))}</td><td>{formatReportMoney(collections)}</td></tr>; })}</DataTable></section> : null}
    {(current === "Brand performance" && pairedReportView === "summary") || (current === "Marketing & campaigns" && marketingView === "Lead sources") ? <section className={`fin-panel mis-summary-panel ${current === "Marketing & campaigns" ? "mis-marketing-switch-panel" : ""}`}><div className="mis-source-table-scroll"><DataTable onTableScroll={reportTableFade.onScroll} headers={current === "Brand performance" ? ["Brand", "Opportunities", "Hot", "Won", "Deal value", "Verified collections"] : ["Original source", "Enquiries", "Linked opportunities", "Won", "Verified collections"]}>{(current === "Brand performance" ? brands.map(name => ({ key: name, count: initialOpportunities.filter(item => item.brand === name).length, won: initialOpportunities.filter(item => item.brand === name && item.stageId === "won").length, hot: initialOpportunities.filter(item => item.brand === name && item.stageId === "hot").length, val: initialOpportunities.filter(item => item.brand === name).reduce((sum, item) => sum + item.value, 0), coll: finance.payments.filter(payment => payment.status === "Verified" && initialOpportunities.find(opp => opp.id === payment.opportunityId)?.brand === name).reduce((sum, item) => sum + item.amount, 0) })) : Array.from(new Set(initialEnquiries.map(item => item.originalSource))).map(name => ({ key: name, count: initialEnquiries.filter(item => item.originalSource === name).length, opps: initialOpportunities.filter(item => item.source === name).length, won: initialOpportunities.filter(item => item.source === name && item.stageId === "won").length, coll: finance.payments.filter(payment => payment.status === "Verified" && initialOpportunities.find(opp => opp.id === payment.opportunityId)?.source === name).reduce((sum, item) => sum + item.amount, 0) }))).map(row => current === "Brand performance" ? <tr key={row.key} className="mis-report-row-clickable"><td><button type="button" className="mis-summary-row-link" aria-label={`View opportunities for ${row.key}`} onClick={() => showOpportunityRecords("brand", row.key)}><strong>{row.key}</strong></button></td><td>{row.count}</td><td>{"hot" in row ? row.hot : 0}</td><td>{row.won}</td><td>{formatReportMoney("val" in row ? row.val : 0)}</td><td>{formatReportMoney("coll" in row ? row.coll : 0)}</td></tr> : <tr key={row.key} className="mis-source-clickable"><td><button type="button" className="mis-source-link" aria-label={`View leads from ${row.key === "Website" ? "iFranchise.in" : row.key}`} onClick={() => { setMarketingView("Leads"); setSelectedLeadSource(row.key); setSearch(""); setReportPage(1); reportTableFade.reset(); }}><span className="mis-source-brand-logo" aria-hidden="true"><SourceLogo source={row.key} /></span><strong>{row.key === "Website" ? "iFranchise.in" : row.key}</strong></button></td><td>{row.count}</td><td>{"opps" in row ? row.opps : 0}</td><td>{row.won}</td><td>{formatReportMoney("coll" in row ? row.coll : 0)}</td></tr>)}</DataTable><ScrollFade progress={reportTableFade.progress} /></div></section> : null}
    {(current === "Marketing & campaigns" ? marketingView === "Leads" : !pairedReportTabs || pairedReportView === "records") ? <section className={`fin-panel mis-record-panel${current === "Lead generation" ? " mis-lead-generation-panel" : ""}`}>
      <div className="mis-record-table-scroll"><DataTable onTableScroll={reportTableFade.onScroll} headers={headings} empty={!selectedRows.length}>{pageRows.map(item => <tr key={item.id} className="mis-record-clickable">{current === "Meetings" ? <><td><Link className="mis-record-row-link" href={reportRecordHref(item)} aria-label={`Open ${item.target.kind} ${item.id} for ${item.label}`}>{item.label}</Link></td><td>{item.brand}</td><td>{item.employee}</td><td>{item.source}</td><td><StatusLabel>{item.status}</StatusLabel></td><td>{reportDateLabel(item.date, true)}</td><td>{item.notes || "—"}</td></> : current === "Finance" ? <><td><Link className="mis-record-row-link" href={reportRecordHref(item)} aria-label={`Open ${item.target.kind} ${item.id} for ${item.label}`}>{item.label}</Link></td><td>{item.brand}</td><td>{item.employee}</td><td>{item.source}</td><td><StatusLabel>{item.status}</StatusLabel></td><td>{item.date}</td><td>{formatReportMoney(item.value)}</td><td>{item.notes}</td></> : <><td><Link className="mis-record-row-link" href={reportRecordHref(item)} aria-label={`Open ${item.target.kind} ${item.id} for ${item.label}`}><strong>{item.label}</strong></Link></td><td>{item.brand}</td><td>{item.employee}</td><td>{item.source}</td><td>{item.stage}</td><td><StatusLabel>{item.status}</StatusLabel></td><td>{reportDateLabel(item.date)}</td><td>{item.value ? formatReportMoney(item.value) : "—"}</td></>}</tr>)}</DataTable><ScrollFade progress={reportTableFade.progress} /></div>
      <nav className="mis-record-pagination" aria-label={`${current} pagination`}>
        <span>Showing {selectedRows.length ? pageStart + 1 : 0}–{Math.min(pageStart + pageSize, selectedRows.length)} of {selectedRows.length}</span>
        <div>
          <button type="button" onClick={() => setReportPage(page => Math.max(1, page - 1))} disabled={reportPage <= 1} aria-label="Previous page">Previous</button>
          <span aria-live="polite">Page {visiblePage} of {pageCount}</span>
          <button type="button" onClick={() => setReportPage(page => Math.min(pageCount, page + 1))} disabled={reportPage >= pageCount} aria-label="Next page">Next</button>
        </div>
      </nav>
    </section> : null}
    </>}
    {filtersPanel}
    {exportModal}
  </ModuleFrame>;
}
