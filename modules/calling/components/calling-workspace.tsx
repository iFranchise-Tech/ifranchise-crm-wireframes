"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { RiAddLine, RiArrowDownSLine, RiArrowLeftDownLine, RiArrowLeftLine, RiArrowRightUpLine, RiArrowUpLine, RiArrowUpSLine, RiBarChart2Line, RiCheckLine, RiDownloadLine, RiEyeLine, RiFilter3Line, RiInformationLine, RiListOrdered, RiPhoneLine, RiPlayLine, RiRefreshLine, RiSoundModuleLine, RiSearchLine, RiTeamLine, RiTimeLine, RiUpload2Line, RiUserAddLine, RiVoiceprintLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { CloseButton } from "@/components/base/buttons/close-button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Dropdown, DropdownItem, DropdownPopover, DropdownTrigger } from "@/components/base/dropdown/dropdown";
import { Input, InputBase, TextField } from "@/components/base/input/input";
import { Label } from "@/components/base/input/label";
import { Select, SelectItem } from "@/components/base/select/select";
import { Textarea } from "@/components/base/textarea/textarea";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { ScrollFade, useScrollFade } from "@/components/foundations/scroll-fade/scroll-fade";
import { Icon } from "@/modules/auth/components/icon";
import { initialEnquiries } from "@/modules/leads/data";
import { initialUsers } from "@/modules/users-roles/data";
import { addPreviewNotification } from "@/modules/notifications/store";
import { ReviewShell } from "@/modules/screen-library/components/review-shell";
import { readActiveCrmRole } from "@/modules/screen-library/lib/table-columns";
import { DataTable, MetricCards, PageHeading, StatusLabel } from "@/modules/finance/components/shared";
import { DateRangeFilter, isWithinDateRange } from "@/modules/shared/components/date-range-filter";
import { downloadXlsx } from "@/modules/shared/xlsx-export";
import { detectCallingFlags, makeCallAudit, newCallId, useCallingStore } from "../store";
import type { CallDirection, CallRecord, CallStatus, CallingFlag, CallingFlagStatus, CallingSettings, CallingState } from "../types";
import "./calling-workspace.css";

