"use client";

import { useEffect, useState } from "react";
import { RiAddLine, RiArchiveLine, RiArrowDownSLine, RiArrowLeftSLine, RiArrowRightSLine, RiCalendarLine, RiCheckLine, RiDeleteBinLine, RiFilter3Line, RiInboxUnarchiveLine, RiMailLine, RiMailUnreadLine, RiNotification3Line, RiSettings3Line, RiStarFill, RiStarLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { useDeleteConfirmation } from "@/components/base/modal/use-delete-confirmation";
import { IconButton } from "@/components/base/buttons/icon-button";
import { Avatar } from "@/components/base/avatar/avatar";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Select, SelectItem } from "@/components/base/select/select";
import { Input } from "@/components/base/input/input";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import { ReviewShell } from "@/modules/screen-library/components/review-shell";
import { saveActiveCrmRole } from "@/modules/screen-library/lib/table-columns";
import { AdvancedLeadFilters } from "@/modules/leads/components/advanced-lead-filters";
import { cx } from "@/utils/cx";
import { canViewRecord, displayTime, followUpStatus, istParts, meetingProfiles, reminderIsCurrent, updateReminderSettings } from "../records";
import { updateMeetings, useMeetingProfile, useMeetings } from "../store";
import type { FollowUp, Meeting, MeetingProfile, MeetingsState, ReminderPolicy } from "../types";
import { FollowUpForm, MeetingForm, fieldClass, type ActionMode } from "./meeting-forms";
import { EntityDetail, StatusBadge } from "./record-detail";
import { MeetingPlatformLogo } from "./meeting-platform";
import { GoogleIntegrationSettings } from "./google-integration-settings";
import Link from "next/link";
import "@/modules/leads/components/leads.css";
import "./meetings.css";

