"use client";

import { downloadXlsx } from "@/modules/shared/xlsx-export";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  RiAlarmLine, RiArrowRightSLine, RiBarChartBoxLine, RiCalendarEventLine, RiCheckLine, RiHistoryLine, RiPhoneLine,
  RiCupLine, RiMapPinLine, RiPauseLine, RiPlayLine, RiShieldCheckLine, RiTimeLine,
  RiUserLine, RiTeamLine, RiFileChartLine, RiEditLine, RiFileEditLine, RiFilter3Line, RiInformationLine, RiDownloadLine,
} from "@remixicon/react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMugHot, faUtensils } from "@fortawesome/free-solid-svg-icons";
import { Avatar } from "@/components/base/avatar/avatar";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { SearchField } from "@/components/base/search-field/search-field";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { Select, SelectItem } from "@/components/base/select/select";
import { Textarea } from "@/components/base/textarea/textarea";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import { ReviewShell } from "@/modules/screen-library/components/review-shell";
import { DataTable } from "@/modules/finance/components/shared";
import { activeCrmProfiles, readActiveCrmRole } from "@/modules/screen-library/lib/table-columns";
import { initialDepartments, initialUsers } from "@/modules/users-roles/data";
import { meetingProfiles } from "@/modules/meetings/records";
import { useCallingStore } from "@/modules/calling/store";
import type { CallRecord } from "@/modules/calling/types";
import { useMeetings } from "@/modules/meetings/store";
import type { Meeting } from "@/modules/meetings/types";
import { updateNotifications, useNotifications } from "@/modules/notifications/store";
import { cx } from "@/utils/cx";
import { activityEvent, activeEmployees, useProductivityStore } from "../store";
import type { ActivityEvent, BreakKind, BreakSession, Policy, ProductivityException, ProductivityState, ProductivityStatus, Schedule, ScheduleAdjustment } from "../types";
import "./productivity.css";

const sections = ["Overview", "My Productivity", "Availability & Schedule", "Break & Lunch Management", "Activity & Reports", "Meeting & Calling Activity", "Exceptions & Compliance", "Productivity Policies"] as const;
type Section = typeof sections[number];
type RoleView = "Employee" | "Reporting Manager" | "MIS / Operations" | "HR" | "CEO / Super Admin";
type ProductivityExportPayload = { title: string; scope: string; filename: string; headers: string[]; rows: string[][] };
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const statusOptions: ProductivityStatus[] = ["Available", "On Call", "In Meeting", "On Break", "Lunch", "Away", "Offline"];
const breakKinds: BreakKind[] = ["First-half break", "Lunch", "Second-half break"];
const byPrefixAndName = { fas: { "mug-hot": faMugHot, utensils: faUtensils } };
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const fmtTime = (value?: string | number, options: Intl.DateTimeFormatOptions = {}) => value ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", ...options }).format(new Date(value)).replace(/\b(am|pm)\b/i, period => period.toUpperCase()) : "—";
const fmtDateTime = (value: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(value)).replace(/\b(am|pm)\b/i, period => period.toUpperCase());
const dayStart = (value = Date.now()) => { const date = new Date(value); const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(date); return parts; };
const clockMinutes = (time: string) => { const [hours, minutes] = time.split(":").map(Number); return hours * 60 + minutes; };
const clockTime = (minutes: number) => `${String(Math.floor((minutes % 1440) / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const timeLabel = (value: string) => { const [hour, minute] = value.split(":").map(Number); return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`; };
const timeRangeLabel = (start: string, end: string) => {
  const [startHour, startMinute] = start.split(":").map(Number);
  const samePeriod = (startHour >= 12) === (Number(end.split(":")[0]) >= 12);
  const compactStart = `${startHour % 12 || 12}:${String(startMinute).padStart(2, "0")}`;
  return samePeriod ? `${compactStart}–${timeLabel(end)}` : `${timeLabel(start)}–${timeLabel(end)}`;
};
const localClock = (value: string | number) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(value)).replace(/\b(am|pm)\b/i, period => period.toUpperCase());
const durationClock = (totalSeconds: number) => {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};
const breakTimeOverrideKey = (employeeId: string, date = today()) => `${date}:${employeeId}`;
function scheduledBreakTime(state: ProductivityState, employeeId: string, kind: BreakKind, date = today()) {
  const override = state.breakScheduleOverrides?.[breakTimeOverrideKey(employeeId, date)]?.[kind];
  if (kind === "Second-half break") {
    const lunchTime = state.breakScheduleOverrides?.[breakTimeOverrideKey(employeeId, date)]?.Lunch ?? state.policy.lunchTime;
    return clockTime(clockMinutes(lunchTime) + state.policy.lunchMinutes + state.policy.minimumGapMinutes);
  }
  return override ?? (kind === "First-half break" ? state.policy.firstBreakTime : state.policy.lunchTime);
}
const durationLabel = (minutes: number) => `${Math.floor(Math.max(0, minutes) / 60)}h ${Math.max(0, minutes) % 60}m`;
const statusTone = (status: string): ChipColor => status === "Available" || status === "Completed" || status === "Approved" || status === "Reviewed" ? "lime" : status === "On Call" || status === "In Meeting" ? "blue" : status === "Away" || status === "Pending review" || status === "Open" || status === "Overrun" ? "yellow" : status === "Offline" || status === "Declined" ? "neutral" : status === "Clarification requested" ? "rose" : "neutral";

function viewForActiveProfile(title: string): RoleView {
  if (/superadmin|super admin|ceo/i.test(title)) return "CEO / Super Admin";
  if (/hr|human resource/i.test(title)) return "HR";
  if (/mis|operations/i.test(title)) return "MIS / Operations";
  if (/manager|admin/i.test(title)) return "Reporting Manager";
  return "Employee";
}
function displayRole(role: RoleView) { return role === "Employee" ? "Employee / BDA" : role; }
function roleCanManage(role: RoleView) { return role === "CEO / Super Admin" || role === "HR"; }
function displayStatus(status: string) { return <Chip variant="caption" color={statusTone(status)}>{status}</Chip>; }

function profileEmployeeId(name: string) { return activeEmployees.find(employee => employee.name === name)?.id ?? activeEmployees[0]?.id ?? ""; }
function allowedEmployeeIds(role: RoleView, profileName: string) {
  if (role === "CEO / Super Admin" || role === "MIS / Operations" || role === "HR") return activeEmployees.map(employee => employee.id);
  if (role === "Reporting Manager") {
    const managerProfile = meetingProfiles.find(profile => profile.name === profileName && profile.scope === "team");
    const names = new Set([profileName, ...(managerProfile?.members ?? [])]);
    return activeEmployees.filter(employee => names.has(employee.name)).map(employee => employee.id);
  }
  return [profileEmployeeId(profileName)];
}

