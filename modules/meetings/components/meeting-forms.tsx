"use client";

/* eslint-disable @next/next/no-img-element */
import { useState, type FormEvent, type ReactNode } from "react";
import { CalendarDate, parseDate } from "@internationalized/date";
import { RiCalendarLine, RiCheckLine } from "@remixicon/react";
import { DateCalendar } from "@/components/base/date-picker/date-calendar";
import { personPortraitFor } from "@/components/base/avatar/person-icon";
import { Dropdown, DropdownPopover, DropdownTrigger } from "@/components/base/dropdown/dropdown";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Textarea } from "@/components/base/textarea/textarea";
import { Select, SelectItem } from "@/components/base/select/select";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { assigneesFor, canManageRecord, changeFollowUp, changeMeeting, createFollowUp, createMeeting, displayTime, fromIst, istParts, meetingConflict, meetingProfiles } from "../records";
import { updateMeetings, withCustomer } from "../store";
import { deleteMeetingFromCalendar, syncMeetingToCalendar } from "../integrations/client-sync";
import type { ActivitySource, CustomerRecord, FollowUp, FollowUpDraft, Meeting, MeetingAction, MeetingDraft, MeetingProfile, MeetingsState, Minutes } from "../types";

export const fieldClass = "border border-border-button-default bg-background-primary-default text-text-primary";
function orbitParticipantName(name: string) {
  const fullName = name.trim().toLocaleLowerCase("en");
  if (fullName === "mohammad abrar") return "Abrar";
  if (fullName === "gangaram sumanth reddy") return "Sumanth";
  if (fullName === "abdul khader syed") return "Abdul";
  return name.split(/\s+/)[0];
}
export function MeetingProfileIcon({ size = "md", name, className }: { size?: "sm" | "md" | "lg"; name: string; className?: string }) {
  const isSumanth = name.trim().toLocaleLowerCase("en") === "gangaram sumanth reddy";
  return <span aria-hidden="true" data-profile={isSumanth ? "sumanth" : undefined} className={`mf-scheduler-profile-icon mf-scheduler-profile-icon-${size} ${className ?? ""}`}><img src={personPortraitFor(name)} alt="" loading="lazy" decoding="async" /></span>;
}
export function Choice({ label, value, onChange, options, required = false, placeholder, className }: { label: string; value: string; onChange: (value: string) => void; options: (string | { id: string; name: string })[]; required?: boolean; placeholder?: string; className?: string }) {
  return <Select label={label} selectedKey={value || null} onSelectionChange={key => onChange(String(key))} isRequired={required} placeholder={placeholder ?? `Select ${label.toLowerCase()}`} className={className} triggerClassName={fieldClass}>{options.map(option => { const item = typeof option === "string" ? { id: option, name: option } : option; return <SelectItem key={item.id} id={item.id}>{item.name}</SelectItem>; })}</Select>;
}
function suggestedMeetingStart(date: string, initialTime?: string) {
  const today = istParts(Date.now()).date;
  let selectedDate = date || today;
  if (initialTime) return fromIst(selectedDate, initialTime < "09:00" ? "09:00" : initialTime > "19:00" ? "19:00" : initialTime);
  let minutes = 10 * 60;
  if (selectedDate === today) {
    const current = istParts(Date.now()).time.split(":").map(Number);
    minutes = Math.max(minutes, Math.ceil((current[0] * 60 + current[1] + 30) / 30) * 30);
  }
  if (minutes > 19 * 60) minutes = 19 * 60;
  const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  return fromIst(selectedDate, time);
}
export function FormDialog({ title, description, children, error, submit, submitLabel, onClose, wide = false, cancelLabel = "Cancel", submitDisabled = false }: { title: string; description?: string; children: ReactNode; error: string; submit: (event: FormEvent) => void; submitLabel: string; onClose: () => void; wide?: boolean; cancelLabel?: string; submitDisabled?: boolean }) {
  return <Modal isOpen onOpenChange={open => { if (!open) onClose(); }} size={wide ? "xl" : "lg"}>
    <form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
      <ModalHeader title={title} description={description} />
      <ModalBody><div className="flex flex-col gap-5">{children}{error && <p role="alert" className="text-body-2-medium text-text-error-primary">{error}</p>}</div></ModalBody>
      <ModalFooter><Button variant="secondary" onClick={onClose}>{cancelLabel}</Button><Button type="submit" disabled={submitDisabled}>{submitLabel}</Button></ModalFooter>
    </form>
  </Modal>;
}
export function DateTimeFields({ value, onChange, label = "Due" }: { value: string; onChange: (value: string) => void; label?: string }) {
  const initial = istParts(value);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [open, setOpen] = useState(false);
  const times = Array.from({ length: 96 }, (_, index) => `${String(Math.floor(index / 4)).padStart(2, "0")}:${String(index % 4 * 15).padStart(2, "0")}`);
  if (time && !times.includes(time)) times.push(time);
  const today = parseDate(istParts(Date.now()).date);
  return <div className="grid grid-cols-2 items-end gap-4">
    <div className="flex min-w-0 flex-col gap-1"><span className="text-body-medium text-text-primary">{label} date <span className="text-text-error-primary">*</span></span>
      <Dropdown isOpen={open} onOpenChange={setOpen}><DropdownTrigger aria-label={`${label} date`} className="flex min-h-9 w-full items-center justify-between gap-2 rounded-xl border border-border-button-default bg-background-primary-default px-3 py-2 text-start text-body-regular text-text-primary"><span>{date ? new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }) : "Select a date"}</span><RiCalendarLine className="size-4 shrink-0 text-foreground-icon-secondary" /></DropdownTrigger><DropdownPopover aria-label={`${label} calendar`} placement="bottom start" className="w-max max-w-[calc(100vw-2rem)] overflow-visible" dialogClassName="gap-0"><DateCalendar aria-label={`${label} date calendar`} value={date ? parseDate(date) : null} minValue={today} onChange={next => { const selected = new CalendarDate(next.year, next.month, next.day).toString(); setDate(selected); onChange(fromIst(selected, time)); setOpen(false); }} /></DropdownPopover></Dropdown>
    </div>
    <Choice label={`${label} time (IST)`} required value={time} onChange={next => { setTime(next); onChange(fromIst(date, next)); }} options={times.sort().map(value => { const [hour, minute] = value.split(":").map(Number); return { id: value, name: `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}` }; })} placeholder="Select a time" />
  </div>;
}
export function FollowUpForm({ state, profile, record, source, initialDate, initialTime, onClose, onSaved }: { state: MeetingsState; profile: MeetingProfile; record?: CustomerRecord; source?: ActivitySource; initialDate?: string; initialTime?: string; onClose: () => void; onSaved?: (id: string) => void }) {
  const working = record ? withCustomer(state, record) : state;
  const records = working.records.filter(item => canManageRecord(profile, item));
  const [draft, setDraft] = useState<FollowUpDraft>({ recordId: record?.id ?? "", linkType: "Enquiry", title: "", description: "", assignedTo: record?.owner && assigneesFor(profile, working.records).includes(record.owner) ? record.owner : assigneesFor(profile, working.records)[0] ?? "", dueAt: initialDate ? fromIst(initialDate, initialTime ?? "10:00") : "", priority: "Medium", source });
  const [error, setError] = useState("");
  const selected = working.records.find(item => item.id === draft.recordId);
  const patch = (value: Partial<FollowUpDraft>) => setDraft(current => ({ ...current, ...value }));
  function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    try { let id = ""; updateMeetings(current => { const next = createFollowUp(record ? withCustomer(current, record) : current, profile, draft); id = next.followUps[0].id; return next; }); onSaved?.(id); onClose(); } catch (failure) { setError((failure as Error).message); }
  }
  return <FormDialog title="Create follow-up" description="Turn a customer interaction into a clear next action. All times are in India Standard Time." submit={submit} submitLabel="Create follow-up" submitDisabled={!records.length} error={error} onClose={onClose} wide>
    {!records.length && <p className="rounded-xl border border-separator-border bg-background-secondary-default p-3 text-body-2-regular text-text-secondary">No customer records are available in your current access scope.</p>}
    {records.length > 0 && <>
      {source && <div className="rounded-xl border border-separator-border bg-background-secondary-default p-3"><p className="text-caption-1-semibold text-text-secondary">FROM CUSTOMER ACTIVITY</p><p className="text-body-medium text-text-primary">{source.title}</p><p className="text-body-2-regular text-text-secondary">{source.type} · {source.when} · {source.id}</p></div>}
      {record ? <p className="text-body-medium text-text-primary">{record.name} <span className="text-text-secondary">· {record.id}</span></p> : <Choice label="Customer / enquiry" required value={draft.recordId} options={records.map(item => ({ id: item.id, name: `${item.name} · ${item.id}` }))} onChange={recordId => { const item = records.find(row => row.id === recordId); patch({ recordId, linkType: "Enquiry", assignedTo: item?.owner ?? draft.assignedTo }); }} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Choice label="Link follow-up to" required value={draft.linkType} options={["Contact", "Enquiry", ...(selected?.opportunityId ? ["Opportunity"] : [])]} onChange={value => patch({ linkType: value as FollowUpDraft["linkType"] })} />
        <Choice label="Assigned employee" required value={draft.assignedTo} options={assigneesFor(profile, working.records)} onChange={assignedTo => patch({ assignedTo })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Follow-up title" isRequired fieldClassName={fieldClass} value={draft.title} onChange={title => patch({ title })} placeholder="e.g. Confirm investment range" />
        <Choice label="Priority" required value={draft.priority} options={["High", "Medium", "Low"]} onChange={priority => patch({ priority: priority as FollowUpDraft["priority"] })} />
      </div>
      <DateTimeFields value={draft.dueAt} onChange={dueAt => patch({ dueAt })} />
      <Textarea label="Description" isRequired fieldClassName={fieldClass} value={draft.description} onChange={description => patch({ description })} rows={3} placeholder="Describe the discussion and the action to take" />
    </>}
  </FormDialog>;
}
export function MeetingForm({ state, profile, record, initialDate, initialTime, onClose, onSaved }: { state: MeetingsState; profile: MeetingProfile; record?: CustomerRecord; initialDate?: string; initialTime?: string; onClose: () => void; onSaved?: (id: string) => void }) {
  const working = record ? withCustomer(state, record) : state;
  const records = working.records.filter(item => item.opportunityId && canManageRecord(profile, item));
  const chosen = record ? working.records.find(item => item.id === record.id) : undefined;
  const employees = assigneesFor(meetingProfiles[0], working.records);
  const initialOwner = chosen?.owner ?? employees[0] ?? "";
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [scheduledMeeting, setScheduledMeeting] = useState<Meeting | null>(null);
  const [draft, setDraft] = useState<MeetingDraft>({ recordId: chosen?.id ?? "", opportunityId: chosen?.opportunityId ?? "", title: "", category: "Follow-up meeting", format: "Virtual", platform: "Google Meet", assistant: "None", summarizeCall: false, captureActionItems: false, assistLive: false, startAt: suggestedMeetingStart(initialDate ?? "", initialTime), duration: 30, assignedTo: initialOwner, participants: initialOwner ? [initialOwner] : [], manager: "", brandRepresentative: "", brandEmail: "", customerEmail: chosen?.email ?? "", agenda: "", remarks: "", location: "", address: "", meetingLink: null, addGoogleMeetConference: true });
  const [teamSelections, setTeamSelections] = useState<string[]>(initialOwner ? [initialOwner] : []);
  const patch = (value: Partial<MeetingDraft>) => {
    const nextDraft = { ...draft, ...value };
    const nextRecord = working.records.find(item => item.id === nextDraft.recordId);
    const requiredParticipants = [nextDraft.assignedTo, nextRecord?.owner, ...(nextDraft.category === "Manager meeting" ? [nextDraft.manager] : [])].filter((name): name is string => Boolean(name));
    nextDraft.participants = [...new Set([...nextDraft.participants, ...requiredParticipants])];
    setDraft(nextDraft);
    if (error && validateStep(nextDraft) !== error) setError("");
  };
  const selected = working.records.find(item => item.id === draft.recordId);
  const attendeeNames = [...new Set([selected?.name, ...draft.participants].filter((name): name is string => Boolean(name)))];
  const attendeeColumns = attendeeNames.length <= 1 ? 1 : attendeeNames.length === 3 ? 3 : attendeeNames.length <= 4 ? 2 : attendeeNames.length <= 6 ? 3 : 4;
  const attendeeRows = Math.max(1, Math.ceil(attendeeNames.length / attendeeColumns));
  const attendeePreviewHeight = `${22 + Math.max(0, attendeeRows - 2) * 4.25}rem`;
  const attendeeGridStyle = { gridTemplateColumns: `repeat(${attendeeColumns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${attendeeRows}, minmax(0, 1fr))` };
  const day = istParts(draft.startAt).date || initialDate || "";
  const time = istParts(draft.startAt).time || "10:00";
  const today = istParts(Date.now()).date;
  const minimumDate = parseDate(today);
  const calendarValue = day ? parseDate(day) : null;
  const times = Array.from({ length: 21 }, (_, index) => `${String(9 + Math.floor(index / 2)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`).filter(value => {
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute + draft.duration <= 19 * 60;
  });
  const dayMeetings = working.meetings.filter(meeting => istParts(meeting.startAt).date === day && meeting.status !== "Cancelled");
  const bookedCalendarDates = [...new Set(working.meetings.filter(meeting => meeting.status !== "Cancelled").map(meeting => istParts(meeting.startAt).date))];
  const scheduleHours = Array.from({ length: 11 }, (_, index) => index + 9);
  function selectRecord(recordId: string) { const item = records.find(row => row.id === recordId); if (!item) return; setTeamSelections(item.owner ? [item.owner] : []); patch({ recordId, opportunityId: item.opportunityId ?? "", customerEmail: item.email, assignedTo: item.owner, participants: [...new Set([item.owner, draft.assignedTo].filter(Boolean))] }); }
  function setMeetingDate(date: string) { patch({ startAt: fromIst(date, time) }); }
  function setMeetingTime(value: string) { patch({ startAt: fromIst(day, value) }); }
  function setMeetingDuration(duration: number) {
    const [hour, minute] = time.split(":").map(Number);
    const selectedMinutes = hour * 60 + minute;
    const latestStart = 19 * 60 - duration;
    const adjustedMinutes = selectedMinutes > latestStart ? Math.floor(latestStart / 30) * 30 : selectedMinutes;
    const adjustedTime = `${String(Math.floor(adjustedMinutes / 60)).padStart(2, "0")}:${String(adjustedMinutes % 60).padStart(2, "0")}`;
    patch({ duration, ...(adjustedTime !== time ? { startAt: fromIst(day || today, adjustedTime) } : {}) });
  }
  function hasTimeConflict(value: string, candidate: MeetingDraft = draft) {
    const candidateDay = istParts(candidate.startAt).date || initialDate || "";
    if (!candidateDay || !candidate.recordId) return false;
    return !!meetingConflict(working.meetings, { ...candidate, startAt: fromIst(candidateDay, value) });
  }
  function validateStep(candidate: MeetingDraft = draft) {
    const candidateRecord = working.records.find(item => item.id === candidate.recordId);
    const candidateDay = istParts(candidate.startAt).date || initialDate || "";
    const candidateTime = istParts(candidate.startAt).time || "10:00";
    if (step === 1) { if (!candidate.title.trim()) return "Add a meeting title."; if (!candidate.recordId) return "Choose a customer opportunity."; }
    if (step === 2) {
      if (!candidate.agenda.trim()) return "Add a short meeting agenda.";
      if (!candidate.assignedTo) return "Choose the responsible employee.";
      if (!candidate.participants.includes(candidate.assignedTo) || (candidateRecord && !candidate.participants.includes(candidateRecord.owner))) return "Keep the opportunity owner and responsible employee in the meeting.";
      if (candidate.category === "Manager meeting" && (!candidate.manager || !candidate.participants.includes(candidate.manager))) return "Choose a manager and include them as a participant.";
      if (candidate.category === "Brand meeting" && (!candidate.brandRepresentative.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate.brandEmail))) return "Add a valid brand representative name and email.";
      if (candidate.format === "Virtual" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate.customerEmail)) return "Add a valid customer email for this virtual meeting.";
    }
    if (step === 3) { if (!candidateDay || !candidate.startAt) return "Choose a meeting date and time."; if (Date.parse(candidate.startAt) <= Date.now()) return "Choose a future time."; if (hasTimeConflict(candidateTime, candidate)) return "That time conflicts with another CRM meeting. Choose a free time."; }
    if (step === 4 && candidate.format === "In person" && (!candidate.location.trim() || !candidate.address.trim())) return "Add the meeting location and full address.";
    return "";
  }
  function continueStep() { const message = validateStep(); if (message) { setError(message); return; } setError(""); setStep(current => Math.min(4, current + 1)); }
  async function syncSavedMeetingToGoogle(meeting: Meeting) {
    try {
      const synced = await syncMeetingToCalendar(meeting);
      if (!synced) return;
      updateMeetings(current => ({ ...current, meetings: current.meetings.map(item => item.id === meeting.id ? { ...item, externalEventId: synced.externalEventId, externalConferenceId: synced.externalConferenceId, meetingLink: synced.meetingLink, conferenceProvider: synced.meetingLink ? "google_meet" : "none", syncState: synced.syncState, lastSyncedAt: synced.lastSyncedAt } : item) }));
    } catch {
      updateMeetings(current => ({ ...current, meetings: current.meetings.map(item => item.id === meeting.id ? { ...item, syncState: "sync_failed" } : item) }));
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault(); const message = validateStep(); if (message) { setError(message); return; }
    if (scheduledMeeting) return;
    try {
      let saved!: Meeting;
      updateMeetings(current => {
        const next = createMeeting(record ? withCustomer(current, record) : current, profile, draft);
        saved = next.meetings[0];
        return next;
      });
      setScheduledMeeting(saved);
      void syncSavedMeetingToGoogle(saved);
      const savedId = saved.id;
      window.setTimeout(() => { onSaved?.(savedId); onClose(); }, 1100);
    } catch (failure) { setError((failure as Error).message); }
  }
  const previewDate = day ? new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "Choose a day";
  const titles = ["Contract extension meeting", "Quarterly business review", "Renewal check-in", "Product demo", "Onboarding kickoff"];
  return <Modal isOpen onOpenChange={open => { if (!open) onClose(); }} size="wide" className="mf-scheduler-modal" aria-label="Schedule a meeting">
    {scheduledMeeting ? <div className="mf-scheduler-success" role="status" aria-live="polite">
      <div className="mf-scheduler-success-mark"><RiCheckLine aria-hidden="true" /></div>
      <span className="mf-scheduler-success-eyebrow">MEETING SCHEDULED</span>
      <h2>{scheduledMeeting.title}</h2>
      <p>Your meeting is saved. Opening the meeting details…</p>
      <div className="mf-scheduler-success-summary"><strong>{working.records.find(item => item.id === scheduledMeeting.recordId)?.name ?? "Customer"}</strong><span>{previewDate} · {time} IST · {scheduledMeeting.duration} minutes</span></div>
    </div> : <div className="mf-scheduler">
      <aside className="mf-scheduler-preview" aria-label="Meeting preview">
        <div className="mf-scheduler-glow" />
        <div className="mf-scheduler-preview-content">
          {step === 3 ? <div className="mf-scheduler-day-preview">
            <div className="mf-scheduler-day-preview-heading"><strong>{day ? new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "Asia/Kolkata" }) : "Choose a day"}</strong><span>{dayMeetings.length} booked</span></div>
            <div className="mf-scheduler-day-preview-grid">{scheduleHours.map(hour => {
              const hourLabel = new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(fromIst(day || today, `${String(hour).padStart(2, "0")}:00`)));
              const events = dayMeetings.filter(meeting => Number(istParts(meeting.startAt).time.split(":")[0]) === hour);
              const isDraftHour = Number(time.split(":")[0]) === hour;
              return <div className="mf-scheduler-day-preview-row" key={hour}><span>{hourLabel}</span><div><i aria-hidden="true" />{events.map(meeting => <strong className="mf-scheduler-day-preview-event" key={meeting.id}>{meeting.title}</strong>)}{isDraftHour && <strong className="mf-scheduler-day-preview-event is-draft">{draft.title || "New meeting"}</strong>}</div></div>;
            })}</div>
          </div> : step === 4 && draft.format === "Virtual" ? <div className="mf-scheduler-call-preview" style={{ height: attendeePreviewHeight, minHeight: attendeePreviewHeight }}>
            <div className="mf-scheduler-call-header"><img src="/images/google-meet-3d.png" width={44} height={44} alt="" className="mf-scheduler-google-meet-icon" decoding="async" /><strong>{draft.platform ?? "Google Meet"}</strong></div>
            <div className={`mf-scheduler-call-grid${attendeeNames.length === 2 ? " is-two" : attendeeNames.length === 3 ? " is-three" : ""}`} style={attendeeGridStyle}>{attendeeNames.map(name => <div className="mf-scheduler-call-person" key={name}><MeetingProfileIcon className="mf-scheduler-avatar" size={attendeeRows > 2 ? "sm" : "md"} name={name} /><span>{name.split(/\s+/)[0]}</span></div>)}</div>
          </div> : step === 4 ? <div className="mf-scheduler-inperson-preview" style={{ height: attendeePreviewHeight, minHeight: attendeePreviewHeight }}>
            <div className="mf-scheduler-inperson-copy"><span className="mf-scheduler-eyebrow">IN PERSON</span><strong>{draft.title || "Meeting with your customer"}</strong><span>{previewDate} · {time} IST · {draft.duration} min</span></div>
            <div className="mf-scheduler-inperson-location"><span className="mf-scheduler-inperson-location-icon"><RiCalendarLine /></span><div><small>MEETING LOCATION</small><strong>{draft.location || "Add a meeting location"}</strong><span>{draft.address || "Your address will appear here"}</span></div></div>
            <div className="mf-scheduler-inperson-attendees"><div className="mf-scheduler-inperson-attendee-heading"><span className="mf-scheduler-eyebrow">ATTENDEES</span><span>{attendeeNames.length} people invited</span></div><div className="mf-scheduler-inperson-attendee-list">{attendeeNames.map(name => <span className="mf-scheduler-attendee-item" key={name} role="img" aria-label={name} tabIndex={0}><MeetingProfileIcon className="mf-scheduler-avatar" size="sm" name={name} /><span className="mf-scheduler-attendee-name-pill" aria-hidden="true">{name}</span></span>)}</div></div>
          </div> : <>
            {step !== 2 && <div className="mf-scheduler-event-card"><div className="mf-scheduler-date-badge"><span>{day ? new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-US", { month: "short", timeZone: "Asia/Kolkata" }) : "DATE"}</span><strong>{day ? new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-US", { day: "numeric", timeZone: "Asia/Kolkata" }) : "—"}</strong></div><div className="mf-scheduler-event-copy"><span className="mf-scheduler-eyebrow">Invitation</span><strong>{draft.title || "Untitled meeting"}</strong><span>{previewDate} · {time} IST · {draft.duration} min</span></div></div>}
            <div className="mf-scheduler-customer-card"><MeetingProfileIcon className="mf-scheduler-avatar" size="md" name={selected?.name ?? ""} /><div><small>With</small><strong>{selected?.name ?? "Choose a customer"}</strong><span>{selected?.brand ?? "Opportunity meeting"}</span></div></div>
            {step === 2 && <div className="mf-scheduler-join-orbit" aria-label={`${draft.participants.length} selected team participants`}>
              <div className="mf-scheduler-join-orbit-ring" aria-hidden="true" />
              <div className="mf-scheduler-join-orbit-center" aria-hidden="true"><img src="/brand/ifranchise-logo.png" width={48} height={46} alt="" decoding="async" /></div>
              {draft.participants.map((name, index) => {
                const angle = -90 + (index * 360) / Math.max(draft.participants.length, 1);
                return <div className="mf-scheduler-join-orbit-person" key={name} style={{ transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-7.5rem) rotate(${-angle}deg)` }}>
                  <MeetingProfileIcon className="mf-scheduler-avatar" size="md" name={name} />
                  <span>{orbitParticipantName(name)}</span>
                </div>;
              })}
              {!draft.participants.length && <span className="mf-scheduler-join-orbit-empty">Choose teammates to add them</span>}
            </div>}
            {step > 2 && <div className="mf-scheduler-participant-preview"><span className="mf-scheduler-eyebrow">ATTENDEES</span><div className="mf-scheduler-avatar-stack">{draft.participants.slice(0, 5).map(name => <MeetingProfileIcon className="mf-scheduler-avatar" key={name} size="sm" name={name} />)}{!draft.participants.length && <span className="mf-scheduler-muted">Add your team</span>}</div><span>{draft.participants.length} internal participant{draft.participants.length === 1 ? "" : "s"}</span></div>}
          </>}
        </div>
      </aside>
      <div className="mf-scheduler-main">
        <div className="mf-scheduler-progress"><button type="button" className="mf-scheduler-back" onClick={() => step > 1 ? setStep(step - 1) : onClose()} aria-label={step > 1 ? "Previous step" : "Close scheduler"}>{step > 1 ? "←" : ""}</button><div className="mf-scheduler-progress-bars" aria-label={`Step ${step} of 4`}>{[1, 2, 3, 4].map(index => <span key={index} data-active={index <= step} className={index <= step ? "is-active" : undefined} />)}</div><span className="mf-scheduler-step-count">{step}/4</span><button type="button" className="mf-scheduler-close" onClick={onClose} aria-label="Close scheduler">×</button></div>
        <form className="mf-scheduler-form" onSubmit={submit}>
          <div className="mf-scheduler-content" data-step={step} key={step}>
            {step === 1 && <><div className="mf-scheduler-heading"><h2>Schedule a meeting</h2><p>What’s it about and which customer is it with?</p></div><div className="mf-scheduler-fields"><Input label="Meeting title" isRequired fieldClassName={fieldClass} value={draft.title} onChange={title => patch({ title })} placeholder="e.g. Franchise discovery discussion" /><div className="mf-scheduler-suggestions" aria-label="Suggested meeting titles">{titles.map(title => <button type="button" key={title} aria-pressed={draft.title === title} onClick={() => patch({ title })}>{title}</button>)}</div><div className="mf-scheduler-field-pair">{chosen ? <Input label="Customer / opportunity" value={`${chosen.name} · ${chosen.opportunityId}`} isReadOnly fieldClassName={fieldClass} /> : <Choice label="Customer / opportunity" required value={draft.recordId} options={records.map(item => ({ id: item.id, name: `${item.name} · ${item.opportunityId}` }))} onChange={selectRecord} placeholder="Select" />}<Choice label="Meeting type" required value={draft.category} options={["Manager meeting", "Brand meeting", "Follow-up meeting"]} onChange={category => patch({ category: category as MeetingDraft["category"] })} /></div></div></>}
            {step === 2 && <><div className="mf-scheduler-heading is-joining-heading"><h2>Who’s joining?</h2></div><div className="mf-scheduler-fields"><div className="mf-scheduler-customer-fields"><Input label="Customer email" isRequired={draft.format === "Virtual"} type="email" fieldClassName={fieldClass} value={draft.customerEmail} onChange={customerEmail => patch({ customerEmail })} placeholder="name@company.com" /><Choice label="Responsible employee" required value={draft.assignedTo} options={assigneesFor(profile, working.records).map(name => ({ id: name, name: name === "Himani Bhargava Tapadiya" ? "Himani Bhargava" : name }))} onChange={assignedTo => { setTeamSelections([]); patch({ assignedTo, participants: assignedTo ? [assignedTo] : [] }); }} /></div>{draft.category === "Manager meeting" && <Choice label="Meeting manager" required value={draft.manager} options={meetingProfiles.filter(item => item.scope === "team").map(item => item.name)} onChange={manager => { setTeamSelections(current => [...new Set([...current, manager])]); patch({ manager, participants: [...new Set([...draft.participants, manager])] }); }} />}{draft.category === "Brand meeting" && <div className="grid gap-3 sm:grid-cols-2"><Input label="Brand representative" isRequired fieldClassName={fieldClass} value={draft.brandRepresentative} onChange={brandRepresentative => patch({ brandRepresentative })} /><Input label="Brand representative email" type="email" isRequired fieldClassName={fieldClass} value={draft.brandEmail} onChange={brandEmail => patch({ brandEmail })} /></div>}<fieldset className="mf-scheduler-participants"><legend>From your team</legend><div>{employees.filter(name => name !== draft.assignedTo).map(name => { const isSelected = teamSelections.includes(name); return <button type="button" key={name} className="mf-scheduler-person outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring" aria-pressed={isSelected} onClick={() => { const nextSelections = isSelected ? teamSelections.filter(item => item !== name) : [...new Set([...teamSelections, name])]; setTeamSelections(nextSelections); patch({ participants: isSelected ? draft.participants.filter(item => item !== name) : [...new Set([...draft.participants, name])] }); }}><MeetingProfileIcon className="mf-scheduler-avatar" size="sm" name={name} /><span className="mf-scheduler-person-name">{name}</span></button>; })}</div></fieldset><Input label="Meeting agenda" isRequired fieldClassName={fieldClass} value={draft.agenda} onChange={agenda => patch({ agenda })} placeholder="What should the meeting cover?" /></div></>}
            {step === 3 && <>
              <div className="mf-scheduler-heading is-when-heading"><h2>When?</h2><p>Choose a day and a time. Busy times are greyed out.</p></div>
              <div className="mf-scheduler-when">
                <div className="mf-scheduler-calendar">
                  <DateCalendar aria-label="Meeting date" value={calendarValue} minValue={minimumDate} firstDayOfWeek="mon" fixedWeeks weekdayStyle="narrow" bookedDates={bookedCalendarDates} onChange={value => setMeetingDate(new CalendarDate(value.year, value.month, value.day).toString())} />
                </div>
                <div className="mf-scheduler-length-row">
                  <div className="mf-scheduler-length-field">
                    <span className="mf-scheduler-field-label">Duration</span>
                    <div className="mf-scheduler-duration">{[15, 30, 45, 60].map(duration => <button type="button" key={duration} aria-pressed={draft.duration === duration} onClick={() => setMeetingDuration(duration)}>{duration}m</button>)}</div>
                  </div>
                  <div className="mf-scheduler-start-time-field">
                    <span className="mf-scheduler-field-label">Time</span>
                    <Select aria-label="Start time" selectedKey={time} onSelectionChange={key => setMeetingTime(String(key))} className="mf-scheduler-start-time-select" triggerClassName="mf-scheduler-start-time-select-trigger">
                      {times.map(value => {
                        const conflict = hasTimeConflict(value);
                        const past = day === today && Date.parse(fromIst(day, value)) <= Date.now();
                        const label = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(fromIst(day || today, value)));
                        return <SelectItem key={value} id={value} isDisabled={conflict || past}>{label}</SelectItem>;
                      })}
                    </Select>
                  </div>
                </div>
              </div>
            </>}
            {step === 4 && <>
              <div className="mf-scheduler-heading"><h2>Meeting setup</h2><p>Choose how the meeting will happen.</p></div>
              <div className="mf-scheduler-fields">
                <span className="mf-scheduler-field-label">Meeting format</span>
                <div className="mf-scheduler-format-options"><button type="button" aria-pressed={draft.format === "Virtual"} onClick={() => patch({ format: "Virtual", platform: "Google Meet" })}>Video meeting</button><button type="button" aria-pressed={draft.format === "In person"} onClick={() => patch({ format: "In person", platform: undefined, meetingLink: null })}>In person</button></div>
                {draft.format === "Virtual" ? <>
                  <span className="mf-scheduler-field-label">Video platform</span>
                  <div className="mf-scheduler-platforms is-single"><div className="mf-scheduler-platform-option"><img src="/images/google-meet-3d.png" width={44} height={44} alt="" className="mf-scheduler-google-meet-icon" decoding="async" /><strong>Google Meet</strong></div></div>
                  <Checkbox isSelected={draft.addGoogleMeetConference} onChange={addGoogleMeetConference => patch({ addGoogleMeetConference })}>Add Google Meet video conferencing</Checkbox>
                  {draft.addGoogleMeetConference && <p className="rounded-xl border border-separator-border bg-background-secondary-default px-3 py-2 text-body-2-regular text-text-secondary">Google Meet link will auto-generate once calendar sync is active. This preview does not create external links.</p>}
                  <Input label="Existing meeting link (optional)" fieldClassName={fieldClass} value={draft.meetingLink ?? ""} onChange={meetingLink => patch({ meetingLink: meetingLink || null })} placeholder="Paste an existing https:// meeting link" />
                </> : <div className="grid grid-cols-1 gap-3"><Input label="Meeting location" isRequired fieldClassName={fieldClass} value={draft.location} onChange={location => patch({ location })} placeholder="Office, venue or customer location" /><Input label="Complete address" isRequired fieldClassName={fieldClass} value={draft.address} onChange={address => patch({ address })} placeholder="Street, city, postal code" /></div>}
                <Textarea label="Additional notes (optional)" fieldClassName={fieldClass} value={draft.remarks} onChange={remarks => patch({ remarks })} rows={2} placeholder="Add a note for the attendees" />
              </div>
            </>}
            {error && <p role="alert" className="mf-scheduler-error">{error}</p>}
          </div>
          <div className="mf-scheduler-actions">{step > 1 && <Button type="button" variant="secondary" onClick={() => { setError(""); setStep(current => current - 1); }}>Back</Button>}{step < 4 ? <Button key="continue-step" type="button" className="mf-scheduler-primary" onClick={continueStep}>Continue</Button> : <Button key="schedule-meeting" type="submit" className="mf-scheduler-primary">Schedule meeting</Button>}</div>
        </form>
      </div>
    </div>}
  </Modal>;
}
export type ActionMode = "reschedule" | "reassign" | "complete" | "cancel" | "postpone" | "outcome" | "review";
export function ActionForm({ item, kind, mode, state, profile, onClose }: { item: Meeting | FollowUp; kind: "meeting" | "follow-up"; mode: ActionMode; state: MeetingsState; profile: MeetingProfile; onClose: () => void }) {
  const [date, setDate] = useState(""); const [text, setText] = useState(""); const [employee, setEmployee] = useState(item.assignedTo); const [outcome, setOutcome] = useState("Conducted"); const [error, setError] = useState("");
  const labels = { reschedule: "Reschedule", reassign: "Reassign", complete: "Complete", cancel: "Cancel", postpone: "Postpone", outcome: "Record outcome", review: "Review minutes" };
  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    try {
      let changedState: MeetingsState | undefined;
      updateMeetings(current => {
        changedState = kind === "follow-up"
          ? changeFollowUp(current, profile, item.id, mode === "reschedule" ? { type: mode, dueAt: date, reason: text } : mode === "reassign" ? { type: mode, assignedTo: employee, reason: text } : mode === "complete" ? { type: mode, outcome: text } : { type: "cancel", reason: text })
          : changeMeeting(current, profile, item.id, mode === "reschedule" ? { type: mode, startAt: date, reason: text } : mode === "outcome" ? { type: mode, outcome: outcome as Extract<MeetingAction, { type: "outcome" }>["outcome"], remarks: text } : mode === "review" ? { type: mode, comment: text } : { type: mode === "postpone" ? "postpone" : "cancel", reason: text });
        return changedState;
      });
      if (kind === "meeting") {
        if (mode === "reschedule") {
          const updated = changedState?.meetings.find(meeting => meeting.id === item.id);
          if (updated) {
            try {
              const result = await syncMeetingToCalendar(updated);
              if (result) updateMeetings(current => ({ ...current, meetings: current.meetings.map(meeting => meeting.id === item.id ? { ...meeting, externalEventId: result.externalEventId, externalConferenceId: result.externalConferenceId, meetingLink: result.meetingLink, conferenceProvider: result.meetingLink ? "google_meet" : "none", syncState: result.syncState, lastSyncedAt: result.lastSyncedAt } : meeting) }));
            } catch { updateMeetings(current => ({ ...current, meetings: current.meetings.map(meeting => meeting.id === item.id ? { ...meeting, syncState: "sync_failed" } : meeting) })); }
          }
        } else if (mode === "cancel" || mode === "postpone") {
          try { await deleteMeetingFromCalendar(item.id); } catch { updateMeetings(current => ({ ...current, meetings: current.meetings.map(meeting => meeting.id === item.id ? { ...meeting, syncState: "sync_failed" } : meeting) })); }
        }
      }
      onClose();
    } catch (failure) { setError((failure as Error).message); }
  }
  return <FormDialog title={mode === "review" ? "Review meeting minutes" : mode === "outcome" ? "Record meeting outcome" : `${labels[mode]} ${kind}`} description={item.title} error={error} submit={submit} submitLabel={mode === "cancel" ? `Cancel ${kind}` : labels[mode]} cancelLabel={mode === "cancel" ? `Keep ${kind}` : "Back"} onClose={onClose}>
    {mode === "reschedule" && <><p className="text-body-2-regular text-text-secondary">Current schedule: {displayTime("dueAt" in item ? item.dueAt : item.startAt)} IST</p><DateTimeFields value={date} onChange={setDate} label="New" /></>}
    {mode === "reassign" && <Choice label="Assigned employee" required value={employee} onChange={setEmployee} options={assigneesFor(profile, state.records)} />}
    {mode === "outcome" && <Choice label="Meeting outcome" required value={outcome} onChange={setOutcome} options={["Conducted", "Customer did not attend", "Internal participant did not attend", "Customer requested rescheduling"]} />}
    <Textarea label={mode === "complete" ? "Completion outcome" : mode === "outcome" ? "Outcome remarks" : mode === "review" ? "Review comment" : "Reason"} isRequired value={text} onChange={setText} fieldClassName={fieldClass} rows={4} placeholder={mode === "complete" ? "Record what happened and the agreed next step" : "Explain this update for the activity history"} />
    <p className="text-caption-1-regular text-text-secondary">This update will be recorded in the customer's activity history.</p>
  </FormDialog>;
}
const minuteFields = [{ key: "summary", label: "Discussion summary" }, { key: "requirements", label: "Customer requirements" }, { key: "businessRequirements", label: "Business requirements" }, { key: "concerns", label: "Questions and concerns" }, { key: "investment", label: "Investment discussion" }, { key: "nextSteps", label: "Agreed next steps" }] as const;
export { minuteFields };
export function MinutesForm({ meeting, profile, onClose }: { meeting: Meeting; profile: MeetingProfile; onClose: () => void }) {
  const previous = meeting.minutes.at(-1);
  const [draft, setDraft] = useState<Omit<Minutes, "version" | "author" | "at" | "review">>({ summary: previous?.summary ?? "", requirements: previous?.requirements ?? "", businessRequirements: previous?.businessRequirements ?? "", concerns: previous?.concerns ?? "", investment: previous?.investment ?? "", interest: previous?.interest ?? "", nextSteps: previous?.nextSteps ?? "", remarks: previous?.remarks ?? "", nextFollowUpAt: "" });
  const [follow, setFollow] = useState(false); const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    try {
      if (follow && !draft.nextFollowUpAt) throw new Error("Choose a due date and time for the next follow-up.");
      updateMeetings(current => {
        const minutes = { ...draft, nextFollowUpAt: follow ? draft.nextFollowUpAt : previous?.nextFollowUpAt ?? "" };
        let next = changeMeeting(current, profile, meeting.id, { type: "minutes", minutes });
        if (follow) next = createFollowUp(next, profile, { recordId: meeting.recordId, linkType: "Opportunity", title: `Next steps: ${meeting.title}`, description: draft.nextSteps, assignedTo: meeting.assignedTo, dueAt: draft.nextFollowUpAt, priority: "Medium", source: { id: meeting.id, recordId: meeting.recordId, title: meeting.title, type: "Meeting minutes", when: displayTime(meeting.startAt) } });
        return next;
      }); onClose();
    } catch (failure) { setError((failure as Error).message); }
  }
  return <FormDialog title={previous ? `Correct meeting minutes · Version ${meeting.minutes.length + 1}` : "Submit meeting minutes"} description={`${meeting.id} · ${meeting.title}. Previous versions remain in the history.`} error={error} submit={submit} submitLabel="Save minutes" onClose={onClose} wide>
    <p className="text-body-2-regular text-text-secondary">{displayTime(meeting.startAt)} IST · {meeting.category}<br />Participants: {meeting.participants.join(", ")}</p>
    {minuteFields.map(field => <Textarea key={field.key} label={field.label} isRequired fieldClassName={fieldClass} rows={2} value={draft[field.key]} onChange={value => setDraft(current => ({ ...current, [field.key]: value }))} placeholder={field.key === "concerns" ? "Record concerns, or state that none were raised" : undefined} />)}
    <Choice label="Customer interest level" required value={draft.interest} options={["High", "Medium", "Low", "Not interested", "Needs more information"]} onChange={interest => setDraft(current => ({ ...current, interest }))} />
    <Textarea label="Additional remarks (optional)" fieldClassName={fieldClass} value={draft.remarks} rows={2} onChange={remarks => setDraft(current => ({ ...current, remarks }))} />
    <Checkbox isSelected={follow} onChange={setFollow}>Create a follow-up for the agreed next steps</Checkbox>
    {follow && <DateTimeFields value={draft.nextFollowUpAt} onChange={nextFollowUpAt => setDraft(current => ({ ...current, nextFollowUpAt }))} />}
  </FormDialog>;
}