const views = [
  ["Workspace", ["Overview", "Call History", "Call Activity"]],
  ["Call operations", ["Incoming Calls", "Outgoing Calls", "Unknown Numbers"]],
  ["Monitoring", ["Call Recordings", "Suspicious Activity", "Voicemail & Automated Calls"]],
  ["Insights & setup", ["Team Calling", "Call Reports", "Calling Settings"]],
] as const;
const allViews = [...views.flatMap(([, names]) => names), "Opportunity timeline"];
const navigationGroups = [
  { label: "CALLING MANAGEMENT", links: [{ label: "Call activity", view: "Call Activity" }, { label: "Team Calling", view: "Team Calling" }, { label: "Opportunity timeline", view: "Opportunity timeline" }, { label: "Call recordings", view: "Call Recordings" }, { label: "Unregistered numbers", view: "Unknown Numbers" }, { label: "Review queue", view: "Suspicious Activity" }, { label: "Reports & analytics", view: "Call Reports" }, { label: "Configuration", view: "Calling Settings" }] },
];
const callListHeaders = ["Call ID", "Contact / customer", "Phone number", "Employee", "Opportunity", "Direction", "Date & time", "Connected duration", "Status", "Recording"];
const profiles = ["CEO / Super Admin", "Reporting Manager", "BDA / Sales Executive", "MIS / Operations Executive", "IT Administrator"];
const salesUsers = initialUsers.filter(user => user.status === "Active" && user.department === "Sales");
const displayDate = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
const displayCallDate = (value: string) => displayDate(value).replace(", ", " · ");
const durationText = (seconds: number) => `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
const talkTimeText = (seconds: number) => { const hours = Math.floor(seconds / 3600); const minutes = Math.floor((seconds % 3600) / 60); return hours ? `${hours}h ${minutes}m` : `${minutes}m`; };
const connected = (call: CallRecord) => call.status === "Connected" || call.status === "Completed";
const recordingStatusLabel = (status: CallRecord["recording"]) => status === "Metadata only" ? "Available" : status === "Upload failed" ? "Upload failed" : "Not recorded";
const detailDuration = (seconds: number) => seconds < 60 ? `${seconds}s` : durationText(seconds);
const callbackRequired = (call: CallRecord) => call.status === "Missed" || Boolean(call.followUpAt);
const customerInitials = (name?: string) => !name || /unknown|unregistered/i.test(name) ? "UN" : name.trim().charAt(0).toUpperCase() || "UN";
const fmtNumber = (value: number) => new Intl.NumberFormat("en-IN").format(value);

function xmlEscape(value: string | number) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function columnName(index: number) {
  let name = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) name = String.fromCharCode(65 + ((value - 1) % 26)) + name;
  return name;
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(files: Array<{ name: string; contents: string }>) {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const contents = encoder.encode(file.contents);
    const crc = crc32(contents);
    const local = new Uint8Array(30 + name.length + contents.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true); localView.setUint16(4, 20, true); localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true); localView.setUint32(14, crc, true); localView.setUint32(18, contents.length, true); localView.setUint32(22, contents.length, true); localView.setUint16(26, name.length, true);
    local.set(name, 30); local.set(contents, 30 + name.length); localParts.push(local);
    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true); centralView.setUint16(4, 20, true); centralView.setUint16(6, 20, true); centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true); centralView.setUint32(16, crc, true); centralView.setUint32(20, contents.length, true); centralView.setUint32(24, contents.length, true);
    centralView.setUint16(28, name.length, true); centralView.setUint32(42, offset, true); central.set(name, 46); centralParts.push(central);
    offset += local.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true); endView.setUint16(8, files.length, true); endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true); endView.setUint32(16, offset, true);
  const parts = [...localParts, ...centralParts, end];
  const archive = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let cursor = 0;
  for (const part of parts) { archive.set(part, cursor); cursor += part.length; }
  return new Blob([archive.buffer as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function downloadCalls(rows: CallRecord[]) {
  const columns = ["Call ID", "Contact", "Phone", "Employee", "Team", "Direction", "Opportunity", "Started", "Connected seconds", "Status", "Recording", "Sync status"];
  const records = rows.map(call => [call.id, call.contactName ?? "Unknown", call.phone, call.employeeName, call.team, call.direction, call.opportunityId ?? "", call.startedAt, connected(call) ? call.durationSeconds : 0, call.status, call.recording, call.syncStatus]);
  const xmlRows = [columns, ...records].map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
    const reference = `${columnName(columnIndex)}${rowIndex + 1}`;
    if (typeof value === "number") return `<c r="${reference}"><v>${value}</v></c>`;
    return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
  }).join("")}</row>`).join("");
  const workbook = zipStored([
    { name: "[Content_Types].xml", contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>` },
    { name: "_rels/.rels", contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Calling report" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>` },
    { name: "xl/worksheets/sheet1.xml", contents: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>` },
  ]);
  const url = URL.createObjectURL(workbook);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `calling-report-${new Date().toISOString().slice(0, 10)}.xlsx`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadReportPdf(filename: string, lines: string[]) {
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
  const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function createSampleAudioBlob(durationSeconds = 7) {
  const sampleRate = 8000;
  const samples = sampleRate * Math.max(0, Math.floor(durationSeconds));
  const buffer = new ArrayBuffer(44 + samples);
  const view = new DataView(buffer);
  const write = (offset: number, value: string) => [...value].forEach((character, index) => view.setUint8(offset + index, character.charCodeAt(0)));
  write(0, "RIFF"); view.setUint32(4, 36 + samples, true); write(8, "WAVE"); write(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true); write(36, "data"); view.setUint32(40, samples, true);
  for (let index = 0; index < samples; index++) view.setUint8(44 + index, 128 + Math.round(Math.sin(2 * Math.PI * 440 * index / sampleRate) * 24));
  return new Blob([buffer], { type: "audio/wav" });
}
function downloadSampleAudio(callId: string, durationSeconds = 7) {
  const url = URL.createObjectURL(createSampleAudioBlob(durationSeconds));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = `sample-${callId}.wav`; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function navHref(view: string) { return view === "Overview" || view === "Call Activity" ? "/library/modules/calling" : `/library/modules/calling?view=${encodeURIComponent(view)}`; }

export function CallingWorkspace({ view = "Overview" }: { view?: string }) {
  const { state, update, error, ready } = useCallingStore();
  const [profile, setProfile] = useState("CEO / Super Admin");
  useEffect(() => {
    const syncProfile = () => {
      const title = readActiveCrmRole().title.toLowerCase();
      setProfile(title.includes("superadmin") || title.includes("super admin") || title === "ceo" ? "CEO / Super Admin"
        : title.includes("admin") ? "IT Administrator"
        : title.includes("coordinator") || title.includes("manager") ? "Reporting Manager"
        : title.includes("hr") || title.includes("operations") ? "MIS / Operations Executive"
        : "BDA / Sales Executive");
    };
    syncProfile();
    window.addEventListener("crm-profile-change", syncProfile);
    window.addEventListener("storage", syncProfile);
    return () => {
      window.removeEventListener("crm-profile-change", syncProfile);
      window.removeEventListener("storage", syncProfile);
    };
  }, []);
  const requestedView = allViews.includes(view as never) ? view : "Call Activity";
  const isAdmin = profile === "CEO / Super Admin" || profile === "IT Administrator";
  const current = requestedView === "Calling Settings" && !isAdmin ? "Call Activity" : requestedView;
  const [search, setSearch] = useState("");
  const [hiddenCallColumns, setHiddenCallColumns] = useState<number[]>([]);
  const [directionFilter, setDirectionFilter] = useState("All directions");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [employeeFilter, setEmployeeFilter] = useState("All employees");
  const [teamFilter, setTeamFilter] = useState("All teams");
  const [knownFilter, setKnownFilter] = useState("All numbers");
  const [recordingFilter, setRecordingFilter] = useState("All recordings");
  const [sortOrder, setSortOrder] = useState("Newest first");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(0);
  const [callModal, setCallModal] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [autoPlayRecording, setAutoPlayRecording] = useState(false);
  const [associationPhone, setAssociationPhone] = useState<string | null>(null);
  const [flagDetail, setFlagDetail] = useState<CallingFlag | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const actionMessageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (actionMessageTimer.current) clearTimeout(actionMessageTimer.current); }, []);

  function showActionMessage(message: string) {
    if (actionMessageTimer.current) clearTimeout(actionMessageTimer.current);
    setActionMessage(message);
    actionMessageTimer.current = setTimeout(() => setActionMessage(""), 2000);
  }

  const roleUser = salesUsers.find(user => user.name === profile) ?? salesUsers[0];
  const canSeeAll = profile === "CEO / Super Admin" || profile === "MIS / Operations Executive";
  const canManageTeam = profile === "Reporting Manager";
  const canConfigure = isAdmin;
  const canReview = profile === "CEO / Super Admin" || profile === "Reporting Manager";
  const canExport = profile === "CEO / Super Admin" || profile === "MIS / Operations Executive" || profile === "Reporting Manager";
  const visibleCalls = useMemo(() => (state?.calls ?? []).filter(call => {
    if (canSeeAll) return true;
    if (canManageTeam) return call.team === (roleUser?.team || "Sales");
    return call.employeeId === roleUser?.id;
  }), [state?.calls, canSeeAll, canManageTeam, roleUser]);
  const visibleFlags = useMemo(() => (state?.flags ?? []).filter(flag => canSeeAll || (canManageTeam ? flag.employeeName === roleUser?.name || flag.employeeId === roleUser?.id : flag.employeeId === roleUser?.id)), [state?.flags, canSeeAll, canManageTeam, roleUser]);
  const callsInView = useMemo(() => {
    const query = search.trim().toLowerCase();
    return visibleCalls.filter(call => {
      const inDate = (!fromDate || call.startedAt.slice(0, 10) >= fromDate) && (!toDate || call.startedAt.slice(0, 10) <= toDate);
      const matchesQuery = !query || Object.values(call).some(value => String(value ?? "").toLowerCase().includes(query));
      return inDate && matchesQuery
        && (directionFilter === "All directions" || call.direction === directionFilter)
        && (statusFilter === "All statuses" || call.status === statusFilter)
        && (employeeFilter === "All employees" || call.employeeName === employeeFilter)
        && (teamFilter === "All teams" || call.team === teamFilter)
        && (knownFilter === "All numbers" || (knownFilter === "Registered" ? !!call.contactId : !call.contactId))
        && (recordingFilter === "All recordings" || (recordingFilter === "Not recorded" ? call.recording === "Unavailable" || call.recording === "Not captured" : call.recording === recordingFilter));
    }).sort((a, b) => sortOrder === "Newest first" ? b.startedAt.localeCompare(a.startedAt) : a.startedAt.localeCompare(b.startedAt));
  }, [visibleCalls, search, fromDate, toDate, directionFilter, statusFilter, employeeFilter, teamFilter, knownFilter, recordingFilter, sortOrder]);
  const detailCall = visibleCalls.find(call => call.id === detailId) ?? null;
  const totalTalkSeconds = visibleCalls.filter(connected).reduce((sum, call) => sum + call.durationSeconds, 0);
  const incoming = visibleCalls.filter(call => call.direction === "Incoming");
  const outgoing = visibleCalls.filter(call => call.direction === "Outgoing");
  const missed = visibleCalls.filter(call => call.status === "Missed");
  const connectedCalls = visibleCalls.filter(connected);

  function saveCall(data: { contactId: string; direction: CallDirection; status: CallStatus; durationMinutes: string; employeeId: string }) {
    if (!state) return;
    const contact = initialEnquiries.find(item => item.id === data.contactId);
    const employee = initialUsers.find(item => item.id === data.employeeId) ?? roleUser;
    const createdAt = new Date().toISOString();
    const duration = connected({ status: data.status } as CallRecord) ? Math.max(0, Number(data.durationMinutes) || 0) * 60 : 0;
    const newCall: CallRecord = {
      id: newCallId(state.calls), contactId: contact?.id, contactName: contact?.name,
      phone: contact ? `+91 ${contact.mobile.slice(0, 5)} ${contact.mobile.slice(5)}` : "+91 98990 12345",
      employeeId: employee?.id ?? "IF2026002", employeeName: employee?.name ?? "Himani Bhargava Tapadiya", team: employee?.team || "Sales",
      opportunityId: contact?.salesPipeline ? contact.id : undefined, direction: data.direction, startedAt: createdAt,
      connectedAt: duration ? new Date(Date.now() + 15_000).toISOString() : undefined,
      endedAt: duration ? new Date(Date.now() + 15_000 + duration * 1000).toISOString() : undefined,
      durationSeconds: duration, ringingSeconds: duration ? 15 : 24, status: data.status,
      recording: "Unavailable", sourceDevice: "Not connected · preview entry", syncStatus: "Not connected",
    };
    update(prev => {
      const calls = [newCall, ...prev.calls];
      const detected = detectCallingFlags(calls, prev.settings);
      const flags = detected.map(flag => prev.flags.find(old => old.id === flag.id) ? { ...flag, ...prev.flags.find(old => old.id === flag.id) } : flag);
      return { ...prev, calls, flags, audit: [makeCallAudit(newCall.id, "Preview call added", `${newCall.direction} ${newCall.status.toLowerCase()} sample record; no Android call was placed.`), ...prev.audit] };
    });
    if (data.status === "Missed" && state.settings.managerMissedCallAlerts) createCallingNotice("Missed incoming call", `${contact?.name ?? "Unknown number"} · callback follow-up is required.`, newCall.id, "Incoming Calls");
    const oldFlagIds = new Set(state.flags.map(flag => flag.id));
    const newFlag = detectCallingFlags([newCall, ...state.calls], state.settings).find(flag => !oldFlagIds.has(flag.id));
    if (newFlag) createCallingNotice("Unregistered number activity needs review", `${newFlag.employeeName} · ${newFlag.count} calls to ${newFlag.phone}. This is an indicator, not a finding.`, newFlag.id, "Suspicious Activity");
    showActionMessage("Sample call added");
    setCallModal(false); setDetailId(newCall.id);
  }

  function associateNumber(phone: string, contactId: string) {
    if (!state) return;
    const contact = initialEnquiries.find(item => item.id === contactId) ?? state.localContacts.find(item => item.id === contactId);
    if (!contact) return;
    update(prev => {
      const calls = prev.calls.map(call => call.phone === phone && !call.contactId ? { ...call, contactId: contact.id, contactName: contact.name, associationReviewed: true } : call);
      const flags = prev.flags.map(flag => flag.phone === phone ? { ...flag, contactName: contact.name } : flag);
      return { ...prev, calls, flags, audit: [makeCallAudit(phone, "Unknown number associated", `Linked to ${contact.name} (${contact.id}); original number and call history retained.`, roleUser?.name), ...prev.audit] };
    });
    showActionMessage(`${contact.name} linked to ${phone}`);
    setAssociationPhone(null);
  }

  function createLocalContact(phone: string, name: string, email: string) {
    if (!state || !name.trim()) return;
    const id = `CALL-CON-${crypto.randomUUID().slice(0, 7).toUpperCase()}`;
    update(prev => ({ ...prev, localContacts: [{ id, name: name.trim(), phone, email: email.trim(), createdAt: new Date().toISOString() }, ...prev.localContacts], calls: prev.calls.map(call => call.phone === phone && !call.contactId ? { ...call, contactId: id, contactName: name.trim(), associationReviewed: true } : call), audit: [makeCallAudit(phone, "Contact created", `${name.trim()} is stored in Calling Management and was not added to the CRM contact directory.`, roleUser?.name), ...prev.audit] }));
    showActionMessage("Contact created and number linked");
    setAssociationPhone(null);
  }

  function reviewFlag(flag: CallingFlag, status: CallingFlagStatus, remarks: string) {
    update(prev => ({ ...prev, flags: prev.flags.map(item => item.id === flag.id ? { ...item, status, reviewer: roleUser?.name ?? profile, remarks: remarks.trim() } : item), audit: [makeCallAudit(flag.id, `Flag ${status.toLowerCase()}`, remarks.trim() || "Review status updated.", roleUser?.name), ...prev.audit] }));
    setFlagDetail(null);
    showActionMessage("Flag review saved");
  }

  function updateSettings(patch: Partial<CallingSettings>) {
    if (!state || !canConfigure) return;
    const bounds: Partial<Record<keyof CallingSettings, [number, number]>> = { unknownRepeatThreshold: [2, 20], unknownLongCallMinutes: [1, 120], highFrequencyThreshold: [5, 100], recordingRetentionDays: [1, 3650], callbackSlaHours: [1, 168], escalateUnresolvedFlagsAfterHours: [1, 720] };
    for (const key of Object.keys(patch) as (keyof CallingSettings)[]) {
      const range = bounds[key];
      const value = patch[key];
      if (range && typeof value === "number") patch[key] = Math.max(range[0], Math.min(range[1], Math.round(value))) as never;
    }
    update(prev => {
      const settings = { ...prev.settings, ...patch };
      const detected = detectCallingFlags(prev.calls, settings);
      const flags = detected.map(flag => prev.flags.find(old => old.id === flag.id) ? { ...flag, ...prev.flags.find(old => old.id === flag.id) } : flag);
      return { ...prev, settings, flags, audit: [makeCallAudit("SETTINGS", "Calling settings updated", Object.keys(patch).join(", ")), ...prev.audit] };
    });
    showActionMessage("Calling settings saved");
  }

  function updateRecording(call: CallRecord, action: "sync" | "upload") {
    update(prev => ({
      ...prev,
      calls: prev.calls.map(item => item.id !== call.id ? item : action === "sync"
        ? { ...item, syncStatus: "Synced · preview" as const }
        : { ...item, recording: "Metadata only" as const, syncStatus: "Synced · preview" as const, sourceDevice: "Sample recording uploaded · preview" }),
      audit: [makeCallAudit(call.id, action === "sync" ? "Sample recording synced" : "Sample recording uploaded", "Calling preview state updated locally; no provider connection is configured.", roleUser?.name), ...prev.audit],
    }));
    showActionMessage(action === "sync" ? "Sample recording synced" : "Sample recording uploaded");
  }

  const nav = <nav className="review-navigation call-nav" aria-label="Calling Management navigation">
    {navigationGroups.map(group => <section className="call-nav-group" key={group.label || "configuration"}>{group.links.filter(item => navAllowed(item.view, profile)).map(item => <Link key={item.view} className="review-overview-link" href={navHref(item.view)} aria-current={current === item.view ? "page" : undefined}><Icon name={item.view === "Call Activity" ? "phone" : item.view === "Team Calling" ? "users" : item.view === "Opportunity timeline" ? "layers" : item.view === "Call Recordings" ? "lock" : item.view === "Unknown Numbers" ? "phone" : item.view === "Suspicious Activity" ? "alert" : item.view === "Calling Settings" ? "settings" : "chart"} />{item.label}</Link>)}</section>)}
  </nav>;

  return <ReviewShell moduleName="Calling Management" icon="phone" subtitle="Calling activity and oversight" overviewHref="/library/modules/calling" title={current} moduleDropdown navigation={nav} className="calling-shell">
    <div className="review-information call-page-content"><div className="fin-content-limit">
      {error ? <div className="fin-error" role="alert">{error}</div> : null}
      {!ready || !state ? <p className="call-loading">Loading calling workspace…</p> : <>
        {current === "Overview" && <Overview calls={visibleCalls} flags={visibleFlags} talkSeconds={totalTalkSeconds} updateView={name => { window.location.href = navHref(name); }} />}
        {(["Call History", "Incoming Calls", "Outgoing Calls"] as string[]).includes(current) && <CallListPage current={current} rows={callsInView} search={search} setSearch={value => { setSearch(value); setPage(0); }} hiddenColumns={hiddenCallColumns} setHiddenColumns={setHiddenCallColumns} direction={directionFilter} setDirection={setDirectionFilter} status={statusFilter} setStatus={setStatusFilter} employee={employeeFilter} setEmployee={setEmployeeFilter} team={teamFilter} setTeam={setTeamFilter} sort={sortOrder} setSort={setSortOrder} known={knownFilter} setKnown={setKnownFilter} recording={recordingFilter} setRecording={setRecordingFilter} fromDate={fromDate} setFromDate={setFromDate} toDate={toDate} setToDate={setToDate} filtersOpen={filtersOpen} setFiltersOpen={setFiltersOpen} page={page} setPage={setPage} onAdd={() => setCallModal(true)} onOpen={call => setDetailId(call.id)} canExport={canExport} onExport={() => downloadCalls(callsInView)} />}
        {current === "Call Activity" && <CallActivityPage calls={visibleCalls} onOpen={call => setDetailId(call.id)} />}
        {current === "Opportunity timeline" && <ActivityPage calls={visibleCalls} onOpen={call => setDetailId(call.id)} />}
        {current === "Call Recordings" && <RecordingPage calls={visibleCalls} onOpen={call => { setAutoPlayRecording(false); setDetailId(call.id); }} onPlay={call => { setAutoPlayRecording(true); setDetailId(call.id); showActionMessage("Sample recording is playing"); }} onSync={call => updateRecording(call, "sync")} onUpload={call => updateRecording(call, "upload")} onNotice={showActionMessage} />}
        {current === "Unknown Numbers" && <UnknownPage calls={visibleCalls} onAssociate={phone => { setAssociationPhone(phone); showActionMessage("Choose a contact to associate this number"); }} onOpen={call => { setDetailId(call.id); showActionMessage("Call details opened"); }} />}
        {current === "Suspicious Activity" && <FlagsPage flags={visibleFlags} canReview={canReview} onOpen={flag => setFlagDetail(flag)} />}
        {current === "Voicemail & Automated Calls" && <VoicemailPage calls={visibleCalls} onOpen={call => setDetailId(call.id)} />}
        {current === "Team Calling" && <TeamPage calls={visibleCalls} flags={visibleFlags} onOpen={call => setDetailId(call.id)} />}
        {current === "Call Reports" && <ReportsPage calls={visibleCalls} flags={visibleFlags} canExport={canExport} />}
        {current === "Calling Settings" && canConfigure && <SettingsPage state={state} onChange={updateSettings} />}
      </>}
    </div></div>

    <CallFormModal isOpen={callModal} onOpenChange={setCallModal} onSave={saveCall} profile={profile} />
    {actionMessage ? <div className="call-action-toast" role="status" aria-live="polite"><RiCheckLine aria-hidden="true" /><span>{actionMessage}</span></div> : null}
    {detailCall ? <CallDetailPanel call={detailCall} calls={visibleCalls} autoPlay={autoPlayRecording} onClose={() => { setDetailId(null); setAutoPlayRecording(false); }} /> : null}
    {associationPhone && state ? <AssociationModal phone={associationPhone} state={state} isOpen onClose={() => setAssociationPhone(null)} onAssociate={associateNumber} onCreate={createLocalContact} /> : null}
    {flagDetail ? <FlagEvidencePanel flag={flagDetail} calls={visibleCalls.filter(call => flagDetail.callIds.includes(call.id))} canReview={canReview} onClose={() => setFlagDetail(null)} onSave={(status, remarks) => reviewFlag(flagDetail, status, remarks)} onOpenCall={call => { setFlagDetail(null); setDetailId(call.id); }} /> : null}
  </ReviewShell>;
}

function navAllowed(name: string, profile: string) {
  if (name === "Calling Settings") return profile === "CEO / Super Admin" || profile === "IT Administrator";
  if (["Suspicious Activity", "Team Calling"].includes(name)) return profile !== "BDA / Sales Executive";
  if (name === "Call Reports") return true;
  return true;
}

function Overview({ calls, flags, talkSeconds, updateView }: { calls: CallRecord[]; flags: CallingFlag[]; talkSeconds: number; updateView: (view: string) => void }) {
  const incoming = calls.filter(call => call.direction === "Incoming");
  const outgoing = calls.filter(call => call.direction === "Outgoing");
  const connectedCount = calls.filter(connected).length;
  const cards = [
    { label: "Incoming calls", value: fmtNumber(incoming.length), note: "Open incoming activity" },
    { label: "Outgoing calls", value: fmtNumber(outgoing.length), note: "Open outgoing activity" },
    { label: "Connected calls", value: fmtNumber(connectedCount), note: "Connected duration only" },
    { label: "Missed calls", value: fmtNumber(calls.filter(call => call.status === "Missed").length), note: "Callback review" },
  ];
  return <>
    <PageHeading title="Calling overview" description="Call activity, callback workload and review indicators." />
    <div className="call-metric-grid">{cards.map((item, index) => <button type="button" key={item.label} className="call-metric-button" onClick={() => updateView(index === 0 ? "Incoming Calls" : index === 1 ? "Outgoing Calls" : "Call History")}><MetricCards items={[item]} /></button>)}</div>
    <div className="call-overview-grid">
      <section className="fin-panel"><div className="fin-panel-heading"><div><h3>Incoming and outgoing</h3><p>Captured call metadata by direction</p></div><Link href={navHref("Call History")}>Call history</Link></div><div className="call-distribution"><div><span>Incoming</span><strong>{incoming.length}</strong><i style={{ width: `${calls.length ? Math.max(4, incoming.length / calls.length * 100) : 0}%` }} /></div><div><span>Outgoing</span><strong>{outgoing.length}</strong><i style={{ width: `${calls.length ? Math.max(4, outgoing.length / calls.length * 100) : 0}%` }} /></div><div><span>Connected talk time</span><strong>{durationText(talkSeconds)}</strong><small>Voicemail-suspected, missed and ringing time is not counted as conversation.</small></div></div></section>
      <section className="fin-panel"><div className="fin-panel-heading"><div><h3>Recording synchronization</h3><p>Availability depends on the supported Android calling service.</p></div><Link href={navHref("Call Recordings")}>Review</Link></div><div className="call-sync-status"><StatusLabel>Unavailable</StatusLabel><p>Android capture and cloud storage are not configured. The sample call rows contain metadata only, not audio.</p><strong>{calls.filter(call => call.syncStatus === "Upload failed").length} sample upload failure(s) · no retry request was sent</strong></div></section>
      <section className="fin-panel call-recent-panel"><div className="fin-panel-heading"><div><h3>Recent missed calls</h3><p>Callback follow-up queue</p></div><Link href={navHref("Incoming Calls")}>Open queue</Link></div><CallTable rows={calls.filter(call => call.status === "Missed").slice(0, 4)} onOpen={call => updateView("Call History")} /></section>
      <section className="fin-panel"><div className="fin-panel-heading"><div><h3>Recent suspicious indicators</h3><p>Flags are signals for authorized human review.</p></div><Link href={navHref("Suspicious Activity")}>Review flags</Link></div>{flags.length ? <ul className="call-flag-list">{flags.slice(0, 3).map(flag => <li key={flag.id}><span className="call-flag-icon"><Icon name="alert" /></span><div><strong>{flag.reason}</strong><small>{flag.employeeName} · {flag.count} calls · {durationText(flag.connectedSeconds)}</small></div><StatusLabel>{flag.status}</StatusLabel></li>)}</ul> : <p className="fin-empty">No review indicators in this view.</p>}</section>
    </div>
  </>;
}

function CallListPage({ current, rows, search, setSearch, hiddenColumns, setHiddenColumns, direction, setDirection, status, setStatus, employee, setEmployee, team, setTeam, sort, setSort, known, setKnown, recording, setRecording, fromDate, setFromDate, toDate, setToDate, filtersOpen, setFiltersOpen, page, setPage, onAdd, onOpen, canExport, onExport }: {
  current: string; rows: CallRecord[]; search: string; setSearch: (value: string) => void; hiddenColumns: number[]; setHiddenColumns: (columns: number[]) => void; direction: string; setDirection: (value: string) => void; status: string; setStatus: (value: string) => void; employee: string; setEmployee: (value: string) => void; team: string; setTeam: (value: string) => void; sort: string; setSort: (value: string) => void; known: string; setKnown: (value: string) => void; recording: string; setRecording: (value: string) => void; fromDate: string; setFromDate: (value: string) => void; toDate: string; setToDate: (value: string) => void; filtersOpen: boolean; setFiltersOpen: (open: boolean) => void; page: number; setPage: (value: number) => void; onAdd: () => void; onOpen: (call: CallRecord) => void; canExport: boolean; onExport: () => void;
}) {
  const filteredRows = current === "Incoming Calls" ? rows.filter(call => call.direction === "Incoming") : current === "Outgoing Calls" ? rows.filter(call => call.direction === "Outgoing") : rows;
  const actualTotal = filteredRows.length;
  const rowsForPage = filteredRows.slice(page * 10, page * 10 + 10);
  const activeFilterCount = [Boolean(search.trim()), direction !== "All directions", status !== "All statuses", employee !== "All employees", team !== "All teams", known !== "All numbers", recording !== "All recordings", sort !== "Newest first", Boolean(fromDate), Boolean(toDate)].filter(Boolean).length;
  const resetFilters = () => { setSearch(""); setDirection("All directions"); setStatus("All statuses"); setEmployee("All employees"); setTeam("All teams"); setKnown("All numbers"); setRecording("All recordings"); setSort("Newest first"); setFromDate(""); setToDate(""); };
  const filterControl = <Button variant="secondary" iconOnly aria-label="Call filters" title="Filters" leadingIcon={RiFilter3Line} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>{activeFilterCount ? <span className="call-filter-count">{activeFilterCount}</span> : null}</Button>;
  const filterFields = <div className="call-filter-panel-fields"><Input label="Search calls" aria-label="Search calls" placeholder="Name, number or call ID" value={search} onChange={setSearch} className="call-page-search call-filter-wide" fieldClassName="bg-background-primary-default text-text-primary ring-1 ring-border-button-default" /><DateRangeFilter className="call-filter-wide" startDate={fromDate} endDate={toDate} onChange={(from, to) => { setFromDate(from); setToDate(to); }} /><Select label="Direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key))}>{["All directions", "Incoming", "Outgoing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Status" selectedKey={status} onSelectionChange={key => setStatus(String(key))}>{["All statuses", "Connected", "Completed", "Missed", "Rejected", "Busy", "Failed", "Voicemail suspected", "Initiated", "Ringing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Employee" selectedKey={employee} onSelectionChange={key => setEmployee(String(key))}>{["All employees", ...salesUsers.map(user => user.name)].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Team" selectedKey={team} onSelectionChange={key => setTeam(String(key))}>{["All teams", ...Array.from(new Set(salesUsers.map(user => user.team)))].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Number match" selectedKey={known} onSelectionChange={key => setKnown(String(key))}>{["All numbers", "Registered", "Unknown"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Recording" selectedKey={recording} onSelectionChange={key => setRecording(String(key))}>{["All recordings", "Metadata only", "Upload failed", "Unavailable"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Sort order" selectedKey={sort} onSelectionChange={key => setSort(String(key))}><SelectItem id="Newest first">Newest first</SelectItem><SelectItem id="Oldest first">Oldest first</SelectItem></Select></div>;
  const hiddenColumnControl = hiddenColumns.length ? <Dropdown><DropdownTrigger className="call-filter-trigger call-filter-icon-only" aria-label="Show hidden columns"><RiEyeLine aria-hidden="true" /><span className="call-filter-count">{hiddenColumns.length}</span></DropdownTrigger><DropdownPopover aria-label="Show hidden columns" placement="bottom end" className="call-hidden-columns-menu">{hiddenColumns.map(index => <DropdownItem key={index} onSelect={() => setHiddenColumns(hiddenColumns.filter(column => column !== index))}><RiEyeLine aria-hidden="true" /><span>Show {callListHeaders[index]}</span></DropdownItem>)}</DropdownPopover></Dropdown> : null;
  return <div className="call-history-page">
      <PageHeading title={current} description="Find a captured call, review its CRM relationship and inspect its original metadata." actions={<>{filterControl}{hiddenColumnControl}<Button variant="secondary" leadingIcon={RiDownloadLine} onClick={onExport} disabled={!canExport}>Export</Button><Button leadingIcon={RiAddLine} onClick={onAdd}>Add preview call</Button></>} />
    <section className="fin-panel call-list-panel">
      <DataTable headers={callListHeaders} initialFrozenColumns={[0, 1]} hiddenColumns={hiddenColumns} onHiddenColumnsChange={setHiddenColumns} empty={!rowsForPage.length}>{rowsForPage.map(call => <tr key={call.id} className="call-row-clickable" tabIndex={0} onClick={() => onOpen(call)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(call); } }}><td><span className="call-link">{call.id}</span></td><td><span className="call-name-button">{call.contactName ?? "Unknown number"}</span></td><td dir="ltr">{call.phone}</td><td>{call.employeeName}</td><td>{call.opportunityId ? <Link href={`/library/modules/leads?enquiry=${encodeURIComponent(call.opportunityId)}`} onClick={event => event.stopPropagation()}>{call.opportunityId}</Link> : "—"}</td><td>{call.direction}</td><td>{displayDate(call.startedAt)}</td><td>{connected(call) ? durationText(call.durationSeconds) : "—"}</td><td><StatusLabel>{call.status}</StatusLabel></td><td><StatusLabel>{recordingStatusLabel(call.recording)}</StatusLabel></td></tr>)}</DataTable>
      <div className="call-table-footer"><span>{actualTotal} records</span><div><Button variant="secondary" size="small" onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0}>Previous</Button><span>Page {Math.min(page + 1, Math.max(1, Math.ceil(actualTotal / 10)))} of {Math.max(1, Math.ceil(actualTotal / 10))}</span><Button variant="secondary" size="small" onClick={() => setPage(page + 1)} disabled={(page + 1) * 10 >= actualTotal}>Next</Button></div></div>
    </section>
    <CallFilterDrawer isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={resetFilters} description="Narrow calls by direction, status, owner, recording and date." resultCount={actualTotal}>{filterFields}</CallFilterDrawer>
  </div>;
}

function CallTable({ rows, onOpen }: { rows: CallRecord[]; onOpen: (call: CallRecord) => void }) {
  return <DataTable headers={["Call", "Customer", "Employee", "Direction", "Date", "Status"]} empty={!rows.length}>{rows.map(call => <tr key={call.id}><td><button className="call-link" onClick={() => onOpen(call)}>{call.id}</button></td><td>{call.contactName ?? call.phone}</td><td>{call.employeeName}</td><td>{call.direction}</td><td>{displayDate(call.startedAt)}</td><td><StatusLabel>{call.status}</StatusLabel></td></tr>)}</DataTable>;
}

function CallActivityPage({ calls, onOpen }: { calls: CallRecord[]; onOpen: (call: CallRecord) => void }) {
  const tabs = ["All calls", "Outgoing", "Incoming", "Connected", "Missed", "Callbacks"];
  const [activeTab, setActiveTab] = useState("All calls");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [direction, setDirection] = useState("All directions");
  const [status, setStatus] = useState("All statuses");
  const [employee, setEmployee] = useState("All employees");
  const [recording, setRecording] = useState("All recordings");
  const [talkTime, setTalkTime] = useState("Any duration");
  const callsFade = useScrollFade();
  const callbacks = calls.filter(callbackRequired);
  const connectedCalls = calls.filter(connected);
  const dateFiltered = calls.filter(call => isWithinDateRange(call.startedAt, dateFrom, dateTo));
  const tabRows = dateFiltered.filter(call => activeTab === "Outgoing" ? call.direction === "Outgoing" : activeTab === "Incoming" ? call.direction === "Incoming" : activeTab === "Connected" ? connected(call) : activeTab === "Missed" ? call.status === "Missed" : activeTab === "Callbacks" ? callbackRequired(call) : true);
  const rows = tabRows.filter(call => {
    const query = search.trim().toLowerCase();
    const recordingLabel = recordingStatusLabel(call.recording);
    const minDuration = talkTime === "1+ minute" ? 60 : talkTime === "5+ minutes" ? 300 : talkTime === "15+ minutes" ? 900 : 0;
    return (!query || `${call.id} ${call.contactName ?? ""} ${call.phone} ${call.employeeName}`.toLowerCase().includes(query))
      && (direction === "All directions" || call.direction === direction)
      && (status === "All statuses" || call.status === status)
      && (employee === "All employees" || call.employeeName === employee)
      && (recording === "All recordings" || recordingLabel === recording)
      && (!minDuration || (connected(call) && call.durationSeconds >= minDuration));
  }).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const tabCount = (tab: string) => dateFiltered.filter(call => tab === "Outgoing" ? call.direction === "Outgoing" : tab === "Incoming" ? call.direction === "Incoming" : tab === "Connected" ? connected(call) : tab === "Missed" ? call.status === "Missed" : tab === "Callbacks" ? callbackRequired(call) : true).length;
  const activeFilterCount = Number(Boolean(search.trim())) + Number(Boolean(dateFrom || dateTo)) + Number(direction !== "All directions") + Number(status !== "All statuses") + Number(employee !== "All employees") + Number(recording !== "All recordings") + Number(talkTime !== "Any duration");
  const clearFilters = () => { setSearch(""); setDateFrom(""); setDateTo(""); setDirection("All directions"); setStatus("All statuses"); setEmployee("All employees"); setRecording("All recordings"); setTalkTime("Any duration"); setActiveTab("All calls"); };
  const filters = <Button variant="secondary" iconOnly aria-label={activeFilterCount ? `Filters, ${activeFilterCount} active` : "Filters"} title={activeFilterCount ? `Filters · ${activeFilterCount} active` : "Filters"} leadingIcon={RiFilter3Line} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>{activeFilterCount ? <span className="call-filter-count">{activeFilterCount}</span> : null}</Button>;
  return <div className="call-activity-page">
    <PageHeading title="Call activity" description="Review customer calls, outcomes and follow-up activity." actions={<div className="call-module-heading-actions">
      <Button variant="secondary" iconOnly leadingIcon={RiBarChart2Line} aria-label={overviewOpen ? "Hide overview KPIs" : "Show overview KPIs"} title={overviewOpen ? "Hide overview KPIs" : "Show overview KPIs"} aria-expanded={overviewOpen} aria-controls="call-activity-overview" onClick={() => setOverviewOpen(open => !open)} />{filters}
    </div>} />
    {overviewOpen ? <div id="call-activity-overview" className="call-activity-metrics" aria-label="Call activity summary">
      <div><span><Icon name="phone" />Total calls</span><strong>{fmtNumber(calls.length)}</strong><small>{fmtNumber(calls.filter(call => call.direction === "Outgoing").length)} out · {fmtNumber(calls.filter(call => call.direction === "Incoming").length)} in</small></div>
      <div><span><Icon name="check" />Connected calls</span><strong>{fmtNumber(connectedCalls.length)}</strong><small>connection recorded</small></div>
      <div><span><Icon name="clock" />Connected talk time</span><strong>{talkTimeText(connectedCalls.reduce((sum, call) => sum + call.durationSeconds, 0))}</strong></div>
      <div><span><Icon name="phone" />Callbacks required</span><strong>{fmtNumber(callbacks.length)}</strong><small>from missed calls</small></div>
    </div> : null}
    <section className="fin-panel call-activity-panel">
      <div className="call-activity-tabs" role="tablist" aria-label="Filter calls by type">{tabs.map(tab => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}><span>{tab}</span><small>{fmtNumber(tabCount(tab))}</small></button>)}</div>
      <div className="call-activity-table-region"><div className="call-activity-table-scroll" onScroll={callsFade.onScroll}><DataTable headers={["Customer / phone number", "Direction", "Employee", "Started", "Talk time", "Call status", "Recording"]} empty={!rows.length}>{rows.map(call => <tr key={call.id} className="call-activity-row" tabIndex={0} onClick={() => onOpen(call)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(call); } }}><td><span className="call-customer-cell"><span className="call-customer-avatar" aria-hidden="true">{customerInitials(call.contactName)}</span><span className="call-customer-text"><strong>{call.contactName ?? "Unknown number"}</strong><small dir="ltr">{call.phone}</small></span></span></td><td>{call.direction === "Outgoing" ? <span className="call-direction"><span className="call-direction-icon" aria-hidden="true"><RiPhoneLine /><RiArrowRightUpLine /></span>Outgoing</span> : <span className="call-direction"><span className="call-direction-icon" aria-hidden="true"><RiPhoneLine /><RiArrowLeftDownLine /></span>Incoming</span>}</td><td>{call.employeeName}</td><td>{displayDate(call.startedAt)}</td><td>{connected(call) ? durationText(call.durationSeconds) : "—"}</td><td><StatusLabel>{call.status}</StatusLabel></td><td><span className="call-recording-cell"><Icon name="phone" />{recordingStatusLabel(call.recording)}</span></td></tr>)}</DataTable></div><ScrollFade progress={callsFade.progress} className="call-activity-table-scroll-fade" surfaceClassName="from-background-primary-default" /></div>
    </section>
    <CallFilterDrawer isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={clearFilters} description="Filter calls by the fields shown in the activity list." resultCount={rows.length}><div className="call-filter-panel-fields"><Input className="call-filter-wide" label="Search calls" aria-label="Search calls" placeholder="Name, phone number or call ID" leadingIcon={RiSearchLine} value={search} onChange={setSearch} fieldClassName="bg-background-primary-default text-text-primary ring-1 ring-border-button-default" /><DateRangeFilter className="call-filter-wide" startDate={dateFrom} endDate={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} /><Select label="Direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key))}>{["All directions", "Incoming", "Outgoing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Call status" selectedKey={status} onSelectionChange={key => setStatus(String(key))}>{["All statuses", "Connected", "Completed", "Missed", "Rejected", "Busy", "Failed", "Initiated", "Ringing", "Voicemail suspected"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Employee" selectedKey={employee} onSelectionChange={key => setEmployee(String(key))}>{["All employees", ...new Set(calls.map(call => call.employeeName))].sort().map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Recording" selectedKey={recording} onSelectionChange={key => setRecording(String(key))}>{["All recordings", "Available", "Upload failed", "Not recorded"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Talk time" selectedKey={talkTime} onSelectionChange={key => setTalkTime(String(key))}>{["Any duration", "1+ minute", "5+ minutes", "15+ minutes"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select></div></CallFilterDrawer>
  </div>;
}

function ActivityPage({ calls, onOpen }: { calls: CallRecord[]; onOpen: (call: CallRecord) => void }) {
  const [selectedOpportunity, setSelectedOpportunity] = useState("");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [direction, setDirection] = useState("All directions");
  const [status, setStatus] = useState("All statuses");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const timelineFade = useScrollFade();
  const opportunities = useMemo(() => {
    const ids = [...new Set(calls.map(call => call.opportunityId).filter((id): id is string => Boolean(id)))];
    return ids.map(id => {
      const opportunityCalls = calls.filter(call => call.opportunityId === id).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      const enquiry = initialEnquiries.find(item => item.id === id);
      return { id, name: enquiry?.name ?? opportunityCalls[0]?.contactName ?? "Unknown customer", brand: enquiry?.brand, calls: opportunityCalls, latest: opportunityCalls[0] };
    }).sort((a, b) => (b.latest?.startedAt ?? "").localeCompare(a.latest?.startedAt ?? ""));
  }, [calls]);
  const activeId = opportunities.some(item => item.id === selectedOpportunity) ? selectedOpportunity : opportunities[0]?.id ?? "";
  const activeOpportunity = opportunities.find(item => item.id === activeId);
  const query = search.trim().toLowerCase();
  const matchingOpportunities = opportunities.filter(item => !query || `${item.name} ${item.id} ${item.brand ?? ""} ${item.calls[0]?.phone ?? ""}`.toLowerCase().includes(query));
  const activeCalls = (activeOpportunity?.calls ?? []).filter(call => {
    const matchesQuery = !query || `${call.id} ${call.contactName ?? ""} ${call.phone} ${call.employeeName}`.toLowerCase().includes(query);
    const matchesDirection = direction === "All directions" || call.direction === direction;
    const matchesStatus = status === "All statuses" || call.status === status;
    const matchesDate = isWithinDateRange(call.startedAt, dateFrom, dateTo);
    return matchesQuery && matchesDirection && matchesStatus && matchesDate;
  });
  const activeFilters = Boolean(search.trim()) || Boolean(dateFrom || dateTo) || direction !== "All directions" || status !== "All statuses";
  return <div className="call-opportunity-page">
    <PageHeading title="Opportunity timeline" description="Every call in the context of its customer and opportunity." actions={<div className="call-module-heading-actions">
      <Button variant="secondary" iconOnly aria-label="Filters" leadingIcon={RiFilter3Line} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>{activeFilters ? <span className="call-filter-count">{Number(Boolean(search.trim())) + Number(Boolean(dateFrom || dateTo)) + Number(direction !== "All directions") + Number(status !== "All statuses")}</span> : null}</Button>
    </div>} />
    <section className="fin-panel call-opportunity-panel">
      <div className="call-opportunity-workspace">
        <aside className="call-opportunity-list" aria-label="Linked opportunities">
          <div className="call-opportunity-list-heading">Linked opportunities <span>{fmtNumber(matchingOpportunities.length)}</span></div>
          <div className="call-opportunity-list-scroll">{matchingOpportunities.map(item => <button type="button" key={item.id} className={`call-opportunity-option ${activeId === item.id ? "is-selected" : ""}`} aria-pressed={activeId === item.id} onClick={() => setSelectedOpportunity(item.id)}><span className="call-team-avatar" aria-hidden="true">{customerInitials(item.name)}</span><span><strong>{item.name}</strong><small>{item.id}{item.brand ? ` · ${item.brand}` : ""}</small></span></button>)}{!matchingOpportunities.length ? <p className="call-opportunity-empty">No linked opportunities found.</p> : null}</div>
        </aside>
        <section className="call-opportunity-detail" aria-label="Selected opportunity calls">
          {activeOpportunity ? <>
            <header className="call-opportunity-contact"><span className="call-team-avatar" aria-hidden="true">{customerInitials(activeOpportunity.name)}</span><div><h3>{activeOpportunity.name}</h3><p>{activeOpportunity.name}{activeOpportunity.brand ? ` · ${activeOpportunity.brand}` : ""} · {activeOpportunity.latest?.phone}</p><span>{activeOpportunity.id}</span></div>{activeOpportunity.latest ? <Button variant="secondary" size="small" leadingIcon={RiPhoneLine} onClick={() => onOpen(activeOpportunity.latest!)}>Call details</Button> : null}</header>
            <div className="call-opportunity-timeline-region"><div className="call-opportunity-timeline-scroll" onScroll={timelineFade.onScroll}><div className="call-opportunity-timeline">{activeCalls.map(call => <article className="call-timeline-item" key={call.id}>
              <div className={`call-timeline-marker ${call.direction === "Outgoing" ? "is-outgoing" : "is-incoming"}`} aria-label={`${call.direction} call`}><span className="call-direction-icon" aria-hidden="true"><RiPhoneLine />{call.direction === "Outgoing" ? <RiArrowRightUpLine /> : <RiArrowLeftDownLine />}</span></div>
              <div className="call-timeline-content"><div className="call-activity-summary"><div className="call-activity-main"><div className="call-timeline-top"><strong>{call.direction} call · {call.contactName ?? "Unknown number"}</strong><StatusLabel>{call.status}</StatusLabel></div><div className="call-activity-meta"><span>{new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(call.startedAt))}</span><span>{call.employeeName}</span><span>{call.id}</span></div><div className="call-opportunity-call-meta"><span><RiTimeLine aria-hidden="true" />{connected(call) ? durationText(call.durationSeconds) : "—"}</span><bdi>{call.phone}</bdi></div></div><Button size="small" variant="secondary" onClick={() => onOpen(call)}>Details</Button></div><div className="call-opportunity-card-footer"><span className="call-recording-cell"><RiVoiceprintLine aria-hidden="true" />{recordingStatusLabel(call.recording)}</span>{call.opportunityId ? <Link href={`/library/modules/leads?enquiry=${encodeURIComponent(call.opportunityId)}`}>Open opportunity</Link> : null}</div></div>
            </article>)}{!activeCalls.length ? <p className="call-opportunity-empty">No calls match the current filters.</p> : null}</div></div><ScrollFade progress={timelineFade.progress} className="call-opportunity-scroll-fade" surfaceClassName="from-background-primary-default" /></div>
          </> : <div className="call-opportunity-no-selection">No linked opportunities are available for the current view.</div>}
        </section>
      </div>
    </section>
    <CallFilterDrawer isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={() => { setSearch(""); setDateFrom(""); setDateTo(""); setDirection("All directions"); setStatus("All statuses"); }} description="Filter calls linked to the selected opportunity." resultCount={activeCalls.length}><div className="call-filter-panel-fields"><Input className="call-filter-wide" label="Search opportunities and calls" aria-label="Search opportunities and calls" placeholder="Name, number or call ID" leadingIcon={RiSearchLine} value={search} onChange={setSearch} fieldClassName="bg-background-primary-default text-text-primary ring-1 ring-border-button-default" /><DateRangeFilter className="call-filter-wide" startDate={dateFrom} endDate={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} /><Select label="Direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key))}>{["All directions", "Incoming", "Outgoing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Call status" selectedKey={status} onSelectionChange={key => setStatus(String(key))}>{["All statuses", "Connected", "Completed", "Missed", "Rejected", "Busy", "Failed"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select></div></CallFilterDrawer>
  </div>;
}

function RecordingPage({ calls, onOpen, onPlay, onSync, onUpload, onNotice }: { calls: CallRecord[]; onOpen: (call: CallRecord) => void; onPlay: (call: CallRecord) => void; onSync: (call: CallRecord) => void; onUpload: (call: CallRecord) => void; onNotice: (message: string) => void }) {
  const [activeTab, setActiveTab] = useState("All activity");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [direction, setDirection] = useState("All directions");
  const [syncState, setSyncState] = useState("All sync states");
  const [talkTime, setTalkTime] = useState("Any duration");
  const fade = useScrollFade();
  const sortedCalls = [...calls].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const matchesTab = (call: CallRecord, tab: string) => tab === "All activity" || (tab === "Available" ? call.recording === "Metadata only" : tab === "Pending sync" ? call.syncStatus === "Not connected" : tab === "Upload failed" ? call.recording === "Upload failed" || call.syncStatus === "Upload failed" : call.recording === "Unavailable" || call.recording === "Not captured");
  const inPeriod = (call: CallRecord) => isWithinDateRange(call.startedAt, dateFrom, dateTo);
  const syncLabel = (call: CallRecord) => call.syncStatus === "Synced · preview" ? "Synchronized" : call.syncStatus === "Upload failed" ? "Retry required" : call.syncStatus === "Not connected" ? "Pending sync" : "Metadata retained";
  const rows = sortedCalls.filter(call => matchesTab(call, activeTab) && inPeriod(call)
    && (direction === "All directions" || call.direction === direction)
    && (syncState === "All sync states" || syncLabel(call) === syncState)
    && (talkTime === "Any duration" || call.durationSeconds >= (talkTime === "1+ minute" ? 60 : talkTime === "5+ minutes" ? 300 : 900))
    && (!search.trim() || `${call.id} ${call.contactName ?? ""} ${call.phone} ${call.employeeName} ${call.opportunityId ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())));
  const tabs = ["All activity", "Available", "Pending sync", "Upload failed", "Unavailable"];
  const countFor = (tab: string) => sortedCalls.filter(call => matchesTab(call, tab) && inPeriod(call)).length;
  const activeFilters = Boolean(search.trim()) || Boolean(dateFrom || dateTo) || direction !== "All directions" || syncState !== "All sync states" || talkTime !== "Any duration";
  return <div className="call-recordings-page">
    <PageHeading title="Call recordings" description="Recording availability, authorized access and synchronization." actions={<div className="call-module-heading-actions">
      <Button variant="secondary" iconOnly aria-label="Filters" leadingIcon={RiFilter3Line} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>{activeFilters ? <span className="call-filter-count">{Number(Boolean(search.trim())) + Number(Boolean(dateFrom || dateTo)) + Number(direction !== "All directions") + Number(syncState !== "All sync states") + Number(talkTime !== "Any duration")}</span> : null}</Button>
    </div>} />
    <section className="fin-panel call-recordings-panel">
      <div className="call-activity-tabs call-recordings-tabs" role="tablist" aria-label="Filter recordings by availability">{tabs.map(tab => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}><span>{tab}</span><small>{fmtNumber(countFor(tab))}</small></button>)}</div>
      <div className="call-recordings-table-region"><div className="call-recordings-table-scroll" onScroll={fade.onScroll}><DataTable headers={["Call / customer", "Recorded at", "Recording duration", "Availability", "Synchronization", "Actions"]} empty={!rows.length}>{rows.map(call => <tr key={call.id}><td><button className="call-link" onClick={() => onOpen(call)}>{call.contactName ?? call.phone}</button><small className="call-subcell">{call.id} · {call.direction}</small></td><td>{call.recording === "Unavailable" || call.recording === "Not captured" ? <><span>—</span><small className="call-subcell">No recording captured</small></> : displayCallDate(call.startedAt)}</td><td>{call.recording === "Metadata only" ? durationText(call.durationSeconds) : "—"}</td><td>{call.recording === "Metadata only" ? <span className="call-recording-available-pill"><StatusLabel>Available</StatusLabel></span> : <StatusLabel>{recordingStatusLabel(call.recording)}</StatusLabel>}</td><td>{call.syncStatus === "Synced · preview" ? "Synchronized" : call.syncStatus === "Upload failed" ? "Retry required" : call.syncStatus === "Not connected" ? "Pending sync" : "Metadata retained"}</td><td><div className="call-recording-actions">{call.syncStatus === "Not connected" ? <Button variant="ghost" iconOnly size="small" leadingIcon={RiRefreshLine} aria-label={`Sync sample recording for ${call.id}`} title="Sync recording" onClick={() => onSync(call)} /> : call.syncStatus === "Upload failed" || call.recording === "Upload failed" ? <Button variant="ghost" iconOnly size="small" leadingIcon={RiUpload2Line} aria-label={`Upload sample recording for ${call.id}`} title="Upload recording" onClick={() => onUpload(call)} /> : call.recording === "Metadata only" ? <><Button variant="ghost" iconOnly size="small" leadingIcon={RiPlayLine} aria-label={`Play sample recording for ${call.id}`} title="Play recording" onClick={() => { onPlay(call); onNotice("Sample recording is playing"); }} /><Button variant="ghost" iconOnly size="small" leadingIcon={RiDownloadLine} aria-label={`Download sample recording for ${call.id}`} title="Download recording" onClick={() => { downloadSampleAudio(call.id, connected(call) ? call.durationSeconds : 7); onNotice("Sample recording downloaded"); }} /></> : <Button variant="ghost" iconOnly size="small" leadingIcon={RiEyeLine} aria-label={`View recording reason for ${call.id}`} title="View recording reason" onClick={() => { onOpen(call); onNotice("Recording details opened"); }} />}</div></td></tr>)}</DataTable></div><ScrollFade progress={fade.progress} className="call-recordings-scroll-fade" surfaceClassName="from-background-primary-default" /></div>
    </section>
    <CallFilterDrawer isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={() => { setSearch(""); setDateFrom(""); setDateTo(""); setDirection("All directions"); setSyncState("All sync states"); setTalkTime("Any duration"); }} description="Filter recordings by customer, date, duration and synchronization state." resultCount={rows.length}><div className="call-filter-panel-fields"><Input className="call-filter-wide" label="Search recordings" aria-label="Search recordings" placeholder="Name, number or call ID" leadingIcon={RiSearchLine} value={search} onChange={setSearch} fieldClassName="bg-background-primary-default text-text-primary ring-1 ring-border-button-default" /><DateRangeFilter className="call-filter-wide" startDate={dateFrom} endDate={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} /><Select label="Direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key))}>{["All directions", "Incoming", "Outgoing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Synchronization" selectedKey={syncState} onSelectionChange={key => setSyncState(String(key))}>{["All sync states", "Synchronized", "Pending sync", "Retry required", "Metadata retained"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Recording duration" selectedKey={talkTime} onSelectionChange={key => setTalkTime(String(key))}>{["Any duration", "1+ minute", "5+ minutes", "15+ minutes"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select></div></CallFilterDrawer>
  </div>;
}
function UnknownPage({ calls, onAssociate, onOpen }: { calls: CallRecord[]; onAssociate: (phone: string) => void; onOpen: (call: CallRecord) => void }) {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("All numbers");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [direction, setDirection] = useState("All directions");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const fade = useScrollFade();
  const unknown = calls.filter(call => !call.contactId);
  const groups = [...new Set(unknown.map(call => call.phone))].map(phone => { const rows = unknown.filter(call => call.phone === phone); return { phone, rows, attempts: rows.length, seconds: rows.reduce((total, call) => total + (connected(call) ? call.durationSeconds : 0), 0), first: rows.reduce((a, b) => a.startedAt < b.startedAt ? a : b), latest: rows.reduce((a, b) => a.startedAt > b.startedAt ? a : b), reviewed: rows.every(call => call.associationReviewed) }; });
  const inPeriod = (date: string) => isWithinDateRange(date, dateFrom, dateTo);
  const filtered = groups.filter(group => (activeTab === "All numbers" || (activeTab === "Needs review" ? !group.reviewed : group.reviewed)) && inPeriod(group.latest.startedAt) && (direction === "All directions" || group.rows.some(call => call.direction === direction)) && (!search.trim() || `${group.phone} ${group.rows.map(call => `${call.id} ${call.employeeName}`).join(" ")}`.toLowerCase().includes(search.trim().toLowerCase())));
  const tabs = ["All numbers", "Needs review", "Reviewed"];
  const countFor = (tab: string) => groups.filter(group => tab === "All numbers" || (tab === "Needs review" ? !group.reviewed : group.reviewed)).length;
  const activeFilters = Boolean(search.trim()) || Boolean(dateFrom || dateTo) || direction !== "All directions";
  return <div className="call-unregistered-page">
    <PageHeading title="Unregistered numbers" description="Review unfamiliar numbers, see their call history and link them to a contact." actions={<div className="call-module-heading-actions">
      <Button variant="secondary" iconOnly aria-label="Filters" leadingIcon={RiFilter3Line} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>{activeFilters ? <span className="call-filter-count">{Number(Boolean(search.trim())) + Number(Boolean(dateFrom || dateTo)) + Number(direction !== "All directions")}</span> : null}</Button>
    </div>} />
    <section className="fin-panel call-unregistered-panel">
      <div className="call-activity-tabs" role="tablist" aria-label="Filter unregistered numbers">{tabs.map(tab => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}><span>{tab}</span><small>{fmtNumber(countFor(tab))}</small></button>)}</div>
      <div className="call-recordings-table-region"><div className="call-recordings-table-scroll" onScroll={fade.onScroll}><DataTable headers={["Number / call history", "Attempts", "Direction", "Connected time", "First call", "Latest call", "Review", "Actions"]} empty={!filtered.length}>{filtered.map(group => <tr key={group.phone}><td><bdi>{group.phone}</bdi><small className="call-subcell">{group.rows.map(call => call.employeeName).filter((name, index, names) => names.indexOf(name) === index).join(" · ")}</small></td><td>{group.attempts}</td><td>{[...new Set(group.rows.map(call => call.direction))].join(" · ")}</td><td>{durationText(group.seconds)}</td><td>{displayDate(group.first.startedAt)}</td><td>{displayDate(group.latest.startedAt)}</td><td><StatusLabel>{group.reviewed ? "Reviewed" : "Needs review"}</StatusLabel></td><td><div className="call-row-actions call-unknown-actions"><Button variant="ghost" iconOnly size="small" leadingIcon={RiEyeLine} aria-label={`View calls for ${group.phone}`} title="View calls" onClick={() => onOpen(group.latest)} /><Button variant="ghost" iconOnly size="small" leadingIcon={RiUserAddLine} aria-label={`Associate ${group.phone}`} title="Associate number" onClick={() => onAssociate(group.phone)} /></div></td></tr>)}</DataTable></div><ScrollFade progress={fade.progress} className="call-recordings-scroll-fade" surfaceClassName="from-background-primary-default" /></div>
      {filtered.length ? <p className="call-table-note call-unregistered-note">Unregistered numbers stay traceable. Link a number to a contact when its identity is confirmed.</p> : null}
    </section>
    <CallFilterDrawer isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={() => { setSearch(""); setDateFrom(""); setDateTo(""); setDirection("All directions"); }} description="Filter unregistered number history by search, date and direction." resultCount={filtered.length}><div className="call-filter-panel-fields"><Input className="call-filter-wide" label="Search numbers" aria-label="Search unregistered numbers" placeholder="Name, number or call ID" leadingIcon={RiSearchLine} value={search} onChange={setSearch} fieldClassName="bg-background-primary-default text-text-primary ring-1 ring-border-button-default" /><DateRangeFilter className="call-filter-wide" startDate={dateFrom} endDate={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} /><Select label="Direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key))}>{["All directions", "Incoming", "Outgoing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select></div></CallFilterDrawer>
  </div>;
}