export function ProductivityWorkspace({ view = "Overview" }: { view?: string }) {
  const router = useRouter();
  const validView = view === "Daily Activity" || view === "Productivity Reports" ? "Activity & Reports" : view === "Team Availability" || view === "Working Schedules" || view === "Availability & Schedule" ? "Overview" : sections.includes(view as Section) ? view as Section : "Overview";
  const [section, setSection] = useState<Section>(validView);
  const [activityReportsTab, setActivityReportsTab] = useState<"activity" | "reports">(view === "Productivity Reports" ? "reports" : "activity");
  const [reportsShowSummary, setReportsShowSummary] = useState(true);
  const [reportsShowFilters, setReportsShowFilters] = useState(false);
  const [activityShowFilters, setActivityShowFilters] = useState(false);
  const [activeProfileName, setActiveProfileName] = useState("Gangaram Sumanth Reddy");
  const [role, setRole] = useState<RoleView>("CEO / Super Admin");
  const [now, setNow] = useState(0);
  const [showEmployeeOverviewMetrics, setShowEmployeeOverviewMetrics] = useState(false);
  const [showManagerOverviewMetrics, setShowManagerOverviewMetrics] = useState(true);
  const [showMeetingFilters, setShowMeetingFilters] = useState(false);
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState(today());
  const [notice, setNotice] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [activityEmployeeId, setActivityEmployeeId] = useState("");
  const [dialog, setDialog] = useState<"schedule" | "policy" | "exception" | "correction" | "correction-review" | "adjustment" | "adjustment-review" | "status" | null>(null);
  const [selectedExceptionId, setSelectedExceptionId] = useState("");
  const [selectedCorrectionId, setSelectedCorrectionId] = useState("");
  const [remarks, setRemarks] = useState("");
  const [correctionReviewNote, setCorrectionReviewNote] = useState("");
  const [scheduleDraft, setScheduleDraft] = useState<Schedule | null>(null);
  const [statusDraft, setStatusDraft] = useState<ProductivityStatus>("Available");
  const [statusNote, setStatusNote] = useState("");
  const [correctionField, setCorrectionField] = useState("Break end time");
  const [correctionOriginal, setCorrectionOriginal] = useState("");
  const [correctionProposed, setCorrectionProposed] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [adjustmentMeeting, setAdjustmentMeeting] = useState<Meeting | null>(null);
  const [selectedAdjustmentId, setSelectedAdjustmentId] = useState("");
  const [adjustmentReviewNote, setAdjustmentReviewNote] = useState("");
  const notifiedBreakEvents = useRef(new Set<string>());
  const [reportDepartment, setReportDepartment] = useState("all");
  const [reportTeam, setReportTeam] = useState("all");
  const productivityExportRef = useRef<ProductivityExportPayload | null>(null);
  const [exportPayload, setExportPayload] = useState<ProductivityExportPayload | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv" | "pdf">("xlsx");
  const [exportColumns, setExportColumns] = useState<string[]>([]);
  const [policyDraft, setPolicyDraft] = useState({ name: "", description: "", scope: "Organization", workingStart: "10:00", workingEnd: "19:00", workingDays: [1, 2, 3, 4, 5], firstBreakTime: "12:00", lunchTime: "14:00", secondBreakTime: "16:00", firstBreakMinutes: "15", lunchMinutes: "60", secondBreakMinutes: "15", minimumGapMinutes: "60", breakEndingSoonMinutes: "5", requireManagerReview: true, effectiveFrom: today() });
  const { state, update, error, ready } = useProductivityStore();
  const meetings = useMeetings();
  const calling = useCallingStore();
  useNotifications();

  useEffect(() => {
    const profile = readActiveCrmRole();
    setActiveProfileName(profile.name);
    setRole(viewForActiveProfile(profile.title));
    setNow(Date.now());
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const syncProfile = () => { const next = readActiveCrmRole(); setActiveProfileName(next.name); setRole(viewForActiveProfile(next.title)); };
    window.addEventListener("crm-profile-change", syncProfile);
    window.addEventListener("storage", syncProfile);
    return () => { window.clearInterval(clock); window.removeEventListener("crm-profile-change", syncProfile); window.removeEventListener("storage", syncProfile); };
  }, []);

  useEffect(() => {
    if (!state) return;
    setPolicyDraft({ name: state.policy.name, description: state.policy.description, scope: state.policy.scope, workingStart: state.policy.workingStart, workingEnd: state.policy.workingEnd, workingDays: [...state.policy.workingDays], firstBreakTime: state.policy.firstBreakTime, lunchTime: state.policy.lunchTime, secondBreakTime: state.policy.secondBreakTime, firstBreakMinutes: String(state.policy.firstBreakMinutes), lunchMinutes: String(state.policy.lunchMinutes), secondBreakMinutes: String(state.policy.secondBreakMinutes), minimumGapMinutes: String(state.policy.minimumGapMinutes), breakEndingSoonMinutes: String(state.policy.breakEndingSoonMinutes), requireManagerReview: state.policy.requireManagerReview, effectiveFrom: state.policy.effectiveFrom });
  }, [state?.policy.updatedAt]);

  const activeEmployee = activeEmployees.find(employee => employee.name === activeProfileName) ?? activeEmployees[0];
  const activeEmployeeId = activeEmployee?.id ?? "";
  const allowedIds = useMemo(() => new Set(allowedEmployeeIds(role, activeProfileName)), [role, activeProfileName]);
  const visibleEmployees = activeEmployees.filter(employee => allowedIds.has(employee.id));
  const ownEmployee = visibleEmployees.find(employee => employee.id === activeEmployeeId) ?? visibleEmployees[0] ?? activeEmployee;
  const activeBreak = state?.breaks.find(item => item.employeeId === ownEmployee?.id && !item.endAt);
  const scheduleFor = (employeeId: string) => state?.schedules.find(item => item.employeeId === employeeId) ?? null;
  const meetingsForEmployee = (employeeId: string) => meetings.state.meetings.filter(item => item.assignedTo === activeEmployees.find(employee => employee.id === employeeId)?.name || item.participants.includes(activeEmployees.find(employee => employee.id === employeeId)?.name ?? ""));
  const visibleMeetings = meetings.state.meetings.filter(meeting => allowedIds.has(profileEmployeeId(meeting.assignedTo)) || (role === "CEO / Super Admin" || role === "MIS / Operations"));
  const visibleFollowUps = meetings.state.followUps.filter(item => allowedIds.has(profileEmployeeId(item.assignedTo)) || role === "CEO / Super Admin" || role === "MIS / Operations");
  const filteredEmployees = visibleEmployees.filter(employee => {
    const status = state?.statuses[employee.id] ?? "Offline";
    const schedule = scheduleFor(employee.id);
    return (employeeFilter === "all" || status === employeeFilter) && (departmentFilter === "all" || employee.department === departmentFilter) && (teamFilter === "all" || employee.team === teamFilter) && `${employee.name} ${employee.department} ${employee.team} ${employee.designation}`.toLowerCase().includes(search.trim().toLowerCase()) && !!schedule;
  });
  const isReadOnly = role === "MIS / Operations";
  const visibleSections = useMemo(() => sections.filter(item => {
    if (item === "Availability & Schedule") return false;
    if (role === "Employee") return ["Overview", "Break & Lunch Management", "Activity & Reports"].includes(item);
    if (item === "My Productivity") return false;
    if (role === "Reporting Manager" && item === "Exceptions & Compliance") return false;
    if (["Overview", "My Productivity", "Break & Lunch Management", "Activity & Reports", "Meeting & Calling Activity"].includes(item)) return true;
    if (item === "Exceptions & Compliance") return true;
    if (item === "Productivity Policies") return roleCanManage(role);
    return false;
  }), [role]);

  useEffect(() => {
    if (!visibleSections.includes(section)) setSection(visibleSections[0] ?? "Overview");
  }, [section, visibleSections]);

  useEffect(() => {
    const nextView = view === "Daily Activity" || view === "Productivity Reports" ? "Activity & Reports" : view === "Team Availability" || view === "Working Schedules" || view === "Availability & Schedule" ? "Overview" : sections.includes(view as Section) ? view as Section : "Overview";
    setSection(current => current === nextView ? current : nextView);
    if (view === "Productivity Reports") setActivityReportsTab("reports");
    else if (view === "Daily Activity") setActivityReportsTab("activity");
  }, [view]);

  function showNotice(message: string) { setNotice(message); }
  function openProductivityExport() {
    const payload = productivityExportRef.current;
    if (!payload) return;
    setExportPayload(payload);
    setExportColumns(payload.headers);
    setExportFormat("xlsx");
    setExportOpen(true);
  }
  function openAdjustmentRequest(meeting: Meeting | null) { setAdjustmentMeeting(meeting); setDialog("adjustment"); }
  function notify(title: string, body: string, employeeId = activeEmployeeId) {
    const employee = activeEmployees.find(item => item.id === employeeId);
    updateNotifications(current => ({ ...current, notices: [{ id: `NT-PROD-${crypto.randomUUID().slice(0, 8)}`, title, body, category: "HR", at: new Date().toISOString(), unread: true, recipient: employee?.name ?? "HR team", recordId: employeeId, href: "/library/modules/productivity", priority: "Normal", module: "Employee Productivity", sourceEventId: `PRODUCTIVITY-${crypto.randomUUID()}` }, ...current.notices] }));
  }
  useEffect(() => {
    if (!state || !now) return;
    for (const session of state.breaks.filter(item => !item.endAt && !item.pausedAt)) {
      const endingKey = session.kind === "Lunch" ? "lunchEndingSoon" : "breakEndingSoon";
      const exceededKey = session.kind === "Lunch" ? "lunchExceeded" : "breakExceeded";
      const remaining = Date.parse(session.expectedEndAt) - now;
      const endingId = `${session.id}:${endingKey}`;
      if (state.notificationPreferences[endingKey] && remaining > 0 && remaining <= state.policy.breakEndingSoonMinutes * 60_000 && !notifiedBreakEvents.current.has(endingId)) {
        notifiedBreakEvents.current.add(endingId);
        notify(session.kind === "Lunch" ? "Lunch ending soon" : "Break ending soon", `${session.kind} has ${Math.max(1, Math.ceil(remaining / 60_000))} minutes remaining.`, session.employeeId);
      }
      const exceededId = `${session.id}:${exceededKey}`;
      if (state.notificationPreferences[exceededKey] && remaining < 0 && !notifiedBreakEvents.current.has(exceededId)) {
        notifiedBreakEvents.current.add(exceededId);
        notify(session.kind === "Lunch" ? "Lunch duration exceeded" : "Break duration exceeded", `${session.kind} is past its permitted duration.`, session.employeeId);
      }
    }
  }, [state, now]);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  function setPage(next: Section, routeViewOverride?: string) { setSection(next); setNotice(""); setSearch(""); setEmployeeFilter("all"); setDepartmentFilter("all"); setTeamFilter("all"); if (routeViewOverride === "Productivity Reports") setActivityReportsTab("reports"); else if (routeViewOverride === "Daily Activity") setActivityReportsTab("activity"); const routeView = routeViewOverride ?? (next === "Activity & Reports" && activityReportsTab === "reports" ? "Productivity Reports" : next); router.push(`/library/modules/productivity?view=${encodeURIComponent(routeView)}`, { scroll: false }); }
  function setActivityTab(next: "activity" | "reports") { setActivityReportsTab(next); const routeView = next === "reports" ? "Productivity Reports" : "Daily Activity"; router.push(`/library/modules/productivity?view=${encodeURIComponent(routeView)}`, { scroll: false }); }
  function changeStatus(next: ProductivityStatus, note = "") {
    if (!state || !ownEmployee) return;
    if (state.statuses[ownEmployee.id] === next) return;
    if (!activeBreak && (next === "On Break" || next === "Lunch")) { showNotice("Use the break or lunch timer to record these statuses."); return; }
    if (activeBreak && (next === "On Break" || next === "Lunch") && next !== (activeBreak.kind === "Lunch" ? "Lunch" : "On Break")) { showNotice("The active break controls this status until it ends."); return; }
    update(current => ({ ...current, breaks: activeBreak && !["On Break", "Lunch"].includes(next) ? current.breaks.map(item => item.id === activeBreak.id ? { ...item, previousStatus: next } : item) : current.breaks, statuses: { ...current.statuses, [ownEmployee.id]: next }, statusHistory: [{ id: `ST-${crypto.randomUUID().slice(0, 8)}`, employeeId: ownEmployee.id, status: next, at: new Date().toISOString(), source: "Manual", note }, ...current.statusHistory], activity: [activityEvent(ownEmployee.id, `Status changed to ${next}`, "Status change", note || "Updated by employee", "Manual"), ...current.activity] }));
    if (state.notificationPreferences.statusChanged) notify("Employee status changed", `${ownEmployee.name} is now ${next}.`);
    showNotice("Your status was updated."); setDialog(null);
  }
  function breakPolicy(kind: BreakKind) { if (!state) return 0; return kind === "First-half break" ? state.policy.firstBreakMinutes : kind === "Lunch" ? state.policy.lunchMinutes : state.policy.secondBreakMinutes; }
  function eligibility(kind: BreakKind, employeeId = activeEmployeeId) {
    if (!state || !scheduleFor(employeeId)) return "A working schedule is required.";
    const schedule = scheduleFor(employeeId)!;
    const current = new Date(now || Date.now());
    const day = new Intl.DateTimeFormat("en-US", { timeZone: schedule.timezone, weekday: "short" }).format(current);
    const dayIndex = weekdays.indexOf(day);
    if (!schedule.workingDays.includes(dayIndex)) return "This is not a scheduled working day.";
    const localClock = new Intl.DateTimeFormat("en-GB", { timeZone: schedule.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(current);
    const minute = clockMinutes(localClock);
    if (minute < clockMinutes(schedule.startTime) || minute >= clockMinutes(schedule.endTime)) return `Available during your scheduled hours (${timeLabel(schedule.startTime)}–${timeLabel(schedule.endTime)}).`;
    const scheduledTime = scheduledBreakTime(state, employeeId, kind);
    if (minute < clockMinutes(scheduledTime)) return `Available from ${timeLabel(scheduledTime)}.`;
    if (minute + breakPolicy(kind) > clockMinutes(schedule.endTime)) return "This break must fit within your working hours.";
    if (state.breaks.some(item => item.employeeId === employeeId && !item.endAt)) return "End the active break or lunch first.";
    const startedToday = state.breaks.some(item => item.employeeId === employeeId && item.kind === kind && dayStart(Date.parse(item.startAt)) === today());
    if (startedToday) return `${kind} has already been used today.`;
    const recent = state.breaks.filter(item => item.employeeId === employeeId && item.endAt).sort((a, b) => Date.parse(b.endAt!) - Date.parse(a.endAt!))[0];
    if (recent && Date.parse(current.toISOString()) - Date.parse(recent.endAt!) < state.policy.minimumGapMinutes * 60_000) return `Wait ${state.policy.minimumGapMinutes} minutes between breaks.`;
    const shiftProgress = (minute - clockMinutes(schedule.startTime)) / (clockMinutes(schedule.endTime) - clockMinutes(schedule.startTime));
    if (kind === "First-half break" && shiftProgress > 0.5) return "The first-half break is available during the first half of your shift.";
    if (kind === "Second-half break" && shiftProgress < 0.5) return "The second-half break is available during the second half of your shift.";
    return "";
  }
  function startBreak(kind: BreakKind) {
    if (!state || !ownEmployee) return;
    const issue = eligibility(kind);
    if (issue) { showNotice(issue); return; }
    const startedAt = new Date(now || Date.now()).toISOString();
    const expectedEndAt = new Date((now || Date.now()) + breakPolicy(kind) * 60_000).toISOString();
    const status: ProductivityStatus = kind === "Lunch" ? "Lunch" : "On Break";
    const session: BreakSession = { id: `BRK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, employeeId: ownEmployee.id, kind, startAt: startedAt, expectedEndAt, allowedMinutes: breakPolicy(kind), status: "In Progress", previousStatus: state.statuses[ownEmployee.id] ?? "Available" };
    update(current => ({ ...current, breaks: [session, ...current.breaks], statuses: { ...current.statuses, [ownEmployee.id]: status }, statusHistory: [{ id: `ST-${crypto.randomUUID().slice(0, 8)}`, employeeId: ownEmployee.id, status, at: startedAt, source: "System event", note: `${kind} started` }, ...current.statusHistory], activity: [activityEvent(ownEmployee.id, `${kind} started`, "Break", `Permitted ${breakPolicy(kind)} minutes · expected end ${fmtTime(expectedEndAt)}`, "System event"), ...current.activity] }));
    notify(kind === "Lunch" ? "Lunch started" : "Break started", `${ownEmployee.name} started ${kind.toLowerCase()}.`);
  }
  function endBreak(session: BreakSession) {
    if (!state) return;
    const endedAt = new Date().toISOString();
    const pausedMs = (session.pausedDurationMs ?? 0) + (session.pausedAt ? Date.parse(endedAt) - Date.parse(session.pausedAt) : 0);
    const elapsed = Math.max(0, Math.ceil((Date.parse(endedAt) - Date.parse(session.startAt) - pausedMs) / 60_000));
    const overrunMinutes = Math.max(0, elapsed - session.allowedMinutes);
    const nextStatus = session.previousStatus === "On Break" || session.previousStatus === "Lunch" ? "Available" : session.previousStatus;
    update(current => ({ ...current, breaks: current.breaks.map(item => item.id === session.id ? { ...item, endAt: endedAt, status: overrunMinutes ? "Overrun" : "Completed", overrunMinutes } : item), statuses: { ...current.statuses, [session.employeeId]: nextStatus }, statusHistory: [{ id: `ST-${crypto.randomUUID().slice(0, 8)}`, employeeId: session.employeeId, status: nextStatus, at: endedAt, source: "System event", note: `${session.kind} ended` }, ...current.statusHistory], activity: [activityEvent(session.employeeId, `${session.kind} ended`, "Break", `Actual duration ${durationLabel(elapsed)}${overrunMinutes ? ` · ${overrunMinutes}m overrun` : ""}`, "System event"), ...current.activity], exceptions: overrunMinutes ? [{ id: `EXC-${crypto.randomUUID().slice(0, 8)}`, employeeId: session.employeeId, date: today(), type: `${session.kind} overrun`, scheduled: `${session.allowedMinutes} minutes`, actual: `${elapsed} minutes · +${overrunMinutes}m`, status: "Open", remarks: "", history: [{ at: endedAt, actor: "System", action: "Exception recorded", note: "Actual start and end times retained." }] }, ...current.exceptions] : current.exceptions }));
  }
  function pauseBreak(session: BreakSession) {
    if (!state || session.pausedAt) return;
    const pausedAt = new Date().toISOString();
    update(current => ({ ...current, breaks: current.breaks.map(item => item.id === session.id ? { ...item, pausedAt, status: "Paused" } : item), activity: [activityEvent(session.employeeId, `${session.kind} paused`, "Break", `Paused at ${fmtTime(pausedAt)}.`, "System event"), ...current.activity] }));
  }
  function resumeBreak(session: BreakSession) {
    if (!state || !session.pausedAt) return;
    const resumedAt = new Date().toISOString();
    const pauseDuration = Math.max(0, Date.parse(resumedAt) - Date.parse(session.pausedAt));
    const expectedEndAt = new Date(Date.parse(session.expectedEndAt) + pauseDuration).toISOString();
    update(current => ({ ...current, breaks: current.breaks.map(item => item.id === session.id ? { ...item, expectedEndAt, pausedAt: undefined, pausedDurationMs: (item.pausedDurationMs ?? 0) + pauseDuration, status: "In Progress" } : item), activity: [activityEvent(session.employeeId, `${session.kind} resumed`, "Break", `Continues until ${fmtTime(expectedEndAt)}.`, "System event"), ...current.activity] }));
  }
  function saveSchedule() {
    if (!scheduleDraft || !state) return;
    if (clockMinutes(scheduleDraft.startTime) >= clockMinutes(scheduleDraft.endTime)) { showNotice("End time must be later than start time."); return; }
    update(current => {
      const previous = current.schedules.find(item => item.employeeId === scheduleDraft.employeeId) ?? scheduleDraft;
      const next = { ...scheduleDraft, source: "Employee override" as const };
      return { ...current, schedules: current.schedules.map(item => item.employeeId === scheduleDraft.employeeId ? next : item), scheduleHistory: [{ id: `SCH-${crypto.randomUUID().slice(0, 8)}`, employeeId: scheduleDraft.employeeId, changedAt: new Date().toISOString(), changedBy: activeProfileName, previous, next }, ...current.scheduleHistory], activity: [activityEvent(scheduleDraft.employeeId, "Working schedule updated", "Schedule", `${previous.startTime}–${previous.endTime} → ${next.startTime}–${next.endTime} · effective ${scheduleDraft.effectiveFrom}`, "Manual"), ...current.activity] };
    });
    const employee = activeEmployees.find(item => item.id === scheduleDraft.employeeId);
    if (state.notificationPreferences.scheduleUpdated) notify("Employee schedule updated", `${employee?.name ?? "Employee"} · ${scheduleDraft.startTime}–${scheduleDraft.endTime} IST.`, scheduleDraft.employeeId);
    setDialog(null); setScheduleDraft(null); showNotice("Working schedule saved.");
  }
  function openSchedule(employeeId: string) { const schedule = scheduleFor(employeeId); if (!schedule) return; if (!roleCanManage(role)) { setSelectedEmployeeId(employeeId); return; } setScheduleDraft({ ...schedule, workingDays: [...schedule.workingDays] }); setDialog("schedule"); }
  function reviewException(exception: ProductivityException, status: ProductivityException["status"]) {
    if (!state) return;
    if (!remarks.trim()) { showNotice("Add a review note before updating this exception."); return; }
    update(current => ({ ...current, exceptions: current.exceptions.map(item => item.id === exception.id ? { ...item, status, remarks: remarks.trim(), history: [...item.history, { at: new Date().toISOString(), actor: activeProfileName, action: status, note: remarks.trim() }] } : item) }));
    setDialog(null); setRemarks(""); showNotice(`Exception marked ${status.toLowerCase()}.`);
  }
  function requestCorrection() {
    if (!state || !ownEmployee || !correctionReason.trim() || !correctionProposed.trim()) { showNotice("Add the proposed value and a reason for the correction."); return; }
    const at = new Date().toISOString();
    const correction = { id: `CR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, employeeId: ownEmployee.id, eventId: `BRK-${Date.now()}`, field: correctionField, originalValue: correctionOriginal || "Not provided", proposedValue: correctionProposed, reason: correctionReason, requestedBy: activeProfileName, status: "Pending" as const, requestedAt: at, history: [{ at, actor: activeProfileName, action: "Correction requested" }] };
    update(current => ({ ...current, corrections: [correction, ...current.corrections] }));
    setDialog(null); setCorrectionOriginal(""); setCorrectionProposed(""); setCorrectionReason(""); showNotice("Correction request submitted. The original record remains unchanged.");
  }
  function reviewCorrection(id: string, status: "Approved" | "Declined") {
    if (!state || !correctionReviewNote.trim()) { showNotice("Add a review note before resolving this correction."); return; }
    const at = new Date().toISOString();
    update(current => ({ ...current, corrections: current.corrections.map(item => item.id === id ? { ...item, status, reviewedBy: activeProfileName, history: [...item.history, { at, actor: activeProfileName, action: `${status} · ${correctionReviewNote.trim()}` }] } : item) }));
    const correction = state.corrections.find(item => item.id === id);
    notify(`Correction request ${status.toLowerCase()}`, `${correction?.field} · original record retained.`, correction?.employeeId);
    setDialog(null); setCorrectionReviewNote(""); showNotice(`Correction request ${status.toLowerCase()}. Original activity was retained.`);
  }
  function applyLunchSchedule(meeting: Meeting | null, newStartTime: string, reason: string) {
    if (!state || (!ownEmployee && !meeting)) return;
    if (!reason.trim()) { showNotice("Add a reason before scheduling lunch."); return; }
    const targetEmployee = meeting ? activeEmployees.find(item => item.name === meeting.assignedTo) : ownEmployee;
    if (!targetEmployee) { showNotice("The employee assigned to this meeting could not be found."); return; }
    const employeeId = targetEmployee.id;
    const date = today();
    const employeeSchedule = state.schedules.find(item => item.employeeId === employeeId);
    const minutes = state.policy.lunchMinutes;
    const start = Date.parse(`${date}T${newStartTime}:00+05:30`);
    const end = start + minutes * 60_000;
    const shiftStart = employeeSchedule ? Date.parse(`${date}T${employeeSchedule.startTime}:00+05:30`) : 0;
    const shiftEnd = employeeSchedule ? Date.parse(`${date}T${employeeSchedule.endTime}:00+05:30`) : 0;
    if (!employeeSchedule || start < shiftStart || end > shiftEnd) { showNotice("Choose a lunch time within your working hours."); return; }
    if (start <= (now || Date.now())) { showNotice("Choose a future lunch time."); return; }
    if (state.breaks.some(item => item.employeeId === employeeId && item.kind === "Lunch" && dayStart(Date.parse(item.startAt)) === date)) { showNotice("Lunch has already started today."); return; }

    const firstBreak = state.breaks.find(item => item.employeeId === employeeId && item.kind === "First-half break" && dayStart(Date.parse(item.startAt)) === date);
    const firstBreakEnd = firstBreak?.endAt ? Date.parse(firstBreak.endAt) : Date.parse(`${date}T${state.policy.firstBreakTime}:00+05:30`) + state.policy.firstBreakMinutes * 60_000;
    if (start < firstBreakEnd + state.policy.minimumGapMinutes * 60_000) { showNotice("Keep the required gap after your first-half break."); return; }

    const dayMeetings = meetingsForEmployee(employeeId).filter(item => dayStart(Date.parse(item.startAt)) === date && !["Cancelled", "Postponed"].includes(item.status));
    const meetingConflict = dayMeetings.find(item => {
      const meetingStart = Date.parse(item.startAt);
      const meetingEnd = meetingStart + item.duration * 60_000;
      return start < meetingEnd && end > meetingStart;
    });
    if (meetingConflict) { showNotice("Choose a lunch time that does not overlap a meeting."); return; }
    if (meeting && !dayMeetings.some(item => item.id === meeting.id)) { showNotice("Choose a meeting scheduled for today."); return; }

    const secondStart = clockTime(clockMinutes(newStartTime) + minutes + state.policy.minimumGapMinutes);
    const secondEnd = clockMinutes(secondStart) + state.policy.secondBreakMinutes;
    if (secondEnd > clockMinutes(employeeSchedule.endTime)) { showNotice("This lunch time leaves no room for your second-half break."); return; }
    const secondStartAt = Date.parse(`${date}T${secondStart}:00+05:30`);
    const secondConflict = dayMeetings.find(item => {
      const meetingStart = Date.parse(item.startAt);
      const meetingEnd = meetingStart + item.duration * 60_000;
      return secondStartAt < meetingEnd && secondStartAt + state.policy.secondBreakMinutes * 60_000 > meetingStart;
    });
    if (secondConflict) { showNotice("Choose a lunch time that leaves your second-half break clear of meetings."); return; }

    const at = new Date().toISOString();
    const key = breakTimeOverrideKey(employeeId, date);
    const proposed = `Lunch · ${timeLabel(newStartTime)} · ${minutes} min`;
    update(current => ({
      ...current,
      breakScheduleOverrides: { ...current.breakScheduleOverrides, [key]: { ...current.breakScheduleOverrides?.[key], Lunch: newStartTime } },
      adjustments: [{ id: `ADJ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, employeeId, meetingId: meeting?.id ?? "", original: `Lunch · ${timeLabel(scheduledBreakTime(current, employeeId, "Lunch"))} · ${minutes} min`, proposed, reason: reason.trim(), status: "Approved", createdAt: at }, ...current.adjustments],
      activity: [activityEvent(employeeId, "Lunch schedule updated", "Break schedule", `${proposed} · ${reason.trim()} · second-half break ${timeLabel(secondStart)}`, "Manual"), ...current.activity],
    }));
    setDialog(null); setAdjustmentMeeting(null);
    notify("Lunch scheduled", `${timeLabel(newStartTime)}–${timeLabel(clockTime(clockMinutes(newStartTime) + minutes))}. Second-half break at ${timeLabel(secondStart)}.`, employeeId);
    showNotice(`Lunch scheduled for ${timeLabel(newStartTime)}. Your second-half break follows after the required gap.`);
  }
  function reviewAdjustment(id: string, status: "Approved" | "Declined") {
    if (!state || !adjustmentReviewNote.trim()) { showNotice("Add a review note before resolving this request."); return; }
    const at = new Date().toISOString();
    update(current => ({ ...current, adjustments: current.adjustments.map(item => item.id === id ? { ...item, status, reviewedBy: activeProfileName, history: [...(item.history ?? []), { at, actor: activeProfileName, action: status, note: adjustmentReviewNote.trim() }] } : item) }));
    setDialog(null); setAdjustmentReviewNote(""); showNotice(`Schedule adjustment ${status.toLowerCase()}. The original schedule is unchanged.`);
  }
  function savePolicy() {
    const secondBreakTime = clockTime(clockMinutes(policyDraft.lunchTime) + Number(policyDraft.lunchMinutes) + Number(policyDraft.minimumGapMinutes));
    const breakTimes = [policyDraft.firstBreakTime, policyDraft.lunchTime, secondBreakTime].map(clockMinutes);
    const breakDurations = [policyDraft.firstBreakMinutes, policyDraft.lunchMinutes, policyDraft.secondBreakMinutes].map(Number);
    if (!state || !policyDraft.name.trim() || clockMinutes(policyDraft.workingStart) >= clockMinutes(policyDraft.workingEnd) || !policyDraft.workingDays.length || breakTimes.some(time => time <= clockMinutes(policyDraft.workingStart) || time >= clockMinutes(policyDraft.workingEnd)) || breakTimes.some((time, index) => index > 0 && time <= breakTimes[index - 1]) || breakDurations.some(value => !Number.isFinite(value) || value <= 0) || !Number.isFinite(Number(policyDraft.minimumGapMinutes)) || Number(policyDraft.minimumGapMinutes) < 0 || !Number.isFinite(Number(policyDraft.breakEndingSoonMinutes)) || Number(policyDraft.breakEndingSoonMinutes) <= 0) { showNotice("Check the policy name, hours, ordered break times, durations and working days."); return; }
    const policy = { ...state.policy, ...policyDraft, secondBreakTime, firstBreakMinutes: Number(policyDraft.firstBreakMinutes), lunchMinutes: Number(policyDraft.lunchMinutes), secondBreakMinutes: Number(policyDraft.secondBreakMinutes), minimumGapMinutes: Number(policyDraft.minimumGapMinutes), breakEndingSoonMinutes: Number(policyDraft.breakEndingSoonMinutes), version: state.policy.version + 1, updatedAt: new Date().toISOString(), updatedBy: activeProfileName };
    update(current => ({ ...current, policyHistory: [current.policy, ...current.policyHistory], policy, schedules: current.schedules.map(schedule => schedule.source === "Policy" ? { ...schedule, startTime: policy.workingStart, endTime: policy.workingEnd, workingDays: policy.workingDays, effectiveFrom: policy.effectiveFrom } : schedule) }));
    const eventRules = [{ key: "breakEndingSoon", name: "Break ending soon", timing: `${policy.breakEndingSoonMinutes} minutes before` }, { key: "breakExceeded", name: "Break duration exceeded", timing: "When permitted duration expires" }, { key: "lunchEndingSoon", name: "Lunch ending soon", timing: `${policy.breakEndingSoonMinutes} minutes before` }, { key: "lunchExceeded", name: "Lunch duration exceeded", timing: "When permitted duration expires" }, { key: "scheduleUpdated", name: "Employee schedule updated", timing: "On schedule change" }, { key: "meetingConflict", name: "Meeting conflict detected", timing: "On conflict detection" }];
    updateNotifications(current => ({ ...current, rules: eventRules.reduce((rules, event) => {
      const id = `PROD-${event.key}`;
      const exists = rules.some(rule => rule.id === id);
      const next = { id, name: event.name, trigger: event.name, category: "HR" as const, condition: "Enabled in Employee Productivity policy", action: "Create an in-app notice and retain event history", recipients: role === "Employee" ? "Employee and authorized manager" : "Employee · HR · authorized manager", channel: "In-app", timing: event.timing, active: policyDraft.scope === "Organization" && state.notificationPreferences[event.key], protected: false, updatedAt: new Date().toISOString(), module: "Employee Productivity" };
      return exists ? rules.map(rule => rule.id === id ? { ...rule, ...next } : rule) : [...rules, next];
    }, [...current.rules]) }));
    notify("Productivity policy updated", `${policy.name} · version ${policy.version}.`);
    setDialog(null); showNotice("Policy saved. Previous policy settings remain in its version history.");
  }
  function toggleNotificationPreference(key: string, value: boolean) { update(current => ({ ...current, notificationPreferences: { ...current.notificationPreferences, [key]: value } })); }

  const employeeNavLabels: Partial<Record<Section, string>> = { Overview: "Dashboard", "Break & Lunch Management": "Breaks & Lunch", "Activity & Reports": "Activity & Reports" };
  const nav = <nav className="review-navigation prod-navigation" aria-label="Employee Productivity navigation">{visibleSections.map(item => <a key={item} className="review-overview-link" href={`/library/modules/productivity?view=${encodeURIComponent(item)}`} aria-current={section === item ? "page" : undefined} onClick={event => { event.preventDefault(); setPage(item); }}><span>{item === "Break & Lunch Management" ? "Breaks & Lunch" : role === "Employee" ? employeeNavLabels[item] ?? item : item}</span></a>)}</nav>;
  const meetingActivityActions = <div className="prod-page-actions"><Button size="small" variant={showMeetingFilters ? "primary" : "secondary"} iconOnly leadingIcon={RiFilter3Line} aria-label="Open meeting filters" title="Open meeting filters" aria-expanded={showMeetingFilters} onClick={() => setShowMeetingFilters(true)} /></div>;
  const title = section;

  return <DirectionProvider locale="en-US"><ReviewShell className="productivity-shell" moduleName="Employee Productivity" moduleDropdownLabelClassName="whitespace-nowrap text-caption-2-semibold tracking-tight" icon="clock" subtitle="Availability & workday" overviewHref="/library/modules/productivity?view=Overview" title={title} navigation={nav} moduleDropdown hideToolbar>
    <main className="prod-page flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 text-text-primary sm:p-6">
      {section !== "Activity & Reports" && section !== "Exceptions & Compliance" && <header className="prod-page-heading"><div><h2 className="text-title-2-medium">{role === "Employee" && section === "Overview" ? "Productivity dashboard" : section}</h2>{section !== "Overview" && sectionDescription(section, role) && <p className="mt-1 text-body-regular text-text-secondary">{sectionDescription(section, role)}</p>}</div><div className="flex items-center gap-2">{section === "Meeting & Calling Activity" ? meetingActivityActions : section === "Availability & Schedule" ? <Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" aria-label="Select date" type="date" value={dateFilter} onChange={setDateFilter} className="w-44" /> : section === "Break & Lunch Management" ? <Button variant="secondary" leadingIcon={RiCalendarEventLine} onClick={() => openAdjustmentRequest(null)}>Schedule lunch</Button> : role === "Employee" && section === "Overview" ? <><Button variant="secondary" leadingIcon={RiCalendarEventLine} onClick={() => { setDateFilter(today()); setPage("Activity & Reports", "Daily Activity"); }}>{new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${today()}T12:00:00+05:30`))}</Button><Button variant="secondary" leadingIcon={RiFileChartLine} onClick={() => setPage("Activity & Reports", "Productivity Reports")}>View reports</Button><Button variant="secondary" iconOnly leadingIcon={RiBarChartBoxLine} aria-label={showEmployeeOverviewMetrics ? "Hide quick overview" : "Show quick overview"} aria-pressed={showEmployeeOverviewMetrics} title={showEmployeeOverviewMetrics ? "Hide quick overview" : "Show quick overview"} onClick={() => setShowEmployeeOverviewMetrics(value => !value)} /></> : role !== "Employee" && section === "Overview" ? <Button variant="secondary" iconOnly leadingIcon={RiBarChartBoxLine} aria-label={showManagerOverviewMetrics ? "Hide overview" : "Show overview"} title={showManagerOverviewMetrics ? "Hide overview" : "Show overview"} aria-expanded={showManagerOverviewMetrics} aria-controls="manager-overview-summary" onClick={() => setShowManagerOverviewMetrics(value => !value)} /> : <>{section === "My Productivity" && !isReadOnly && <Button leadingIcon={RiEditLine} variant="secondary" onClick={() => { setStatusDraft(state?.statuses[ownEmployee?.id ?? ""] ?? "Available"); setStatusNote(""); setDialog("status"); }}>Update status</Button>}</>}</div></header>}
      {error && <div className="prod-notice is-error" role="alert">{error}</div>}{notice && <div className="prod-notice is-success" role="status"><RiCheckLine className="size-4" />{notice}</div>}
      {!ready || !state ? <section className="prod-panel p-8 text-body-regular text-text-secondary">Loading productivity workspace…</section> : <>
        {section === "Overview" && <Overview role={role} employee={ownEmployee} state={state} now={now} meetings={visibleMeetings} followUps={visibleFollowUps} employees={visibleEmployees} calls={calling.state?.calls ?? []} onOpenEmployee={setSelectedEmployeeId} onNavigate={page => setPage(page, page === "Activity & Reports" ? "Daily Activity" : undefined)} onOpenActivityDate={date => { setDateFilter(date); setPage("Activity & Reports", "Daily Activity"); }} onStartBreak={startBreak} onEndBreak={endBreak} activeBreak={activeBreak} showEmployeeMetrics={showEmployeeOverviewMetrics} showManagerMetrics={showManagerOverviewMetrics} onUpdateStatus={() => { setStatusDraft(state.statuses[ownEmployee?.id ?? ""] ?? "Available"); setStatusNote(""); setDialog("status"); }} />}
        {section === "My Productivity" && ownEmployee && <MyProductivity employee={ownEmployee} role={role} state={state} now={now} meetings={meetingsForEmployee(ownEmployee.id)} followUps={meetings.state.followUps.filter(item => item.assignedTo === ownEmployee.name)} activeBreak={activeBreak} onStartBreak={startBreak} onEndBreak={endBreak} onRequestCorrection={() => setDialog("correction")} />}
        {section === "Availability & Schedule" && ownEmployee && <AvailabilitySchedule employees={filteredEmployees} employee={ownEmployee} state={state} role={role} now={now} date={dateFilter} search={search} setSearch={setSearch} status={employeeFilter} setStatus={setEmployeeFilter} department={departmentFilter} setDepartment={setDepartmentFilter} team={teamFilter} setTeam={setTeamFilter} meetings={meetingsForEmployee(ownEmployee.id)} onSelectDate={setDateFilter} onOpenEmployee={setSelectedEmployeeId} onEditSchedule={openSchedule} onUpdateStatus={() => { setStatusDraft(state.statuses[ownEmployee.id] ?? "Available"); setStatusNote(""); setDialog("status"); }} onManageBreaks={() => setPage("Break & Lunch Management")} />}
        {section === "Break & Lunch Management" && ownEmployee && <BreakManagement employee={ownEmployee} role={role} state={state} now={now} activeBreak={activeBreak} onStart={startBreak} onEnd={endBreak} onPause={pauseBreak} onResume={resumeBreak} onStatusChange={changeStatus} />}
        {section === "Activity & Reports" && <div className="prod-content-stack prod-activity-reports"><header className="prod-page-heading prod-activity-reports-heading"><h2 className="text-title-2-medium">Activity &amp; Reports</h2><div className="prod-activity-reports-controls"><div className="prod-activity-reports-switch" role="tablist" aria-label="Activity and reports"><button type="button" role="tab" aria-selected={activityReportsTab === "activity"} onClick={() => setActivityTab("activity")}>Activity</button><button type="button" role="tab" aria-selected={activityReportsTab === "reports"} onClick={() => setActivityTab("reports")}>Reports</button></div>{(activityReportsTab === "activity" || role === "CEO / Super Admin" || role === "MIS / Operations") && <Button variant="secondary" leadingIcon={RiDownloadLine} onClick={openProductivityExport}>Export</Button>}{activityReportsTab === "activity" ? <div className="prod-report-actions">{(role === "Employee" || selectedEmployeeId) && <Button size="small" variant="secondary" iconOnly leadingIcon={RiFileEditLine} aria-label="Request a correction" title="Request a correction" onClick={() => setDialog("correction")} />}<Button size="small" variant={activityShowFilters ? "primary" : "secondary"} iconOnly leadingIcon={RiFilter3Line} aria-label="Open activity filters" title="Open activity filters" aria-expanded={activityShowFilters} onClick={() => setActivityShowFilters(true)} /></div> : <div className="prod-report-actions"><Button size="small" variant="secondary" iconOnly leadingIcon={RiBarChartBoxLine} aria-label={reportsShowSummary ? "Hide report overview" : "Show report overview"} title={reportsShowSummary ? "Hide report overview" : "Show report overview"} aria-expanded={reportsShowSummary} onClick={() => setReportsShowSummary(value => !value)} /><Button size="small" variant={reportsShowFilters ? "primary" : "secondary"} iconOnly leadingIcon={RiFilter3Line} aria-label="Open report filters" title="Open report filters" aria-expanded={reportsShowFilters} onClick={() => setReportsShowFilters(true)} /></div>}</div></header>{activityReportsTab === "activity" ? <DailyActivity employees={visibleEmployees} state={state} calls={calling.state?.calls ?? []} meetings={visibleMeetings} followUps={visibleFollowUps} date={dateFilter} setDate={setDateFilter} employeeId={role === "Employee" ? ownEmployee?.id ?? "" : activityEmployeeId || "all"} setEmployeeId={setActivityEmployeeId} showFilters={activityShowFilters} setShowFilters={setActivityShowFilters} onExportData={payload => { productivityExportRef.current = payload; }} /> : <ProductivityReports employees={visibleEmployees} state={state} meetings={visibleMeetings} followUps={visibleFollowUps} department={reportDepartment} setDepartment={setReportDepartment} team={reportTeam} setTeam={setReportTeam} showSummary={reportsShowSummary} showFilters={reportsShowFilters} setShowFilters={setReportsShowFilters} onExportData={payload => { productivityExportRef.current = payload; }} />}</div>}
        {section === "Meeting & Calling Activity" && <MeetingCallingActivity state={state} meetings={visibleMeetings} followUps={visibleFollowUps} filtersOpen={showMeetingFilters} setFiltersOpen={setShowMeetingFilters} onOpenAdjustment={openAdjustmentRequest} />}
        {section === "Exceptions & Compliance" && <ExceptionsCompliance employees={visibleEmployees} state={state} canReview={roleCanManage(role)} onReview={id => { setSelectedExceptionId(id); setRemarks(""); setDialog("exception"); }} onCorrection={id => { setSelectedCorrectionId(id); setCorrectionReviewNote(""); setDialog("correction-review"); }} onAdjustment={id => { setSelectedAdjustmentId(id); setAdjustmentReviewNote(""); setDialog("adjustment-review"); }} />}
        {section === "Productivity Policies" && roleCanManage(role) && <ProductivityPolicies state={state} draft={policyDraft} setDraft={setPolicyDraft} onSave={savePolicy} onToggleNotification={toggleNotificationPreference} onOpenAdjustment={openAdjustmentRequest} meetings={visibleMeetings} />}
      </>}
    </main>
    <Modal isOpen={exportOpen} onOpenChange={setExportOpen} size="lg" className="prod-export-modal">
      <ModalHeader className="prod-export-header" title="Export report" description={`${exportPayload?.title ?? "Productivity report"} · ${exportPayload?.scope ?? "Current view"}`} />
      <ModalBody className="prod-export-body">
        <section className="prod-export-formats"><h3>File format</h3><div role="radiogroup" aria-label="File format">{(["xlsx", "csv", "pdf"] as const).map(format => <button key={format} type="button" role="radio" aria-checked={exportFormat === format} tabIndex={exportFormat === format ? 0 : -1} className={exportFormat === format ? "is-selected" : ""} onClick={() => setExportFormat(format)}><RiDownloadLine aria-hidden="true" /><span><strong>{format === "xlsx" ? "Excel" : format.toUpperCase()}</strong><small>.{format}</small></span></button>)}</div></section>
        <section className="prod-export-summary"><strong>{exportPayload?.rows.length ?? 0} records · {exportColumns.length} columns</strong><p>Filtered rows from the selected {activityReportsTab === "activity" ? "activity category" : "productivity report"} will be included.</p><div><span>Date range</span><strong>{exportPayload?.scope ?? "Current view"}</strong></div></section>
        <section className="prod-export-columns"><header><div><h3>Select columns</h3><p>{exportColumns.length} of {exportPayload?.headers.length ?? 0} selected</p></div><Checkbox isSelected={!!exportPayload?.headers.length && exportColumns.length === exportPayload.headers.length} onChange={checked => setExportColumns(checked ? exportPayload?.headers ?? [] : [])}>Select all</Checkbox></header><div>{(exportPayload?.headers ?? []).map(column => <Checkbox key={column} isSelected={exportColumns.includes(column)} onChange={checked => setExportColumns(previous => checked ? [...new Set([...previous, column])] : previous.filter(item => item !== column))}>{column}</Checkbox>)}</div></section>
      </ModalBody>
      <ModalFooter className="prod-export-footer"><span>{exportPayload?.rows.length ?? 0} records · {exportColumns.length} columns</span><div><Button variant="secondary" onClick={() => setExportOpen(false)}>Cancel</Button><Button leadingIcon={RiDownloadLine} disabled={!exportPayload?.rows.length || !exportColumns.length} onClick={() => { if (!exportPayload) return; const indexes = exportPayload.headers.flatMap((column, index) => exportColumns.includes(column) ? [index] : []); const headers = indexes.map(index => exportPayload.headers[index]); const rows = exportPayload.rows.map(row => indexes.map(index => row[index] ?? "")); const filename = exportPayload.filename; if (exportFormat === "xlsx") downloadXlsx(`${filename}.xlsx`, exportPayload.title, [headers, ...rows]); else if (exportFormat === "csv") downloadProductivityCsv(`${filename}.csv`, [headers, ...rows]); else downloadProductivityPdf(`${filename}.pdf`, [exportPayload.title, `Date range: ${exportPayload.scope}`, "", headers.join(" | "), ...rows.map(row => row.join(" | "))]); setExportOpen(false); }}>{`Download ${exportFormat.toUpperCase()}`}</Button></div></ModalFooter>
    </Modal>
    {selectedEmployeeId && state && <EmployeeDrawer employee={activeEmployees.find(item => item.id === selectedEmployeeId)} state={state} meetings={meetingsForEmployee(selectedEmployeeId)} followUps={meetings.state.followUps.filter(item => item.assignedTo === activeEmployees.find(user => user.id === selectedEmployeeId)?.name)} calls={calling.state?.calls ?? []} now={now} onClose={() => setSelectedEmployeeId("")} onViewReport={() => { setActivityEmployeeId(selectedEmployeeId); setSelectedEmployeeId(""); setDateFilter(today()); setPage("Activity & Reports", "Daily Activity"); }} />}
    {dialog && state && <ProductivityDialog kind={dialog} employee={scheduleDraft ? activeEmployees.find(item => item.id === scheduleDraft.employeeId) : ownEmployee} schedule={scheduleDraft} setSchedule={setScheduleDraft} policy={state.policy} productivityState={state} meetings={visibleMeetings} statusDraft={statusDraft} setStatusDraft={setStatusDraft} statusNote={statusNote} setStatusNote={setStatusNote} correctionField={correctionField} setCorrectionField={setCorrectionField} correctionOriginal={correctionOriginal} setCorrectionOriginal={setCorrectionOriginal} correctionProposed={correctionProposed} setCorrectionProposed={setCorrectionProposed} correctionReason={correctionReason} setCorrectionReason={setCorrectionReason} correction={state.corrections.find(item => item.id === selectedCorrectionId)} exception={state.exceptions.find(item => item.id === selectedExceptionId)} adjustment={state.adjustments.find(item => item.id === selectedAdjustmentId)} remarks={remarks} setRemarks={setRemarks} correctionReviewNote={correctionReviewNote} setCorrectionReviewNote={setCorrectionReviewNote} adjustmentReviewNote={adjustmentReviewNote} setAdjustmentReviewNote={setAdjustmentReviewNote} adjustmentMeeting={adjustmentMeeting} setAdjustmentMeeting={setAdjustmentMeeting} currentLunchTime={state.breakScheduleOverrides?.[breakTimeOverrideKey(adjustmentMeeting ? profileEmployeeId(adjustmentMeeting.assignedTo) : ownEmployee?.id ?? "")]?.Lunch ?? state.policy.lunchTime} onClose={() => { setDialog(null); setScheduleDraft(null); }} onSaveSchedule={saveSchedule} onSaveStatus={() => changeStatus(statusDraft, statusNote)} onReviewException={reviewException} onReviewCorrection={reviewCorrection} onReviewAdjustment={reviewAdjustment} onRequestCorrection={requestCorrection} onApplyLunch={applyLunchSchedule} />}
  </ReviewShell></DirectionProvider>;
}

function downloadProductivityCsv(filename: string, table: string[][]) {
  const cell = (value: string) => `"${String(value).replaceAll('"', '""')}"`;
  const csv = table.map(row => row.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadProductivityPdf(filename: string, lines: string[]) {
  const wrapped = lines.flatMap(line => {
    const words = line.replace(/[^\x20-\x7E]/g, "?").split(/\s+/);
    const output: string[] = []; let current = "";
    for (const word of words) { if (current && `${current} ${word}`.length > 92) { output.push(current); current = word; } else current = current ? `${current} ${word}` : word; }
    if (current) output.push(current);
    return output;
  });
  const stream = ["BT", "/F1 10 Tf", "42 800 Td", "14 TL", ...wrapped.map((line, index) => `${index ? "T* " : ""}(${line.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)")}) Tj`), "ET"].join("\n");
  const streamLength = new TextEncoder().encode(stream).length;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", `<< /Length ${streamLength} >>\nstream\n${stream}\nendstream`];
  let pdf = "%PDF-1.4\n"; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(new TextEncoder().encode(pdf).length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sectionDescription(section: Section, role: RoleView) {
  if (section === "Overview") return "";
  if (section === "Break & Lunch Management") return role === "Employee" ? "Your scheduled breaks, recorded time and previous sessions." : role === "MIS / Operations" ? "Review team break schedules, recorded time and exceptions." : "Manage team break schedules, recorded time and exceptions.";
  if (section === "Activity & Reports") return role === "Employee" ? "Your recorded workday events and activity." : "Recorded workday activity and reports across your authorized scope.";
  if (section === "Meeting & Calling Activity") return "";
  const descriptions: Partial<Record<Section, string>> = { "My Productivity": "Your working status, breaks and connected CRM activity.", "Availability & Schedule": "Clear working hours. A coordinated team.", "Break & Lunch Management": "Your scheduled breaks, recorded time and previous sessions.", "Activity & Reports": "Recorded workday events and filterable reports from schedules and activity.", "Productivity Policies": "Working hours, break entitlements and notification rules." };
  return descriptions[section] ?? "";
}

function Metric({ label, value, onClick }: { label: string; value: string | number; note: string; onClick?: () => void }) {
  return onClick ? <button type="button" className="prod-metric text-start" onClick={onClick}><span>{label}</span><strong>{value}</strong></button> : <article className="prod-metric"><span>{label}</span><strong>{value}</strong></article>;
}
function Panel({ title, action, children, className }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={cx("prod-panel", className)}>{(title || action) && <header className="prod-panel-header">{title && <h3>{title}</h3>}{action}</header>}{children}</section>;
}
function ProductivityEmptyState({ message, className }: { message: string; className?: string }) {
  return <div className={cx("prod-empty-state", className)} role="status">
    <span className="prod-empty-illustration" aria-hidden="true">
      <svg viewBox="0 0 72 64" fill="none">
        <g className="prod-empty-page">
          <path className="prod-empty-paper" d="M22 9.75h21l12 12V49a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4V13.75a4 4 0 0 1 4-4Z" />
          <path className="prod-empty-fold" d="M43 10v12h12" />
          <path className="prod-empty-lines" d="M27 29h18M27 36h18M27 43h11" />
        </g>
        <path className="prod-empty-spark" d="M59 12v10m-5-5h10M12 38v7m-3.5-3.5h7" />
      </svg>
    </span>
    <p>{message}</p>
  </div>;
}
function ProductivityTable<T>({ ariaLabel, columns, rows, rowKey, renderCell, onRowAction, className, columnWidths }: { ariaLabel: string; columns: { id: string; name: string }[]; rows: T[]; rowKey: (row: T) => string; renderCell: (row: T, column: string) => React.ReactNode; onRowAction?: (row: T) => void; className?: string; columnWidths?: Record<string, number> }) {
  return <div className={cx("prod-table-wrap prod-managed-table", className)}><DataTable ariaLabel={ariaLabel} headers={columns.map(column => column.name)} columnWidthFor={index => columnWidths?.[columns[index]?.id]}>{rows.length ? rows.map(row => <tr key={rowKey(row)} onClick={onRowAction ? () => onRowAction(row) : undefined} onKeyDown={onRowAction ? event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onRowAction(row); } } : undefined} tabIndex={onRowAction ? 0 : undefined}>{columns.map(column => <td key={column.id}>{renderCell(row, column.id)}</td>)}</tr>) : <tr><td colSpan={columns.length}><ProductivityEmptyState message="Nothing to show" /></td></tr>}</DataTable></div>;
}
function StatusBadge({ status }: { status: string }) { return <span className={cx("prod-status", `prod-status-${status.toLowerCase().replaceAll(" ", "-")}`)}><span className="status-dot" />{status}</span>; }
function breakUsed(breaks: BreakSession[], employeeId: string, kind: BreakKind, now: number) {
  return breaks.filter(item => item.employeeId === employeeId && item.kind === kind && dayStart(Date.parse(item.startAt)) === today()).reduce((total, item) => {
    const end = item.pausedAt ? Date.parse(item.pausedAt) : Date.parse(item.endAt ?? new Date(now).toISOString());
    const paused = item.pausedDurationMs ?? 0;
    return total + Math.max(0, end - Date.parse(item.startAt) - paused) / 60_000;
  }, 0);
}

function TeamOverview({ role, employee, employees, state, now, meetings, followUps, calls, onNavigate, onOpenEmployee, showMetrics }: { role: RoleView; employee?: typeof initialUsers[number]; employees: typeof initialUsers; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; now: number; meetings: Meeting[]; followUps: ReturnType<typeof useMeetings>["state"]["followUps"]; calls: CallRecord[]; onNavigate: (section: Section) => void; onOpenEmployee: (employeeId: string) => void; showMetrics: boolean }) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const teamAvailabilityFade = useScrollFade();
  const teamTasksFade = useScrollFade();
  const teamIds = new Set(employees.map(item => item.id));
  const teamNames = new Set(employees.map(item => item.name));
  const todayKey = today();
  const todayCalls = calls.filter(item => teamIds.has(item.employeeId) && dayStart(Date.parse(item.startedAt)) === todayKey);
  const todayMeetings = meetings.filter(item => (teamNames.has(item.assignedTo) || item.participants.some(name => teamNames.has(name))) && dayStart(Date.parse(item.startAt)) === todayKey && !["Cancelled", "Postponed"].includes(item.status));
  const teamFollowUps = followUps.filter(item => teamNames.has(item.assignedTo) && item.status !== "Cancelled");
  const completedTasks = teamFollowUps.filter(item => item.status === "Completed").length;
  const pendingTasks = teamFollowUps.filter(item => item.status === "Pending").length;
  const taskProgress = teamFollowUps.length ? Math.round(completedTasks / teamFollowUps.length * 100) : 0;
  const breakMinutes = employees.reduce((total, member) => total + breakKinds.reduce((used, kind) => used + breakUsed(state.breaks, member.id, kind, now), 0), 0);
  const allowedBreakMinutes = employees.length * (state.policy.firstBreakMinutes + state.policy.lunchMinutes + state.policy.secondBreakMinutes);
  const statusEvents = state.statusHistory.filter(item => teamIds.has(item.employeeId)).map(item => ({ id: item.id, at: item.at, employeeId: item.employeeId, title: `Status updated · ${item.status}`, detail: item.note || item.source }));
  const activityEvents = state.activity.filter(item => teamIds.has(item.employeeId)).map(item => ({ id: item.id, at: item.at, employeeId: item.employeeId, title: item.title, detail: item.detail }));
  const recentEvents = [...statusEvents, ...activityEvents].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 4);
  const upcomingMeetings = todayMeetings.filter(item => Date.parse(item.startAt) >= now).map(item => ({ id: item.id, at: item.startAt, title: item.title, detail: `Meeting · ${item.location || item.category}` }));
  const upcomingTasks = teamFollowUps.filter(item => item.status === "Pending" && dayStart(Date.parse(item.dueAt)) === todayKey && Date.parse(item.dueAt) >= now).map(item => ({ id: item.id, at: item.dueAt, title: item.title, detail: `${item.linkType} follow-up · ${item.assignedTo}` }));
  const upcoming = [...upcomingMeetings, ...upcomingTasks].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 5);
  const trend = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now);
    date.setDate(date.getDate() - (5 - index));
    const key = dayStart(date.getTime());
    return { key, label: index === 5 ? "Today" : new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(date), count: calls.filter(item => teamIds.has(item.employeeId) && item.status === "Connected" && dayStart(Date.parse(item.startedAt)) === key).length };
  });
  const maxCalls = Math.max(1, ...trend.map(item => item.count));
  const filteredEmployees = employees.filter(item => (statusFilter === "all" || (state.statuses[item.id] ?? "Offline") === statusFilter) && `${item.name} ${item.department} ${item.team}`.toLowerCase().includes(query.trim().toLowerCase()));
  const scopeLabel = role === "Reporting Manager" ? employee?.team || employee?.department || "Your team" : role === "HR" ? "HR · all employees" : role === "MIS / Operations" ? "Operations · all employees" : "Organization · all employees";
  const availabilityTitle = role === "Reporting Manager" ? "Team availability" : role === "HR" ? "Workforce availability" : role === "MIS / Operations" ? "Operations availability" : "Organization availability";
  const columns = [{ id: "employee", name: "Employee" }, { id: "status", name: "Current status" }, { id: "calls", name: "Calls" }, { id: "meetings", name: "Meetings" }, { id: "return", name: "Expected return" }];
  return <div className={cx("prod-content-stack prod-manager-dashboard", showMetrics && "has-summary")}>
    <div id="manager-overview-summary">{showMetrics && <section className="prod-dashboard-summary prod-manager-summary" aria-label="Team productivity summary">
      <article className="prod-manager-kpi"><svg viewBox="0 0 360 80" preserveAspectRatio="none" aria-hidden="true"><path className="prod-manager-kpi-wave-back" d="M-8 48 C38 22 66 60 112 44 S190 26 236 45 S312 59 368 30 V88 H-8Z"/><path className="prod-manager-kpi-wave-front" d="M-8 59 C40 42 74 67 124 54 S200 40 250 55 S322 65 368 48 V88 H-8Z"/></svg><span><RiPhoneLine />Today’s calls</span><strong>{todayCalls.length}</strong></article>
      <article className="prod-manager-kpi"><svg viewBox="0 0 360 80" preserveAspectRatio="none" aria-hidden="true"><path className="prod-manager-kpi-wave-back" d="M-8 48 C38 22 66 60 112 44 S190 26 236 45 S312 59 368 30 V88 H-8Z"/><path className="prod-manager-kpi-wave-front" d="M-8 59 C40 42 74 67 124 54 S200 40 250 55 S322 65 368 48 V88 H-8Z"/></svg><span><RiCalendarEventLine />Meetings today</span><strong>{todayMeetings.filter(item => item.status === "MOM submitted").length}</strong></article>
      <article className="prod-manager-kpi"><svg viewBox="0 0 360 80" preserveAspectRatio="none" aria-hidden="true"><path className="prod-manager-kpi-wave-back" d="M-8 48 C38 22 66 60 112 44 S190 26 236 45 S312 59 368 30 V88 H-8Z"/><path className="prod-manager-kpi-wave-front" d="M-8 59 C40 42 74 67 124 54 S200 40 250 55 S322 65 368 48 V88 H-8Z"/></svg><span><RiCupLine />Break time</span><strong>{durationLabel(Math.floor(breakMinutes))}</strong></article>
      <article className="prod-manager-kpi"><svg viewBox="0 0 360 80" preserveAspectRatio="none" aria-hidden="true"><path className="prod-manager-kpi-wave-back" d="M-8 48 C38 22 66 60 112 44 S190 26 236 45 S312 59 368 30 V88 H-8Z"/><path className="prod-manager-kpi-wave-front" d="M-8 59 C40 42 74 67 124 54 S200 40 250 55 S322 65 368 48 V88 H-8Z"/></svg><span><RiCheckLine />Pending follow-ups</span><strong>{pendingTasks}</strong></article>
    </section>}</div>
    <div className="prod-manager-top">
      <Panel title={`${availabilityTitle} · ${employees.length}`} action={<div className="prod-manager-team-controls"><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary placeholder:text-text-placeholder" aria-label="Search team members" placeholder="Search team members" value={query} onChange={setQuery} className="min-w-0 flex-1" /><Select aria-label="Filter by team status" selectedKey={statusFilter} onSelectionChange={key => setStatusFilter(String(key))} className="w-40 shrink-0" triggerClassName="bg-background-primary-default text-text-primary"><SelectItem id="all">All statuses</SelectItem>{statusOptions.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select></div>} className="prod-manager-team">
        <div className="prod-manager-table-region"><div className="prod-manager-table-scroll" onScroll={teamAvailabilityFade.onScroll}><ProductivityTable ariaLabel="Team availability" columns={columns} rows={filteredEmployees} rowKey={item => item.id} renderCell={(item, column) => column === "employee" ? <div className="prod-table-person"><Avatar personName={item.name} size="sm" /><span><strong>{item.name}{item.id === employee?.id ? " (you)" : ""}</strong><small>{item.designation} · {item.team}</small></span></div> : column === "status" ? <span><StatusBadge status={state.statuses[item.id] ?? "Offline"}/><small className="prod-cell-secondary">Since {fmtTime(state.statusHistory.find(event => event.employeeId === item.id)?.at)}</small></span> : column === "calls" ? <span>{todayCalls.filter(call => call.employeeId === item.id).length}<small className="prod-cell-secondary">{durationLabel(Math.floor(todayCalls.filter(call => call.employeeId === item.id && call.status === "Connected").reduce((sum, call) => sum + call.durationSeconds, 0) / 60))} talk</small></span> : column === "meetings" ? <span>{todayMeetings.filter(meeting => meeting.assignedTo === item.name || meeting.participants.includes(item.name)).length}<small className="prod-cell-secondary">scheduled</small></span> : (() => { const active = state.breaks.find(session => session.employeeId === item.id && !session.endAt); return active ? <span>{fmtTime(active.expectedEndAt)}<small className="prod-cell-secondary">{Date.parse(active.expectedEndAt) < now ? "Overdue" : "Expected"}</small></span> : "—"; })()} onRowAction={item => onOpenEmployee(item.id)} /></div><ScrollFade progress={teamAvailabilityFade.progress} surfaceClassName="from-background-primary-default" /></div>
        <footer className="prod-manager-team-footer">{filteredEmployees.length} of {employees.length} employees · {scopeLabel}</footer>
      </Panel>
      <div className="prod-manager-side">
        <Panel title="Team task progress" action={<strong className="prod-manager-percent">{taskProgress}%</strong>} className="prod-manager-progress-panel">
          <p className="prod-manager-copy">{completedTasks} of {teamFollowUps.length} follow-ups completed today</p><div className="prod-progress"><span style={{ width: `${taskProgress}%` }} /></div>
          <div className="prod-manager-task-region"><div className="prod-manager-task-list" onScroll={teamTasksFade.onScroll}>{teamFollowUps.length ? employees.map(member => { const tasks = teamFollowUps.filter(item => item.assignedTo === member.name); const done = tasks.filter(item => item.status === "Completed").length; return <div className="prod-manager-task-row" key={member.id}><Avatar personName={member.name} size="xs"/><strong>{member.name}</strong><div className="prod-progress"><span style={{ width: `${tasks.length ? done / tasks.length * 100 : 0}%` }}/></div><span>{done}/{tasks.length}</span></div>; }) : <ProductivityEmptyState message="No follow-ups yet" />}</div><ScrollFade progress={teamTasksFade.progress} surfaceClassName="from-background-primary-default" /></div>
          <footer className="prod-dashboard-panel-footer"><span>{pendingTasks} pending follow-ups</span><Link href="/library/modules/meetings">View tasks</Link></footer>
        </Panel>
      </div>
    </div>
    <div className="prod-manager-lower">
      <Panel title="Team activity trend" className="prod-dashboard-trend"><p>Connected calls · last six days</p>{trend.every(item => item.count === 0) ? <ProductivityEmptyState message="No call activity yet" /> : <div className="prod-dashboard-chart">{trend.map(item => <div className={cx("prod-dashboard-chart-day", item.key === todayKey && "is-today")} key={item.key}><strong>{item.count || ""}</strong><span><i style={{ height: `${Math.max(item.count ? 8 : 0, item.count / maxCalls * 100)}%` }}/></span><small>{item.label}</small></div>)}</div>}</Panel>
      <Panel title="Recent employee activity" className="prod-dashboard-recent"><p>Latest recorded updates</p><div className="prod-dashboard-recent-list">{recentEvents.map(item => <div key={item.id}><span className="prod-dashboard-task-icon"><RiTimeLine/></span><div><strong>{employees.find(person => person.id === item.employeeId)?.name}</strong><small>{item.title} · {item.detail}</small></div><time>{fmtTime(item.at)}</time></div>)}{!recentEvents.length && <ProductivityEmptyState message="No recent activity" />}</div><footer className="prod-dashboard-panel-footer"><span>{scopeLabel}</span><button type="button" onClick={() => onNavigate("Activity & Reports")}>View activity</button></footer></Panel>
      <Panel title="Upcoming team schedule" className="prod-dashboard-upcoming"><p>{upcomingMeetings.length} meetings · {pendingTasks} follow-ups</p><div className="prod-dashboard-upcoming-list">{upcoming.map(item => <div key={item.id}><time>{fmtTime(item.at)}</time><i/><span><strong>{item.title}</strong><small>{item.detail}</small></span></div>)}{!upcoming.length && <ProductivityEmptyState message="Nothing scheduled today" />}</div><footer className="prod-dashboard-panel-footer"><span>{upcoming.length} items shown</span><button type="button" onClick={() => onNavigate("Activity & Reports")}>Schedules</button></footer></Panel>
    </div>
  </div>;
}