type View = "Meetings" | "Notifications" | "Settings";
const statusOptions = ["Pending sync", "Scheduled", "Rescheduled", "Awaiting MOM", "MOM submitted", "Postponed", "Customer did not attend", "Internal participant did not attend", "Pending", "Completed", "Overdue", "Cancelled"];
export function MeetingsWorkspace() {
  const { requestDelete, confirmationDialog } = useDeleteConfirmation();
  const { state, now, error, ready } = useMeetings(); const [profile, setProfile] = useMeetingProfile();
  const [view, setView] = useState<View>("Meetings");
  const [sectionsOpen, setSectionsOpen] = useState(true);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(2000, 0, 1));
  const [calendarMode, setCalendarMode] = useState<"week" | "month">("month");
  const [selectedDate, setSelectedDate] = useState("");
  const selectCalendarDate = (date: string) => { setSelectedDate(date); const parsed = new Date(`${date}T12:00:00`); setCalendarMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1)); };
  const [notificationFilter, setNotificationFilter] = useState<NotificationFilter>("All");
  const [selectedNotificationId, setSelectedNotificationId] = useState<string | null>(null);
  const [status, setStatus] = useState("all"); const [owner, setOwner] = useState("all"); const [category, setCategory] = useState("all");
  const [advanced, setAdvanced] = useState(false);
  const [create, setCreate] = useState<"meeting" | "follow-up" | null>(null); const [meetingInitialDate, setMeetingInitialDate] = useState(""); const [meetingInitialTime, setMeetingInitialTime] = useState(""); const [detail, setDetail] = useState<{ kind: "meeting" | "follow-up"; id: string; action?: ActionMode | "minutes" | "follow-up" } | null>(null);
  const [openMeetingMenuId, setOpenMeetingMenuId] = useState<string | null>(null);
  const [notice, setNotice] = useState(""); const fade = useScrollFade();
  const activityView = view === "Meetings";
  const scope = "meetings";
  useEffect(() => { if (ready && now > 0 && calendarMonth.getFullYear() === 2000) { const date = new Date(now); setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1)); setSelectedDate(istParts(date.toISOString()).date); } }, [ready, now, calendarMonth]);
  useEffect(() => { setSelectedNotificationId(null); }, [view]);
  const recordFor = (id: string) => state.records.find(record => record.id === id);
  const entries: (Meeting | FollowUp)[] = [...state.meetings, ...state.followUps].filter(item => canViewRecord(profile, recordFor(item.recordId)));
  const statusFor = (item: Meeting | FollowUp) => "dueAt" in item ? followUpStatus(item, now) : item.status;
  const dateFor = (item: Meeting | FollowUp) => "dueAt" in item ? item.dueAt : item.startAt;
  const valueFor = (item: Meeting | FollowUp, field: string) => {
    const record = recordFor(item.recordId);
    return field === "title" ? item.title : field === "id" ? item.id : field === "customer" ? record?.name ?? "" : field === "brand" ? record?.brand ?? "" : field === "owner" ? item.assignedTo : field === "due" ? istParts(dateFor(item)).date : field === "status" ? statusFor(item) : field === "category" ? "priority" in item ? item.priority : item.category : field === "source" ? "source" in item ? item.source?.type ?? "Direct follow-up" : "format" in item ? item.format : "Direct follow-up" : "";
  };
  const basic = entries.filter(item => (status === "all" || statusFor(item) === status) && (owner === "all" || item.assignedTo === owner) && (category === "all" || valueFor(item, "category") === category));
  const filtered = basic.sort((a, b) => Date.parse(dateFor(a)) - Date.parse(dateFor(b)));
  const meetingFilterCount = Number(status !== "all") + Number(owner !== "all") + Number(category !== "all");
  const meetingContextFilters = <div className="flex flex-col gap-4"><Select label="Status" aria-label="Filter meetings and follow-ups by status" selectedKey={status} onSelectionChange={key => setStatus(String(key))}><SelectItem id="all">All statuses</SelectItem>{statusOptions.map(value => <SelectItem key={value} id={value}>{value}</SelectItem>)}</Select><Select label="Assignee" aria-label="Filter meetings and follow-ups by assignee" selectedKey={owner} onSelectionChange={key => setOwner(String(key))}><SelectItem id="all">All assignees</SelectItem>{[...new Set(entries.map(item => item.assignedTo))].map(value => <SelectItem key={value} id={value}>{value}</SelectItem>)}</Select><Select label="Type or priority" aria-label="Filter meetings by type or follow-up by priority" selectedKey={category} onSelectionChange={key => setCategory(String(key))}><SelectItem id="all">All types</SelectItem>{["Manager meeting", "Brand meeting", "Follow-up meeting"].map(value => <SelectItem key={value} id={value}>{value}</SelectItem>)}{["High", "Medium", "Low"].map(value => <SelectItem key={value} id={value}>{value} priority</SelectItem>)}</Select></div>;
  const notifications = state.notifications.filter(item => !item.deletedBy?.includes(profile.id) && canViewRecord(profile, recordFor(item.recordId)) && reminderIsCurrent(state, item.id)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const inboxNotifications = notifications.filter(item => !item.archivedBy?.includes(profile.id));
  const unread = inboxNotifications.filter(item => !item.readBy.includes(profile.id)).length;
  function shiftMonth(amount: number) {
    const next = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + amount, 1, 12);
    const selectedDay = selectedDate ? Number(selectedDate.slice(-2)) : new Date(now).getDate();
    const day = Math.min(selectedDay, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate());
    const key = calendarDateKey(new Date(next.getFullYear(), next.getMonth(), day, 12));
    setCalendarMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    setSelectedDate(key);
  }
  function changeView(next: View) { setView(next); setStatus("all"); setOwner("all"); setCategory("all"); setAdvanced(false); setNotice(""); }
  function focusNotifications() { changeView("Notifications"); }
  function markRead(id?: string) { try { updateMeetings(current => ({ ...current, notifications: current.notifications.map(item => (!id || item.id === id) && !item.deletedBy?.includes(profile.id) && (id || !item.archivedBy?.includes(profile.id)) && canViewRecord(profile, current.records.find(record => record.id === item.recordId)) ? { ...item, readBy: [...new Set([...item.readBy, profile.id])] } : item) })); } catch (failure) { setNotice((failure as Error).message); } }
  function markNotificationsRead(ids: string[]) { try { const selectedIds = new Set(ids); updateMeetings(current => ({ ...current, notifications: current.notifications.map(item => selectedIds.has(item.id) ? { ...item, readBy: [...new Set([...item.readBy, profile.id])] } : item) })); } catch (failure) { setNotice((failure as Error).message); } }
  function setNotificationRead(id: string, isRead: boolean) { try { updateMeetings(current => ({ ...current, notifications: current.notifications.map(item => item.id === id ? { ...item, readBy: isRead ? [...new Set([...item.readBy, profile.id])] : item.readBy.filter(userId => userId !== profile.id) } : item) })); } catch (failure) { setNotice((failure as Error).message); } }
  function updateNotification(id: string, action: "archive" | "restore" | "delete" | "star") { if (action === "delete") { const item = state.notifications.find(notification => notification.id === id); if (item) requestDelete("notification", () => { try { updateMeetings(current => ({ ...current, notifications: current.notifications.map(entry => entry.id === id ? { ...entry, deletedBy: [...new Set([...(entry.deletedBy ?? []), profile.id])] } : entry) })); setSelectedNotificationId(null); } catch (failure) { setNotice((failure as Error).message); } }); return; } try { updateMeetings(current => ({ ...current, notifications: current.notifications.map(item => {
    if (item.id !== id) return item;
    if (action === "archive") return { ...item, archivedBy: [...new Set([...(item.archivedBy ?? []), profile.id])] };
    if (action === "star") return { ...item, starredBy: item.starredBy?.includes(profile.id) ? item.starredBy.filter(userId => userId !== profile.id) : [...new Set([...(item.starredBy ?? []), profile.id])] };
    return { ...item, archivedBy: (item.archivedBy ?? []).filter(userId => userId !== profile.id) };
  }) })); if (action !== "star") setSelectedNotificationId(null); } catch (failure) { setNotice((failure as Error).message); } }
  function deleteNotifications(ids: string[]) { if (!ids.length) return; requestDelete(ids.length === 1 ? "notification" : `${ids.length} notifications`, () => { try { const selectedIds = new Set(ids); updateMeetings(current => ({ ...current, notifications: current.notifications.map(item => selectedIds.has(item.id) ? { ...item, deletedBy: [...new Set([...(item.deletedBy ?? []), profile.id])] } : item) })); setSelectedNotificationId(null); } catch (failure) { setNotice((failure as Error).message); } }); }
  const visibleNotifications = notifications.filter(item => {
    const archived = item.archivedBy?.includes(profile.id) ?? false;
    if (notificationFilter === "Archived") return archived;
    if (archived) return false;
    if (notificationFilter === "Favorites") return item.starredBy?.includes(profile.id) ?? false;
    return notificationFilter === "All" || (notificationFilter === "Unread" ? !item.readBy.includes(profile.id) : notificationFilter === "Meetings" ? item.kind === "meeting" : item.kind === "follow-up");
  });
  const selectedNotification = visibleNotifications.find(item => item.id === selectedNotificationId) ?? visibleNotifications[0] ?? null;
  const navItems = [{ name: "Meetings", icon: RiCalendarLine }, { name: "Notifications", icon: RiNotification3Line }, { name: "Settings", icon: RiSettings3Line }];
  const navigation = <nav className="review-navigation mf-navigation" aria-label="Meeting navigation"><div className="flex flex-col gap-2">
    <div className="flex items-stretch gap-0 rounded-xl bg-button-primary p-1 text-text-white">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-start text-caption-2-semibold tracking-tight text-text-white outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" aria-current={view === "Meetings" ? "page" : undefined} onClick={() => changeView("Meetings")}><RiCalendarLine className="size-4 shrink-0" /><span className="truncate whitespace-nowrap">Meetings</span></button>
      <button type="button" className="flex w-7 shrink-0 items-center justify-center rounded-lg text-text-white hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" aria-label={sectionsOpen ? "Collapse meeting sections" : "Expand meeting sections"} aria-expanded={sectionsOpen} onClick={() => setSectionsOpen(open => !open)}><RiArrowDownSLine className={`size-4 transition-transform ${sectionsOpen ? "" : "-rotate-90"}`} /></button>
    </div>
    {sectionsOpen && <div className="ms-3 flex flex-col gap-1 border-s border-separator-border ps-2">{navItems.map(item => <Button key={item.name} variant="ghost" leadingIcon={item.icon} className={cx("w-full justify-start", view === item.name ? "bg-accent-50 text-accent-800 hover:bg-accent-100" : "bg-background-primary-default text-text-secondary hover:bg-background-secondary-hover")} aria-current={view === item.name ? "page" : undefined} onClick={() => item.name === "Notifications" ? focusNotifications() : changeView(item.name as View)}>{item.name}{item.name === "Notifications" && unread > 0 ? ` (${unread})` : ""}</Button>)}</div>}
  </div></nav>;
  return <DirectionProvider locale="en-US"><ReviewShell moduleName="Meetings" icon="calendar" subtitle="Meetings & follow-ups" overviewHref="/library/modules/meetings" title={view} className="mf-shell" navigation={navigation} sidebarAccount={<div className="h-2" aria-hidden="true" />}>
    <div className="relative min-h-0 min-w-0 flex-1"><div className="mf-page" onScroll={fade.onScroll}>
      {activityView && <section className="mf-calendar-panel" aria-label="Meeting and follow-up calendar">
        <header className="mf-meeting-toolbar">
          <div className="mf-meeting-toolbar-left">
            <Button variant="secondary" size="small" onClick={() => { const today = new Date(now); selectCalendarDate(istParts(today.toISOString()).date); }}>Today</Button>
            <IconButton icon={RiArrowLeftSLine} aria-label={calendarMode === "month" ? "Previous month" : "Previous week"} disabled={!ready} onClick={() => calendarMode === "month" ? shiftMonth(-1) : selectCalendarDate(addCalendarDays(selectedDate, -7))} />
            <h2 className="mf-calendar-title">{calendarMode === "month" ? calendarMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" }) : formatWeekTitle(selectedDate)}</h2>
            <IconButton icon={RiArrowRightSLine} aria-label={calendarMode === "month" ? "Next month" : "Next week"} disabled={!ready} onClick={() => calendarMode === "month" ? shiftMonth(1) : selectCalendarDate(addCalendarDays(selectedDate, 7))} />
            <span className="relative"><IconButton icon={RiFilter3Line} aria-label={meetingFilterCount ? `Meeting and follow-up filters, ${meetingFilterCount} active` : "Meeting and follow-up filters"} title="Filters" aria-expanded={advanced} className={cx("mf-tool", advanced && "border-accent-600 bg-accent-50 text-accent-700")} onClick={() => setAdvanced(true)} />{meetingFilterCount > 0 && <span className="mf-filter-count" aria-hidden="true">{meetingFilterCount}</span>}</span>
          </div>
          <div className="mf-meeting-toolbar-right">
            <div className="mf-calendar-mode" role="group" aria-label="Calendar view">
              <Button variant={calendarMode === "week" ? "secondary" : "ghost"} size="small" aria-pressed={calendarMode === "week"} onClick={() => setCalendarMode("week")}>Week</Button>
              <Button variant={calendarMode === "month" ? "secondary" : "ghost"} size="small" aria-pressed={calendarMode === "month"} onClick={() => setCalendarMode("month")}>Month</Button>
            </div>
            <Button variant="secondary" leadingIcon={RiAddLine} onClick={() => { setMeetingInitialDate(selectedDate); setMeetingInitialTime(""); setCreate("follow-up"); }}>New follow-up</Button>
            <Button leadingIcon={RiAddLine} onClick={() => { setMeetingInitialDate(selectedDate); setMeetingInitialTime(""); setCreate("meeting"); }}>New meeting</Button>
          </div>
        </header>
        {ready ? <MeetingCalendarView
          activities={filtered}
          records={state.records}
          month={calendarMonth}
          mode={calendarMode}
          selectedDate={selectedDate}
          now={now}
          activityLabel="meeting"
          onSelect={(kind, id) => setDetail({ kind, id })}
          onSelectDate={selectCalendarDate}
          onAddForDate={date => { setMeetingInitialDate(date); setMeetingInitialTime(""); setCreate("meeting"); }}
          onAddAtTime={(date, time) => { selectCalendarDate(date); setMeetingInitialDate(date); setMeetingInitialTime(time); setCreate("meeting"); }}
        /> : <p className="mf-calendar-empty">Loading calendar…</p>}
        {advanced && <AdvancedLeadFilters key={`calendar:${profile.id}`} fields={[]} scope={scope} userId={profile.id} title="Filter meetings and follow-ups" description="Narrow your calendar with a few useful filters." recordLabel="activities" resultCount={filtered.length} activeFilterCount={meetingFilterCount} initialFilters={null} contextFilters={meetingContextFilters} simpleFiltersOnly countFor={() => basic.length} onApply={() => setAdvanced(false)} onClear={() => { setStatus("all"); setOwner("all"); setCategory("all"); }} onClose={() => setAdvanced(false)} />}
      </section>}
      {view === "Notifications" && <MeetingsNotifications notifications={visibleNotifications} selected={selectedNotification} unread={unread} now={now} filter={notificationFilter} onFilter={value => { setNotificationFilter(value); setSelectedNotificationId(null); }} profile={profile} state={state} onSelect={item => { setSelectedNotificationId(item.id); if (!item.readBy.includes(profile.id)) markRead(item.id); }} onSetRead={setNotificationRead} onMarkManyRead={markNotificationsRead} onUpdate={updateNotification} onDeleteMany={deleteNotifications} />}
      {view === "Settings" && (profile.admin ? <ReminderSettingsPanel state={state} profile={profile} /> : <section className="rounded-3xl border border-border-button-default bg-background-primary-default p-6"><h2 className="text-title-3-semibold text-text-primary">Settings</h2><p className="mt-2 text-body-regular text-text-secondary">Settings can be managed by an administrator.</p></section>)}
    </div><ScrollFade progress={fade.progress} surfaceClassName="from-background-primary-default" /></div>
    {create === "follow-up" && <FollowUpForm state={state} profile={profile} initialDate={meetingInitialDate} initialTime={meetingInitialTime} onClose={() => setCreate(null)} onSaved={id => setDetail({ kind: "follow-up", id })} />}
    {create === "meeting" && <MeetingForm state={state} profile={profile} initialDate={meetingInitialDate} initialTime={meetingInitialTime} onClose={() => setCreate(null)} onSaved={id => setDetail({ kind: "meeting", id })} />}
    {detail && !create && <EntityDetail key={`${detail.kind}:${detail.id}:${detail.action ?? "view"}`} {...detail} initialMode={detail.action ?? null} state={state} profile={profile} now={now} onClose={() => setDetail(null)} />}
    {confirmationDialog}
  </ReviewShell></DirectionProvider>;
}