function FlagsPage({ flags, canReview, onOpen }: { flags: CallingFlag[]; canReview: boolean; onOpen: (flag: CallingFlag) => void }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("Needs review");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [employee, setEmployee] = useState("All employees");
  const [severity, setSeverity] = useState("All severity");
  const fade = useScrollFade();
  const isResolved = (flag: CallingFlag) => flag.status === "Resolved" || flag.status === "Dismissed";
  const tabs = ["Needs review", "Resolved", "All flags"];
  const countFor = (tab: string) => flags.filter(flag => tab === "All flags" || (tab === "Resolved" ? isResolved(flag) : !isResolved(flag))).length;
  const latest = [...flags].sort((a, b) => b.latestAt.localeCompare(a.latestAt))[0]?.latestAt.slice(0, 10) ?? "";
  const rows = flags.filter(flag => (activeTab === "All flags" || (activeTab === "Resolved" ? isResolved(flag) : !isResolved(flag))) && isWithinDateRange(flag.latestAt, dateFrom, dateTo) && (employee === "All employees" || flag.employeeName === employee) && (severity === "All severity" || flag.severity === severity) && (!search.trim() || `${flag.id} ${flag.phone} ${flag.contactName ?? ""} ${flag.employeeName} ${flag.reason}`.toLowerCase().includes(search.trim().toLowerCase())));
  const activeFilters = Boolean(search.trim()) || Boolean(dateFrom || dateTo) || employee !== "All employees" || severity !== "All severity";
  return <div className="call-flags-page">
    <PageHeading title="Flagged activity" description="Understand unusual calling activity before resolving a flag." titleExtra={<Button variant="ghost" size="small" iconOnly className="call-info-icon-button" leadingIcon={RiInformationLine} aria-label="Flag review information" title="Flag review information" aria-expanded={infoOpen} onClick={() => setInfoOpen(open => !open)} />} actions={<div className="call-module-heading-actions">
      <Button variant="secondary" iconOnly aria-label="Filters" leadingIcon={RiFilter3Line} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>{activeFilters ? <span className="call-filter-count">{Number(Boolean(search.trim())) + Number(Boolean(dateFrom || dateTo)) + Number(employee !== "All employees") + Number(severity !== "All severity")}</span> : null}</Button>
    </div>} />
    {infoOpen ? <section className="call-investigation-note"><Icon name="alert" /><p>Flags identify patterns for review. Your Reporting Manager can review and resolve these activities.</p></section> : null}
    <section className="fin-panel call-flags-panel">
      <div className="call-activity-tabs" role="tablist" aria-label="Filter flags by review status">{tabs.map(tab => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}><span>{tab}</span><small>{fmtNumber(countFor(tab))}</small></button>)}</div>
      <div className="call-recordings-table-region"><div className="call-recordings-table-scroll" onScroll={fade.onScroll}><DataTable headers={["Number / employee", "Flag reason", "Attempts", "Connected time", "Severity", "Status", "Actions"]} empty={!rows.length}>{rows.map(flag => <tr key={flag.id}><td><bdi>{flag.contactName ?? flag.phone}</bdi><small className="call-subcell">{flag.employeeName}</small></td><td className="call-reason-cell">{flag.reason}<small className="call-subcell">{flag.id} · {displayDate(flag.latestAt)}</small></td><td>{flag.count}</td><td>{durationText(flag.connectedSeconds)}</td><td><StatusLabel>{flag.severity}</StatusLabel></td><td><StatusLabel>{flag.status}</StatusLabel></td><td><Button size="small" variant="secondary" onClick={() => onOpen(flag)}>View evidence</Button></td></tr>)}</DataTable></div><ScrollFade progress={fade.progress} className="call-recordings-scroll-fade" surfaceClassName="from-background-primary-default" /></div>
      {!canReview && rows.length ? <p className="call-table-note call-unregistered-note">You can view evidence in this role. Review status changes are available to authorized reviewers.</p> : null}
    </section>
    <CallFilterDrawer isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={() => { setSearch(""); setDateFrom(""); setDateTo(""); setEmployee("All employees"); setSeverity("All severity"); }} description="Filter flags by search, date, owner and severity." resultCount={rows.length}><div className="call-filter-panel-fields"><Input className="call-filter-wide" label="Search flagged activity" aria-label="Search flagged activity" placeholder="Name, number or call ID" leadingIcon={RiSearchLine} value={search} onChange={setSearch} fieldClassName="bg-background-primary-default text-text-primary ring-1 ring-border-button-default" /><DateRangeFilter className="call-filter-wide" startDate={dateFrom} endDate={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} /><Select label="Employee" selectedKey={employee} onSelectionChange={key => setEmployee(String(key))}><SelectItem id="All employees">All employees</SelectItem>{[...new Set(flags.map(flag => flag.employeeName))].map(name => <SelectItem key={name} id={name}>{name}</SelectItem>)}</Select><Select label="Severity" selectedKey={severity} onSelectionChange={key => setSeverity(String(key))}>{["All severity", "High", "Medium", "Low"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select></div></CallFilterDrawer>
  </div>;
}

function VoicemailPage({ calls, onOpen }: { calls: CallRecord[]; onOpen: (call: CallRecord) => void }) {
  const rows = calls.filter(call => call.status === "Voicemail suspected" || call.status === "Initiated" || call.status === "Ringing" || call.status === "Failed");
  return <><PageHeading title="Voicemail & automated calls" description="Uncertain outcomes from the available call metadata." /><div className="call-recording-notice"><Icon name="phone" /><div><strong>Voicemail detection is not connected</strong><p>No selected provider supplies verified human-versus-voicemail detection. “Voicemail suspected” is a sample indicator only and is excluded from connected conversation duration.</p></div></div><section className="fin-panel"><DataTable headers={["Call ID", "Contact", "Employee", "Status", "Started", "Captured duration", "Detection source", "Actions"]} empty={!rows.length}>{rows.map(call => <tr key={call.id}><td>{call.id}</td><td>{call.contactName ?? call.phone}</td><td>{call.employeeName}</td><td><StatusLabel>{call.status}</StatusLabel></td><td>{displayDate(call.startedAt)}</td><td>{call.durationSeconds ? durationText(call.durationSeconds) : "—"}</td><td>Sample metadata · not provider verified</td><td><Button variant="secondary" size="small" onClick={() => onOpen(call)}>Details</Button></td></tr>)}</DataTable></section></>;
}

function TeamPage({ calls, flags, onOpen }: { calls: CallRecord[]; flags: CallingFlag[]; onOpen: (call: CallRecord) => void }) {
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [direction, setDirection] = useState("All directions");
  const [status, setStatus] = useState("All statuses");
  const [employeeFilter, setEmployeeFilter] = useState("All employees");
  const [callbackFilter, setCallbackFilter] = useState("Any callback status");
  const [openFlagFilter, setOpenFlagFilter] = useState("Any flag status");
  const [callCountFilter, setCallCountFilter] = useState("Any call count");
  const [talkTimeFilter, setTalkTimeFilter] = useState("Any talk time");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
  const [callTab, setCallTab] = useState("All calls");
  const callsFade = useScrollFade();
  const filteredCalls = calls.filter(call => {
    const query = search.trim().toLowerCase();
    return isWithinDateRange(call.startedAt, dateFrom, dateTo)
      && (direction === "All directions" || call.direction === direction)
      && (status === "All statuses" || call.status === status)
      && (employeeFilter === "All employees" || call.employeeName === employeeFilter)
      && (!query || `${call.id} ${call.contactName ?? ""} ${call.phone} ${call.employeeName}`.toLowerCase().includes(query));
  });
  const candidateEmployees = [...new Set(calls.map(call => call.employeeName))].sort((a, b) => a.localeCompare(b));
  const employees = candidateEmployees.filter(name => {
    const employeeCalls = filteredCalls.filter(call => call.employeeName === name);
    const callbacksDue = employeeCalls.some(callbackRequired);
    const openFlags = flags.some(flag => flag.employeeName === name && flag.status !== "Resolved" && flag.status !== "Dismissed");
    const hasTalkTime = employeeCalls.some(call => connected(call) && call.durationSeconds > 0);
    return (callCountFilter === "Any call count" || (callCountFilter === "Has calls" ? employeeCalls.length > 0 : employeeCalls.length === 0))
      && (callbackFilter === "Any callback status" || (callbackFilter === "Callbacks due" ? callbacksDue : !callbacksDue))
      && (talkTimeFilter === "Any talk time" || (talkTimeFilter === "Has talk time" ? hasTalkTime : !hasTalkTime))
      && (openFlagFilter === "Any flag status" || (openFlagFilter === "Has open flags" ? openFlags : !openFlags));
  });
  const rows = selectedEmployee ? filteredCalls.filter(call => call.employeeName === selectedEmployee) : [];
  const callRows = rows.filter(call => callTab === "Outgoing" ? call.direction === "Outgoing" : callTab === "Incoming" ? call.direction === "Incoming" : callTab === "Connected" ? connected(call) : callTab === "Missed" ? call.status === "Missed" : callTab === "Callbacks" ? callbackRequired(call) : true).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const overviewCalls = selectedEmployee ? rows : filteredCalls;
  const overviewConnectedCalls = overviewCalls.filter(connected);
  const tabs = ["All calls", "Outgoing", "Incoming", "Connected", "Missed", "Callbacks"];
  const filterCount = [Boolean(search.trim()), Boolean(dateFrom || dateTo), direction !== "All directions", status !== "All statuses", employeeFilter !== "All employees", callbackFilter !== "Any callback status", openFlagFilter !== "Any flag status", callCountFilter !== "Any call count", talkTimeFilter !== "Any talk time"].filter(Boolean).length;
  const resetFilters = () => { setSearch(""); setDateFrom(""); setDateTo(""); setDirection("All directions"); setStatus("All statuses"); setEmployeeFilter("All employees"); setCallbackFilter("Any callback status"); setOpenFlagFilter("Any flag status"); setCallCountFilter("Any call count"); setTalkTimeFilter("Any talk time"); };
  const selectEmployee = (name: string) => { setSelectedEmployee(name); setCallTab("All calls"); };
  const filtersControl = <Button variant="secondary" iconOnly aria-label="Team call filters" title="Filters" leadingIcon={RiFilter3Line} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>{filterCount ? <span className="call-filter-count">{filterCount}</span> : null}</Button>;
  const headingActions = <div className="call-module-heading-actions">
    <Button variant="secondary" iconOnly leadingIcon={RiBarChart2Line} aria-label={overviewOpen ? "Hide overview KPIs" : "Show overview KPIs"} title={overviewOpen ? "Hide overview KPIs" : "Show overview KPIs"} aria-pressed={overviewOpen} onClick={() => setOverviewOpen(open => !open)} />{filtersControl}
  </div>;
  return <div className="call-team-page">
    {selectedEmployee ? <div className="fin-page-heading call-team-employee-heading"><div><div className="call-team-employee-title"><Button variant="secondary" iconOnly leadingIcon={RiArrowLeftLine} aria-label="Back to team calling" title="Back to team calling" onClick={() => setSelectedEmployee(null)} /><h2>{selectedEmployee} · Calls</h2></div><p>Review this employee’s calling activity and outcomes.</p></div><div className="fin-heading-actions">{headingActions}</div></div> : <PageHeading title="Team calling" description="Compare employee call activity, outcomes and follow-up work." actions={headingActions} />}
    {overviewOpen && !selectedEmployee ? <div className="call-activity-metrics" aria-label="Team call summary">
      <div><span><Icon name="phone" />Total calls</span><strong>{fmtNumber(overviewCalls.length)}</strong><small>{fmtNumber(overviewCalls.filter(call => call.direction === "Outgoing").length)} out · {fmtNumber(overviewCalls.filter(call => call.direction === "Incoming").length)} in</small></div>
      <div><span><Icon name="check" />Connected calls</span><strong>{fmtNumber(overviewConnectedCalls.length)}</strong><small>connection recorded</small></div>
      <div><span><Icon name="clock" />Connected talk time</span><strong>{talkTimeText(overviewConnectedCalls.reduce((sum, call) => sum + call.durationSeconds, 0))}</strong></div>
      <div><span><Icon name="phone" />Callbacks required</span><strong>{fmtNumber(overviewCalls.filter(callbackRequired).length)}</strong><small>from missed calls</small></div>
    </div> : null}
    {!selectedEmployee ? <section className="fin-panel call-team-performance">
      <div className="fin-panel-heading call-team-performance-heading"><div><h3>Employee performance</h3></div></div>
      <DataTable headers={["Employee", "Calls", "Connected", "Talk time", "Missed", "Callbacks due", "Open flags", "Latest call", "Actions"]} empty={!employees.length}>{employees.map(name => {
        const employeeCalls = filteredCalls.filter(call => call.employeeName === name);
        const connectedCount = employeeCalls.filter(connected).length;
        const missedCount = employeeCalls.filter(call => call.status === "Missed").length;
        const openFlags = flags.filter(flag => flag.employeeName === name && flag.status !== "Resolved" && flag.status !== "Dismissed").length;
        const latest = [...employeeCalls].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
        return <tr key={name} className={`call-team-employee-row ${selectedEmployee === name ? "is-selected" : ""}`} tabIndex={0} onClick={() => selectEmployee(name)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectEmployee(name); } }}><td><span className="call-team-employee"><span className="call-team-avatar" aria-hidden="true">{customerInitials(name)}</span><span><strong>{name}</strong><small>{employeeCalls[0]?.team ?? "—"}</small></span></span></td><td><strong>{employeeCalls.length}</strong><small className="call-subcell">{employeeCalls.filter(call => call.direction === "Outgoing").length} out · {employeeCalls.filter(call => call.direction === "Incoming").length} in</small></td><td>{connectedCount}</td><td>{durationText(employeeCalls.filter(connected).reduce((sum, call) => sum + call.durationSeconds, 0))}</td><td>{missedCount}</td><td>{employeeCalls.filter(callbackRequired).length}</td><td>{openFlags}</td><td>{latest ? <span className="call-team-latest"><strong>{new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(latest.startedAt))}</strong><small>{latest.contactName ?? "Unknown number"}</small></span> : "—"}</td><td><Button size="small" variant="secondary" leadingIcon={RiListOrdered} onClick={event => { event.stopPropagation(); selectEmployee(name); }}>View calls</Button></td></tr>;
      })}</DataTable>
    </section> : <>
    <section className="fin-panel call-team-calls-panel">
      <div className="call-team-calls-sticky-header">
        <div className="call-team-tab-row"><div className="call-activity-tabs" role="tablist" aria-label="Filter employee calls by type">{tabs.map(tab => <button key={tab} type="button" role="tab" aria-selected={callTab === tab} className={callTab === tab ? "is-active" : ""} onClick={() => setCallTab(tab)}><span>{tab}</span><small>{fmtNumber(rows.filter(call => tab === "Outgoing" ? call.direction === "Outgoing" : tab === "Incoming" ? call.direction === "Incoming" : tab === "Connected" ? connected(call) : tab === "Missed" ? call.status === "Missed" : tab === "Callbacks" ? callbackRequired(call) : true).length)}</small></button>)}</div></div>
      </div>
      {overviewOpen ? <div className="call-activity-metrics" aria-label="Team call summary">
        <div><span><Icon name="phone" />Total calls</span><strong>{fmtNumber(overviewCalls.length)}</strong><small>{fmtNumber(overviewCalls.filter(call => call.direction === "Outgoing").length)} out · {fmtNumber(overviewCalls.filter(call => call.direction === "Incoming").length)} in</small></div>
        <div><span><Icon name="check" />Connected calls</span><strong>{fmtNumber(overviewConnectedCalls.length)}</strong><small>connection recorded</small></div>
        <div><span><Icon name="clock" />Connected talk time</span><strong>{talkTimeText(overviewConnectedCalls.reduce((sum, call) => sum + call.durationSeconds, 0))}</strong></div>
        <div><span><Icon name="phone" />Callbacks required</span><strong>{fmtNumber(overviewCalls.filter(callbackRequired).length)}</strong><small>from missed calls</small></div>
      </div> : null}
      <div className="call-team-table-scroll-region"><div className="call-team-table-scroll" onScroll={callsFade.onScroll}><DataTable headers={["Customer / phone number", "Direction", "Employee", "Started", "Talk time", "Call status", "Recording"]} empty={!callRows.length}>{callRows.map(call => <tr key={call.id} className="call-activity-row" tabIndex={0} onClick={() => onOpen(call)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(call); } }}><td><span className="call-customer-cell"><span className="call-customer-avatar" aria-hidden="true">{customerInitials(call.contactName)}</span><span className="call-customer-text"><strong>{call.contactName ?? "Unknown number"}</strong><small dir="ltr">{call.phone}</small></span></span></td><td>{call.direction === "Outgoing" ? <span className="call-direction"><span className="call-direction-icon" aria-hidden="true"><RiPhoneLine /><RiArrowRightUpLine /></span>Outgoing</span> : <span className="call-direction"><span className="call-direction-icon" aria-hidden="true"><RiPhoneLine /><RiArrowLeftDownLine /></span>Incoming</span>}</td><td>{call.employeeName}</td><td>{displayDate(call.startedAt)}</td><td>{connected(call) ? durationText(call.durationSeconds) : "—"}</td><td><StatusLabel>{call.status}</StatusLabel></td><td><span className="call-recording-cell"><Icon name="phone" />{recordingStatusLabel(call.recording)}</span></td></tr>)}</DataTable></div><ScrollFade progress={callsFade.progress} className="call-team-table-scroll-fade" surfaceClassName="from-background-primary-default" /></div>
    </section>
    </>}
    <CallFilterDrawer isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={resetFilters} description="Filter the employee performance columns and call details." resultCount={employees.length}><div className="call-filter-panel-fields">
      <Input className="call-filter-wide" aria-label="Search team calling" label="Search" placeholder="Employee, customer, number or call ID" leadingIcon={RiSearchLine} value={search} onChange={setSearch} fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" />
      <DateRangeFilter className="call-filter-wide" startDate={dateFrom} endDate={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} />
      <Select label="Employee" selectedKey={employeeFilter} onSelectionChange={key => setEmployeeFilter(String(key))}><SelectItem id="All employees">All employees</SelectItem>{[...new Set(calls.map(call => call.employeeName))].sort().map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
      <Select label="Direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key))}>{["All directions", "Incoming", "Outgoing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
      <Select label="Call status" selectedKey={status} onSelectionChange={key => setStatus(String(key))}>{["All statuses", "Connected", "Completed", "Missed", "Rejected", "Busy", "Failed", "Voicemail suspected"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
      <Select label="Calls" selectedKey={callCountFilter} onSelectionChange={key => setCallCountFilter(String(key))}>{["Any call count", "Has calls", "No calls"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
      <Select label="Talk time" selectedKey={talkTimeFilter} onSelectionChange={key => setTalkTimeFilter(String(key))}>{["Any talk time", "Has talk time", "No talk time"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
      <Select label="Callbacks due" selectedKey={callbackFilter} onSelectionChange={key => setCallbackFilter(String(key))}>{["Any callback status", "Callbacks due", "No callbacks due"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
      <Select label="Open flags" selectedKey={openFlagFilter} onSelectionChange={key => setOpenFlagFilter(String(key))}>{["Any flag status", "Has open flags", "No open flags"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
    </div></CallFilterDrawer>
  </div>;
}

function ReportsPage({ calls, flags, canExport }: { calls: CallRecord[]; flags: CallingFlag[]; canExport: boolean }) {
  const [reportTab, setReportTab] = useState("My calling report");
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv" | "pdf">("xlsx");
  const [exportedColumnIds, setExportedColumnIds] = useState<string[]>([]);
  const [employee, setEmployee] = useState("All employees");
  const [team, setTeam] = useState("All teams");
  const [status, setStatus] = useState("All statuses");
  const [direction, setDirection] = useState("All directions");
  const [numberMatch, setNumberMatch] = useState("All numbers");
  const [recording, setRecording] = useState("All recordings");
  const [query, setQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const employees = ["All employees", ...new Set(calls.map(call => call.employeeName))];
  const teams = ["All teams", ...new Set(calls.map(call => call.team))];
  const reportCalls = calls.filter(call =>
    (!query.trim() || [call.id, call.phone, call.contactName, call.employeeName, call.opportunityId].some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))) &&
    (employee === "All employees" || call.employeeName === employee) &&
    (team === "All teams" || call.team === team) &&
    (status === "All statuses" || call.status === status) &&
    (direction === "All directions" || call.direction === direction) &&
    (numberMatch === "All numbers" || (numberMatch === "Registered" ? Boolean(call.contactId) : !call.contactId)) &&
    (recording === "All recordings" || (recording === "Not recorded" ? call.recording === "Unavailable" || call.recording === "Not captured" : call.recording === recording)) &&
    (!fromDate || call.startedAt.slice(0, 10) >= fromDate) &&
    (!toDate || call.startedAt.slice(0, 10) <= toDate)
  );
  const reportEmployees = [...new Set(reportCalls.map(call => call.employeeName))];
  const reportFlags = flags.filter(flag => reportEmployees.includes(flag.employeeName) && (!fromDate || flag.latestAt.slice(0, 10) >= fromDate) && (!toDate || flag.latestAt.slice(0, 10) <= toDate));
  const incomingSeconds = reportCalls.filter(call => call.direction === "Incoming" && connected(call)).reduce((sum, call) => sum + call.durationSeconds, 0);
  const outgoingSeconds = reportCalls.filter(call => call.direction === "Outgoing" && connected(call)).reduce((sum, call) => sum + call.durationSeconds, 0);
  const activeFilterCount = [Boolean(query.trim()), employee !== "All employees", team !== "All teams", status !== "All statuses", direction !== "All directions", numberMatch !== "All numbers", recording !== "All recordings", Boolean(fromDate || toDate)].filter(Boolean).length;
  const clearFilters = () => {
    setEmployee("All employees"); setTeam("All teams"); setStatus("All statuses"); setDirection("All directions");
    setNumberMatch("All numbers"); setRecording("All recordings"); setFromDate(""); setToDate(""); setQuery("");
  };
  const reportFields = <div className="call-filter-panel-fields">
    <Input label="Search calls" placeholder="Call ID, number, contact…" value={query} onChange={setQuery} />
    <DateRangeFilter className="call-filter-wide" startDate={fromDate} endDate={toDate} onChange={(from, to) => { setFromDate(from); setToDate(to); }} />
    <Select label="Direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key))}>{["All directions", "Incoming", "Outgoing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
    <Select label="Status" selectedKey={status} onSelectionChange={key => setStatus(String(key))}>{["All statuses", "Connected", "Completed", "Missed", "Rejected", "Busy", "Failed", "Voicemail suspected", "Initiated", "Ringing"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
    <Select label="Employee" selectedKey={employee} onSelectionChange={key => setEmployee(String(key))}>{employees.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
    <Select label="Team" selectedKey={team} onSelectionChange={key => setTeam(String(key))}>{teams.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
    <Select label="Number match" selectedKey={numberMatch} onSelectionChange={key => setNumberMatch(String(key))}>{["All numbers", "Registered", "Unknown"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
    <Select label="Recording status" selectedKey={recording} onSelectionChange={key => setRecording(String(key))}>{["All recordings", "Metadata only", "Upload failed", "Not recorded"].map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>
  </div>;
  const dailyRows = [...new Set(reportCalls.map(call => call.startedAt.slice(0, 10)))].sort((a, b) => b.localeCompare(a)).map(date => {
    const rows = reportCalls.filter(call => call.startedAt.slice(0, 10) === date);
    return { date, rows, incoming: rows.filter(call => call.direction === "Incoming").length, outgoing: rows.filter(call => call.direction === "Outgoing").length, connected: rows.filter(connected).length, missed: rows.filter(call => call.status === "Missed").length, talk: rows.filter(connected).reduce((sum, call) => sum + call.durationSeconds, 0) };
  });
  const distribution = [
    { label: "Outgoing calls", value: reportCalls.filter(call => call.direction === "Outgoing").length },
    { label: "Incoming calls", value: reportCalls.filter(call => call.direction === "Incoming").length },
    { label: "Connected calls", value: reportCalls.filter(connected).length },
    { label: "Missed calls", value: reportCalls.filter(call => call.status === "Missed").length },
    { label: "Unknown numbers", value: reportCalls.filter(call => !call.contactId).length },
    { label: "Calls with flags", value: reportFlags.reduce((sum, flag) => sum + flag.count, 0) },
  ];
  const maxDistribution = Math.max(1, ...distribution.map(item => item.value));
  const exportRows: Record<string, string | number>[] = reportTab === "My calling report"
    ? reportEmployees.map(name => {
      const rows = reportCalls.filter(call => call.employeeName === name);
      return { Employee: name, Team: rows[0]?.team ?? "—", Incoming: rows.filter(call => call.direction === "Incoming").length, Outgoing: rows.filter(call => call.direction === "Outgoing").length, Connected: rows.filter(connected).length, Missed: rows.filter(call => call.status === "Missed").length, "Talk time": durationText(rows.filter(connected).reduce((sum, call) => sum + call.durationSeconds, 0)), Unregistered: rows.filter(call => !call.contactId).length, Flags: flags.filter(flag => flag.employeeName === name && reportFlags.includes(flag)).length };
    })
    : reportTab === "Call distribution"
      ? distribution.map(item => ({ Metric: item.label, Count: item.value, Share: reportCalls.length ? `${Math.round(item.value / reportCalls.length * 100)}%` : "0%" }))
      : dailyRows.map(day => ({ Date: displayDate(`${day.date}T12:00:00`), Calls: day.rows.length, Incoming: day.incoming, Outgoing: day.outgoing, Connected: day.connected, Missed: day.missed, "Talk time": durationText(day.talk) }));
  const exportColumns = Object.keys(exportRows[0] ?? {});
  const selectedExportColumns = exportColumns.filter(column => exportedColumnIds.includes(column));
  const allExportColumnsSelected = Boolean(exportColumns.length && selectedExportColumns.length === exportColumns.length);
  function openExport() {
    if (!canExport) return;
    setExportFormat("xlsx");
    setExportedColumnIds(exportColumns);
    setExportOpen(true);
  }
  function downloadReportExport() {
    if (!canExport || !selectedExportColumns.length) return;
    const headers = selectedExportColumns;
    const rows = exportRows.map(row => selectedExportColumns.map(column => row[column] ?? ""));
    const base = `calling-${reportTab.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    if (exportFormat === "xlsx") downloadXlsx(`${base}.xlsx`, "Calling report", [headers, ...rows]);
    else if (exportFormat === "csv") {
      const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
      const csv = [headers, ...rows].map(row => row.map(cell).join(",")).join("\r\n");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `${base}.csv`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      downloadReportPdf(`${base}.pdf`, ["Calling report", reportTab, `Date range: ${fromDate || toDate ? `${fromDate || "Any date"} – ${toDate || "Any date"}` : "All dates"}`, "", headers.join(" | "), ...rows.map(row => row.join(" | "))]);
    }
    setExportOpen(false);
  }
  return <div className="call-reports-page">
    <PageHeading title="Call reports" description="Call volume, outcomes and connected time by employee and team." actions={<>
      <Button variant="secondary" iconOnly leadingIcon={RiBarChart2Line} aria-label={overviewOpen ? "Hide overview KPIs" : "Show overview KPIs"} title={overviewOpen ? "Hide overview KPIs" : "Show overview KPIs"} aria-expanded={overviewOpen} aria-controls="call-report-overview" onClick={() => setOverviewOpen(open => !open)} />
      <Button variant="secondary" iconOnly leadingIcon={RiFilter3Line} aria-label="Report filters" title="Filters" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>{activeFilterCount ? <span className="call-filter-count">{activeFilterCount}</span> : null}</Button>
      <Button variant="secondary" leadingIcon={RiDownloadLine} disabled={!canExport} onClick={openExport}>Export</Button>
    </>} />
    <CallFilterDrawer isOpen={filtersOpen} onClose={() => setFiltersOpen(false)} onClear={clearFilters} description="Choose the calls, teams and dates included in this report." resultCount={reportCalls.length}>{reportFields}</CallFilterDrawer>
    <Modal isOpen={exportOpen} onOpenChange={setExportOpen} size="lg" className="call-export-modal">
      <ModalHeader className="call-export-header" title="Export report" description={`Calling reports · ${reportTab} · ${fromDate || toDate ? `${fromDate || "Any date"} – ${toDate || "Any date"}` : "All dates"}`} />
      <ModalBody className="call-export-body">
        <section className="call-export-formats"><h3>File format</h3><div role="radiogroup" aria-label="File format">{(["xlsx", "csv", "pdf"] as const).map(format => <button key={format} type="button" role="radio" aria-checked={exportFormat === format} className={exportFormat === format ? "is-selected" : ""} onClick={() => setExportFormat(format)}><RiDownloadLine aria-hidden="true" /><span><strong>{format === "xlsx" ? "Excel" : format.toUpperCase()}</strong><small>.{format}</small></span></button>)}</div></section>
        <section className="call-export-summary"><strong>{exportRows.length} matching records</strong><p>All matching report rows will be included, with only the columns you select.</p><DateRangeFilter startDate={fromDate} endDate={toDate} onChange={(from, to) => { setFromDate(from); setToDate(to); }} /></section>
        <section className="call-export-columns"><header><div><h3>Select columns</h3><p>{selectedExportColumns.length} of {exportColumns.length} selected</p></div><Checkbox isSelected={allExportColumnsSelected} onChange={checked => setExportedColumnIds(checked ? exportColumns : [])}>Select all</Checkbox></header><div>{exportColumns.map(column => <Checkbox key={column} isSelected={exportedColumnIds.includes(column)} onChange={checked => setExportedColumnIds(previous => checked ? Array.from(new Set([...previous, column])) : previous.filter(id => id !== column))}>{column}</Checkbox>)}</div></section>
      </ModalBody>
      <ModalFooter className="call-export-footer"><span>{exportRows.length} records · {selectedExportColumns.length} columns</span><div><Button variant="secondary" onClick={() => setExportOpen(false)}>Cancel</Button><Button leadingIcon={RiDownloadLine} onClick={downloadReportExport} disabled={!selectedExportColumns.length}>{`Download ${exportFormat.toUpperCase()}`}</Button></div></ModalFooter>
    </Modal>
    {overviewOpen ? <div className="call-report-metrics" id="call-report-overview"><MetricCards items={[
      { label: "Total calls", value: String(reportCalls.length) },
      { label: "Connected calls", value: String(reportCalls.filter(connected).length) },
      { label: "Missed / rejected / failed", value: String(reportCalls.filter(call => ["Missed", "Rejected", "Failed"].includes(call.status)).length) },
      { label: "Total talk time", value: durationText(incomingSeconds + outgoingSeconds) },
    ]} /></div> : null}
    <div className="call-activity-tabs call-report-tabs" role="tablist" aria-label="Report views">{["My calling report", "Call distribution", "Daily trends"].map(tab => <button key={tab} type="button" role="tab" aria-selected={reportTab === tab} className={reportTab === tab ? "is-active" : ""} onClick={() => setReportTab(tab)}>{tab}</button>)}</div>
    {reportTab === "My calling report" ? <>
      <section className="fin-panel call-report-summary-panel"><div className="fin-panel-heading"><div><h3>Employee activity</h3><p>{reportEmployees.length} employees in the current filters</p></div><span className="call-report-chip">{reportCalls.length} calls</span></div><DataTable headers={["Employee", "Team", "Incoming", "Outgoing", "Connected", "Missed", "Talk time", "Unregistered", "Flags"]} empty={!reportEmployees.length}>{reportEmployees.map(name => { const rows = reportCalls.filter(call => call.employeeName === name); return <tr key={name}><td>{name}</td><td>{rows[0]?.team ?? "—"}</td><td>{rows.filter(call => call.direction === "Incoming").length}</td><td>{rows.filter(call => call.direction === "Outgoing").length}</td><td>{rows.filter(connected).length}</td><td>{rows.filter(call => call.status === "Missed").length}</td><td>{durationText(rows.filter(connected).reduce((sum, call) => sum + call.durationSeconds, 0))}</td><td>{rows.filter(call => !call.contactId).length}</td><td>{flags.filter(flag => flag.employeeName === name && reportFlags.includes(flag)).length}</td></tr>; })}</DataTable></section>
      <section className="fin-panel call-report-summary-panel"><div className="fin-panel-heading"><div><h3>Calling report</h3><p>Measures for the current selection</p></div></div><DataTable headers={["Measure", "Value", "Basis"]}>{[
        ["Outgoing calls", String(reportCalls.filter(call => call.direction === "Outgoing").length), "Captured outgoing activity"],
        ["Incoming calls", String(reportCalls.filter(call => call.direction === "Incoming").length), "Captured incoming activity"],
        ["Connected calls", String(reportCalls.filter(connected).length), "Connected or completed call records"],
        ["Missed calls", String(reportCalls.filter(call => call.status === "Missed").length), "Calls marked missed"],
        ["Connected talk time", durationText(incomingSeconds + outgoingSeconds), "Connected duration only"],
        ["Open flags", String(reportFlags.filter(flag => !["Resolved", "Dismissed"].includes(flag.status)).length), "Flags in the selected employee and date scope"],
      ].map(([measure, value, basis]) => <tr key={measure}><td>{measure}</td><td><strong>{value}</strong></td><td>{basis}</td></tr>)}</DataTable></section>
    </> : null}
    {reportTab === "Call distribution" ? <section className="fin-panel call-report-summary-panel"><div className="fin-panel-heading"><div><h3>Call distribution</h3><p>Compare call volume across the current selection.</p></div></div><div className="call-report-distribution">{distribution.map(item => <div className="call-report-distribution-row" key={item.label}><div><span>{item.label}</span><strong>{item.value}</strong></div><div className="call-report-bar" aria-label={`${item.label}: ${item.value}`}><span style={{ width: `${Math.round(item.value / maxDistribution * 100)}%` }} /></div></div>)}</div></section> : null}
    {reportTab === "Daily trends" ? <section className="fin-panel call-report-summary-panel"><div className="fin-panel-heading"><div><h3>Daily trends</h3><p>Call activity by sample date.</p></div></div><DataTable headers={["Date", "Calls", "Incoming", "Outgoing", "Connected", "Missed", "Talk time"]} empty={!dailyRows.length}>{dailyRows.map(day => <tr key={day.date}><td>{displayDate(`${day.date}T12:00:00`)}</td><td>{day.rows.length}</td><td>{day.incoming}</td><td>{day.outgoing}</td><td>{day.connected}</td><td>{day.missed}</td><td>{durationText(day.talk)}</td></tr>)}</DataTable></section> : null}
    <p className="call-table-note call-report-note">Reports use the same captured call history and active filters.</p>
  </div>;
}

function SettingsPage({ state, onChange }: { state: CallingState; onChange: (patch: Partial<CallingSettings>) => void }) {
  const config = state.settings;
  const [activeTab, setActiveTab] = useState("Android integration");
  const tabs = ["Android integration", "Monitoring rules", "Notifications", "Business rules"];
  return <div className="call-settings-page">
    <PageHeading title="Calling configuration" description="Manage calling access, review rules, notifications and data handling." />
    <div className="call-settings-tabs" role="tablist" aria-label="Calling configuration sections">{tabs.map(tab => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "is-active" : ""} onClick={() => setActiveTab(tab)}>{tab}</button>)}</div>
    <div className={`call-settings-grid ${activeTab === "Monitoring rules" ? "call-settings-monitoring-grid" : activeTab === "Business rules" ? "call-settings-business-grid" : ""}`} role="tabpanel" aria-label={activeTab}>
      {activeTab === "Android integration" ? <>
        <section className="fin-panel">
          <div className="fin-panel-heading"><div><h3>Android calling</h3></div><StatusLabel>Not connected</StatusLabel></div>
          <div className="call-toggle-list">
            <ToggleRow label="Outgoing calling" checked={config.outgoingCallingEnabled} onChange={checked => onChange({ outgoingCallingEnabled: checked })} />
            <ToggleRow label="Call activity access" checked={config.callActivityAccessEnabled} onChange={checked => onChange({ callActivityAccessEnabled: checked })} />
            <ToggleRow label="Incoming call tracking" checked={config.incomingCallTrackingEnabled} onChange={checked => onChange({ incomingCallTrackingEnabled: checked })} />
          </div>
        </section>
        <section className="fin-panel">
          <div className="fin-panel-heading"><div><h3>Recording &amp; detection</h3></div><span className="call-settings-capability">Sample capability profile</span></div>
          <div className="call-toggle-list">
            <ToggleRow label="Supported recording mechanism" checked={config.recordingMechanismEnabled} onChange={checked => onChange({ recordingMechanismEnabled: checked })} />
            <ToggleRow label="Recording consent requirements met" checked={config.recordingConsentConfirmed} onChange={checked => onChange({ recordingConsentConfirmed: checked })} />
            <ToggleRow label="Answering detection supported" checked={config.answeringDetectionSupported} onChange={checked => onChange({ answeringDetectionSupported: checked })} />
          </div>
        </section>
      </> : null}
      {activeTab === "Monitoring rules" ? <>
        <section className="fin-panel">
          <div className="fin-panel-heading"><div><h3>Review thresholds</h3></div></div>
          <div className="call-settings-form call-threshold-form">
            <SettingsNumberInput label="Unknown calls before review" value={config.unknownRepeatThreshold} min={1} max={100} onChange={value => onChange({ unknownRepeatThreshold: value })} />
            <SettingsNumberInput label="Long unknown call (minutes)" value={config.unknownLongCallMinutes} min={1} max={240} onChange={value => onChange({ unknownLongCallMinutes: value })} />
            <SettingsNumberInput label="Outgoing calls per day" value={config.highFrequencyThreshold} min={1} max={500} onChange={value => onChange({ highFrequencyThreshold: value })} />
          </div>
        </section>
        <section className="fin-panel"><div className="fin-panel-heading"><div><h3>Monitoring</h3></div></div><div className="call-toggle-list"><ToggleRow label="Monitor repeated unknown numbers" checked={config.unknownMonitoring} onChange={checked => onChange({ unknownMonitoring: checked })} /></div></section>
      </> : null}
      {activeTab === "Notifications" ? <section className="fin-panel call-settings-wide"><div className="fin-panel-heading"><div><h3>Notification rules</h3></div></div><div className="call-toggle-list">
        <ToggleRow label="Missed call alerts to the responsible manager" checked={config.managerMissedCallAlerts} onChange={checked => onChange({ managerMissedCallAlerts: checked })} />
        <ToggleRow label="New flag review alerts" checked={config.notifyFlagReview} onChange={checked => onChange({ notifyFlagReview: checked })} />
        <ToggleRow label="Recording upload failure alerts" checked={config.notifyUploadFailures} onChange={checked => onChange({ notifyUploadFailures: checked })} />
        <ToggleRow label="Daily calling summary" checked={config.notifyDailySummary} onChange={checked => onChange({ notifyDailySummary: checked })} />
      </div></section> : null}
      {activeTab === "Business rules" ? <section className="fin-panel call-settings-business-panel">
        <div className="fin-panel-heading call-settings-business-heading"><div><h3>Call handling &amp; Data retention</h3></div></div>
        <div className="call-settings-business-layout">
          <div className="call-settings-business-handling"><div className="call-toggle-list"><ToggleRow label="Review unknown numbers before associating a contact" checked={config.reviewRequiredForUnknown} onChange={checked => onChange({ reviewRequiredForUnknown: checked })} /></div><div className="call-settings-form"><SettingsNumberInput label="Callback target (hours)" value={config.callbackSlaHours} min={1} max={168} onChange={value => onChange({ callbackSlaHours: value })} /><SettingsNumberInput label="Escalate open flags after (hours)" value={config.escalateUnresolvedFlagsAfterHours} min={1} max={720} onChange={value => onChange({ escalateUnresolvedFlagsAfterHours: value })} /></div></div>
          <div className="call-settings-business-retention"><div className="call-settings-form"><SettingsNumberInput label="Call metadata retention (days)" value={config.recordingRetentionDays} min={1} max={3650} onChange={value => onChange({ recordingRetentionDays: value })} /></div></div>
        </div>
      </section> : null}
    </div>
    <section className="fin-panel call-audit-panel"><div className="fin-panel-heading"><div><h3>Recent changes</h3></div></div><DataTable headers={["Time", "Actor", "Action", "Record", "Details"]} empty={!state.audit.length}>{state.audit.slice(0, 12).map(item => <tr key={item.id}><td>{displayDate(item.at)}</td><td>{item.actor}</td><td>{item.action}</td><td>{item.recordId}</td><td>{item.detail}</td></tr>)}</DataTable></section>
  </div>;
}

function ToggleRow({ label, checked, disabled = false, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void }) { return <div className="call-toggle-row"><Checkbox isSelected={checked} isDisabled={disabled} onChange={onChange}>{label}</Checkbox></div>; }

function SettingsNumberInput({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const stepBy = (amount: number) => onChange(Math.max(min, Math.min(max, value + amount)));
  return <TextField type="number" value={String(value)} onChange={next => { const parsed = Number(next); if (Number.isFinite(parsed)) onChange(Math.max(min, Math.min(max, parsed))); }}>
    <Label>{label}</Label>
    <InputBase min={min} max={max} fieldClassName="call-settings-input" trailingAddon={<span className="call-settings-number-stepper"><Button variant="ghost" size="small" iconOnly leadingIcon={RiArrowUpSLine} aria-label={`Increase ${label}`} onClick={() => stepBy(1)} /><Button variant="ghost" size="small" iconOnly leadingIcon={RiArrowDownSLine} aria-label={`Decrease ${label}`} onClick={() => stepBy(-1)} /></span>} />
  </TextField>;
}

function CallFormModal({ isOpen, onOpenChange, onSave, profile }: { isOpen: boolean; onOpenChange: (open: boolean) => void; onSave: (data: { contactId: string; direction: CallDirection; status: CallStatus; durationMinutes: string; employeeId: string }) => void; profile: string }) {
  const own = salesUsers.find(user => user.name === profile) ?? salesUsers[0];
  const [contactId, setContactId] = useState(""); const [direction, setDirection] = useState<CallDirection>("Outgoing"); const [status, setStatus] = useState<CallStatus>("Connected"); const [duration, setDuration] = useState("3"); const [employeeId, setEmployeeId] = useState(own?.id ?? "");
  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onOpenChange(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isOpen, onOpenChange]);
  if (!isOpen) return null;
  return <div className="fin-invoice-sidepanel-shell call-detail-panel-shell"><section className="fin-invoice-sidepanel call-form-panel" role="dialog" aria-modal="false" aria-label="Add preview call"><form onSubmit={event => { event.preventDefault(); onSave({ contactId, direction, status, durationMinutes: duration, employeeId }); }}><header className="call-detail-panel-header"><div className="call-form-panel-title"><RiPhoneLine aria-hidden="true" /><span>Add preview call</span><p>Sample metadata only · no phone call or Android log access.</p></div><Button variant="secondary" size="small" type="button" onClick={() => onOpenChange(false)}>Close</Button></header><div className="call-detail-panel-body"><div className="call-form-grid call-form-grid-single"><Select label="CRM contact or opportunity" selectedKey={contactId || "unknown"} onSelectionChange={key => setContactId(String(key) === "unknown" ? "" : String(key))}><SelectItem id="unknown">Unknown number</SelectItem>{initialEnquiries.map(item => <SelectItem key={item.id} id={item.id}>{item.name} · {item.id}</SelectItem>)}</Select><Select label="Direction" selectedKey={direction} onSelectionChange={key => setDirection(String(key) as CallDirection)}><SelectItem id="Incoming">Incoming</SelectItem><SelectItem id="Outgoing">Outgoing</SelectItem></Select><Select label="Call status" selectedKey={status} onSelectionChange={key => setStatus(String(key) as CallStatus)}>{(["Connected", "Completed", "Missed", "Rejected", "Busy", "Failed", "Voicemail suspected"] as CallStatus[]).map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Select label="Employee" selectedKey={employeeId} onSelectionChange={key => setEmployeeId(String(key))}>{salesUsers.map(item => <SelectItem key={item.id} id={item.id}>{item.name}</SelectItem>)}</Select><Input label="Connected duration (minutes)" type="number" value={duration} onChange={setDuration} className="call-panel-field" fieldClassName="bg-background-primary-default text-text-primary ring-1 ring-border-button-default" isDisabled={status !== "Connected" && status !== "Completed"} hint="Ringing, missed, rejected, failed and suspected voicemail time is not counted." /></div><div className="call-inline-note">Duration is editable only before this preview record is saved.</div></div><footer className="call-detail-panel-footer"><Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit">Save preview record</Button></footer></form></section></div>;
}

function CallFilterDrawer({ isOpen, onClose, onClear, description, resultCount, children }: { isOpen: boolean; onClose: () => void; onClear: () => void; description: string; resultCount: number; children: ReactNode }) {
  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isOpen, onClose]);
  if (!isOpen) return null;
  return <div className="fin-invoice-sidepanel-shell call-drawer-shell">
    <button className="call-drawer-backdrop" type="button" aria-label="Close filters" onClick={onClose} />
    <section className="fin-invoice-sidepanel call-filter-panel" role="dialog" aria-modal="true" aria-label="Calling filters">
      <header className="call-detail-panel-header"><div><span>CALLING MANAGEMENT</span><strong>Filters</strong></div><CloseButton aria-label="Close filters" onClick={onClose} /></header>
      <div className="call-detail-panel-body call-filter-panel-body">
        <p className="call-detail-panel-intro">{description}</p>
        {children}
        <div className="call-filter-result-count">{resultCount} matching records</div>
      </div>
      <footer className="call-detail-panel-footer"><Button variant="secondary" onClick={onClear}>Clear filters</Button><Button onClick={onClose}>Show results</Button></footer>
    </section>
  </div>;
}

function CallDetailPanel({ call: initialCall, calls, autoPlay = false, onClose }: { call: CallRecord; calls: CallRecord[]; autoPlay?: boolean; onClose: () => void }) {
  const [activeCallId, setActiveCallId] = useState(initialCall.id);
  const call = calls.find(item => item.id === activeCallId) ?? initialCall;
  const [tab, setTab] = useState("Call details");
  const [samplePlaying, setSamplePlaying] = useState(false);
  const [sampleAudioUrl, setSampleAudioUrl] = useState("");
  const [sampleAudioForCallId, setSampleAudioForCallId] = useState<string | null>(null);
  const sampleAudio = useRef<HTMLAudioElement>(null);
  const [playRecordingOnOpen, setPlayRecordingOnOpen] = useState(false);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  useEffect(() => { setActiveCallId(initialCall.id); setTab(autoPlay ? "Recording" : "Call details"); setPlayRecordingOnOpen(autoPlay); }, [autoPlay, initialCall.id]);
  useEffect(() => { sampleAudio.current?.pause(); setSamplePlaying(false); }, [call.id]);
  useEffect(() => {
    const url = URL.createObjectURL(createSampleAudioBlob(connected(call) ? call.durationSeconds : 7));
    setSampleAudioUrl(url);
    setSampleAudioForCallId(call.id);
    return () => URL.revokeObjectURL(url);
  }, [call.id, call.recording]);
  useEffect(() => {
    if (tab !== "Recording" || !playRecordingOnOpen || !sampleAudio.current || !sampleAudioUrl || sampleAudioForCallId !== call.id) return;
    sampleAudio.current.currentTime = 0;
    void sampleAudio.current.play();
    setPlayRecordingOnOpen(false);
  }, [call.id, playRecordingOnOpen, sampleAudioForCallId, sampleAudioUrl, tab]);
  const contactName = call.contactName ?? "Unknown number";
  const initials = contactName.split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase();
  const contact = initialEnquiries.find(item => item.id === call.contactId);
  const relatedCalls = calls.filter(item => call.contactId ? item.contactId === call.contactId : item.phone === call.phone).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const openRecording = (item: CallRecord) => {
    setActiveCallId(item.id);
    setPlayRecordingOnOpen(true);
    setTab("Recording");
  };
  const relatedCallGroups = relatedCalls.reduce<{ dateKey: string; dateLabel: string; calls: CallRecord[] }[]>((groups, item) => {
    const date = new Date(item.startedAt);
    const dateKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
    let group = groups.at(-1);
    if (!group || group.dateKey !== dateKey) {
      group = { dateKey, dateLabel: new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(date), calls: [] };
      groups.push(group);
    }
    group.calls.push(item);
    return groups;
  }, []);
  return <div className="fin-invoice-sidepanel-shell call-drawer-shell">
    <button className="call-drawer-backdrop" type="button" aria-label="Close call details" onClick={onClose} />
    <section className="fin-invoice-sidepanel call-detail-panel" role="dialog" aria-modal="true" aria-label={`Call details ${call.id}`}>
      <header className="call-detail-panel-header"><div><span>CALLING ACTIVITY</span><strong>{call.id}</strong></div><CloseButton aria-label="Close call details" onClick={onClose} /></header>
      <div className="call-detail-contact"><span className="call-detail-avatar" aria-hidden="true">{initials || "?"}</span><div><strong>{contactName}</strong><span dir="ltr">{call.phone}</span></div><StatusLabel>{call.status}</StatusLabel></div>
      <div className="call-detail-tabs" role="tablist" aria-label="Call detail sections">{["Call details", "CRM timeline", "Recording"].map(item => <button key={item} type="button" role="tab" aria-selected={tab === item} className={tab === item ? "is-active" : ""} onClick={() => setTab(item)}>{item}</button>)}</div>
      <div className="call-detail-panel-body">
        {tab === "Call details" ? <>
          <h3>Call information</h3>
          <div className="call-detail-info-grid">
            <div><span>Call ID</span><strong>{call.id}</strong></div><div><span>Direction</span><strong>{call.direction}</strong></div>
            <div><span>Employee</span><strong>{call.employeeName}<small>{call.employeeId}</small></strong></div><div><span>Call status</span><strong><StatusLabel>{call.status}</StatusLabel></strong></div>
            <div><span>Start time · IST</span><strong>{displayCallDate(call.startedAt)}</strong></div><div><span>Connection time · IST</span><strong>{call.connectedAt ? displayCallDate(call.connectedAt) : "Not recorded"}</strong></div>
            <div><span>End time · IST</span><strong>{call.endedAt ? displayCallDate(call.endedAt) : "Not recorded"}</strong></div><div><span>Connected talk time</span><strong>{connected(call) ? detailDuration(call.durationSeconds) : "—"}<small>{call.ringingSeconds ? `${call.ringingSeconds}s ringing excluded` : "Connected duration excludes ringing time."}</small></strong></div>
          </div>
          <div className="call-panel-info-note"><span>ⓘ</span><span>Answering type unverified. Connected duration is not proof of a human conversation.</span></div>
          <section className="call-detail-subsection"><h3>CRM association</h3><div className="call-detail-info-grid"><div><span>Customer</span><strong>{contact?.name ?? contactName}</strong></div><div><span>Lead reference</span><strong>{call.contactId ?? "Not linked"}</strong></div><div><span>Opportunity</span><strong>{call.opportunityId ?? "Not linked"}</strong></div><div><span>Business</span><strong>{contact?.brand ?? "Not available"}</strong></div></div>{call.opportunityId ? <div className="call-detail-links"><Link className="call-detail-opportunity-button" href={`/library/modules/leads?enquiry=${encodeURIComponent(call.opportunityId)}`}><RiListOrdered aria-hidden="true" />View opportunity timeline</Link></div> : null}</section>
        </> : null}
        {tab === "CRM timeline" ? <>
          <div className="call-timeline-association"><Icon name="phone" /><span>{call.opportunityId ?? call.contactId ?? "Customer history"} · All captured dates</span></div>
          <div className="call-detail-timeline">
            {relatedCallGroups.length ? relatedCallGroups.map(group => (
              <section className="call-detail-timeline-day" key={group.dateKey}>
                <time>{group.dateLabel}</time>
                <div className="call-detail-timeline-day-items">
                  {group.calls.map(item => (
                    <article key={item.id}>
                      <span className={`call-detail-timeline-marker ${item.direction === "Incoming" ? "is-incoming" : ""}`}>
                        {item.direction === "Incoming" ? <RiArrowLeftDownLine aria-hidden="true" /> : <RiArrowUpLine aria-hidden="true" />}
                      </span>
                      <div className="call-timeline-card">
                        <div className="call-timeline-card-main">
                          <div>
                            <strong>{item.direction} call · {item.contactName ?? "Unknown number"}</strong>
                            <p>{new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(item.startedAt))} · {item.employeeName} · {item.id}</p>
                          </div>
                          <StatusLabel>{item.status}</StatusLabel>
                        </div>
                        <small>
                          <span><RiTimeLine aria-hidden="true" />{connected(item) ? detailDuration(item.durationSeconds) : "—"}</span>
                          <bdi>{item.phone}</bdi>
                        </small>
                        <div className="call-timeline-card-actions">
                          <span className="call-recording-cell"><RiVoiceprintLine aria-hidden="true" />Available</span>
                          <div>
                            <Button className="call-timeline-action-button" variant="ghost" iconOnly size="small" leadingIcon={RiPlayLine} aria-label={`Play recording for ${item.id}`} title="Play recording" onClick={() => openRecording(item)} />
                            <Button className="call-timeline-action-button" variant="ghost" iconOnly size="small" leadingIcon={RiDownloadLine} aria-label={`Download sample recording for ${item.id}`} onClick={() => downloadSampleAudio(item.id, connected(item) ? item.durationSeconds : 7)} />
                            <Button className="call-timeline-action-button" variant="ghost" iconOnly size="small" leadingIcon={RiInformationLine} aria-label={`View call details for ${item.id}`} title="Call details" onClick={() => { setActiveCallId(item.id); setTab("Call details"); }} />
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )) : <p className="call-table-note">No related calls are available for this lead.</p>}
          </div>
        </> : null}
        {tab === "Recording" ? <>
          <section className="call-recording-player"><div className="call-recording-player-heading"><strong><RiVoiceprintLine aria-hidden="true" />Call recording</strong><Button className="call-recording-download-button" variant="ghost" iconOnly size="small" leadingIcon={RiDownloadLine} aria-label="Download sample recording" onClick={() => downloadSampleAudio(call.id, connected(call) ? call.durationSeconds : 7)} /></div><div className={`call-recording-waveform ${samplePlaying ? "is-playing" : ""}`} aria-hidden="true">{Array.from({ length: 46 }, (_, index) => <i key={index} style={{ height: `${7 + ((index * 13 + 5) % 18)}px`, animationDelay: `${(index % 8) * 65}ms` }} />)}</div><audio ref={sampleAudio} className="call-recording-audio" controls src={sampleAudioUrl || undefined} onPlay={() => setSamplePlaying(true)} onPause={() => setSamplePlaying(false)} onEnded={() => setSamplePlaying(false)} aria-label="Sample call recording" /><p>Sample audio signal for playback testing. It is not a customer recording. Playback length matches the call metadata when talk time is recorded.</p></section>
          <h3 className="call-recording-metadata-heading">Recording metadata</h3>
          <div className="call-detail-info-grid"><div><span>Call ID</span><strong>{call.id}</strong></div><div><span>Opportunity ID</span><strong>{call.opportunityId ?? "Not linked"}</strong></div><div><span>Employee ID</span><strong>{call.employeeId}</strong></div><div><span>Direction</span><strong>{call.direction}</strong></div><div><span>Duration</span><strong>{connected(call) ? detailDuration(call.durationSeconds) : "—"}</strong></div><div><span>Availability</span><strong><StatusLabel>{recordingStatusLabel(call.recording)}</StatusLabel></strong></div><div><span>Recording date & time · IST</span><strong>{displayCallDate(call.startedAt)}</strong></div><div><span>Recording file reference</span><strong>{call.recording === "Metadata only" ? `recordings/${call.id}.wav` : "—"}</strong></div><div><span>Call metadata synchronization</span><strong>{call.syncStatus === "Synced · preview" ? "Synced · sample cloud synchronization" : call.syncStatus}</strong></div></div>
          {call.recording === "Metadata only" ? <section className="call-detail-subsection"><h3>Recording access history</h3><div className="call-recording-access-row"><span>↓ &nbsp;Download · Ananya Shah</span><time>28 Nov 2026 · 10:45 am</time></div><div className="call-recording-access-row"><span>▷ &nbsp;Playback · {call.employeeName}</span><time>{displayCallDate(call.startedAt)}</time></div><div className="call-recording-access-row"><span>▷ &nbsp;Playback · {call.employeeName}</span><time>{displayCallDate(call.startedAt)}</time></div><p className="call-recording-access-note">Available only to authorized roles. Recording support, consent and the approved retention policy must be validated for the production calling integration.</p></section> : null}
        </> : null}
      </div>
    </section>
  </div>;
}

function AssociationModal({ phone, state, isOpen, onClose, onAssociate, onCreate }: { phone: string; state: CallingState; isOpen: boolean; onClose: () => void; onAssociate: (phone: string, id: string) => void; onCreate: (phone: string, name: string, email: string) => void }) {
  const [contactId, setContactId] = useState(""); const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [mode, setMode] = useState("existing");
  return <Modal isOpen={isOpen} onOpenChange={open => { if (!open) onClose(); }} size="md"><div><ModalHeader title="Associate unknown number" description="Keep the original call and number history; add a contact association for future review." icon={RiPhoneLine} /><ModalBody className="call-modal-body"><p className="call-associated-number" dir="ltr">{phone}</p><Select label="Association method" selectedKey={mode} onSelectionChange={key => setMode(String(key))}><SelectItem id="existing">Link existing CRM contact</SelectItem><SelectItem id="create">Create contact</SelectItem></Select>{mode === "existing" ? <Select label="Contact" selectedKey={contactId} onSelectionChange={key => setContactId(String(key))}><SelectItem id="">Choose a contact</SelectItem>{initialEnquiries.map(item => <SelectItem key={item.id} id={item.id}>{item.name} · {item.id}</SelectItem>)}{state.localContacts.map(item => <SelectItem key={item.id} id={item.id}>{item.name} · Calling contact</SelectItem>)}</Select> : <div className="call-form-grid call-form-grid-single"><Input label="Contact name" value={name} onChange={setName} isRequired /><Input label="Email" type="email" value={email} onChange={setEmail} /></div>}<div className="call-inline-note">A newly created contact stays in Calling Management and is not added to the CRM directory.</div></ModalBody><ModalFooter><Button variant="secondary" onClick={onClose}>Cancel</Button>{mode === "existing" ? <Button disabled={!contactId} onClick={() => onAssociate(phone, contactId)}>Link contact</Button> : <Button disabled={!name.trim()} onClick={() => onCreate(phone, name, email)}>Create contact</Button>}</ModalFooter></div></Modal>;
}

function FlagEvidencePanel({ flag, calls, onClose, onSave, canReview, onOpenCall }: { flag: CallingFlag; calls: CallRecord[]; onClose: () => void; onSave: (status: CallingFlagStatus, remarks: string) => void; canReview: boolean; onOpenCall: (call: CallRecord) => void }) {
  const [status, setStatus] = useState<CallingFlagStatus>(flag.status); const [remarks, setRemarks] = useState(flag.remarks ?? "");
  const relatedCalls = [...calls].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return <div className="fin-invoice-sidepanel-shell call-drawer-shell">
    <button className="call-drawer-backdrop" type="button" aria-label="Close flag evidence" onClick={onClose} />
    <section className="fin-invoice-sidepanel call-detail-panel call-flag-evidence-panel" role="dialog" aria-modal="true" aria-label={`Flag evidence ${flag.id}`}>
      <header className="call-detail-panel-header"><div><span>FLAG EVIDENCE</span><strong>{flag.id}</strong></div><CloseButton aria-label="Close flag evidence" onClick={onClose} /></header>
      <div className="call-detail-panel-body call-flag-evidence-body">
        <div className="call-detail-contact"><span className="call-detail-avatar" aria-hidden="true">{customerInitials(flag.contactName)}</span><div><strong>{flag.contactName ?? "Unregistered number"}</strong><span dir="ltr">{flag.phone}</span></div><StatusLabel>{flag.status}</StatusLabel></div>
        <section className="call-detail-subsection"><h3>Why this was flagged</h3><div className="call-flag-summary"><strong>{flag.reason}</strong><span>{flag.employeeName} · {flag.severity} severity</span><span>{flag.count} linked calls · {durationText(flag.connectedSeconds)} connected</span><span>First seen {displayDate(flag.firstAt)}</span><span>Latest activity {displayDate(flag.latestAt)}</span></div></section>
        <section className="call-detail-subsection"><h3>Related call evidence</h3>{relatedCalls.length ? <div className="call-flag-evidence-list">{relatedCalls.map(call => <article key={call.id}><div className="call-flag-evidence-card-heading"><div><strong>{call.direction} call · {call.contactName ?? "Unregistered number"}</strong><span>{displayCallDate(call.startedAt)} · {call.employeeName}</span></div><StatusLabel>{call.status}</StatusLabel></div><div className="call-flag-evidence-meta"><span>{call.id}</span><span>{connected(call) ? durationText(call.durationSeconds) : "No connected time"}</span></div><Button variant="ghost" size="small" onClick={() => onOpenCall(call)}>Open call details</Button></article>)}</div> : <p className="call-table-note">No linked calls are available in the current view. The flag summary and original reason are still available above.</p>}</section>
        <section className="call-detail-subsection"><h3>Review</h3><Select label="Review status" selectedKey={status} onSelectionChange={key => setStatus(String(key) as CallingFlagStatus)} isDisabled={!canReview}>{(["Detected", "Under Review", "Investigating", "Resolved", "Dismissed"] as CallingFlagStatus[]).map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><Textarea label="Investigation remarks" value={remarks} onChange={setRemarks} rows={3} placeholder="Record the evidence or review findings" isDisabled={!canReview} />{!canReview ? <p className="call-table-note">Review status changes are available to authorized reviewers.</p> : null}</section>
      </div>
      <footer className="call-detail-panel-footer"><Button variant="secondary" onClick={onClose}>Close</Button><Button disabled={!canReview} onClick={() => onSave(status, remarks)}>Save review</Button></footer>
    </section>
  </div>;
}

function createCallingNotice(title: string, body: string, recordId: string, view: string) {
  addPreviewNotification({ id: `NT-CALL-${crypto.randomUUID().slice(0, 7).toUpperCase()}`, title, body, category: "System", at: new Date().toISOString(), unread: true, recipient: "Calling Management preview", recordId, href: navHref(view), priority: "High", module: "Calling Management", sourceEventId: `EV-${recordId}-${title.toLowerCase().replaceAll(" ", "-")}` });
}