function Overview({ role, employee, state, now, meetings, followUps, employees, calls, onNavigate, onOpenActivityDate, onStartBreak, onEndBreak, activeBreak, showEmployeeMetrics, showManagerMetrics, onUpdateStatus, onOpenEmployee }: { role: RoleView; employee?: typeof initialUsers[number]; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; now: number; meetings: Meeting[]; followUps: ReturnType<typeof useMeetings>["state"]["followUps"]; employees: typeof initialUsers; calls: CallRecord[]; onNavigate: (section: Section) => void; onOpenActivityDate: (date: string) => void; onStartBreak: (kind: BreakKind) => void; onEndBreak: (session: BreakSession) => void; activeBreak?: BreakSession; showEmployeeMetrics: boolean; showManagerMetrics: boolean; onUpdateStatus: () => void; onOpenEmployee: (employeeId: string) => void }) {
  if (role === "Employee" && employee) return <EmployeeOverview employee={employee} state={state} now={now} meetings={meetings} followUps={followUps} onNavigate={onNavigate} onOpenActivityDate={onOpenActivityDate} activeBreak={activeBreak} showMetrics={showEmployeeMetrics} onUpdateStatus={onUpdateStatus} />;
  if (role !== "Employee") return <TeamOverview role={role} employee={employee} employees={employees} state={state} now={now} meetings={meetings} followUps={followUps} calls={calls} onNavigate={onNavigate} onOpenEmployee={onOpenEmployee} showMetrics={showManagerMetrics} />;
  const data = employees.map(item => ({ employee: item, status: state.statuses[item.id] ?? "Offline" }));
  const counts = statusOptions.map(status => ({ status, count: data.filter(item => item.status === status).length }));
  const openExceptions = state.exceptions.filter(item => item.status !== "Reviewed").length;
  return <div className="prod-content-stack">
    <div className="prod-metrics-grid">{[{ label: "Employees in scope", value: data.length, note: "Active CRM employees", section: "Activity & Reports" as Section }, ...counts.slice(0, 6).map(item => ({ label: item.status, value: item.count, note: item.status === "Offline" ? "Not currently reporting status" : "Status records in preview", section: "Activity & Reports" as Section })), { label: "Schedule exceptions", value: openExceptions, note: "Open or awaiting review", section: "Exceptions & Compliance" as Section }].map(item => <Metric key={item.label} label={item.label} value={item.value} note={item.note} onClick={() => onNavigate(item.section)} />)}</div>
    <div className="prod-two-column">
      <Panel title="Team availability" action={<Button size="small" variant="secondary" onClick={() => onNavigate("Break & Lunch Management")}>View breaks</Button>}><div className="prod-availability-list">{data.slice(0, 6).map(({ employee: item, status }) => <button type="button" key={item.id} onClick={() => onNavigate("Break & Lunch Management")}><Avatar personName={item.name} size="sm" /><span className="prod-availability-person"><strong>{item.name}</strong><small>{item.team || item.department} · {item.department}</small></span><StatusBadge status={status} /><span className="prod-updated">{fmtTime(state.statusHistory.find(event => event.employeeId === item.id)?.at)}</span></button>)}</div></Panel>
      <Panel title="Today's activity" action={<Button size="small" variant="secondary" onClick={() => onNavigate("Activity & Reports")}>Daily activity</Button>}><div className="prod-activity-list">{state.activity.slice(0, 6).map(event => <ActivityRow key={event.id} event={event} employeeName={activeEmployees.find(item => item.id === event.employeeId)?.name ?? "Employee"} />)}</div></Panel>
    </div>
    <div className="prod-two-column">
      <Panel title="Meetings & follow-ups" action={<Link className="prod-text-link" href="/library/modules/meetings">Open Meetings & Follow-ups <RiArrowRightSLine className="size-4" /></Link>}><div className="prod-summary-lines"><div><span>CRM meetings in scope</span><strong>{meetings.length}</strong></div><div><span>Upcoming / scheduled</span><strong>{meetings.filter(item => ["Scheduled", "Pending sync", "Rescheduled"].includes(item.status)).length}</strong></div><div><span>Pending follow-ups</span><strong>{followUps.filter(item => item.status === "Pending").length}</strong></div><div className="prod-quiet-note">Scheduled meetings are shown from the CRM. A scheduled record does not confirm attendance.</div></div></Panel>
      <Panel title="Break compliance" action={<Button size="small" variant="secondary" onClick={() => onNavigate("Exceptions & Compliance")}>Review exceptions</Button>}><div className="prod-summary-lines"><div><span>Breaks recorded today</span><strong>{state.breaks.filter(item => dayStart(Date.parse(item.startAt)) === today()).length}</strong></div><div><span>Overruns recorded</span><strong>{state.breaks.filter(item => item.status === "Overrun").length}</strong></div><div><span>Exceptions for review</span><strong>{openExceptions}</strong></div><div className="prod-quiet-note">Exceptions are objective records and need manager review.</div></div></Panel>
    </div>
    <div className="prod-integration-row"><RiInformationLine className="size-4" /><span>Calling status is not connected to a calling provider. No live calls or call durations are inferred here.</span><Link href="/library/modules/calling">Calling Management <RiArrowRightSLine className="size-4" /></Link></div>
  </div>;
}