function ReminderSettingsPanel({ state, profile }: { state: MeetingsState; profile: MeetingProfile }) {
  const [draft, setDraft] = useState({ followUps: state.settings.followUps, meetings: state.settings.meetings }); const [message, setMessage] = useState("");
  function setPolicy(key: "followUps" | "meetings", value: ReminderPolicy) { setDraft(current => ({ ...current, [key]: value })); setMessage(""); }
  return <form className="flex flex-col gap-5" onSubmit={event => { event.preventDefault(); try { updateMeetings(current => updateReminderSettings(current, profile, draft)); setMessage("Settings saved."); } catch (failure) { setMessage((failure as Error).message); } }}>
    <div className="flex flex-col gap-3"><GoogleIntegrationSettings compact /><Link className="self-start text-body-2-medium text-accent-700 hover:underline" href="/settings/integrations">Open integration settings</Link></div>
    <div className="grid gap-5 xl:grid-cols-2">{(["followUps", "meetings"] as const).map(key => <PolicyEditor key={key} title={key === "followUps" ? "Follow-up reminders" : "Meeting reminders"} policy={draft[key]} onChange={value => setPolicy(key, value)} />)}</div>
    {message && <p role="status" className="text-body-2-medium text-text-primary">{message}</p>}
    <Button type="submit" className="self-end">Save settings</Button>
  </form>;
}

function calendarDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function addCalendarDays(key: string, amount: number) {
  const date = new Date(`${key || calendarDateKey(new Date())}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return calendarDateKey(date);
}
function startCalendarWeek(date: Date) {
  const start = new Date(date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  start.setHours(12, 0, 0, 0);
  return start;
}
function formatWeekTitle(key: string) {
  if (!key) return "Loading calendar";
  const start = startCalendarWeek(new Date(`${key}T12:00:00`));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString("en-US", sameMonth ? { month: "long", day: "numeric" } : { month: "short", day: "numeric" });
  const endLabel = sameMonth ? `${end.getDate()}, ${end.getFullYear()}` : end.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `${startLabel} – ${endLabel}`;
}
function activityDate(activity: Meeting | FollowUp) {
  return "dueAt" in activity ? activity.dueAt : activity.startAt;
}
function MeetingCalendarView({ activities, records, month, mode, selectedDate, now, activityLabel, onSelect, onSelectDate, onAddForDate, onAddAtTime }: {
  activities: (Meeting | FollowUp)[];
  records: MeetingsState["records"];
  month: Date;
  mode: "week" | "month";
  selectedDate: string;
  now: number;
  activityLabel: "meeting" | "follow-up";
  onSelect: (kind: "meeting" | "follow-up", id: string) => void;
  onSelectDate: (date: string) => void;
  onAddForDate: (date: string) => void;
  onAddAtTime: (date: string, time: string) => void;
}) {
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const todayKey = istParts(new Date(now).toISOString()).date;
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const monthStart = new Date(first);
  monthStart.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const allMonthDays = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(monthStart);
    day.setDate(monthStart.getDate() + index);
    return day;
  });
  const activeDate = selectedDate ? new Date(`${selectedDate}T12:00:00`) : new Date(now);
  const weekStart = startCalendarWeek(activeDate);
  const visibleDays = mode === "month" ? allMonthDays : Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekStart);
    day.setDate(weekStart.getDate() + index);
    return day;
  });
  const upcomingFade = useScrollFade();
  const visibleMonth = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  const nextActivities = activities
    .filter(activity => istParts(activityDate(activity)).date.startsWith(`${visibleMonth}-`))
    .sort((a, b) => Date.parse(activityDate(a)) - Date.parse(activityDate(b)));
  const monthDays = allMonthDays;
  const timeLabel = (date: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(date));
  const monthDayActivities = (key: string) => activities.filter(activity => istParts(activityDate(activity)).date === key).sort((a, b) => Date.parse(activityDate(a)) - Date.parse(activityDate(b)));
  const monthShift = (amount: number) => onSelectDate(calendarDateKey(new Date(month.getFullYear(), month.getMonth() + amount, 1, 12)));
  const activityCustomer = (activity: Meeting | FollowUp) => records.find(record => record.id === activity.recordId)?.name ?? "Customer";

  return <div className="mf-calendar-layout">
    <div className="mf-calendar-main" aria-label={`${activityLabel === "meeting" ? "Meeting" : "Follow-up"} schedule`}>
      {mode === "week" ? <div className="mf-week-grid">
        <div className="mf-week-corner" />
        {visibleDays.map((day, index) => {
          const key = calendarDateKey(day);
          const hasActivities = monthDayActivities(key).length > 0;
          return <button type="button" key={key} className={cx("mf-week-day-header", key === todayKey && "is-today", key === selectedDate && "is-selected", hasActivities && "has-activities")} style={{ gridColumn: index + 2, gridRow: 1 }} onClick={() => onSelectDate(key)}><span>{weekdays[index]}</span><strong>{day.getDate()}</strong>{hasActivities && <i className="mf-week-activity-dot" aria-hidden="true" />}</button>;
        })}
        {Array.from({ length: 12 }, (_, index) => {
          const hour = index + 8;
          return <div key={hour} className={cx("mf-week-time", hour === 19 && "is-end")} style={{ gridColumn: 1, gridRow: index + 2 }}>{hour > 12 ? hour - 12 : hour} {hour < 12 ? "AM" : "PM"}</div>;
        })}
        {visibleDays.map((day, dayIndex) => {
          const key = calendarDateKey(day);
          const dayActivities = monthDayActivities(key).filter(activity => {
            const hour = Number(istParts(activityDate(activity)).time.slice(0, 2));
            return hour >= 8 && hour < 20;
          });
          return <div key={key} className={cx("mf-week-day-track", key === todayKey && "is-today")} style={{ gridColumn: dayIndex + 2, gridRow: "2 / span 12" }}>
            {Array.from({ length: 12 }, (_, hourIndex) => {
              const time = `${String(hourIndex + 8).padStart(2, "0")}:00`;
              return <button key={time} type="button" className="mf-week-hour-slot" aria-label={`Create ${activityLabel} on ${day.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} at ${timeLabel(`${key}T${time}:00+05:30`)}`} onClick={() => onAddAtTime(key, time)} />;
            })}
            {dayActivities.map((activity, index) => {
              const time = istParts(activityDate(activity)).time;
              const [hourText, minuteText] = time.split(":");
              const startsAt = Number(hourText) * 60 + Number(minuteText) - 8 * 60;
              const duration = "duration" in activity ? activity.duration : 30;
              const endAt = new Date(new Date(activityDate(activity)).getTime() + duration * 60_000).toISOString();
              const kind = "dueAt" in activity ? "follow-up" : "meeting";
              return <button type="button" key={activity.id} className={cx("mf-week-event focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring", `is-color-${index % 3}`, kind === "follow-up" && "is-follow-up")} style={{ top: `${startsAt / (12 * 60) * 100}%` }} onClick={() => onSelect(kind, activity.id)} title={`${activity.title} · ${timeLabel(activityDate(activity))}–${timeLabel(endAt)} · ${activityCustomer(activity)}`}><i aria-hidden="true" /><time>{timeLabel(activityDate(activity))}</time><strong>{activity.title}</strong></button>;
            })}
          </div>;
        })}
      </div> : <>
        <div className="mf-calendar-weekdays">{weekdays.map(day => <span key={day} className="text-body-2-medium">{day}</span>)}</div>
        <div className="mf-calendar-grid">{visibleDays.map(day => {
          const key = calendarDateKey(day);
          const dayActivities = monthDayActivities(key);
          return <article key={key} className={cx("mf-calendar-day", day.getMonth() !== month.getMonth() && "is-adjacent", key === todayKey && "is-today")}>
            <div className="mf-calendar-day-heading"><button type="button" className={cx("mf-calendar-day-number text-body-2-medium", key === selectedDate && "is-selected")} aria-current={key === todayKey ? "date" : undefined} aria-pressed={key === selectedDate} onClick={() => onSelectDate(key)}>{day.getDate()}</button><IconButton icon={RiAddLine} aria-label={`New ${activityLabel} on ${day.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}`} title={`New ${activityLabel}`} className="mf-calendar-add" onClick={() => onAddForDate(key)} /></div>
            <CalendarEventList activities={dayActivities} records={records} onSelect={onSelect} />
          </article>;
        })}</div>
      </>}
      {!activities.length && <p className="mf-calendar-empty">No meetings or follow-ups match the current filters.</p>}
    </div>
    <aside className="mf-calendar-sidebar" aria-label="Calendar and upcoming activities">
      <section className="mf-mini-calendar" aria-label="Choose a date">
        <div className="mf-mini-calendar-header"><h3>{month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h3><div><IconButton icon={RiArrowLeftSLine} aria-label="Previous month" onClick={() => monthShift(-1)} /><IconButton icon={RiArrowRightSLine} aria-label="Next month" onClick={() => monthShift(1)} /></div></div>
        <div className="mf-mini-calendar-weekdays">{weekdays.map(day => <span key={day}>{day.slice(0, 1)}</span>)}</div>
        <div className="mf-mini-calendar-days">{monthDays.map(day => {
          const key = calendarDateKey(day);
          const hasEvents = monthDayActivities(key).length > 0;
          return <button type="button" key={key} className={cx(day.getMonth() !== month.getMonth() && "is-adjacent", key === todayKey && "is-today", key === selectedDate && "is-selected", hasEvents && "has-events")} aria-label={`${day.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${hasEvents ? ", has activities" : ""}`} aria-pressed={key === selectedDate} onClick={() => onSelectDate(key)}>{day.getDate()}</button>;
        })}</div>
      </section>
      <section className="mf-upcoming" aria-label="Meetings and follow-ups this month"><h3>Up next</h3><div className="mf-upcoming-scroll-wrap"><div className="mf-upcoming-list" onScroll={upcomingFade.onScroll}>{nextActivities.length ? nextActivities.map((activity, index) => {
        const isFollowUp = "dueAt" in activity;
        const record = activityCustomer(activity);
        const date = new Date(activityDate(activity));
        const dateText = istParts(activityDate(activity)).date === todayKey ? "Today" : new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "Asia/Kolkata" }).format(date);
        return <button type="button" key={activity.id} className={cx("mf-upcoming-card", `is-color-${index % 3}`, isFollowUp && "is-follow-up")} onClick={() => onSelect(isFollowUp ? "follow-up" : "meeting", activity.id)}>
          <strong>{activity.title}</strong><span>{dateText} · {timeLabel(activityDate(activity))}</span><small>{record}</small>
        </button>;
      }) : <div className="mf-upcoming-empty-state" role="status">
        <div className="mf-empty-calendar-art" aria-hidden="true">
          <span className="mf-empty-accent mf-empty-accent-one" />
          <span className="mf-empty-accent mf-empty-accent-two" />
          <div className="mf-empty-calendar">
            <div className="mf-empty-calendar-header"><i /><i /></div>
            <div className="mf-empty-calendar-dates"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
          </div>
          <span className="mf-empty-spark">✦</span>
        </div>
        <p className="mf-upcoming-empty">No upcoming activities this month.</p>
      </div>}</div><ScrollFade progress={upcomingFade.progress} surfaceClassName="from-background-primary-default" /></div></section>
    </aside>
  </div>;
}

function CalendarEventList({ activities, records, onSelect }: { activities: (Meeting | FollowUp)[]; records: MeetingsState["records"]; onSelect: (kind: "meeting" | "follow-up", id: string) => void }) {
  const fade = useScrollFade();
  const timeLabel = (date: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(date));
  return <div className="mf-calendar-events-wrap"><div className="mf-calendar-events" onScroll={fade.onScroll}>{activities.map((activity, index) => {
    const kind = "dueAt" in activity ? "follow-up" : "meeting";
    const customer = records.find(record => record.id === activity.recordId)?.name ?? "Customer";
    return <button type="button" key={activity.id} className={cx("mf-calendar-event focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring", `is-color-${index % 3}`, kind === "follow-up" && "is-follow-up")} onClick={() => onSelect(kind, activity.id)} title={`${activity.title} · ${customer}`}><time className="text-caption-1-regular">{timeLabel(activityDate(activity))}</time><span className="text-caption-1-medium">{activity.title}</span></button>;
  })}</div><ScrollFade progress={fade.progress} surfaceClassName="from-background-primary-default" /></div>;
}

type NotificationFilter = "All" | "Unread" | "Meetings" | "Follow-ups" | "Archived" | "Favorites";
function MeetingsNotifications({ notifications, selected, unread, now, filter, onFilter, profile, state, onSelect, onSetRead, onMarkManyRead, onUpdate, onDeleteMany }: { notifications: MeetingsState["notifications"]; selected: MeetingsState["notifications"][number] | null; unread: number; now: number; filter: NotificationFilter; onFilter: (filter: NotificationFilter) => void; profile: MeetingProfile; state: MeetingsState; onSelect: (item: MeetingsState["notifications"][number]) => void; onSetRead: (id: string, isRead: boolean) => void; onMarkManyRead: (ids: string[]) => void; onUpdate: (id: string, action: "archive" | "restore" | "delete" | "star") => void; onDeleteMany: (ids: string[]) => void }) {
  const filters: NotificationFilter[] = ["All", "Unread", "Meetings", "Follow-ups", "Archived", "Favorites"];
  const groups = ["Today", "Earlier"] as const;
  const today = istParts(new Date(now).toISOString()).date;
  const groupFor = (item: MeetingsState["notifications"][number]) => istParts(item.createdAt).date === today ? "Today" : "Earlier";
  const shownSelected = notifications.find(item => item.id === selected?.id) ?? notifications[0] ?? null;
  const recordName = (id: string) => state.records.find(record => record.id === id)?.name ?? "Customer record";
  const relatedRecord = shownSelected ? state.records.find(record => record.id === shownSelected.recordId) : undefined;
  const meeting = shownSelected?.kind === "meeting" ? state.meetings.find(item => item.id === shownSelected.entityId) : undefined;
  const followUp = shownSelected?.kind === "follow-up" ? state.followUps.find(item => item.id === shownSelected.entityId) : undefined;
  const relatedStatus = meeting?.status ?? (followUp ? followUpStatus(followUp, now) : "");
  const relatedRecordHref = relatedRecord ? `/library/modules/leads?view=${encodeURIComponent(relatedRecord.category)}&enquiry=${encodeURIComponent(relatedRecord.id)}` : "#";
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const visibleIds = notifications.map(item => item.id).join("|");
  useEffect(() => { const ids = new Set(notifications.map(item => item.id)); setSelectedIds(current => current.filter(id => ids.has(id))); }, [visibleIds]);
  const toggleSelected = (id: string) => setSelectedIds(current => current.includes(id) ? current.filter(itemId => itemId !== id) : [...current, id]);
  const allSelected = notifications.length > 0 && notifications.every(item => selectedIds.includes(item.id));
  const someSelected = notifications.some(item => selectedIds.includes(item.id));
  const toggleAll = () => setSelectedIds(allSelected ? [] : notifications.map(item => item.id));
  const notificationFade = useScrollFade();
  return <section className="mf-notifications-layout" aria-label="Meeting and follow-up notifications">
    <div className="mf-notification-list-panel">
      <header className="mf-notification-list-head"><Checkbox size="sm" aria-label="Select all notifications" isSelected={allSelected} isIndeterminate={someSelected && !allSelected} isDisabled={!notifications.length} onChange={toggleAll} /><div className="mf-notification-list-actions"><Select aria-label="Filter notifications" selectedKey={filter} onSelectionChange={key => { setSelectedIds([]); onFilter(String(key) as NotificationFilter); }} className="mf-notification-filter">{filters.map(item => <SelectItem key={item} id={item}>{item}{item === "Unread" && unread > 0 ? ` (${unread})` : ""}</SelectItem>)}</Select>{someSelected && <div className="flex items-center gap-1"><IconButton size="small" icon={RiDeleteBinLine} aria-label={`Delete ${selectedIds.length} selected notifications`} title="Delete selected" className="text-text-error-primary" onClick={() => { onDeleteMany(selectedIds); setSelectedIds([]); }} /><IconButton size="small" icon={RiCheckLine} aria-label={`Mark ${selectedIds.length} selected notifications as read`} title="Mark selected as read" onClick={() => onMarkManyRead(selectedIds)} /></div>}</div></header>
      <div className="mf-notifications-scroll-wrap"><div className="mf-notification-list" onScroll={notificationFade.onScroll}>{groups.map(group => {
        const items = notifications.filter(item => groupFor(item) === group);
        if (!items.length) return null;
        return <section className="mf-notification-group" key={group}><h4 className="text-body-2-medium">{group}</h4>{items.map(item => {
          const isUnread = !item.readBy.includes(profile.id);
          const relatedPerson = item.kind === "meeting" ? state.meetings.find(entity => entity.id === item.entityId)?.assignedTo : state.followUps.find(entity => entity.id === item.entityId)?.assignedTo;
          const person = relatedPerson ?? state.records.find(record => record.id === item.recordId)?.owner ?? recordName(item.recordId);
          return <div className="mf-notification-row" data-selected={item.id === shownSelected?.id} data-unread={isUnread} key={item.id}>
            <Checkbox size="sm" aria-label={`Select ${item.title}`} isSelected={selectedIds.includes(item.id)} onChange={() => toggleSelected(item.id)} />
            <Avatar size="lg" personName={person} alt="" />
            <button type="button" className="mf-notification-row-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" onClick={() => onSelect(item)}><span className="mf-notification-copy"><strong className="text-body-2-medium">{item.title}</strong><small className="text-caption-1-regular">{recordName(item.recordId)} · {item.kind === "meeting" ? "Meeting" : "Follow-up"}</small></span></button>
            <time className="text-caption-1-regular">{new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(item.createdAt))}</time>
            <IconButton size="small" icon={item.starredBy?.includes(profile.id) ? RiStarFill : RiStarLine} aria-label={item.starredBy?.includes(profile.id) ? `Remove ${item.title} from favorites` : `Add ${item.title} to favorites`} title={item.starredBy?.includes(profile.id) ? "Remove favorite" : "Add favorite"} className={item.starredBy?.includes(profile.id) ? "text-accent-600" : "text-foreground-icon-tertiary"} onClick={() => onUpdate(item.id, "star")} />
          </div>;
        })}</section>;
      })}{!notifications.length && <p className="mf-notifications-empty">{filter === "Unread" ? "You have no unread notifications." : filter === "Favorites" ? "You have no favorite notifications." : "You’re up to date. New reminders will appear here."}</p>}</div><ScrollFade progress={notificationFade.progress} surfaceClassName="from-background-primary-default" /></div>
    </div>
    {shownSelected ? <aside className="mf-notification-detail" key={shownSelected.id}>
      <div className="mf-notice-detail-toolbar"><Avatar size="lg" personName={meeting?.assignedTo ?? followUp?.assignedTo ?? relatedRecord?.owner ?? relatedRecord?.name ?? "Unknown person"} alt="" /><div className="flex items-center gap-2">
        <IconButton icon={shownSelected.archivedBy?.includes(profile.id) ? RiInboxUnarchiveLine : RiArchiveLine} aria-label={shownSelected.archivedBy?.includes(profile.id) ? "Restore notification" : "Archive notification"} title={shownSelected.archivedBy?.includes(profile.id) ? "Restore" : "Archive"} onClick={() => onUpdate(shownSelected.id, shownSelected.archivedBy?.includes(profile.id) ? "restore" : "archive")} />
        <IconButton icon={RiDeleteBinLine} aria-label="Delete notification" title="Delete" className="text-text-error-primary" onClick={() => onUpdate(shownSelected.id, "delete")} />
        <Button variant="secondary" size="small" leadingIcon={shownSelected.readBy.includes(profile.id) ? RiMailUnreadLine : RiMailLine} aria-label={shownSelected.readBy.includes(profile.id) ? "Mark as unread" : "Mark as read"} onClick={() => onSetRead(shownSelected.id, !shownSelected.readBy.includes(profile.id))}>{shownSelected.readBy.includes(profile.id) ? "Mark unread" : "Mark read"}</Button>
      </div></div>
      <span className="mf-notice-category text-caption-1-semibold">{shownSelected.kind === "meeting" ? "Meeting" : "Follow-up"}</span><h3 className="text-title-2-medium">{shownSelected.title}</h3><p className="mf-notice-time text-body-2-regular">{displayTime(shownSelected.createdAt)} IST</p>
      <p className="mf-notice-description text-body-regular">{relatedRecord?.name ?? "Customer record"} · Due {displayTime(shownSelected.dueAt)} IST</p>
      <section className="mf-notice-context" aria-label="Related record details">
        {relatedStatus && <div className="mf-notice-status-row"><StatusBadge status={relatedStatus} /></div>}
        {relatedRecord && <a className="mf-notice-record-link text-body-2-regular" href={relatedRecordHref}>Open customer record · {relatedRecord.id}{relatedRecord.opportunityId ? ` · ${relatedRecord.opportunityId}` : ""}</a>}
        {(meeting || followUp) && <span className="text-body-2-regular">Assigned to · {meeting?.assignedTo ?? followUp?.assignedTo}</span>}
        {meeting && <><span className="text-body-2-regular">{meeting.category} · {meeting.duration} minutes · {meeting.format}{meeting.format === "Virtual" ? ` · ${meeting.platform ?? "Google Meet"}` : ""}</span>{meeting.customerEmail && <span className="text-body-2-regular">Customer email · {meeting.customerEmail}</span>}{meeting.meetingLink && <a className="flex items-center gap-2 text-body-2-regular text-accent-700 underline" href={meeting.meetingLink} target="_blank" rel="noreferrer"><MeetingPlatformLogo platform={meeting.platform ?? "Google Meet"} className="size-5" />Join {meeting.platform ?? "meeting"}</a>}</>}
        {followUp && <><span className="text-body-2-regular">Priority · {followUp.priority} · {followUp.linkType}</span><p className="text-body-2-regular text-text-secondary">{followUp.description}</p></>}
      </section>
    </aside> : <aside className="mf-notification-detail mf-notification-placeholder"><RiNotification3Line className="size-8 text-foreground-icon-tertiary" /><p className="text-body-regular text-text-secondary">Select an update to see its details.</p></aside>}
  </section>;
}

function PolicyEditor({ title, policy, onChange }: { title: string; policy: ReminderPolicy; onChange: (value: ReminderPolicy) => void }) {
  const [beforeText, setBeforeText] = useState(policy.before.join(", "));
  return <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5"><h3 className="text-headline-medium text-text-primary">{title}</h3><Input label="Before the scheduled time (minutes)" value={beforeText} onChange={value => { setBeforeText(value); onChange({ ...policy, before: value.trim() ? value.split(",").map(item => item.trim() ? Number(item) : NaN) : [] }); }} placeholder="e.g. 60, 30, 5" fieldClassName={fieldClass} /><p className="text-caption-1-regular text-text-secondary">Separate multiple intervals with commas. Leave empty to turn off advance reminders.</p><Checkbox isSelected={policy.atTime} onChange={atTime => onChange({ ...policy, atTime })}>At the scheduled time</Checkbox><Checkbox isSelected={policy.overdueAfter !== null} onChange={enabled => onChange({ ...policy, overdueAfter: enabled ? 15 : null })}>Remind after the scheduled time is missed</Checkbox>{policy.overdueAfter !== null && <Input label="Minutes after the scheduled time" type="number" isRequired value={String(policy.overdueAfter)} onChange={value => onChange({ ...policy, overdueAfter: value ? Number(value) : NaN })} fieldClassName={fieldClass} />}</section>;
}