function EmployeeOverview({ employee, state, now, meetings, followUps, onNavigate, onOpenActivityDate, activeBreak, showMetrics, onUpdateStatus }: { employee: typeof initialUsers[number]; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; now: number; meetings: Meeting[]; followUps: ReturnType<typeof useMeetings>["state"]["followUps"]; onNavigate: (section: Section) => void; onOpenActivityDate: (date: string) => void; activeBreak?: BreakSession; showMetrics: boolean; onUpdateStatus: () => void }) {
  const [trendMetric, setTrendMetric] = useState("All recorded activity");
  const taskListFade = useScrollFade();
  const schedule = state.schedules.find(item => item.employeeId === employee.id)!;
  const status = state.statuses[employee.id] ?? "Offline";
  const elapsed = Math.max(0, (now - Date.parse(`${today()}T${schedule.startTime}:00+05:30`)) / 60_000);
  const employeeFollowUps = followUps.filter(item => item.assignedTo === employee.name && item.status !== "Cancelled").sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  const completedFollowUps = employeeFollowUps.filter(item => item.status === "Completed").length;
  const pendingFollowUps = employeeFollowUps.filter(item => item.status === "Pending");
  const progress = employeeFollowUps.length ? Math.round(completedFollowUps / employeeFollowUps.length * 100) : 0;
  const breakMinutes = Math.floor(breakKinds.reduce((total, kind) => total + breakUsed(state.breaks, employee.id, kind, now), 0));
  const allowedBreakMinutes = state.policy.firstBreakMinutes + state.policy.lunchMinutes + state.policy.secondBreakMinutes;
  const todayMeetings = meetings.filter(item => dayStart(Date.parse(item.startAt)) === today() && !["Cancelled", "Postponed"].includes(item.status));
  const recentEvents = [
    ...state.activity.filter(item => item.employeeId === employee.id).map(item => ({ id: item.id, at: item.at, title: item.title, detail: item.detail })),
    ...state.statusHistory.filter(item => item.employeeId === employee.id).map(item => ({ id: item.id, at: item.at, title: `Status updated · ${item.status}`, detail: item.note || item.source })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 4);
  const activityRecords = [
    ...state.activity.filter(item => item.employeeId === employee.id).map(item => ({ at: item.at, category: "Work events" })),
    ...state.statusHistory.filter(item => item.employeeId === employee.id).map(item => ({ at: item.at, category: "Status updates" })),
  ];
  const [year, month, day] = today().split("-").map(Number);
  const activityDates = Array.from({ length: 35 }, (_, offset) => {
    const date = new Date(Date.UTC(year, month - 1, day - offset));
    return { date: date.toISOString().slice(0, 10), weekday: date.getUTCDay() };
  }).filter(item => schedule.workingDays.includes(item.weekday)).slice(0, 6).reverse().map(item => ({
    ...item,
    count: activityRecords.filter(record => dayStart(Date.parse(record.at)) === item.date && (trendMetric === "All recorded activity" || record.category === trendMetric)).length,
  }));
  const activityTotal = activityDates.reduce((total, item) => total + item.count, 0);
  const maxActivity = Math.max(1, ...activityDates.map(item => item.count));
  const upcomingMeetings = meetings.filter(item => dayStart(Date.parse(item.startAt)) === today() && Date.parse(item.startAt) >= now && !["Cancelled", "Postponed"].includes(item.status));
  const upcomingFollowUps = pendingFollowUps.filter(item => dayStart(Date.parse(item.dueAt)) === today() && Date.parse(item.dueAt) >= now);
  const upcomingItems = [
    ...upcomingMeetings.map(item => ({ id: item.id, at: item.startAt, title: item.title, detail: item.location || item.category, kind: "meeting" })),
    ...upcomingFollowUps.map(item => ({ id: item.id, at: item.dueAt, title: item.title, detail: `${item.linkType} follow-up · ${item.priority} priority`, kind: "follow-up" })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 4);
  return <div className="prod-content-stack prod-employee-dashboard">
    {showMetrics && <section className="prod-panel prod-dashboard-summary" aria-label="Quick overview"><div><span><RiCalendarEventLine />Today's meetings</span><strong>{todayMeetings.length}<small>scheduled records</small></strong></div><div><span><RiTimeLine />Break time</span><strong>{durationLabel(breakMinutes)}<small>of {durationLabel(allowedBreakMinutes)} allowed</small></strong></div><div><span><RiCheckLine />Follow-ups</span><strong>{completedFollowUps}<small>completed · {pendingFollowUps.length} pending</small></strong></div><div><span><RiAlarmLine />Calls</span><strong>Not connected<small>Calling provider unavailable</small></strong></div></section>}
    <div className="prod-employee-dashboard-main">
      <Panel title="Your task progress" action={<Chip variant="caption" color="neutral">{employeeFollowUps.length} follow-ups</Chip>} className="prod-dashboard-tasks">
        <div className="prod-dashboard-progress"><strong>{employeeFollowUps.length ? `${progress}%` : "—"}</strong><div><b>{employeeFollowUps.length ? `${completedFollowUps} of ${employeeFollowUps.length} completed` : "No follow-ups today"}</b>{pendingFollowUps.length > 0 && <small>{pendingFollowUps.length} follow-ups remaining</small>}</div></div>
        <div className="prod-progress"><span style={{ width: `${progress}%` }} /></div>
        <div className="prod-dashboard-task-region"><div className="prod-dashboard-task-list" onScroll={taskListFade.onScroll}>{employeeFollowUps.map(item => <Link href="/library/modules/meetings" className="prod-dashboard-task" key={item.id} aria-label={`Open follow-up: ${item.title}`}><span className={cx("prod-dashboard-task-icon", item.status === "Completed" && "is-complete")}>{item.status === "Completed" ? <RiCheckLine /> : <RiTimeLine />}</span><span><strong>{item.title}</strong><small>{item.linkType} · {item.status === "Completed" ? `Completed ${fmtTime(item.history.at(-1)?.at)}` : `Due ${fmtTime(item.dueAt)}`}</small></span><Chip variant="caption" color={item.status === "Completed" ? "blue" : "yellow"}>{item.status}</Chip></Link>)}{!employeeFollowUps.length && <ProductivityEmptyState message="No follow-ups yet" />}</div><ScrollFade progress={taskListFade.progress} surfaceClassName="from-background-primary-default" /></div>
        <footer className="prod-dashboard-panel-footer"><span>{completedFollowUps} completed · {pendingFollowUps.length} pending</span><Link href="/library/modules/meetings">View follow-ups</Link></footer>
      </Panel>
      <Panel title="Your workday" action={<Chip variant="caption" color="blue">Today</Chip>} className="prod-dashboard-workday">
        <div className="prod-dashboard-person"><Avatar personName={employee.name} size="md" /><div><strong>{employee.name}</strong><small>{employee.designation} · {employee.team}</small></div></div>
        <div className="prod-dashboard-current"><span>Current status</span><div><StatusBadge status={status} /><Button size="small" variant="secondary" onClick={onUpdateStatus}>Update status</Button></div></div>
        <div className="prod-dashboard-hours"><div><span>Working hours</span><strong>{schedule.startTime} – {schedule.endTime}</strong></div><div className="prod-progress"><span style={{ width: `${Math.min(100, Math.max(0, elapsed / Math.max(1, clockMinutes(schedule.endTime) - clockMinutes(schedule.startTime)) * 100))}%` }} /></div><small>{durationLabel(Math.floor(elapsed))} elapsed <span>{durationLabel(clockMinutes(schedule.endTime) - clockMinutes(schedule.startTime))} scheduled</span></small></div>
        <div className="prod-dashboard-break-summary"><span>Breaks & lunch</span><strong>{durationLabel(breakMinutes)} / {durationLabel(allowedBreakMinutes)}</strong></div>
        <Button variant="secondary" leadingIcon={RiAlarmLine} onClick={() => onNavigate("Break & Lunch Management")}>Manage breaks</Button>
      </Panel>
    </div>
    <div className="prod-employee-dashboard-lower">
      <Panel title="Your activity trend" className="prod-dashboard-trend"><p>Last six working days</p><div className="prod-dashboard-trend-controls"><Select aria-label="Activity trend metric" selectedKey={trendMetric} onSelectionChange={key => setTrendMetric(String(key))} className="w-80 max-w-full"><SelectItem id="All recorded activity">All recorded activity</SelectItem><SelectItem id="Status updates">Status updates</SelectItem><SelectItem id="Work events">Work events</SelectItem></Select><strong>{activityTotal}<small>total</small></strong></div>{activityTotal ? <div className="prod-dashboard-chart" role="group" aria-label={`${trendMetric} across the last six working days`}>{activityDates.map(({ date, count }) => <button type="button" key={date} className={cx("prod-dashboard-chart-day", date === today() && "is-today")} onClick={() => onOpenActivityDate(date)} aria-label={`${count} ${trendMetric.toLowerCase()} on ${date}. View activity`}><strong>{count}</strong><span><i style={{ height: `${Math.max(8, count / maxActivity * 100)}%` }} /></span><small>{date === today() ? "Today" : new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00+05:30`))}</small></button>)}</div> : <ProductivityEmptyState message="No activity yet" />}<footer className="prod-dashboard-panel-footer"><span>{activityTotal ? "Select a day to view its activity" : "Activity will appear here"}</span><button type="button" onClick={() => onNavigate("Activity & Reports")}>View activity</button></footer></Panel>
      <Panel title="Your recent activity" className="prod-dashboard-recent"><p>Latest recorded updates</p><div className="prod-dashboard-recent-list">{recentEvents.map(item => <button type="button" key={item.id} onClick={() => onOpenActivityDate(dayStart(Date.parse(item.at)))} aria-label={`View activity: ${item.title}`}><span className="prod-dashboard-task-icon"><RiTimeLine /></span><span><strong>{item.title}</strong><small>{fmtTime(item.at)} · {item.detail}</small></span></button>)}{!recentEvents.length && <ProductivityEmptyState message="No recent activity" />}</div><footer className="prod-dashboard-panel-footer"><span>Personal activity</span><button type="button" onClick={() => onNavigate("Activity & Reports")}>View activity</button></footer></Panel>
      <Panel title="Upcoming in your day" className="prod-dashboard-upcoming"><p>{upcomingMeetings.length} meeting{upcomingMeetings.length === 1 ? "" : "s"} · {upcomingFollowUps.length} follow-ups today</p><div className="prod-dashboard-upcoming-list">{upcomingItems.map(item => <Link href="/library/modules/meetings" key={item.id} aria-label={`Open scheduled item: ${item.title}`}><time>{fmtTime(item.at)}</time><i /><span><strong>{item.title}</strong><small>{item.detail}</small></span></Link>)}{!upcomingItems.length && <ProductivityEmptyState message="Nothing scheduled today" />}</div><footer className="prod-dashboard-panel-footer"><span>Scheduled CRM items</span><Link href="/library/modules/meetings">Open schedules</Link></footer></Panel>
    </div>
  </div>;
}
function breakState(breaks: BreakSession[], employeeId: string, kind: BreakKind) { const latest = breaks.filter(item => item.employeeId === employeeId && item.kind === kind && dayStart(Date.parse(item.startAt)) === today()).sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt))[0]; return latest?.status ?? "Available"; }
function remainingTime(session: BreakSession, now: number) {
  const referenceTime = session.pausedAt ? Date.parse(session.pausedAt) : now;
  const difference = Date.parse(session.expectedEndAt) - referenceTime;
  if (difference > 0) return `${Math.ceil(difference / 60_000)} min remaining`;
  if (difference === 0) return "Due now";
  return `${Math.ceil(Math.abs(difference) / 60_000)} min over schedule`;
}
function eligibilityForCard(state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>, employeeId: string, kind: BreakKind, now: number) {
  const used = state.breaks.some(item => item.employeeId === employeeId && item.kind === kind && dayStart(Date.parse(item.startAt)) === today());
  if (used) return "Already used today";
  if (state.breaks.some(item => item.employeeId === employeeId && !item.endAt)) return "End current break first";
  const schedule = state.schedules.find(item => item.employeeId === employeeId);
  if (!schedule) return "Schedule required";
  const localTime = new Intl.DateTimeFormat("en-GB", { timeZone: schedule.timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(now));
  const current = clockMinutes(localTime); const start = clockMinutes(schedule.startTime); const end = clockMinutes(schedule.endTime);
  if (current < start || current >= end) return `${timeLabel(schedule.startTime)}–${timeLabel(schedule.endTime)} schedule`;
  const scheduledTime = scheduledBreakTime(state, employeeId, kind);
  if (current < clockMinutes(scheduledTime)) return `Available from ${timeLabel(scheduledTime)}`;
  const allowed = kind === "First-half break" ? state.policy.firstBreakMinutes : kind === "Lunch" ? state.policy.lunchMinutes : state.policy.secondBreakMinutes;
  if (current + allowed > end) return "Must fit within working hours";
  const progress = (current - start) / (end - start);
  if (kind === "First-half break" && progress > .5) return "First half of shift";
  if (kind === "Second-half break" && progress < .5) return "Second half of shift";
  const latest = state.breaks.filter(item => item.employeeId === employeeId && item.endAt).sort((a, b) => Date.parse(b.endAt!) - Date.parse(a.endAt!))[0];
  if (latest && Date.now() - Date.parse(latest.endAt!) < state.policy.minimumGapMinutes * 60_000) return `${state.policy.minimumGapMinutes}m minimum gap`;
  return "";
}

function MyProductivity({ employee, role, state, now, meetings, followUps, activeBreak, onStartBreak, onEndBreak, onRequestCorrection }: { employee: typeof initialUsers[number]; role: RoleView; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; now: number; meetings: Meeting[]; followUps: ReturnType<typeof useMeetings>["state"]["followUps"]; activeBreak?: BreakSession; onStartBreak: (kind: BreakKind) => void; onEndBreak: (session: BreakSession) => void; onRequestCorrection: () => void }) {
  const schedule = state.schedules.find(item => item.employeeId === employee.id)!;
  const statusEvents = state.statusHistory.filter(item => item.employeeId === employee.id).slice(0, 6);
  const history = state.breaks.filter(item => item.employeeId === employee.id).sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt));
  const historyColumns = [{ id: "type", name: "Break" }, { id: "started", name: "Started" }, { id: "ended", name: "Ended" }, { id: "duration", name: "Duration" }, { id: "status", name: "Status" }];
  return <div className="prod-content-stack"><div className="prod-two-column"><Panel title="Working status" action={!isReadOnlyRole(role) ? <Button size="small" variant="secondary" onClick={onRequestCorrection}>Request correction</Button> : undefined}><div className="prod-my-status"><StatusBadge status={state.statuses[employee.id] ?? "Offline"} /><span>{employee.name} · {employee.department} · {employee.team}</span><small>Last recorded {fmtDateTime(statusEvents[0]?.at ?? new Date(now).toISOString())}. Manual status is not browser-presence monitoring.</small></div><div className="prod-summary-lines"><div><span>Scheduled working hours</span><strong>{schedule.startTime}–{schedule.endTime} IST</strong></div><div><span>Working days</span><strong>{schedule.workingDays.map(day => weekdays[day]).join(", ")}</strong></div><div><span>Schedule source</span><strong>{schedule.source} · {schedule.effectiveFrom}</strong></div></div></Panel><Panel title="Today's CRM activity" action={<Link href="/library/modules/meetings" className="prod-text-link">Meetings & Follow-ups <RiArrowRightSLine className="size-4" /></Link>}><div className="prod-summary-lines"><div><span>Scheduled meetings</span><strong>{meetings.length}</strong></div><div><span>Completed meeting records</span><strong>{meetings.filter(item => ["MOM submitted", "Awaiting MOM"].includes(item.status)).length}</strong></div><div><span>Calls and call duration</span><strong>Calling provider not connected</strong></div><div><span>Pending follow-ups</span><strong>{followUps.filter(item => item.status === "Pending").length}</strong></div><div><span>Completed follow-ups</span><strong>{followUps.filter(item => item.status === "Completed").length}</strong></div></div></Panel></div><div className="prod-three-column">{breakKinds.map(kind => { const entitlement = kind === "First-half break" ? state.policy.firstBreakMinutes : kind === "Lunch" ? state.policy.lunchMinutes : state.policy.secondBreakMinutes; const used = Math.floor(breakUsed(state.breaks, employee.id, kind, now)); const active = activeBreak?.kind === kind; const issue = eligibilityForCard(state, employee.id, kind, now); return <article className="prod-entitlement-card" key={kind}><span>{kind}</span><strong>{used} / {entitlement} min</strong><div className="prod-progress"><span style={{ width: `${Math.min(100, used / Math.max(1, entitlement) * 100)}%` }} /></div><small>{active ? remainingTime(activeBreak!, now) : breakState(state.breaks, employee.id, kind)}</small>{active ? <Button size="small" variant="secondary" disabled={isReadOnlyRole(role)} onClick={() => onEndBreak(activeBreak!)}>End {kind === "Lunch" ? "lunch" : "break"}</Button> : <Button size="small" className="prod-break-start-button" disabled={!!issue || !!activeBreak || isReadOnlyRole(role)} onClick={() => onStartBreak(kind)}>{kind === "Lunch" ? "Start lunch" : "Start break"}</Button>}</article>; })}</div><div className="prod-two-column"><Panel title="Break history"><ProductivityTable ariaLabel="Break history" columns={historyColumns} rows={history.slice(0, 8)} rowKey={item => item.id} renderCell={(item, column) => column === "type" ? item.kind : column === "started" ? fmtDateTime(item.startAt) : column === "ended" ? fmtTime(item.endAt) : column === "duration" ? `${Math.max(0, Math.round((Date.parse(item.endAt ?? new Date(now).toISOString()) - Date.parse(item.startAt)) / 60_000))}m` : displayStatus(item.status)} /></Panel><Panel title="Status history"><div className="prod-activity-list">{statusEvents.map(item => <div className="prod-history-row" key={item.id}><StatusBadge status={item.status} /><span>{fmtDateTime(item.at)} · {item.source}</span>{item.note && <small>{item.note}</small>}</div>)}</div></Panel></div></div>;
}
function isReadOnlyRole(role: RoleView) { return role === "MIS / Operations"; }

function AvailabilitySchedule({ employees, employee, state, role, now, date, search, setSearch, status, setStatus, department, setDepartment, team, setTeam, meetings, onSelectDate, onOpenEmployee, onEditSchedule, onUpdateStatus, onManageBreaks }: { employees: typeof initialUsers; employee: typeof initialUsers[number]; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; role: RoleView; now: number; date: string; search: string; setSearch: (value: string) => void; status: string; setStatus: (value: string) => void; department: string; setDepartment: (value: string) => void; team: string; setTeam: (value: string) => void; meetings: Meeting[]; onSelectDate: (value: string) => void; onOpenEmployee: (id: string) => void; onEditSchedule: (id: string) => void; onUpdateStatus: () => void; onManageBreaks: () => void }) {
  useEffect(() => { const handler = (event: Event) => setStatus((event as CustomEvent<string>).detail); document.addEventListener("productivity-status-filter", handler); return () => document.removeEventListener("productivity-status-filter", handler); }, [setStatus]);
  const schedule = state.schedules.find(item => item.employeeId === employee.id);
  const weekStart = new Date(`${date}T12:00:00+05:30`);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, index) => { const day = new Date(weekStart); day.setDate(day.getDate() + index); const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(day); const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "short" }).format(day); return { date: day, key, weekday, dayNumber: new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric" }).format(day), working: !!schedule?.workingDays.includes(weekdays.indexOf(weekday)) }; });
  const weekRange = `${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(week[0].date)}–${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }).format(week[6].date)}`;
  const currentStatus = state.statuses[employee.id] ?? "Offline";
  const totalBreakMinutes = state.policy.firstBreakMinutes + state.policy.lunchMinutes + state.policy.secondBreakMinutes;
  const actualBreakMinutes = breakKinds.reduce((sum, kind) => sum + breakUsed(state.breaks, employee.id, kind, now), 0);
  const workingMinutes = schedule ? Math.max(0, clockMinutes(schedule.endTime) - clockMinutes(schedule.startTime)) : 0;
  const scheduledStart = schedule ? new Date(`${date}T${schedule.startTime}:00+05:30`).getTime() : now;
  const elapsedMinutes = date === today() ? Math.min(workingMinutes, Math.max(0, Math.floor((now - scheduledStart) / 60_000))) : date < today() ? workingMinutes : 0;
  const dayMeetings = meetings.filter(meeting => dayStart(Date.parse(meeting.startAt)) === date && !["Cancelled", "Postponed"].includes(meeting.status)).sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const columns = [{ id: "employee", name: "Employee" }, { id: "status", name: "Current status" }, { id: "schedule", name: "Schedule status" }, { id: "breaks", name: "Breaks & lunch" }, { id: "activity", name: "Last activity" }, { id: "action", name: "Action" }];
  const rows = employees.map(person => ({ person, schedule: state.schedules.find(item => item.employeeId === person.id), last: state.statusHistory.filter(item => item.employeeId === person.id && dayStart(Date.parse(item.at)) <= date).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] }));
  const teams = [...new Set(employees.map(item => item.team).filter(Boolean))];
  return <div className="prod-content-stack prod-availability-schedule">
    <div className="prod-records-label"><RiShieldCheckLine /> Your records</div>
    <div className="prod-availability-schedule-grid">
      <div className="prod-availability-schedule-main">
        <section className="prod-panel prod-week-panel" aria-labelledby="working-week-title"><header className="prod-panel-header"><h3 id="working-week-title">{role === "Employee" ? "Your working week" : `${employee.name}’s working week`}</h3><span className="prod-muted">{weekRange}</span></header><div className="prod-week-grid">{week.map(day => <button type="button" className={cx("prod-week-day", day.key === date && "is-selected", !day.working && "is-off-day")} key={day.key} onClick={() => onSelectDate(day.key)} aria-pressed={day.key === date}><strong>{day.weekday} <span>{day.dayNumber}</span></strong>{day.working && schedule ? <><span>{schedule.startTime}–{schedule.endTime}</span><span>Lunch {state.policy.lunchTime}</span><span>{state.policy.firstBreakMinutes + state.policy.secondBreakMinutes}m breaks</span></> : <span>Non-working day</span>}</button>)}</div></section>
        <section className="prod-panel prod-schedule-team-panel"><header className="prod-panel-header"><div><h3>{role === "Employee" ? "Your schedule" : "Team availability & schedules"}</h3><p className="prod-muted">Working hours and current availability for your authorized team.</p></div>{roleCanManage(role) && <span className="prod-muted">Policy: {state.policy.name} · v{state.policy.version}</span>}</header>{role !== "Employee" && <div className="prod-filter-row"><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" aria-label="Search employees" placeholder="Search employee" value={search} onChange={setSearch} className="min-w-48 flex-1" /><Select aria-label="Filter by status" selectedKey={status} onSelectionChange={key => setStatus(String(key))} className="w-44"><SelectItem id="all">All statuses</SelectItem>{statusOptions.map(value => <SelectItem key={value} id={value}>{value}</SelectItem>)}</Select><Select aria-label="Filter by department" selectedKey={department} onSelectionChange={key => setDepartment(String(key))} className="w-44"><SelectItem id="all">All departments</SelectItem>{initialDepartments.map(item => <SelectItem key={item.name} id={item.name}>{item.name}</SelectItem>)}</Select><Select aria-label="Filter by team" selectedKey={team} onSelectionChange={key => setTeam(String(key))} className="w-40"><SelectItem id="all">All teams</SelectItem>{teams.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select></div>}
          <ProductivityTable ariaLabel="Availability and schedules" columns={columns} rows={rows} rowKey={row => row.person.id} onRowAction={row => onOpenEmployee(row.person.id)} renderCell={(row, column) => column === "employee" ? <div className="prod-table-person"><Avatar personName={row.person.name} size="sm" /><span><strong>{row.person.name}</strong><small>{row.person.department} · {row.person.team}</small></span></div> : column === "status" ? <StatusBadge status={state.statuses[row.person.id] ?? "Offline"} /> : column === "schedule" ? row.schedule ? <span>Scheduled<small className="prod-cell-secondary">{row.schedule.startTime}–{row.schedule.endTime}</small></span> : "Not scheduled" : column === "breaks" ? row.schedule ? <span>{state.policy.firstBreakTime} · {state.policy.lunchTime} · {state.policy.secondBreakTime}<small className="prod-cell-secondary">{state.policy.firstBreakMinutes}m · {state.policy.lunchMinutes}m · {state.policy.secondBreakMinutes}m</small></span> : "—" : column === "activity" ? row.last ? <span>{row.last.note || `${row.last.status} status`}<small className="prod-cell-secondary">{fmtTime(row.last.at)}</small></span> : "No recent update" : <div className="prod-schedule-row-actions"><Button size="small" variant="secondary" onClick={event => { event.stopPropagation(); onOpenEmployee(row.person.id); }}>Details</Button>{roleCanManage(role) && <Button size="small" variant="secondary" leadingIcon={RiEditLine} onClick={event => { event.stopPropagation(); onEditSchedule(row.person.id); }}>Edit</Button>}</div>} />
          <footer className="prod-table-footer">{rows.length} {role === "Employee" ? "employee schedule" : "employee schedules"} <span>Schedule changes are timestamped</span></footer>
        </section>
      </div>
      <aside className="prod-availability-schedule-aside"><section className="prod-panel prod-workday-card"><header className="prod-panel-header"><h3>Your workday</h3><Chip variant="caption" color="blue">{date === today() ? "TODAY" : new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short" }).format(new Date(`${date}T12:00:00+05:30`))}</Chip></header><div className="prod-workday-person"><Avatar personName={employee.name} size="md" /><span><strong>{employee.name}</strong><small>{employee.designation} · {employee.team}</small></span></div><div className="prod-workday-status"><span>Current status</span><div>{displayStatus(currentStatus)}<Button size="small" variant="secondary" disabled={isReadOnlyRole(role)} onClick={onUpdateStatus}>Change</Button></div></div><div className="prod-summary-lines"><div><span>Working hours</span><strong>{schedule ? `${schedule.startTime} – ${schedule.endTime}` : "Not scheduled"}</strong></div><div className="prod-workday-progress"><span className="prod-progress"><span style={{ width: `${workingMinutes ? Math.min(100, elapsedMinutes / workingMinutes * 100) : 0}%` }} /></span><small>{durationLabel(elapsedMinutes)} shift elapsed <span>{durationLabel(workingMinutes)} scheduled</span></small></div><div><span>Breaks & lunch</span><strong>{durationLabel(Math.round(actualBreakMinutes))} / {durationLabel(totalBreakMinutes)}</strong></div></div><Button variant="secondary" leadingIcon={RiCupLine} onClick={onManageBreaks}>Manage breaks</Button></section>
        <Panel title="Next in your day" action={<RiCalendarEventLine className="size-5 text-foreground-icon-primary" />}><div className="prod-next-day-list">{dayMeetings.slice(0, 4).map(meeting => <div key={meeting.id}><time>{localClock(meeting.startAt)}</time><i /><span><strong>{meeting.title}</strong><small>{meeting.location || "Scheduled meeting"} · {meeting.duration}m</small></span></div>)}{!dayMeetings.length && <ProductivityEmptyState message="Nothing scheduled today" />}</div></Panel>
      </aside>
    </div>
  </div>;
}

function TeamAvailability({ employees, state, now, search, setSearch, status, setStatus, department, setDepartment, team, setTeam, date, setDate, onOpenEmployee }: { employees: typeof initialUsers; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; now: number; search: string; setSearch: (value: string) => void; status: string; setStatus: (value: string) => void; department: string; setDepartment: (value: string) => void; team: string; setTeam: (value: string) => void; date: string; setDate: (value: string) => void; onOpenEmployee: (id: string) => void }) {
  useEffect(() => { const handler = (event: Event) => setStatus((event as CustomEvent<string>).detail); document.addEventListener("productivity-status-filter", handler); return () => document.removeEventListener("productivity-status-filter", handler); }, [setStatus]);
  const rows = employees.filter(employee => {
    const last = date === today() ? null : state.statusHistory.filter(item => item.employeeId === employee.id && dayStart(Date.parse(item.at)) <= date).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    const currentStatus = date === today() ? state.statuses[employee.id] ?? "Offline" : last?.status ?? "Offline";
    return (status === "all" || currentStatus === status) && (department === "all" || employee.department === department) && (team === "all" || employee.team === team) && `${employee.name} ${employee.department} ${employee.team}`.toLowerCase().includes(search.trim().toLowerCase());
  });
  const teams = [...new Set(employees.map(item => item.team).filter(Boolean))];
  const columns = [{ id: "employee", name: "Employee" }, { id: "team", name: "Department / team" }, { id: "status", name: "Current status" }, { id: "break", name: "Break / lunch" }, { id: "meeting", name: "Meeting" }, { id: "call", name: "Calling" }, { id: "update", name: "Last update" }, { id: "return", name: "Expected return" }, { id: "schedule", name: "Today's schedule" }, { id: "action", name: "Details" }];
  const cell = (employee: typeof employees[number], column: string) => {
    const history = state.statusHistory.filter(item => item.employeeId === employee.id && dayStart(Date.parse(item.at)) <= date).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const empStatus = date === today() ? state.statuses[employee.id] ?? "Offline" : history[0]?.status ?? "Offline";
    const currentBreak = state.breaks.find(item => item.employeeId === employee.id && !item.endAt);
    const schedule = state.schedules.find(item => item.employeeId === employee.id);
    const last = date === today() ? state.statusHistory.find(item => item.employeeId === employee.id) : history[0];
    if (column === "employee") return <div className="prod-table-person"><Avatar personName={employee.name} size="sm" /><span><strong>{employee.name}</strong><small>{employee.designation}</small></span></div>;
    if (column === "team") return <span>{employee.department}<small className="prod-cell-secondary">{employee.team}</small></span>;
    if (column === "status") return <StatusBadge status={empStatus} />;
    if (column === "break") return currentBreak ? <span>{currentBreak.kind}<small className="prod-cell-secondary">Returns {fmtTime(currentBreak.expectedEndAt)}</small></span> : "—";
    if (column === "meeting") return <span>{empStatus === "In Meeting" ? "Manual status" : "—"}<small className="prod-cell-secondary">Scheduled ≠ attended</small></span>;
    if (column === "call") return "Not connected";
    if (column === "update") return last ? fmtDateTime(last.at) : "—";
    if (column === "return") return currentBreak ? fmtTime(currentBreak.expectedEndAt) : empStatus === "Away" ? "Not reported" : "—";
    if (column === "schedule") return `${schedule?.startTime ?? "—"}–${schedule?.endTime ?? "—"}`;
    return <Button size="small" variant="secondary" onClick={() => onOpenEmployee(employee.id)}>View</Button>;
  };
  return <div className="prod-content-stack prod-fill-availability"><section className="prod-panel prod-fill-card"><div className="prod-filter-row"><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" aria-label="Search employees" placeholder="Search employee" value={search} onChange={setSearch} className="min-w-48 flex-1" /><Select aria-label="Filter by status" selectedKey={status} onSelectionChange={key => setStatus(String(key))} className="w-48"><SelectItem id="all">All statuses</SelectItem>{statusOptions.map(value => <SelectItem key={value} id={value}>{value}</SelectItem>)}</Select><Select aria-label="Filter by department" selectedKey={department} onSelectionChange={key => setDepartment(String(key))} className="w-48"><SelectItem id="all">All departments</SelectItem>{initialDepartments.map(item => <SelectItem key={item.name} id={item.name}>{item.name}</SelectItem>)}</Select><Select aria-label="Filter by team" selectedKey={team} onSelectionChange={key => setTeam(String(key))} className="w-48"><SelectItem id="all">All teams</SelectItem>{teams.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Input type="date" label="Date" value={date} onChange={setDate} className="w-44" /></div>
    <ProductivityTable ariaLabel="Team availability" columns={columns} rows={rows} rowKey={employee => employee.id} onRowAction={employee => onOpenEmployee(employee.id)} renderCell={cell} />
    <footer className="prod-table-footer">{rows.length} employees · {date === today() ? "current recorded status" : "historical status record"}</footer>
  </section></div>;
}

function WorkingSchedules({ employees, state, canEdit, onEdit }: { employees: typeof initialUsers; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; canEdit: boolean; onEdit: (id: string) => void }) {
  const columns = [{ id: "employee", name: "Employee" }, { id: "department", name: "Department / team" }, { id: "hours", name: "Working hours" }, { id: "days", name: "Working days" }, { id: "location", name: "Location / timezone" }, { id: "effective", name: "Effective from" }, { id: "source", name: "Schedule source" }, { id: "actions", name: "Actions" }];
  const rows = employees.flatMap(employee => {
    const schedule = state.schedules.find(item => item.employeeId === employee.id);
    return schedule ? [{ employee, schedule, latestChange: state.scheduleHistory.find(item => item.employeeId === employee.id) }] : [];
  });
  return <div className="prod-content-stack prod-fill-schedule"><section className="prod-panel"><header className="prod-panel-header"><h3>Employee schedules</h3><span className="prod-muted">Policy: {state.policy.name} · v{state.policy.version}</span></header><ProductivityTable ariaLabel="Working schedules" columns={columns} rows={rows} rowKey={row => row.employee.id} renderCell={(row, column) => column === "employee" ? <div className="prod-table-person"><Avatar personName={row.employee.name} size="sm" /><strong>{row.employee.name}</strong></div> : column === "department" ? <span>{row.employee.department}<small className="prod-cell-secondary">{row.employee.team}</small></span> : column === "hours" ? `${row.schedule.startTime}–${row.schedule.endTime}` : column === "days" ? row.schedule.workingDays.map(day => weekdays[day]).join(", ") : column === "location" ? <span>{row.schedule.location}<small className="prod-cell-secondary">{row.schedule.timezone}</small></span> : column === "effective" ? row.schedule.effectiveFrom : column === "source" ? <span>{row.schedule.source}<small className="prod-cell-secondary">{row.latestChange ? `Updated ${fmtDateTime(row.latestChange.changedAt)}` : `Policy v${state.policy.version}`}</small></span> : canEdit ? <Button size="small" variant="secondary" leadingIcon={RiEditLine} onClick={() => onEdit(row.employee.id)}>Edit</Button> : <Button size="small" variant="secondary" onClick={() => onEdit(row.employee.id)}>View</Button>} /></section>
    <div className="prod-two-column prod-fill-schedule-bottom"><Panel title="Schedule history"><div className="prod-activity-list">{state.scheduleHistory.slice(0, 6).map(change => <div className="prod-history-row" key={change.id}><strong>{activeEmployees.find(item => item.id === change.employeeId)?.name}</strong><span>{change.previous.startTime}–{change.previous.endTime} → {change.next.startTime}–{change.next.endTime}</span><small>{fmtDateTime(change.changedAt)} · {change.changedBy} · effective {change.next.effectiveFrom}</small></div>)}{!state.scheduleHistory.length && <ProductivityEmptyState message="No schedule changes yet" />}</div></Panel><Panel title="Schedule rules"><div className="prod-summary-lines"><div><span>Working day</span><strong>{state.policy.workingDays.map(day => weekdays[day]).join(", ")}</strong></div><div><span>Break gap</span><strong>{state.policy.minimumGapMinutes} minutes</strong></div><div><span>Effective policy</span><strong>{state.policy.name} · v{state.policy.version}</strong></div></div></Panel></div>
  </div>;
}

function BreakManagement({ employee, role, state, now, activeBreak, onStart, onEnd, onPause, onResume, onStatusChange }: { employee: typeof initialUsers[number]; role: RoleView; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; now: number; activeBreak?: BreakSession; onStart: (kind: BreakKind) => void; onEnd: (session: BreakSession) => void; onPause: (session: BreakSession) => void; onResume: (session: BreakSession) => void; onStatusChange: (status: ProductivityStatus, note?: string) => void }) {
  const history = state.breaks.filter(item => item.employeeId === employee.id).sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt));
  const historyColumns = [{ id: "kind", name: "Type" }, { id: "date", name: "Date" }, { id: "start", name: "Start" }, { id: "end", name: "End" }, { id: "duration", name: "Actual duration" }, { id: "status", name: "Status" }];
  const schedule = state.schedules.find(item => item.employeeId === employee.id);
  const breakSlots = [
    { kind: "First-half break" as const, start: scheduledBreakTime(state, employee.id, "First-half break"), allowed: state.policy.firstBreakMinutes },
    { kind: "Lunch" as const, start: scheduledBreakTime(state, employee.id, "Lunch"), allowed: state.policy.lunchMinutes },
    { kind: "Second-half break" as const, start: scheduledBreakTime(state, employee.id, "Second-half break"), allowed: state.policy.secondBreakMinutes },
  ];
  const todaySessions = state.breaks.filter(item => item.employeeId === employee.id && dayStart(Date.parse(item.startAt)) === today());
  const currentStatus = state.statuses[employee.id] ?? "Offline";
  const comparisonRows = breakSlots.map(slot => {
    const session = todaySessions.filter(item => item.kind === slot.kind).sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt))[0];
    const sessionEnd = session?.pausedAt ? Date.parse(session.pausedAt) : session?.endAt ? Date.parse(session.endAt) : now;
    const duration = session ? Math.max(0, Math.floor((sessionEnd - Date.parse(session.startAt) - (session.pausedDurationMs ?? 0)) / 60_000)) : 0;
    const isMissed = !session && clockMinutes(localClock(new Date(now).toISOString())) >= clockMinutes(slot.start) + slot.allowed;
    return { ...slot, session, duration, isMissed };
  });
  const comparisonColumns = [{ id: "kind", name: "Break" }, { id: "scheduled", name: "Scheduled" }, { id: "actual", name: "Actual time" }, { id: "duration", name: "Duration" }, { id: "difference", name: "Difference" }];
  const activeReferenceTime = activeBreak?.pausedAt ? Date.parse(activeBreak.pausedAt) : now;
  const activeDeadlineDelta = activeBreak ? Date.parse(activeBreak.expectedEndAt) - activeReferenceTime : 0;
  const activeIsOverdue = !!activeBreak && activeDeadlineDelta < 0;
  const activeCountdown = durationClock(activeIsOverdue ? Math.floor(Math.abs(activeDeadlineDelta) / 1000) : Math.ceil(activeDeadlineDelta / 1000));
  const activeCountdownLabel = activeBreak?.pausedAt ? `paused · ${activeIsOverdue ? "overdue" : "remaining"}` : activeIsOverdue ? "overdue" : "remaining";
  return <div className="prod-content-stack prod-break-layout">
    <div className="prod-break-main">
      <section className="prod-break-schedule" aria-label="Break schedule">
        <div className="prod-break-schedule-cards">{breakSlots.map(({ kind, start, allowed }) => {
          const session = activeBreak?.kind === kind ? activeBreak : todaySessions.filter(item => item.kind === kind).sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt))[0];
          const active = activeBreak?.kind === kind;
          const issue = eligibilityForCard(state, employee.id, kind, now);
          const scheduledEnd = clockTime(clockMinutes(start) + allowed);
          const sessionEnd = session?.pausedAt ? Date.parse(session.pausedAt) : session?.endAt ? Date.parse(session.endAt) : now;
          const actualMinutes = session ? Math.max(0, Math.floor((sessionEnd - Date.parse(session.startAt) - (session.pausedDurationMs ?? 0)) / 60_000)) : 0;
          const note = active ? "" : session ? `${actualMinutes} min actual` : "";
          const breakIcon = kind === "Lunch" ? byPrefixAndName.fas.utensils : byPrefixAndName.fas["mug-hot"];
          const cardTone = kind === "Lunch" ? "is-lunch" : kind === "Second-half break" ? "is-second" : "is-first";
          return <article className={cx("prod-break-schedule-card", cardTone)} key={kind}>
            <div className="prod-break-card-content">
              <div className="prod-break-card-head"><div className="prod-break-title"><span className="prod-break-type-icon"><FontAwesomeIcon icon={breakIcon} aria-hidden="true" /></span><h4>{kind === "Lunch" ? "Lunch Break" : kind}</h4></div></div>
              <div className="prod-break-schedule-entitlement"><strong>{allowed} min</strong></div>
              <p className="prod-break-schedule-time"><RiTimeLine aria-hidden="true" /><span>{timeRangeLabel(start, scheduledEnd)}</span></p>
              {note && <div className="prod-break-schedule-actual"><span>{note}</span></div>}
              {active ? <div className="prod-break-session-actions"><Button variant="secondary" leadingIcon={session!.pausedAt ? RiPlayLine : RiPauseLine} onClick={() => session!.pausedAt ? onResume(session!) : onPause(session!)}>{session!.pausedAt ? "Continue" : "Pause"}</Button><Button variant="secondary" onClick={() => onEnd(session!)}>End {kind === "Lunch" ? "lunch" : "break"}</Button></div> : session?.endAt ? <Chip variant="caption" color={actualMinutes > allowed ? "rose" : "lime"} className="prod-break-outcome">{actualMinutes > allowed ? `Over allowance · ${actualMinutes - allowed} min` : <><RiCheckLine aria-hidden="true" />Completed</>}</Chip> : <Button className="prod-break-start-button prod-break-primary-action" disabled={!!issue || !!activeBreak || !!session} title={issue || undefined} leadingIcon={RiPlayLine} onClick={() => onStart(kind)}>Start {kind === "Lunch" ? "lunch" : "break"}</Button>}
            </div>
          </article>;
        })}</div>
      </section>
      <Panel title="Break activity" action={<span className="prod-muted">Today</span>} className="prod-break-comparison"><ProductivityTable ariaLabel="Today's scheduled and actual breaks" columns={comparisonColumns} rows={comparisonRows} rowKey={item => item.kind} renderCell={(item, column) => column === "kind" ? item.kind : column === "scheduled" ? <span>{timeLabel(item.start)}<small className="prod-cell-secondary">{item.allowed} min allowed</small></span> : column === "actual" ? item.session ? `${localClock(item.session.startAt)} – ${item.session.endAt ? localClock(item.session.endAt) : "In progress"}` : "—" : column === "duration" ? item.session ? `${item.duration}m` : item.isMissed ? <Chip variant="caption" color="rose">Missed</Chip> : "—" : item.session ? item.duration <= item.allowed ? "Within allowance" : `${item.duration - item.allowed}m over allowance` : item.isMissed ? "—" : "—"} /></Panel>
    </div>
    <aside className="prod-break-aside" aria-label="Break status and guidelines">
      <section className={cx("prod-break-reset-card", activeBreak && "is-active", activeBreak?.kind === "Lunch" && "is-lunch-active")}>
        <div className="prod-break-reset-content">
          {activeBreak ? <>
            <div className="prod-break-progress-visual" aria-hidden="true">
              <div className={cx("prod-break-progress-art", activeBreak.kind === "Lunch" && "is-lunch")}>
                {activeBreak.kind === "Lunch" ? <FontAwesomeIcon className="prod-break-progress-utensils" icon={byPrefixAndName.fas.utensils} /> : <span className="prod-break-progress-cup"><span className="prod-break-progress-steam"><i /><i /></span><FontAwesomeIcon icon={byPrefixAndName.fas["mug-hot"]} /></span>}
              </div>
              <span className="prod-break-progress-clock"><RiTimeLine /></span>
            </div>
            <h3>{activeBreak.kind === "Lunch" ? "Lunch Break" : "Break in progress"}</h3>
            <p className="prod-break-active-range"><RiTimeLine aria-hidden="true" />{localClock(activeBreak.startAt)} – {localClock(activeBreak.expectedEndAt)}</p>
            <div className={cx("prod-break-countdown", activeIsOverdue && "is-overdue")} role="timer" aria-label={`${activeCountdown} ${activeCountdownLabel}`}>
              <strong>{activeCountdown}</strong><small>{activeCountdownLabel}</small>
            </div>
          </> : <>
            <div className="prod-break-reset-icon is-coffee"><span className="prod-break-illustration prod-break-illustration-coffee"><FontAwesomeIcon icon={byPrefixAndName.fas["mug-hot"]} aria-hidden="true" /></span></div>
            <h3>A moment to recharge</h3>
          </>}
        </div>
        {activeBreak ? <div className="prod-break-progress-status"><Select aria-label="Current status" selectedKey={currentStatus} renderValue={<StatusBadge status={currentStatus} />} onSelectionChange={key => onStatusChange(String(key) as ProductivityStatus)} className="prod-break-status-select" triggerClassName={cx("prod-break-status-trigger", "prod-break-progress-trigger", currentStatus === "On Break" && "on-break")} popoverClassName="prod-break-status-popover">{statusOptions.map(item => <SelectItem key={item} id={item}><StatusBadge status={item} /></SelectItem>)}</Select></div> : <div className="prod-break-current-status"><Select aria-label="Current status" selectedKey={currentStatus} renderValue={<StatusBadge status={currentStatus} />} isDisabled={isReadOnlyRole(role)} onSelectionChange={key => onStatusChange(String(key) as ProductivityStatus)} className="prod-break-status-select" triggerClassName="prod-break-status-trigger" popoverClassName="prod-break-status-popover">{statusOptions.map(item => <SelectItem key={item} id={item}><StatusBadge status={item} /></SelectItem>)}</Select></div>}
      </section>
      <Panel title="Break guidelines" className="prod-break-guidelines"><div className="prod-break-guideline-list">
        <div className="prod-break-guideline"><RiTimeLine /><p>Leave at least <strong>{state.policy.minimumGapMinutes} minutes</strong> between breaks.</p></div>
        <div className="prod-break-guideline"><RiCalendarEventLine /><p>Schedule lunch around today’s meetings.</p></div>
        <div className="prod-break-guideline"><RiInformationLine /><p>Break timers record your actual start and return times.</p></div>
      </div></Panel>
    </aside>
  </div>;
}

function ActivityRow({ event, employeeName }: { event: ActivityEvent; employeeName: string }) {
  return <div className="prod-activity-row"><span className="prod-activity-marker" /><div><strong>{event.title}</strong><small>{employeeName} · {fmtDateTime(event.at)} · {event.source}</small><p>{event.detail}</p></div>{event.recordId && <Link href="/library/modules/meetings" className="prod-text-link">{event.recordId} <RiArrowRightSLine className="size-4" /></Link>}</div>;
}

function DailyActivity({ employees, state, calls, meetings, followUps, date, setDate, employeeId, setEmployeeId, showFilters, setShowFilters, onExportData }: { employees: typeof initialUsers; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; calls: CallRecord[]; meetings: Meeting[]; followUps: ReturnType<typeof useMeetings>["state"]["followUps"]; date: string; setDate: (value: string) => void; employeeId: string; setEmployeeId: (value: string) => void; showFilters: boolean; setShowFilters: (value: boolean) => void; onExportData: (payload: ProductivityExportPayload) => void }) {
  const [period, setPeriod] = useState<"Weekly" | "Monthly">("Weekly");
  const [tab, setTab] = useState("Calls");
  const [direction, setDirection] = useState("all");
  const [outcome, setOutcome] = useState("all");
  const selected = employeeId === "all" ? "all" : employeeId || employees[0]?.id || "";
  const selectedEmployee = employees.find(item => item.id === selected);
  const weekStart = (dateValue: string) => { const [year, month, day] = dateValue.split("-").map(Number); const start = new Date(Date.UTC(year, month - 1, day)); start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7); return start.toISOString().slice(0, 10); };
  const inRange = (value: string) => { const key = dayStart(Date.parse(value)); return period === "Weekly" ? weekStart(key) === weekStart(date) : key.slice(0, 7) === date.slice(0, 7); };
  const inScope = (employee: string) => selected === "all" || selected === employee;
  const scopedCalls = calls.filter(call => inScope(call.employeeId) && employees.some(employee => employee.id === call.employeeId) && inRange(call.startedAt));
  const activityCalls = scopedCalls;
  const callRows = activityCalls.filter(call => (direction === "all" || call.direction.toLowerCase() === direction) && (outcome === "all" || call.status.toLowerCase() === outcome));
  const scopedMeetings = meetings.filter(item => inRange(item.startAt) && (selected === "all" || item.assignedTo === selectedEmployee?.name || item.participants.includes(selectedEmployee?.name ?? "")));
  const scopedFollowUps = followUps.filter(item => inRange(item.dueAt) && (selected === "all" ? employees.some(employee => employee.name === item.assignedTo) : item.assignedTo === selectedEmployee?.name));
  const meetingTableRows = scopedMeetings.map(item => ({ id: item.id, at: item.startAt, employee: item.assignedTo, record: item.title, detail: item.opportunityId || item.category, direction: "Meeting", outcome: item.status, duration: `${item.duration}m` }));
  const followUpTableRows = scopedFollowUps.map(item => ({ id: item.id, at: item.dueAt, employee: item.assignedTo, record: item.title, detail: item.linkType, direction: "Follow-up", outcome: item.status, duration: "—" }));
  const scopedBreaks = state.breaks.filter(item => inScope(item.employeeId) && inRange(item.startAt));
  const scopedActivity = state.activity.filter(item => inScope(item.employeeId) && inRange(item.at));
  const scopedStatus = state.statusHistory.filter(item => inScope(item.employeeId) && inRange(item.at));
  const events = [
    ...scopedActivity.map(item => ({ id: item.id, at: item.at, title: item.title, detail: item.detail, employeeId: item.employeeId, status: item.source })),
    ...scopedStatus.map(item => ({ id: item.id, at: item.at, title: `Status changed to ${item.status}`, detail: item.note || "Status recorded", employeeId: item.employeeId, status: item.source })),
    ...scopedBreaks.flatMap(item => [{ id: `${item.id}-start`, at: item.startAt, title: `${item.kind} started`, detail: `Allowed duration ${item.allowedMinutes} minutes`, employeeId: item.employeeId, status: "Recorded" }, ...(item.endAt ? [{ id: `${item.id}-end`, at: item.endAt, title: `${item.kind} ended`, detail: `${item.status}${item.overrunMinutes ? ` · ${item.overrunMinutes}m overrun` : ""}`, employeeId: item.employeeId, status: item.status }] : [])]),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const opportunityEvents = scopedActivity.filter(item => item.kind.toLowerCase().includes("opportunit"));
  const callTableRows = callRows.map(call => ({ id: call.id, at: call.startedAt, employee: call.employeeName, record: `${call.contactName ?? call.phone}${call.opportunityId ? ` · ${call.opportunityId}` : ""}`, detail: call.opportunityId || "—", direction: call.direction, outcome: call.status, duration: call.durationSeconds > 0 ? `${Math.floor(call.durationSeconds / 60)}m` : "—" }));
  const opportunityTableRows = opportunityEvents.map(item => ({ id: item.id, at: item.at, employee: employees.find(employee => employee.id === item.employeeId)?.name ?? "Employee", record: item.title, detail: item.recordId ?? item.detail, direction: "Opportunity", outcome: item.source, duration: "—" }));
  const breakTableRows = scopedBreaks.map(item => ({ id: item.id, at: item.startAt, employee: employees.find(employee => employee.id === item.employeeId)?.name ?? "Employee", record: item.kind, detail: `${item.allowedMinutes} min allowed`, direction: "Break", outcome: item.status, duration: item.overrunMinutes ? `${item.overrunMinutes}m over` : "—" }));
  const summaryRows = [...callTableRows, ...meetingTableRows, ...followUpTableRows, ...opportunityTableRows, ...breakTableRows, ...events.map(item => ({ id: item.id, at: item.at, employee: employees.find(employee => employee.id === item.employeeId)?.name ?? "Employee", record: item.title, detail: item.detail, direction: "Activity", outcome: item.status, duration: "—" }))];
  const tabs = [
    { id: "Summary", count: summaryRows.length },
    { id: "Calls", count: activityCalls.length },
    { id: "Meetings", count: meetingTableRows.length },
    { id: "Follow-ups", count: followUpTableRows.length },
    { id: "Opportunities", count: opportunityTableRows.length },
    { id: "Break compliance", count: breakTableRows.length },
  ];
  const activeRows = tab === "Summary" ? summaryRows : tab === "Calls" ? callTableRows : tab === "Meetings" ? meetingTableRows : tab === "Follow-ups" ? followUpTableRows : tab === "Opportunities" ? opportunityTableRows : breakTableRows;
  const columns = tab === "Calls" ? [{ id: "at", name: "Time" }, { id: "employee", name: "Employee" }, { id: "record", name: "Contact / opportunity" }, { id: "direction", name: "Direction" }, { id: "outcome", name: "Outcome" }, { id: "duration", name: "Talk time" }] : [{ id: "at", name: "Time" }, { id: "employee", name: "Employee" }, { id: "record", name: "Record" }, { id: "detail", name: "Details" }, { id: "outcome", name: "Status" }];
  onExportData({ title: `${tab} activity`, scope: `${period} · ${date}${selectedEmployee ? ` · ${selectedEmployee.name}` : " · All employees"}`, filename: `productivity-${tab.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}-${date}`, headers: columns.map(column => column.name), rows: activeRows.map(row => columns.map(column => column.id === "at" ? new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(row.at)) : column.id === "employee" ? row.employee : column.id === "record" ? row.record : column.id === "direction" ? row.direction : column.id === "outcome" ? row.outcome : column.id === "duration" ? row.duration : row.detail)) });
  return <div className="prod-content-stack prod-daily-activity">
    <Modal isOpen={showFilters} onOpenChange={setShowFilters} size="md" overlayClassName="prod-filter-overlay" className="prod-filter-drawer">
      <ModalHeader className="-mx-6 border-b border-separator-border px-12 pb-5 pt-4" title={<span className="flex flex-col gap-1"><span className="text-caption-1-semibold uppercase tracking-wide text-text-tertiary">Employee productivity</span><span>Filters</span></span>} description="Choose the activity period and narrow the records shown." />
      <ModalBody><div className="prod-content-stack">
        <div className="prod-filter-field"><span>Time period</span><div className="prod-period-switch" role="group" aria-label="Activity period">{(["Weekly", "Monthly"] as const).map(value => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)}>{value}</button>)}</div></div>
        <Input className="w-full" fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label={period === "Weekly" ? "Week of" : "Month"} type={period === "Weekly" ? "date" : "month"} value={period === "Weekly" ? date : date.slice(0, 7)} onChange={value => setDate(period === "Weekly" ? value : `${value}-01`)} />
        {employees.length > 1 && <Select label="Employee" selectedKey={selected} onSelectionChange={key => setEmployeeId(String(key))}><SelectItem id="all">All employees</SelectItem>{employees.map(employee => <SelectItem key={employee.id} id={employee.id}>{employee.name}</SelectItem>)}</Select>}
        {tab === "Calls" && <><Select label="Call direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key))}><SelectItem id="all">All directions</SelectItem><SelectItem id="incoming">Incoming</SelectItem><SelectItem id="outgoing">Outgoing</SelectItem></Select><Select label="Call outcome" selectedKey={outcome} onSelectionChange={key => setOutcome(String(key))}><SelectItem id="all">All outcomes</SelectItem>{[...new Set(activityCalls.map(call => call.status))].map(value => <SelectItem key={value} id={value.toLowerCase()}>{value}</SelectItem>)}</Select><p className="text-body-2-regular text-text-secondary">{activityCalls.filter(call => call.direction === "Incoming").length} incoming · {activityCalls.filter(call => call.direction === "Outgoing").length} outgoing</p></>}
        <p className="text-body-2-regular text-text-secondary">{activeRows.length} matching records</p>
      </div></ModalBody>
      <ModalFooter className="-mx-6 border-t border-separator-border px-12 pt-4 sm:justify-between"><Button variant="secondary" onClick={() => { setDate(today()); setEmployeeId("all"); setDirection("all"); setOutcome("all"); }}>Clear filters</Button><Button onClick={() => setShowFilters(false)}>Show results</Button></ModalFooter>
    </Modal>
    <Panel className="prod-daily-records">
      <nav className="prod-activity-tabs" aria-label="Activity categories">{tabs.map(item => <button key={item.id} type="button" className={tab === item.id ? "is-active" : ""} aria-current={tab === item.id ? "page" : undefined} onClick={() => setTab(item.id)}>{item.id}<span>{item.count}</span></button>)}</nav>
      <div className="prod-table-wrap prod-activity-table"><DataTable headers={columns.map(column => column.name)}>{activeRows.length ? activeRows.map(row => <tr key={row.id}>{columns.map(column => <td key={column.id}>{column.id === "at" ? <span>{fmtTime(row.at)}<small className="prod-cell-secondary">{new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short" }).format(new Date(row.at))}</small></span> : column.id === "employee" ? row.employee : column.id === "record" ? row.record : column.id === "direction" ? row.direction : column.id === "outcome" ? row.outcome : column.id === "duration" ? row.duration : row.detail}</td>)}</tr>) : <tr><td colSpan={columns.length}><ProductivityEmptyState message="No records yet" /></td></tr>}</DataTable></div>
    </Panel>
  </div>;
}

function MeetingCallingActivity({ state, meetings, followUps, filtersOpen, setFiltersOpen, onOpenAdjustment }: { state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; meetings: Meeting[]; followUps: ReturnType<typeof useMeetings>["state"]["followUps"]; filtersOpen: boolean; setFiltersOpen: (open: boolean) => void; onOpenAdjustment: (meeting: Meeting) => void }) {
  const [query, setQuery] = useState("");
  const [crmFilter, setCrmFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [participantFilter, setParticipantFilter] = useState("all");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const rows = [...meetings].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)).filter(meeting => {
    const matchesQuery = !query.trim() || [meeting.assignedTo, meeting.title, meeting.participants.join(" "), meeting.opportunityId, meeting.status, meeting.recordId].join(" ").toLowerCase().includes(query.trim().toLowerCase());
    const source = meeting.status === "Pending sync" ? "pending-sync" : "crm-record";
    return matchesQuery && (crmFilter === "all" || crmFilter === source) && (statusFilter === "all" || statusFilter === meeting.status) && (participantFilter === "all" || meeting.participants.includes(participantFilter)) && (employeeFilter === "all" || meeting.assignedTo === employeeFilter);
  });
  const statuses = [...new Set(meetings.map(meeting => meeting.status))].sort();
  const employees = [...new Set(meetings.map(meeting => meeting.assignedTo))].sort();
  const participants = [...new Set(meetings.flatMap(meeting => meeting.participants))].sort();
  const columns = [{ id: "employee", name: "Assigned employee" }, { id: "meeting", name: "Meeting" }, { id: "start", name: "Scheduled time" }, { id: "status", name: "CRM status" }, { id: "source", name: "Source" }, { id: "actions", name: "Original record" }];
  return <div className="prod-content-stack">
    <Panel className="prod-meeting-activity-panel"><ProductivityTable className="prod-meeting-table" ariaLabel="Meeting activity" columns={columns} rows={rows} rowKey={meeting => meeting.id} renderCell={(meeting, column) => column === "meeting" ? meeting.title : column === "employee" ? meeting.assignedTo : column === "start" ? fmtDateTime(meeting.startAt) : column === "status" ? displayStatus(meeting.status) : column === "source" ? meeting.status === "Pending sync" ? "CRM · calendar sync pending" : "CRM record" : <div className="prod-meeting-actions"><Link className="prod-text-link" href={`/library/modules/meetings?view=Meetings&meeting=${encodeURIComponent(meeting.id)}`}>Open record <RiArrowRightSLine className="size-4" /></Link>{meetingBreakConflicts(state, meeting).some(conflict => conflict.kind === "Lunch") && <Button size="small" variant="secondary" iconOnly leadingIcon={RiAlarmLine} aria-label="Schedule lunch around meeting" title="Schedule lunch around meeting" onClick={() => onOpenAdjustment(meeting)} />}</div>} /></Panel>
    <div className="prod-two-column"><Panel title="Calling activity"><div className="prod-connection-card"><div className="prod-connection-icon"><RiInformationLine className="size-5" /></div><div><strong>Calling provider not connected</strong><p>Live call state, start/end times and call counts are not available. No call metrics are inferred or counted as productive time.</p></div></div></Panel><Panel title="Follow-up activity" action={<Link href="/library/modules/meetings" className="prod-text-link">View records <RiArrowRightSLine className="size-4" /></Link>}><div className="prod-activity-list">{followUps.slice(0, 5).map(item => <div className="prod-history-row" key={item.id}><strong>{item.title}</strong><span>{item.assignedTo} · {fmtDateTime(item.dueAt)}</span><small>{item.recordId} · {item.status}</small></div>)}{!followUps.length && <ProductivityEmptyState message="No follow-ups yet" />}</div></Panel></div>
    <Modal isOpen={filtersOpen} onOpenChange={setFiltersOpen} size="md" overlayClassName="prod-filter-overlay" className="prod-filter-drawer"><ModalHeader className="-mx-6 border-b border-separator-border px-12 pb-5 pt-4" title="Meeting filters" description="Narrow the meeting records by CRM source, status, participant or employee." /><ModalBody><div className="prod-content-stack"><SearchField aria-label="Search meetings" placeholder="Search meetings or opportunity ID" value={query} onChange={setQuery} shape="rounded" /><Select label="CRM" selectedKey={crmFilter} onSelectionChange={key => setCrmFilter(String(key))}><SelectItem id="all">All CRM sources</SelectItem><SelectItem id="crm-record">CRM record</SelectItem><SelectItem id="pending-sync">Calendar sync pending</SelectItem></Select><Select label="Status" selectedKey={statusFilter} onSelectionChange={key => setStatusFilter(String(key))}><SelectItem id="all">All statuses</SelectItem>{statuses.map(status => <SelectItem id={status} key={status}>{displayStatus(status)}</SelectItem>)}</Select><Select label="Participants" selectedKey={participantFilter} onSelectionChange={key => setParticipantFilter(String(key))}><SelectItem id="all">All participants</SelectItem>{participants.map(name => <SelectItem id={name} key={name}>{name}</SelectItem>)}</Select><Select label="Assigned employee" selectedKey={employeeFilter} onSelectionChange={key => setEmployeeFilter(String(key))}><SelectItem id="all">All employees</SelectItem>{employees.map(name => <SelectItem id={name} key={name}>{name}</SelectItem>)}</Select><p className="text-body-2-regular text-text-secondary">{rows.length} matching records</p></div></ModalBody><ModalFooter className="prod-meeting-filter-footer border-t border-separator-border pt-4"><Button variant="secondary" onClick={() => { setQuery(""); setCrmFilter("all"); setStatusFilter("all"); setParticipantFilter("all"); setEmployeeFilter("all"); }}>Clear filters</Button><Button onClick={() => setFiltersOpen(false)}>Show results</Button></ModalFooter></Modal>
  </div>;
}

function ExceptionsCompliance({ employees, state, canReview, onReview, onCorrection, onAdjustment }: { employees: typeof initialUsers; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; canReview: boolean; onReview: (id: string) => void; onCorrection: (id: string) => void; onAdjustment: (id: string) => void }) {
  const [exceptionStatus, setExceptionStatus] = useState("all");
  const [employee, setEmployee] = useState("all");
  const [type, setType] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const types = [...new Set(state.exceptions.map(item => item.type))];
  const rows = state.exceptions.filter(item => (exceptionStatus === "all" || item.status === exceptionStatus) && (employee === "all" || item.employeeId === employee) && (type === "all" || item.type === type));
  const columns = [{ id: "date", name: "Date" }, { id: "employee", name: "Employee" }, { id: "type", name: "Exception" }, { id: "scheduled", name: "Scheduled" }, { id: "actual", name: "Actual" }, { id: "status", name: "Review status" }, { id: "remarks", name: "Review notes" }, { id: "action", name: "Action" }];
  return <div className="prod-content-stack prod-fill-reports prod-exceptions-page">
    <Modal isOpen={filtersOpen} onOpenChange={setFiltersOpen} size="md" overlayClassName="prod-filter-overlay" className="prod-filter-drawer">
      <ModalHeader className="-mx-6 border-b border-separator-border px-12 pb-5 pt-4" title={<span className="flex flex-col gap-1"><span className="text-caption-1-semibold uppercase tracking-wide text-text-tertiary">Employee productivity</span><span>Exception filters</span></span>} description="Narrow records by review status, employee or exception type." />
      <ModalBody><div className="prod-content-stack"><Select label="Review status" selectedKey={exceptionStatus} onSelectionChange={key => setExceptionStatus(String(key))}><SelectItem id="all">All review statuses</SelectItem>{["Open", "Reviewed", "Clarification requested"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Employee" selectedKey={employee} onSelectionChange={key => setEmployee(String(key))}><SelectItem id="all">All employees</SelectItem>{employees.map(item => <SelectItem key={item.id} id={item.id}>{item.name}</SelectItem>)}</Select><Select label="Exception type" selectedKey={type} onSelectionChange={key => setType(String(key))}><SelectItem id="all">All exception types</SelectItem>{types.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><p className="text-body-2-regular text-text-secondary">{rows.length} matching records</p></div></ModalBody>
      <ModalFooter className="prod-meeting-filter-footer border-t border-separator-border pt-4"><Button variant="secondary" onClick={() => { setExceptionStatus("all"); setEmployee("all"); setType("all"); }}>Clear filters</Button><Button onClick={() => setFiltersOpen(false)}>Show results</Button></ModalFooter>
    </Modal>
    <header className="prod-page-heading"><h2 className="text-title-2-medium">Exceptions &amp; Compliance</h2><div className="prod-page-actions"><Button size="small" variant={filtersOpen ? "primary" : "secondary"} iconOnly leadingIcon={RiFilter3Line} aria-label="Open exception filters" title="Open exception filters" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)} /></div></header>
    <section className="prod-panel prod-exceptions-table-card"><ProductivityTable className="prod-exceptions-table-wrap" ariaLabel="Productivity exceptions" columns={columns} rows={rows} rowKey={item => item.id} renderCell={(item, column) => column === "date" ? item.date : column === "employee" ? employees.find(user => user.id === item.employeeId)?.name ?? "Employee" : column === "type" ? item.type : column === "scheduled" ? item.scheduled : column === "actual" ? item.actual : column === "status" ? displayStatus(item.status) : column === "remarks" ? item.remarks || "—" : <Button size="small" variant="secondary" onClick={() => onReview(item.id)}>Review</Button>} /></section>
    <div className="prod-two-column prod-exceptions-support-panels">
      <Panel title="Correction requests">
        <div className="prod-activity-list">
          {state.corrections.map(item => <div className="prod-review-item" key={item.id}><div><strong>{item.field} · {employees.find(user => user.id === item.employeeId)?.name}</strong><small>{item.originalValue} → {item.proposedValue}</small><p>{item.reason}</p><span>{item.id} · {fmtDateTime(item.requestedAt)} · {item.requestedBy}</span></div><div className="prod-review-actions">{displayStatus(item.status)}{canReview && item.status === "Pending" && <Button size="small" variant="secondary" onClick={() => onCorrection(item.id)}>Review</Button>}</div></div>)}
          {!state.corrections.length && <ProductivityEmptyState message="No requests yet" />}
        </div>
      </Panel>
      <Panel title="Meeting-based break adjustments">
        <div className="prod-activity-list">
          {state.adjustments.map(item => <div className="prod-review-item" key={item.id}><div><strong>{employees.find(user => user.id === item.employeeId)?.name} · {item.meetingId}</strong><small>{item.original} → {item.proposed}</small><p>{item.reason}</p><span>Created {fmtDateTime(item.createdAt)}{item.reviewedBy ? ` · reviewed by ${item.reviewedBy}` : ""}</span></div><div className="prod-review-actions">{displayStatus(item.status)}{canReview && item.status === "Pending review" && <Button size="small" variant="secondary" onClick={() => onAdjustment(item.id)}>Review</Button>}</div></div>)}
          {!state.adjustments.length && <ProductivityEmptyState message="No adjustments yet" />}
        </div>
      </Panel>
    </div>
  </div>;
}

function ProductivityReports({ employees, state, meetings, followUps, department, setDepartment, team, setTeam, showSummary, showFilters, setShowFilters, onExportData }: { employees: typeof initialUsers; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; meetings: Meeting[]; followUps: ReturnType<typeof useMeetings>["state"]["followUps"]; department: string; setDepartment: (value: string) => void; team: string; setTeam: (value: string) => void; showSummary: boolean; showFilters: boolean; setShowFilters: (value: boolean) => void; onExportData: (payload: ProductivityExportPayload) => void }) {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const rows = employees.filter(employee => (department === "all" || employee.department === department) && (team === "all" || employee.team === team));
  const breakRecords = state.breaks.filter(item => { const date = dayStart(Date.parse(item.startAt)); return date >= from && date <= to && rows.some(employee => employee.id === item.employeeId); });
  const report = rows.map(employee => { const sessions = breakRecords.filter(item => item.employeeId === employee.id); const follow = followUps.filter(item => item.assignedTo === employee.name); return { employee, status: state.statuses[employee.id] ?? "Offline", sessions, breakMinutes: sessions.reduce((sum, item) => sum + Math.max(0, Math.round((Date.parse(item.endAt ?? new Date().toISOString()) - Date.parse(item.startAt)) / 60_000)), 0), meetings: meetings.filter(item => item.assignedTo === employee.name).length, pending: follow.filter(item => item.status === "Pending").length, completed: follow.filter(item => item.status === "Completed").length, exceptions: state.exceptions.filter(item => item.employeeId === employee.id && item.date >= from && item.date <= to).length }; });
  const exportHeaders = ["Employee", "Department / team", "Recorded status", "Meetings", "Break / lunch time", "Pending follow-ups", "Completed follow-ups", "Exceptions"];
  onExportData({ title: "Productivity report", scope: `${from} to ${to} · ${department === "all" ? "All departments" : department} · ${team === "all" ? "All teams" : team}`, filename: `productivity-report-${from}-to-${to}`, headers: exportHeaders, rows: report.map(item => [item.employee.name, `${item.employee.department} · ${item.employee.team}`, item.status, String(item.meetings), `${item.breakMinutes} min`, String(item.pending), String(item.completed), String(item.exceptions)]) });
  const activityCount = state.activity.filter(item => rows.some(employee => employee.id === item.employeeId) && dayStart(Date.parse(item.at)) >= from && dayStart(Date.parse(item.at)) <= to).length;
  return <div className="prod-content-stack prod-fill-reports">
    <Modal isOpen={showFilters} onOpenChange={setShowFilters} size="md" overlayClassName="prod-filter-overlay" className="prod-filter-drawer">
      <ModalHeader className="-mx-6 border-b border-separator-border px-12 pb-5 pt-4" title={<span className="flex flex-col gap-1"><span className="text-caption-1-semibold uppercase tracking-wide text-text-tertiary">Employee productivity</span><span>Report filters</span></span>} description="Choose the dates, department and team for this report." />
      <ModalBody><div className="prod-content-stack"><Input className="w-full" fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="From" type="date" value={from} onChange={setFrom} /><Input className="w-full" fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="To" type="date" value={to} onChange={setTo} /><Select label="Department" selectedKey={department} onSelectionChange={key => setDepartment(String(key))}><SelectItem id="all">All departments</SelectItem>{initialDepartments.map(item => <SelectItem id={item.name} key={item.name}>{item.name}</SelectItem>)}</Select><Select label="Team" selectedKey={team} onSelectionChange={key => setTeam(String(key))}><SelectItem id="all">All teams</SelectItem>{[...new Set(employees.map(item => item.team).filter(Boolean))].map(item => <SelectItem id={item} key={item}>{item}</SelectItem>)}</Select><p className="text-body-2-regular text-text-secondary">{report.length} employees in this report</p></div></ModalBody>
      <ModalFooter className="-mx-6 border-t border-separator-border px-12 pt-4 sm:justify-between"><Button variant="secondary" onClick={() => { setFrom(today()); setTo(today()); setDepartment("all"); setTeam("all"); }}>Clear filters</Button><Button onClick={() => setShowFilters(false)}>Show results</Button></ModalFooter>
    </Modal>
    {showSummary && <div className="prod-metrics-grid prod-metrics-four"><Metric label="Employees in report" value={report.length} note="Authorized scope" /><Metric label="Break and lunch sessions" value={breakRecords.length} note="Within selected date range" /><Metric label="Recorded work events" value={activityCount} note="Saved events only" /><Metric label="Open exceptions" value={report.reduce((sum, item) => sum + item.exceptions, 0)} note="No misconduct inference" /></div>}
    <section className="prod-panel prod-fill-card"><div className="prod-table-wrap"><DataTable headers={["Employee", "Department / team", "Recorded status", "Meetings", "Break / lunch time", "Pending follow-ups", "Completed follow-ups", "Exceptions"]}>{report.length ? report.map(item => <tr key={item.employee.id}><td>{item.employee.name}</td><td>{item.employee.department} · {item.employee.team}</td><td><StatusBadge status={item.status} /></td><td>{item.meetings}</td><td>{item.breakMinutes} min</td><td>{item.pending}</td><td>{item.completed}</td><td>{item.exceptions}</td></tr>) : <tr><td colSpan={8}><ProductivityEmptyState message="No report data" /></td></tr>}</DataTable></div></section>
  </div>;
}





function meetingBreakConflicts(state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>, meeting: Meeting) {
  if (!["Scheduled", "Rescheduled", "Pending sync"].includes(meeting.status)) return [];
  const employee = activeEmployees.find(item => item.name === meeting.assignedTo);
  const schedule = employee && state.schedules.find(item => item.employeeId === employee.id);
  if (!employee || !schedule) return [];
  const meetingStart = Date.parse(meeting.startAt);
  const meetingEnd = meetingStart + meeting.duration * 60_000;
  const date = dayStart(meetingStart);
  const slots = [
    { kind: "First-half break" as const, time: scheduledBreakTime(state, employee.id, "First-half break", date), minutes: state.policy.firstBreakMinutes },
    { kind: "Lunch" as const, time: scheduledBreakTime(state, employee.id, "Lunch", date), minutes: state.policy.lunchMinutes },
    { kind: "Second-half break" as const, time: scheduledBreakTime(state, employee.id, "Second-half break", date), minutes: state.policy.secondBreakMinutes },
  ];
  return slots.filter(slot => {
    const start = Date.parse(`${date}T${slot.time}:00+05:30`);
    return start < meetingEnd && start + slot.minutes * 60_000 > meetingStart;
  });
}

function ProductivityPolicies({ state, draft, setDraft, onSave, onToggleNotification, onOpenAdjustment, meetings }: {
  state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>;
  draft: { name: string; description: string; scope: string; workingStart: string; workingEnd: string; workingDays: number[]; firstBreakTime: string; lunchTime: string; secondBreakTime: string; firstBreakMinutes: string; lunchMinutes: string; secondBreakMinutes: string; minimumGapMinutes: string; breakEndingSoonMinutes: string; requireManagerReview: boolean; effectiveFrom: string };
  setDraft: (value: typeof draft | ((current: typeof draft) => typeof draft)) => void;
  onSave: () => void;
  onToggleNotification: (key: string, value: boolean) => void;
  onOpenAdjustment: (meeting: Meeting) => void;
  meetings: Meeting[];
}) {
  const keys = ["breakEndingSoon", "breakExceeded", "lunchEndingSoon", "lunchExceeded", "scheduleUpdated", "meetingConflict", "statusChanged"] as const;
  const labels: Record<(typeof keys)[number], string> = { breakEndingSoon: "Break ending soon", breakExceeded: "Break duration exceeded", lunchEndingSoon: "Lunch ending soon", lunchExceeded: "Lunch duration exceeded", scheduleUpdated: "Schedule updated", meetingConflict: "Meeting overlaps a break", statusChanged: "Employee status changed" };
  const conflicts = meetings.flatMap(meeting => meetingBreakConflicts(state, meeting).filter(conflict => conflict.kind === "Lunch").map(conflict => ({ meeting, conflict })));
  const set = (key: keyof typeof draft, value: string | boolean | number[]) => setDraft(current => ({ ...current, [key]: value }));
  return <div className="prod-content-stack">
    <div className="prod-two-column prod-policy-columns">
      <section className="prod-panel prod-policy-editor">
        <header className="prod-panel-header"><div><h3>Workday policy</h3><span className="prod-muted">Version {state.policy.version} · Last updated {fmtDateTime(state.policy.updatedAt)}</span></div><Chip variant="caption" color="blue">{state.policy.scope}</Chip></header>
        <div className="prod-policy-form">
          <Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Policy name" value={draft.name} onChange={value => set("name", value)} />
          <Textarea fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Description" value={draft.description} onChange={value => set("description", value)} rows={2} resize="vertical" />
          <div className="prod-form-grid"><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Workday starts" type="time" value={draft.workingStart} onChange={value => set("workingStart", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Workday ends" type="time" value={draft.workingEnd} onChange={value => set("workingEnd", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Effective from" type="date" value={draft.effectiveFrom} onChange={value => set("effectiveFrom", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Policy scope" value="Organization" isDisabled /></div>
          <fieldset className="prod-days"><legend>Working days</legend><div>{weekdays.map((day, index) => <Checkbox key={day} isSelected={draft.workingDays.includes(index)} onChange={checked => set("workingDays", checked ? [...draft.workingDays, index].sort() : draft.workingDays.filter(value => value !== index))}>{day}</Checkbox>)}</div></fieldset>
          <div className="prod-policy-breaks"><h4>Break and lunch schedule</h4><div className="prod-form-grid"><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="First-half break time" type="time" value={draft.firstBreakTime} onChange={value => set("firstBreakTime", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Duration (minutes)" type="number" value={draft.firstBreakMinutes} onChange={value => set("firstBreakMinutes", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Lunch time" type="time" value={draft.lunchTime} onChange={value => set("lunchTime", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Duration (minutes)" type="number" value={draft.lunchMinutes} onChange={value => set("lunchMinutes", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Second-half break time" type="time" value={clockTime(clockMinutes(draft.lunchTime) + Number(draft.lunchMinutes || 0) + Number(draft.minimumGapMinutes || 0))} isDisabled /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Duration (minutes)" type="number" value={draft.secondBreakMinutes} onChange={value => set("secondBreakMinutes", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Minimum gap between breaks" type="number" value={draft.minimumGapMinutes} onChange={value => set("minimumGapMinutes", value)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Ending reminder (minutes)" type="number" value={draft.breakEndingSoonMinutes} onChange={value => set("breakEndingSoonMinutes", value)} /></div></div>
          <Checkbox isSelected={draft.requireManagerReview} onChange={checked => set("requireManagerReview", checked)}>Require manager review for exceptions</Checkbox>
          <div className="prod-policy-preview"><RiInformationLine className="size-4" /><span>Break entitlements: {draft.firstBreakMinutes}m + {draft.lunchMinutes}m lunch + {draft.secondBreakMinutes}m. Policy changes update policy-based schedules; employee overrides remain unchanged.</span></div>
          <Button onClick={onSave}>Save policy</Button>
        </div>
      </section>
      <section className="prod-panel"><header className="prod-panel-header"><div><h3>Notification preferences</h3><span className="prod-muted">Enabled events are also listed in Notifications & Automation.</span></div></header><div className="prod-policy-toggles">{keys.map(key => <label key={key}><span><strong>{labels[key]}</strong><small>In-app notice · retained in activity history</small></span><Checkbox aria-label={`Enable ${labels[key]} notifications`} isSelected={state.notificationPreferences[key]} onChange={checked => onToggleNotification(key, checked)} /></label>)}</div><div className="prod-policy-preview"><RiShieldCheckLine className="size-4" /><span>Notices are delivered only for recorded events. Calling and attendance signals require connected providers.</span></div></section>
    </div>
    <div className="prod-two-column"><Panel title="Lunch conflicts with meetings"><div className="prod-activity-list">{conflicts.slice(0, 8).map(({ meeting, conflict }) => <div className="prod-review-item" key={`${meeting.id}-${conflict.kind}`}><div><strong>{meeting.title}</strong><small>{meeting.assignedTo} · {fmtDateTime(meeting.startAt)} · Lunch at {timeLabel(conflict.time)}</small></div><Button size="small" variant="secondary" onClick={() => onOpenAdjustment(meeting)}>Schedule lunch</Button></div>)}{!conflicts.length && <ProductivityEmptyState message="No lunch conflicts found" />}</div></Panel>
      <Panel title="Policy history"><div className="prod-activity-list">{state.policyHistory.map(policy => <div className="prod-history-row" key={`${policy.id}-${policy.version}`}><strong>{policy.name} · v{policy.version}</strong><span>{policy.workingStart}–{policy.workingEnd} · {policy.workingDays.map(day => weekdays[day]).join(", ")}</span><small>{fmtDateTime(policy.updatedAt)} · {policy.updatedBy}</small></div>)}{!state.policyHistory.length && <ProductivityEmptyState message="No policy updates yet" />}</div></Panel></div>
  </div>;
}

function EmployeeDrawer({ employee, state, meetings, followUps, calls, now, onClose, onViewReport }: { employee?: typeof initialUsers[number]; state: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; meetings: Meeting[]; followUps: ReturnType<typeof useMeetings>["state"]["followUps"]; calls: CallRecord[]; now: number; onClose: () => void; onViewReport: () => void }) {
  if (!employee) return null;
  const schedule = state.schedules.find(item => item.employeeId === employee.id);
  const todayKey = today();
  const todayEvents = state.activity.filter(item => item.employeeId === employee.id && dayStart(Date.parse(item.at)) === todayKey);
  const todayCalls = calls.filter(item => item.employeeId === employee.id && dayStart(Date.parse(item.startedAt)) === todayKey);
  const connectedMinutes = Math.floor(todayCalls.filter(item => ["Connected", "Completed"].includes(item.status)).reduce((sum, item) => sum + item.durationSeconds, 0) / 60);
  const todayMeetings = meetings.filter(item => dayStart(Date.parse(item.startAt)) === todayKey && !["Cancelled", "Postponed"].includes(item.status));
  const completedMeetings = todayMeetings.filter(item => item.status === "MOM submitted").length;
  const completedFollowUps = followUps.filter(item => item.status === "Completed" && dayStart(Date.parse(item.dueAt)) === todayKey).length;
  const pendingFollowUps = followUps.filter(item => item.status === "Pending" && dayStart(Date.parse(item.dueAt)) === todayKey).length;
  const stageUpdates = todayEvents.filter(item => `${item.kind} ${item.title} ${item.detail}`.toLowerCase().includes("stage")).length;
  const breakMinutes = Math.floor(breakKinds.reduce((sum, kind) => sum + breakUsed(state.breaks, employee.id, kind, now), 0));
  const todayBreaks = state.breaks.filter(item => item.employeeId === employee.id && dayStart(Date.parse(item.startAt)) === todayKey);
  const overruns = todayBreaks.filter(item => item.status === "Overrun" || (item.overrunMinutes ?? 0) > 0).length;
  const firstLogin = todayEvents.filter(item => item.kind === "Work session" && item.title.toLowerCase().includes("started")).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
  const currentBreak = state.breaks.find(item => item.employeeId === employee.id && !item.endAt);
  const events = state.statusHistory.filter(item => item.employeeId === employee.id).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 5);
  const activityMetrics = [
    { label: "Working hours", value: schedule ? `${schedule.startTime}–${schedule.endTime}` : "Not scheduled" },
    { label: "Working days", value: schedule?.workingDays.map(day => weekdays[day]).join(", ") || "Not set" },
    { label: "First login", value: firstLogin ? fmtTime(firstLogin.at) : "Not recorded" },
    { label: "Expected return", value: currentBreak ? fmtTime(currentBreak.expectedEndAt) : "—" },
    { label: "Calls · connected talk time", value: `${todayCalls.length} calls · ${durationLabel(connectedMinutes)}` },
    { label: "Meeting participation", value: `${completedMeetings} recorded` },
    { label: "Follow-ups", value: `${completedFollowUps} completed · ${pendingFollowUps} pending` },
    { label: "Opportunity stage updates", value: String(stageUpdates) },
    { label: "Actual break time", value: durationLabel(breakMinutes) },
    { label: "Overruns", value: String(overruns) },
  ];
  return <Modal isOpen onOpenChange={open => !open && onClose()} size="wide" overlayClassName="prod-drawer-overlay" className="prod-drawer">
    <ModalHeader title="Employee activity" description="Today’s recorded workday" />
    <ModalBody><div className="prod-content-stack prod-drawer-content">
      <div className="prod-employee-activity-profile"><Avatar personName={employee.name} size="lg" /><div><strong>{employee.name}</strong><span>{employee.designation} · {employee.team} · {employee.department}</span></div></div>
      <div><StatusBadge status={state.statuses[employee.id] ?? "Offline"} /></div>
      <div className="prod-employee-activity-grid">{activityMetrics.map(item => <div key={item.label}><span>{item.label}</span><strong>{item.value}</strong></div>)}</div>
      <section className="prod-employee-activity-history"><h3>Status history</h3><div className="prod-activity-list">{events.map(item => <div className="prod-history-row" key={item.id}><strong>{item.note || `${item.status} status`}</strong><span>{fmtTime(item.at)} IST · {item.source === "Manual" ? "Manual status update" : item.source}</span></div>)}{!events.length && <ProductivityEmptyState message="No status updates yet" />}</div></section>
    </div></ModalBody><ModalFooter><Button variant="secondary" onClick={onClose}>Close</Button><Button leadingIcon={RiBarChartBoxLine} onClick={onViewReport}>View report</Button></ModalFooter>
  </Modal>;
}

const TIME_WHEEL_ROW_HEIGHT = 48;

function TimeWheelColumn({ label, values, selected, onChange }: { label: string; values: string[]; selected: string; onChange: (value: string) => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const scrollEndRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedRef = useRef(selected);
  const selectedIndex = values.indexOf(selected);
  selectedRef.current = selected;

  useEffect(() => {
    const list = listRef.current;
    if (list && selectedIndex >= 0) list.scrollTop = selectedIndex * TIME_WHEEL_ROW_HEIGHT;
  }, [selectedIndex]);

  useEffect(() => () => {
    if (scrollEndRef.current) clearTimeout(scrollEndRef.current);
  }, []);

  function moveSelection(direction: number) {
    const nextIndex = (values.indexOf(selected) + direction + values.length) % values.length;
    onChange(values[nextIndex]);
  }

  return <div className="prod-time-wheel-column" aria-label={label}>
    <div className="prod-time-wheel-list" ref={listRef} role="listbox" aria-label={label} onScroll={event => {
      if (scrollEndRef.current) clearTimeout(scrollEndRef.current);
      const list = event.currentTarget;
      scrollEndRef.current = setTimeout(() => {
        const index = Math.max(0, Math.min(values.length - 1, Math.round(list.scrollTop / TIME_WHEEL_ROW_HEIGHT)));
        if (values[index] !== selectedRef.current) onChange(values[index]);
      }, 220);
    }}>
      <span aria-hidden="true" className="prod-time-wheel-spacer" />
      {values.map(value => <button key={value} type="button" role="option" aria-selected={value === selected} aria-label={`${label} ${value}`} className={cx("prod-time-wheel-option", value === selected && "is-selected")} onClick={() => onChange(value)} onKeyDown={event => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault(); moveSelection(event.key === "ArrowUp" ? -1 : 1);
        }
      }}>{value}</button>)}
      <span aria-hidden="true" className="prod-time-wheel-spacer" />
    </div>
  </div>;
}

function TimeWheelPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [hours24, minutes] = value.split(":").map(Number);
  const hour = String(hours24 % 12 || 12);
  const minute = String(minutes).padStart(2, "0");
  const period = hours24 >= 12 ? "PM" : "AM";
  const displayTime = `${hour}:${minute} ${period}`;
  const commit = (nextHour: string, nextMinute: string, nextPeriod: string) => {
    const hour24 = (Number(nextHour) % 12) + (nextPeriod === "PM" ? 12 : 0);
    onChange(`${String(hour24).padStart(2, "0")}:${nextMinute}`);
  };

  return <section className="prod-time-picker" aria-label="Choose lunch start time">
    <header className="prod-time-picker-header"><span>Time</span><output>{displayTime}</output></header>
    <div className="prod-time-wheel" aria-label={`Selected time ${displayTime}`}>
      <div className="prod-time-wheel-selection" aria-hidden="true" />
      <TimeWheelColumn label="Hour" values={Array.from({ length: 12 }, (_, index) => String(index + 1))} selected={hour} onChange={next => commit(next, minute, period)} />
      <TimeWheelColumn label="Minute" values={Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"))} selected={minute} onChange={next => commit(hour, next, period)} />
      <TimeWheelColumn label="AM or PM" values={["AM", "PM"]} selected={period} onChange={next => commit(hour, minute, next)} />
    </div>
  </section>;
}

function ProductivityDialog({ kind, employee, schedule, setSchedule, policy, productivityState, meetings, statusDraft, setStatusDraft, statusNote, setStatusNote, correctionField, setCorrectionField, correctionOriginal, setCorrectionOriginal, correctionProposed, setCorrectionProposed, correctionReason, setCorrectionReason, correction, exception, adjustment, remarks, setRemarks, correctionReviewNote, setCorrectionReviewNote, adjustmentReviewNote, setAdjustmentReviewNote, adjustmentMeeting, setAdjustmentMeeting, currentLunchTime, onClose, onSaveSchedule, onSaveStatus, onReviewException, onReviewCorrection, onReviewAdjustment, onRequestCorrection, onApplyLunch }: {
  kind: "schedule" | "policy" | "exception" | "correction" | "correction-review" | "adjustment" | "adjustment-review" | "status";
  employee?: typeof initialUsers[number]; schedule: Schedule | null; setSchedule: (value: Schedule | null | ((current: Schedule | null) => Schedule | null)) => void; policy: Policy; productivityState: NonNullable<ReturnType<typeof useProductivityStore>["state"]>; meetings: Meeting[]; statusDraft: ProductivityStatus; setStatusDraft: (value: ProductivityStatus) => void; statusNote: string; setStatusNote: (value: string) => void; correctionField: string; setCorrectionField: (value: string) => void; correctionOriginal: string; setCorrectionOriginal: (value: string) => void; correctionProposed: string; setCorrectionProposed: (value: string) => void; correctionReason: string; setCorrectionReason: (value: string) => void; correction?: NonNullable<ReturnType<typeof useProductivityStore>["state"]>["corrections"][number]; exception?: ProductivityException; adjustment?: ScheduleAdjustment; remarks: string; setRemarks: (value: string) => void; correctionReviewNote: string; setCorrectionReviewNote: (value: string) => void; adjustmentReviewNote: string; setAdjustmentReviewNote: (value: string) => void; adjustmentMeeting: Meeting | null; setAdjustmentMeeting: (meeting: Meeting | null) => void; currentLunchTime: string; onClose: () => void; onSaveSchedule: () => void; onSaveStatus: () => void; onReviewException: (item: ProductivityException, status: ProductivityException["status"]) => void; onReviewCorrection: (id: string, status: "Approved" | "Declined") => void; onReviewAdjustment: (id: string, status: "Approved" | "Declined") => void; onRequestCorrection: () => void; onApplyLunch: (meeting: Meeting | null, newStartTime: string, reason: string) => void;
}) {
  const [adjustmentStartTime, setAdjustmentStartTime] = useState(currentLunchTime);
  const [lunchReason, setLunchReason] = useState("");
  useEffect(() => {
    if (!adjustmentMeeting) { setAdjustmentStartTime(currentLunchTime); return; }
    const meetingEnd = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(Date.parse(adjustmentMeeting.startAt) + adjustmentMeeting.duration * 60_000));
    setAdjustmentStartTime(clockMinutes(currentLunchTime) < clockMinutes(meetingEnd) ? meetingEnd : currentLunchTime);
  }, [adjustmentMeeting?.id, adjustmentMeeting?.duration, adjustmentMeeting?.startAt, currentLunchTime]);
  const titles = { schedule: "Edit working schedule", policy: "Edit productivity policy", exception: "Review exception", correction: "Request activity correction", "correction-review": "Review correction request", adjustment: "Schedule lunch", "adjustment-review": "Review schedule adjustment", status: "Update your status" };
  const descriptions = { schedule: `${employee?.name ?? "Employee"} · ${schedule?.timezone ?? "IST"}`, policy: "Set workday and break settings for the organization.", exception: "Add a note before recording a review decision.", correction: "The original activity remains unchanged while the request is reviewed.", "correction-review": "Review the request without changing the original activity record.", adjustment: "Choose a lunch start time and tell us why it needs to move.", "adjustment-review": "Approve or decline this request. The original schedule remains preserved.", status: "Choose the status you want to record for your workday." };
  const [scheduleNote, setScheduleNote] = useState("");
  const [adjustmentStatus, setAdjustmentStatus] = useState<"Approved" | "Declined">("Approved");
  const title = titles[kind];
  const save = () => {
    if (kind === "schedule") onSaveSchedule();
    else if (kind === "status") onSaveStatus();
    else if (kind === "correction") onRequestCorrection();
    else if (kind === "adjustment") onApplyLunch(adjustmentMeeting, adjustmentStartTime, lunchReason);
    else if (kind === "exception" && exception) onReviewException(exception, adjustmentStatus === "Approved" ? "Reviewed" : "Clarification requested");
    else if (kind === "correction-review" && correction) onReviewCorrection(correction.id, adjustmentStatus);
    else if (kind === "adjustment-review" && adjustment) onReviewAdjustment(adjustment.id, adjustmentStatus);
  };
  const isCorrectionRequest = kind === "correction";
  const isAdjustmentRequest = kind === "adjustment";
  const isSideRequest = isCorrectionRequest || isAdjustmentRequest;
  const isSidePanel = isSideRequest || kind === "exception";
  const correctionTitle = <span className="flex flex-col gap-1"><span className="text-caption-1-semibold uppercase tracking-wide text-text-tertiary">Employee productivity</span><span>{title}</span></span>;
  const adjustmentMeetings = meetings.filter(meeting => dayStart(Date.parse(meeting.startAt)) === today() && meeting.assignedTo === employee?.name && !["Cancelled", "Postponed"].includes(meeting.status));
  const adjustmentTitle = <span className="flex flex-col gap-1"><span>{title}</span><span className="text-body-2-regular text-text-secondary">{adjustmentMeeting?.assignedTo ?? employee?.name ?? "Employee"} · Today</span></span>;
  return <Modal isOpen onOpenChange={open => !open && onClose()} size={isSidePanel ? "md" : "xl"} overlayClassName={isSidePanel ? "prod-filter-overlay" : undefined} className={isAdjustmentRequest ? "prod-filter-drawer prod-break-adjustment-drawer" : isCorrectionRequest ? "prod-filter-drawer prod-correction-drawer" : kind === "exception" ? "prod-filter-drawer prod-exception-review-drawer" : "prod-form-dialog"}><ModalHeader className={isSidePanel ? "-mx-6 border-b border-separator-border px-12 pb-5 pt-4" : undefined} title={isAdjustmentRequest ? adjustmentTitle : isCorrectionRequest ? correctionTitle : title} description={isSideRequest ? undefined : descriptions[kind]} icon={isSidePanel ? undefined : RiCalendarEventLine} />
    <ModalBody className={isAdjustmentRequest ? "prod-break-adjustment-scroll" : undefined}><div className="prod-dialog-fields">
      {kind === "schedule" && schedule && <><div className="prod-form-grid"><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Workday starts" type="time" value={schedule.startTime} onChange={value => setSchedule(current => current ? { ...current, startTime: value } : current)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Workday ends" type="time" value={schedule.endTime} onChange={value => setSchedule(current => current ? { ...current, endTime: value } : current)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Effective from" type="date" value={schedule.effectiveFrom} onChange={value => setSchedule(current => current ? { ...current, effectiveFrom: value, source: "Employee override" } : current)} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Location" value={schedule.location} onChange={value => setSchedule(current => current ? { ...current, location: value, source: "Employee override" } : current)} /></div><fieldset className="prod-days"><legend>Working days</legend><div>{weekdays.map((day, index) => <Checkbox key={day} isSelected={schedule.workingDays.includes(index)} onChange={checked => setSchedule(current => current ? { ...current, workingDays: checked ? [...current.workingDays, index].sort() : current.workingDays.filter(value => value !== index), source: "Employee override" } : current)}>{day}</Checkbox>)}</div></fieldset><Textarea fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Change note" value={scheduleNote} onChange={setScheduleNote} rows={2} resize="vertical" placeholder="Reason for schedule update" /><div className="prod-policy-preview"><RiHistoryLine className="size-4" /><span>Previous hours and new hours are retained in schedule history.</span></div></>}
      {kind === "status" && <><Select label="Workday status" selectedKey={statusDraft === "On Break" || statusDraft === "Lunch" ? "Available" : statusDraft} onSelectionChange={key => setStatusDraft(String(key) as ProductivityStatus)}>{statusOptions.filter(item => !["Offline", "On Break", "Lunch"].includes(item)).map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Textarea fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Note (optional)" value={statusNote} onChange={setStatusNote} rows={2} resize="vertical" placeholder="Add a short status note" /></>}
      {kind === "correction" && <><div className="prod-form-grid"><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Activity field" value={correctionField} onChange={setCorrectionField} /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Original value" value={correctionOriginal} onChange={setCorrectionOriginal} placeholder="Recorded value or time" /><Input fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Proposed correction" value={correctionProposed} onChange={setCorrectionProposed} placeholder="Correct value or time" /></div><Textarea fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Reason for correction" value={correctionReason} onChange={setCorrectionReason} rows={3} resize="vertical" placeholder="Explain why the record needs correction" /></>}
      {kind === "correction-review" && correction && <><div className="prod-review-detail"><strong>{correction.field} · {employee?.name}</strong><span>{correction.originalValue} → {correction.proposedValue}</span><p>{correction.reason}</p><small>Requested {fmtDateTime(correction.requestedAt)} · {correction.requestedBy}</small></div><Select label="Decision" selectedKey={adjustmentStatus} onSelectionChange={key => setAdjustmentStatus(String(key) as "Approved" | "Declined")}><SelectItem id="Approved">Approve request</SelectItem><SelectItem id="Declined">Decline request</SelectItem></Select><Textarea fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Review note" value={correctionReviewNote} onChange={setCorrectionReviewNote} rows={3} resize="vertical" placeholder="Record the decision reason" /></>}
      {kind === "exception" && exception && <><div className="prod-review-detail"><strong>{exception.type} · {employee?.name}</strong><span>Scheduled: {exception.scheduled} · Actual: {exception.actual}</span><small>{exception.date} · Current state: {exception.status}</small></div><Select label="Review decision" selectedKey={adjustmentStatus} onSelectionChange={key => setAdjustmentStatus(String(key) as "Approved" | "Declined")}><SelectItem id="Approved">Mark reviewed</SelectItem><SelectItem id="Declined">Request clarification</SelectItem></Select><Textarea fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Review note" value={remarks} onChange={setRemarks} rows={3} resize="vertical" placeholder="Add context for the employee and audit history" /></>}
      {isAdjustmentRequest && <>
        <Select label="Meeting (optional)" selectedKey={adjustmentMeeting?.id ?? "none"} onSelectionChange={key => setAdjustmentMeeting(String(key) === "none" ? null : meetings.find(meeting => meeting.id === String(key)) ?? null)}>
          <SelectItem id="none">No meeting selected</SelectItem>
          {adjustmentMeetings.map(meeting => <SelectItem key={meeting.id} id={meeting.id}>{localClock(meeting.startAt)}–{localClock(Date.parse(meeting.startAt) + meeting.duration * 60_000)} · {meeting.title}</SelectItem>)}
        </Select>
        <TimeWheelPicker value={adjustmentStartTime} onChange={setAdjustmentStartTime} />
        <Textarea fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Reason" value={lunchReason} onChange={setLunchReason} rows={3} resize="vertical" placeholder="Add a short reason for this lunch time" />
      </>}
      {kind === "adjustment-review" && adjustment && <><div className="prod-review-detail"><strong>{adjustment.meetingId} · {employee?.name}</strong><span>{adjustment.original} → {adjustment.proposed}</span><p>{adjustment.reason}</p><small>Requested {fmtDateTime(adjustment.createdAt)}</small></div><Select label="Decision" selectedKey={adjustmentStatus} onSelectionChange={key => setAdjustmentStatus(String(key) as "Approved" | "Declined")}><SelectItem id="Approved">Approve request</SelectItem><SelectItem id="Declined">Decline request</SelectItem></Select><Textarea fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" label="Review note" value={adjustmentReviewNote} onChange={setAdjustmentReviewNote} rows={3} resize="vertical" placeholder="Record the decision reason" /></>}
    </div></ModalBody><ModalFooter className={kind === "exception" ? "prod-exception-review-footer -mx-6 px-6 pt-4" : isSidePanel ? "prod-request-drawer-footer -mx-6 border-t border-separator-border px-6 pt-4" : undefined}><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>{kind === "schedule" ? "Save schedule" : kind === "status" ? "Save status" : kind === "correction" ? "Submit request" : kind === "adjustment" ? "Apply lunch time" : "Save review"}</Button></ModalFooter>
  </Modal>;
}
