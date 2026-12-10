"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { FileTrigger } from "react-aria-components";
import {
  RiAddLine, RiAlertLine, RiArrowRightSLine, RiBuilding4Line, RiCheckLine, RiDatabaseLine,
  RiDownload2Line, RiFileList3Line, RiFileShield2Line, RiGlobalLine, RiGroupLine, RiHistoryLine,
  RiLock2Line, RiMore2Line, RiOrganizationChart, RiRefreshLine, RiFilter3Line, RiShieldCheckLine,
  RiShieldUserLine, RiTimeLine, RiUpload2Line, RiUserLine,
} from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Chip, type ChipColor } from "@/components/base/badges/chip";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Dropdown, DropdownItem, DropdownPopover, DropdownTrigger } from "@/components/base/dropdown/dropdown";
import { Input } from "@/components/base/input/input";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { SearchField } from "@/components/base/search-field/search-field";
import { Select, SelectItem } from "@/components/base/select/select";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { TableSelectionCheckbox } from "@/components/base/table/table-selection-checkbox";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { ReviewShell } from "@/modules/screen-library/components/review-shell";
import { useSecurityData } from "../hooks/use-security-data";
import { canAccessMockSection, exportCsv, mergeDuplicateRecords, prepareCsvImport, evaluateMockPermission } from "../services/security-service";
import type { ImportPreview, SecurityDataset } from "../types";
import { cx } from "@/utils/cx";
import {
  securityGroups, securityProfiles, sectionDescriptions,
  type SecurityProfile, type SecurityRecord, type SecuritySection,
} from "../data";
import "./security.css";

const sectionIcons: Record<SecuritySection, typeof RiDatabaseLine> = {
  Overview: RiDatabaseLine,
  "Data Directory": RiDatabaseLine,
  "Duplicate Management": RiGroupLine,
  "Data Merge & Corrections": RiRefreshLine,
  "Import Management": RiUpload2Line,
  "Export Management": RiDownload2Line,
  "Role-Based Access": RiShieldCheckLine,
  "Record-Level Restrictions": RiShieldUserLine,
  "Authentication & Sessions": RiLock2Line,
  "File & Document Security": RiFileShield2Line,
  "Sensitive Data Protection": RiLock2Line,
  "Data Retention & Deletion": RiTimeLine,
  "Audit Logs": RiHistoryLine,
  "Security Monitoring": RiAlertLine,
  "Security Incidents": RiAlertLine,
  "Backup & Recovery": RiDatabaseLine,
  "Data Synchronization": RiRefreshLine,
  "Privacy & Compliance": RiFileList3Line,
};

type Workflow = { mode: string; row?: SecurityRecord; step?: number };
type Column = { id: string; name: string; isRowHeader?: boolean };

function downloadCsvFile(fileName: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

const statusOptions = ["All statuses", "Active", "Review", "Completed", "Failed", "Open", "Verified", "Protected", "Restricted"];
const actionPermissions = ["View", "Create", "Edit", "Delete", "Assign", "Approve", "Verify", "Export", "Configure", "Administer"];
const permissionsMatrix = [
  { role: "CEO / Super Admin", scope: "Organization-wide", allowed: "All actions · policy controlled" },
  { role: "Reporting Manager", scope: "Authorized team", allowed: "View · Assign · Approve · team reports" },
  { role: "BDA / Sales Employee", scope: "Assigned opportunities", allowed: "View · Create · Edit · authorized activity" },
  { role: "Marketing", scope: "Authorized marketing leads", allowed: "View · Create · Edit · campaign attribution" },
  { role: "Finance", scope: "Payments & invoices", allowed: "View · Edit · Approve · Verify" },
  { role: "MIS / Operations", scope: "Authorized reports", allowed: "View · approved report export" },
  { role: "Brand Administrator", scope: "Assigned brand only", allowed: "View · Edit · brand documents" },
  { role: "Brand Representative", scope: "Assigned brand · limited", allowed: "View · authorized enquiries" },
  { role: "HR", scope: "People & recruitment", allowed: "View · Create · Edit · authorized export" },
  { role: "IT Administrator", scope: "Technical operations", allowed: "View · Configure · technical Administer" },
];

function statusColor(value: string): ChipColor {
  const normalized = value.toLowerCase();
  if (/verified|completed|active|protected|healthy|contained|resolved|closed|ready for import/.test(normalized)) return "lime";
  if (/review|pending|failed|blocked|high|investigation|conflict|attention|due|detected/.test(normalized)) return /failed|blocked|high|detected/.test(normalized) ? "rose" : "yellow";
  if (/restricted|confidential/.test(normalized)) return "neutral";
  return "neutral";
}

function isStatusColumn(id: string) {
  return /status|result|severity|classification|confidence|health|verification|retry|access/i.test(id);
}

function RowActions({ section, row, profile, onAction }: { section: SecuritySection; row: SecurityRecord; profile: SecurityProfile; onAction: (action: string, row: SecurityRecord) => void }) {
  const options = section === "Duplicate Management" ? ["Compare records", "Review merge", "Approve duplicate", "Dismiss duplicate"]
    : section === "Data Merge & Corrections" ? ["View merge details", "Review correction"]
      : section === "Import Management" ? ["View validation", "Preview import", ...(row.Status === "Ready for Import" && evaluateMockPermission(profile, "approve") ? ["Confirm import"] : [])]
        : section === "Export Management" ? ["View export details", "Download preview"]
          : section === "Authentication & Sessions" ? ["View access details", ...(row.Status === "Active" && (profile === "CEO / Super Admin" || profile === "IT Administrator") ? ["Revoke session"] : [])]
            : section === "File & Document Security" ? ["View file details", "Preview protected file", "Request download"]
              : section === "Data Retention & Deletion" ? ["View policy", ...(row.Status === "Pending review" ? ["Approve retention request", "Reject retention request"] : ["Request archive review", "Request deletion review"])]
                : section === "Security Monitoring" ? ["View signal", "Create incident"]
                  : section === "Security Incidents" ? ["View incident", "Update investigation", "Change status"]
                    : section === "Backup & Recovery" ? ["View backup details", ...(row.Status === "Verified" ? ["Request recovery test"] : [])]
                      : section === "Data Synchronization" ? ["View sync details", ...(row.Retry === "Eligible" ? ["Retry synchronization"] : [])]
                        : section === "Privacy & Compliance" ? ["View request", "Update request", "Approve request", "Reject request"]
                      : ["View details", ...(section === "Role-Based Access" && (profile === "CEO / Super Admin" || profile === "IT Administrator") ? ["Preview effective access", "Edit permissions"] : [])];
  const recordActions = section === "Audit Logs" ? [] : [...(row.Status === "Archived" || row.Status === "Merged" ? ["Restore record"] : []), "Assign record", "Edit record", "Delete record"];
  const menuOptions = [...options, ...recordActions];
  return <Dropdown><DropdownTrigger aria-label={`Actions for ${row.id}`} className="sec-more-trigger"><RiMore2Line className="size-5" /></DropdownTrigger><DropdownPopover aria-label={`Actions for ${row.id}`} placement="bottom end">{menuOptions.map(option => <DropdownItem key={option} onSelect={() => onAction(option, row)}>{option}</DropdownItem>)}</DropdownPopover></Dropdown>;
}

export function SecurityWorkspace({ view = "Overview" }: { view?: string }) {
  const [section, setSection] = useState<SecuritySection>((["Overview", ...securityGroups.flatMap(group => group.sections)] as string[]).includes(view) ? view as SecuritySection : "Overview");
  const [profile, setProfile] = useState<SecurityProfile>("CEO / Super Admin");
  const { records, loading, error, create, update, remove, reset, log, provider } = useSecurityData(profile);
  const mockAllows = (action: Parameters<typeof evaluateMockPermission>[1]) => {
    const role = records["Role-Based Access"]?.find(item => item.Role === profile);
    if (!role?.Permissions) return evaluateMockPermission(profile, action);
    const configured = role.Permissions.split(/[·,]/).map(value => value.trim().toLowerCase());
    const aliases: Record<typeof action, string[]> = { view: ["view"], create: ["create"], edit: ["edit"], delete: ["delete"], assign: ["assign"], approve: ["approve", "verify"], revoke: ["revoke"], export: ["export"], configure: ["configure"], administer: ["administer"] };
    return aliases[action].some(permission => configured.includes(permission));
  };
  const [query, setQuery] = useState("");
  const [filterColumn, setFilterColumn] = useState("");
  const [statusFilter, setStatusFilter] = useState("__all");
  const [sortKey, setSortKey] = useState("");
  const [ascending, setAscending] = useState(true);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [notice, setNotice] = useState("");
  const [incidentStatus, setIncidentStatus] = useState("Under Investigation");
  const [requestText, setRequestText] = useState("");
  const [ownerReference, setOwnerReference] = useState("");
  const [recordDraft, setRecordDraft] = useState<SecurityRecord>({ id: "" });
  const [importCsv, setImportCsv] = useState("");
  const [importName, setImportName] = useState("");
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);

  const canBulkTransfer = mockAllows("export");
  const isAdmin = profile === "CEO / Super Admin" || profile === "IT Administrator";
  const visibleGroups = securityGroups.map(group => ({ ...group, sections: group.sections.filter(item => canAccessMockSection(profile, item)) })).filter(group => group.sections.length > 0);

  const allRows = section === "Overview" || loading ? [] : records[section as Exclude<SecuritySection, "Overview">] ?? [];
  const columnFields = allRows[0] ? Object.keys(allRows[0]).filter(key => key !== "id") : section === "Data Directory" ? ["Entity", "Name", "Email", "Phone", "Owner", "Status", "Classification", "Relationships"] : [];
  const defaultFilterField = allRows[0] ? Object.keys(allRows[0]).find(isStatusColumn) ?? ({ "Data Directory": "Classification", "Duplicate Management": "Confidence", "Role-Based Access": "Scope", "Record-Level Restrictions": "Role", "File & Document Security": "Category", "Sensitive Data Protection": "Category", "Audit Logs": "Module", "Security Monitoring": "Source", "Backup & Recovery": "Verification", "Data Synchronization": "Service", "Privacy & Compliance": "Request" } as Partial<Record<SecuritySection, string>>)[section] ?? "" : "";
  const filterField = filterColumn && columnFields.includes(filterColumn) ? filterColumn : defaultFilterField;
  const filterValues = [...new Set(allRows.map(row => filterField ? row[filterField] : "").filter(Boolean))];
  const filterAllLabel = filterField ? `All ${filterField.toLowerCase() === "status" ? "statuses" : filterField.toLowerCase() === "severity" ? "severities" : `${filterField.toLowerCase()}s`}` : "All values";
  const filteredRows = useMemo(() => allRows.filter(row => {
    const haystack = Object.values(row).join(" ").toLowerCase();
    const scopedAway = profile === "Brand Representative" && /Finance|payment|invoice|candidate|internal audit/i.test(haystack);
    const filterValue = filterField ? row[filterField] ?? "" : "";
    return !scopedAway && haystack.includes(query.trim().toLowerCase()) && (statusFilter === "__all" || filterValue.toLowerCase().includes(statusFilter.toLowerCase()));
  }).sort((a, b) => sortKey ? (a[sortKey] ?? "").localeCompare(b[sortKey] ?? "") * (ascending ? 1 : -1) : 0), [allRows, ascending, filterAllLabel, filterField, profile, query, sortKey, statusFilter]);
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const pageRows = filteredRows.slice((page - 1) * pageSize, page * pageSize);

  const columns: Column[] = columnFields.map((key, index) => ({ id: key, name: key, isRowHeader: index === 0 }));

  function setSectionAndReset(next: SecuritySection) {
    setSection(next);
    setQuery("");
    setStatusFilter("__all");
    setFilterColumn("");
    setSelected([]);
    setNotice("");
    setPage(1);
    setSortKey("");
  }

  function applyAction(action: string, row?: SecurityRecord) {
    const required: Record<string, "create" | "edit" | "delete" | "approve" | "revoke" | "export" | "configure" | "assign"> = {
      "Add review record": "create", "Create incident": "create", "Record incident": "create", "Upload import file": "create",
      "Edit record": "edit", Update: "edit", "Change status": "edit", "Update investigation": "edit", "Update request": "edit", "Configure field": "configure", "Edit permissions": "configure",
      "Delete record": "delete", "Revoke session": "revoke", "Revoke selected sessions": "revoke", "Create export": "export", "Export selected records": "export", "Download preview": "export", "Confirm import": "approve", "Review merge": "approve", "Confirm merge preview": "approve",
      "Approve duplicate": "approve", "Approve request": "approve", "Reject request": "approve", "Approve retention request": "approve", "Reject retention request": "approve", "Dismiss duplicate": "edit", "Assign record": "assign", "Restore record": "edit",
    };
    const permission = required[action];
    if (permission && !mockAllows(permission)) {
      setNotice(`${profile} does not have ${permission} permission in this demonstration.`);
      return;
    }
    setOwnerReference("");
    setRequestText("");
    setRecordDraft(row ? { ...row } : { id: "" });
    setImportCsv("");
    setImportName("");
    setImportPreview(null);
    setWorkflow({ mode: action, row });
  }

  function handleImportFile(file: File) {
    if (!/\.csv$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      setNotice("Choose a CSV file up to 5 MB.");
      return;
    }
    void file.text().then(value => {
      setImportCsv(value);
      setImportName(file.name);
      setImportPreview(null);
      setNotice(file.name + " selected. Validate it to review rows before import.");
    }).catch(() => setNotice("Could not read this CSV file."));
  }

  async function finishWorkflow() {
    const action = workflow?.mode ?? "Update";
    const row = workflow?.row;
    try {
      if (action === "Edit record" && row) await update(section as Exclude<SecuritySection, "Overview">, row.id, Object.fromEntries(Object.entries(recordDraft).filter(([key]) => key !== "id")), action);
      else if (action === "Delete record" && row) await remove(section as Exclude<SecuritySection, "Overview">, row.id);
      else if (["Add review record", "Start correction", "Request archive review", "Request deletion review", "Request recovery test", "Request download", "Create incident", "Record incident"].includes(action) && (!row || !["Request archive review", "Request deletion review", "Request recovery test", "Request download"].includes(action))) {
        const target = section === "Overview" ? "Security Incidents" : section as Exclude<SecuritySection, "Overview">;
        const values = Object.fromEntries(Object.entries(recordDraft).filter(([key, value]) => key !== "id" && value.trim()));
        if (ownerReference) values.Owner = ownerReference;
        if (requestText) values.Notes = requestText;
        if (action === "Request archive review") values.Status = "Archive requested";
        if (action === "Request deletion review") values.Status = "Deletion review requested";
        if (action === "Request archive review" || action === "Request deletion review") {
          values["Request type"] = action === "Request archive review" ? "Archive" : "Deletion";
          values.Category = values.Category || "General retention review";
          values["Requested by"] = profile;
          values["Updated at"] = new Date().toLocaleString();
          values.Status = "Pending review";
        }
        if (action === "Request recovery test") values.Status = "Recovery test requested";
        if (action === "Request download") values.Status = "Download requested";
        if (/incident/i.test(action)) values.Status = values.Status || "Under Investigation";
        await create(target, { ...values, id: "" }, action);
      } else if (action === "Retry synchronization" && row) await update("Data Synchronization", row.id, { Status: "Queued", Retry: "Queued", "Last sync": new Date().toLocaleString() }, action);
      else if (action === "Revoke session" && row) await update("Authentication & Sessions", row.id, { Status: "Revoked", Event: "Session revoked · mock workflow" }, action);
      else if (action === "Change status" && row) await update("Security Incidents", row.id, { Status: incidentStatus, "Updated at": new Date().toLocaleString(), Notes: requestText || row.Notes }, action);
      else if (action === "Edit permissions" && row) await update("Role-Based Access", row.id, { Permissions: recordDraft.Permissions || "View" }, action);
      else if (action === "Assign record" && row) {
        if (!ownerReference.trim()) throw new Error("Enter an owner or assignee before saving.");
        await update(section as Exclude<SecuritySection, "Overview">, row.id, { Owner: ownerReference.trim(), "Assigned to": ownerReference.trim(), Notes: requestText || row.Notes }, action);
      } else if (action === "Restore record" && row) await update(section as Exclude<SecuritySection, "Overview">, row.id, { Status: "Active", "Merged into": "" }, action);
      else if (action === "Approve request" && row) await update("Privacy & Compliance", row.id, { Status: "Approved", "Reviewed by": profile }, action);
      else if (action === "Reject request" && row) await update("Privacy & Compliance", row.id, { Status: "Rejected", "Reviewed by": profile, Notes: requestText || row.Notes }, action);
      else if (action === "Confirm import" && row) await update("Import Management", row.id, { Status: "Completed", "Imported at": new Date().toLocaleString() }, action);
      else if (action === "Upload import file") {
        if (!importPreview || !importName) throw new Error("Choose a CSV and validate it before importing.");
        let imported = 0;
        for (let i = 0; i < importPreview.validRows.length; i += 1) {
          const values = importPreview.validRows[i];
          const fileRowNumber = importPreview.validRowNumbers[i];
          if (importPreview.duplicateRows.includes(fileRowNumber)) {
            const contact = records["Data Directory"].find(item => [item.Email, item.Phone].some(value => value && [values.Email, values.Phone, values.Mobile].includes(value)));
            await create("Duplicate Management", { id: "", Contact: contact ? contact.id : "Existing or in-file contact", "Potential match": "Contact in import row " + fileRowNumber, "Matching fields": "Email or phone · review required", Confidence: "Possible · review", "Linked records": "No records changed", Source: importName + " · row " + fileRowNumber, Status: "Review" }, "Import duplicate candidate");
            continue;
          }
          await create("Data Directory", { id: "", Entity: "Contacts", ...values, Owner: profile, Status: "Active", Classification: "Confidential", Relationships: "No linked records" }, "Imported contact");
          imported += 1;
        }
        await create("Import Management", { id: "", File: importName, Module: "Contacts", Records: String(importPreview.validRows.length + importPreview.invalidRows.length), Errors: String(importPreview.invalidRows.length), Duplicates: String(importPreview.duplicateRows.length), "Uploaded by": profile, "Updated at": new Date().toLocaleString(), Status: importPreview.invalidRows.length ? "Partially imported" : "Completed", "Rows imported": String(imported) }, "Import completed");
      } else if (action === "Create export" || action === "Export selected records" || action === "Download preview") {
        if (!evaluateMockPermission(profile, "export")) throw new Error("This demo role does not have export permission.");
        const exportSection = action === "Export selected records" || action === "Download preview" ? "Data Directory" : ({ Contacts: "Data Directory", Enquiries: "Data Directory", Opportunities: "Data Directory", "Duplicate reviews": "Duplicate Management", "Audit events": "Audit Logs" } as const)[recordDraft.Scope as "Contacts" | "Enquiries" | "Opportunities" | "Duplicate reviews" | "Audit events"] ?? "Data Directory";
        const sourceRows = records[exportSection];
        const scope = action === "Export selected records" || action === "Download preview" ? "Contacts" : recordDraft.Scope || "Contacts";
        const source = sourceRows.filter(item => (selected.length === 0 || selected.includes(item.id)) && (exportSection !== "Data Directory" || ["Contacts", "Enquiries", "Opportunities"].includes(scope) && item.Entity === scope) && (!recordDraft.Filters?.trim() || Object.values(item).join(" ").toLowerCase().includes(recordDraft.Filters.toLowerCase())));
        const restricted = !mockAllows("administer");
        const allowedFields = restricted ? Object.keys(source[0] ?? {}).filter(field => !/email|phone|mobile|pan|tax id/i.test(field)) : undefined;
        const csv = exportCsv(source, allowedFields);
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = `ifranchise-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url);
        if (action === "Download preview" && row) await update("Export Management", row.id, { Status: "Downloaded", "Downloaded at": new Date().toLocaleString() }, action);
        else await create("Export Management", { id: "", Scope: `${scope} · ${source.length} records`, Format: recordDraft.Format || "CSV", Filters: recordDraft.Filters || query || "All records", Fields: allowedFields?.join(" · ") || "All fields", "Requested by": profile, "Created at": new Date().toLocaleString(), Status: "Downloaded" }, "CSV export downloaded");
      } else if (action === "Revoke selected sessions") {
        for (const id of selected) await update("Authentication & Sessions", id, { Status: "Revoked", Event: "Session revoked · mock workflow" }, action);
      } else if ((action === "Review merge" || action === "Confirm merge preview") && row) {
        const primaryId = ownerReference.trim();
        if (!primaryId) throw new Error("Enter the primary contact ID to keep before merging.");
        await mergeDuplicateRecords({ load: async () => records, create: (s, r, a) => create(s, r, a.action), update: (s, id, changes, a) => update(s, id, changes, a.action) }, profile, row, primaryId);
      } else if (["Request archive review", "Request deletion review"].includes(action) && row) {
        await create("Data Retention & Deletion", { id: "", Category: row.Category || row.id, Record: row.id, "Request type": action === "Request archive review" ? "Archive" : "Deletion", "Requested by": profile, Owner: ownerReference || profile, Notes: requestText, "Updated at": new Date().toLocaleString(), Status: "Pending review" }, action);
      } else if (action === "Approve retention request" && row) {
        await update("Data Retention & Deletion", row.id, { Status: "Approved", "Reviewed by": profile, "Updated at": new Date().toLocaleString() }, action);
      } else if (action === "Reject retention request" && row) {
        await update("Data Retention & Deletion", row.id, { Status: "Rejected", "Reviewed by": profile, Notes: requestText || row.Notes, "Updated at": new Date().toLocaleString() }, action);
      } else if (action.startsWith("Request") && row) await update(section as Exclude<SecuritySection, "Overview">, row.id, { Status: `${action.replace("Request ", "")} requested` }, action);
      else if (action === "Dismiss duplicate" && row) await update("Duplicate Management", row.id, { Status: "Not a duplicate" }, action);
      else if (action === "Approve duplicate" && row) await update("Duplicate Management", row.id, { Status: "Approved for merge" }, action);
      else if (action === "Configure field" && row) await update(section as Exclude<SecuritySection, "Overview">, row.id, recordDraft, action);
      setNotice(action === "Delete record" ? "Record removed from development data." : action === "Upload import file" ? "CSV validated and imported. Duplicate candidates remain separate for review." : action === "Create export" || action === "Export selected records" || action === "Download preview" ? "CSV export downloaded and recorded." : `${action} saved in Development Mode.`);
      setWorkflow(null); setRequestText(""); setOwnerReference(""); setSelected([]);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "The operation could not be completed.");
    }
  }

  function toggleSelected(ids: string[], isSelected: boolean) {
    setSelected(current => isSelected ? [...new Set([...current, ...ids])] : current.filter(id => !ids.includes(id)));
  }

  function handleMetric(name: string, target: SecuritySection, filter?: string) {
    if ((target === "Import Management" || target === "Export Management") && !canBulkTransfer) {
      setNotice("This demonstration role does not have import or export access.");
      return;
    }
    setSectionAndReset(target);
    if (filter && filterField) setStatusFilter(filter);
    setNotice(`${name} · showing the related records.`);
  }

  const navigation = <nav className="review-navigation sec-navigation" aria-label="Data management and security navigation">
    <Link className="review-overview-link" href="/library/modules/security" aria-current={section === "Overview" ? "page" : undefined} onClick={event => { event.preventDefault(); setSectionAndReset("Overview"); }}><RiDatabaseLine aria-hidden="true" />Overview</Link>
    {visibleGroups.map(group => <div className="sec-nav-group" key={group.title}><p>{group.title}</p>{group.sections.map(item => { const SectionIcon = sectionIcons[item]; return <Link key={item} className="review-overview-link" href={`/library/modules/security?view=${encodeURIComponent(item)}`} aria-current={section === item ? "page" : undefined} onClick={event => { event.preventDefault(); setSectionAndReset(item); }}><SectionIcon aria-hidden="true" /><span>{item}</span></Link>; })}</div>)}
  </nav>;

  return <DirectionProvider locale="en-US"><ReviewShell className="security-shell" moduleName="Data Management & Security" icon="database" subtitle="Data governance & protection" overviewHref="/library/modules/security" title={section} navigation={navigation} moduleDropdown>
    <div className="sec-board flex h-full min-h-0 flex-col gap-5 overflow-hidden p-5 text-text-primary sm:p-6">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-title-2-medium">{section}</h2><p className="mt-1 text-body-regular text-text-secondary">{sectionDescriptions[section]}</p></div><div className="flex flex-wrap items-center gap-2"><Select aria-label="Choose demonstration role" selectedKey={profile} onSelectionChange={key => { setProfile(String(key) as SecurityProfile); setSelected([]); setNotice("Role changed for the mock permission preview."); }} className="w-56">{securityProfiles.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select>{section !== "Overview" && <Dropdown><DropdownTrigger aria-label="Open filters" className="sec-filter-trigger"><RiFilter3Line className="size-4 text-text-white" /></DropdownTrigger><DropdownPopover aria-label="Filters" placement="bottom end" className="w-80" dialogClassName="gap-3 p-3"><p className="text-body-2-medium text-text-primary">Filters</p><SearchField aria-label={`Search ${section.toLowerCase()}`} placeholder={`Search ${section.toLowerCase()}`} value={query} onChange={value => { setQuery(value); setPage(1); }} shape="rounded" className="sec-filter-search w-full" fieldClassName="border border-border-button-default bg-background-primary-default text-text-primary" /><Select label="Column" aria-label="Filter column" selectedKey={filterColumn || "__auto"} onSelectionChange={key => { const value = String(key); setFilterColumn(value === "__auto" ? "" : value); setStatusFilter("__all"); setPage(1); }} className="w-full"><SelectItem id="__auto">Default · {defaultFilterField || "all columns"}</SelectItem>{columns.map(column => <SelectItem key={column.id} id={column.id}>{column.name}</SelectItem>)}</Select><Select label="Value" aria-label={`Filter ${filterField || "value"}`} selectedKey={statusFilter} onSelectionChange={key => { setStatusFilter(String(key)); setPage(1); }} className="w-full"><SelectItem id="__all">{filterAllLabel}</SelectItem>{filterValues.map(value => <SelectItem key={value} id={value}>{value}</SelectItem>)}</Select><Button variant="secondary" size="small" onClick={() => { setQuery(""); setFilterColumn(""); setStatusFilter("__all"); setPage(1); }}>Clear filters</Button></DropdownPopover></Dropdown>}{section !== "Overview" && <Button leadingIcon={section === "Import Management" ? RiUpload2Line : section === "Export Management" ? RiDownload2Line : RiAddLine} onClick={() => { if (section === "Audit Logs") { downloadCsvFile("security-audit.csv", exportCsv(filteredRows)); void log("Export Management", "Audit Logs", "Audit log CSV exported"); setNotice("Filtered audit events downloaded as CSV."); } else applyAction(section === "Import Management" ? "Upload import file" : section === "Export Management" ? "Create export" : section === "Security Incidents" ? "Create incident" : section === "Data Merge & Corrections" ? "Start correction" : section === "Data Retention & Deletion" ? "Request archive review" : "Add review record"); }}>{section === "Import Management" ? "Upload file" : section === "Export Management" ? "Create export" : section === "Security Incidents" ? "Record incident" : section === "Data Merge & Corrections" ? "Start correction" : section === "Data Retention & Deletion" ? "Request archive" : section === "Audit Logs" ? "Export audit report" : "Add record"}</Button>}</div></header>
      <div className="sec-dev-banner"><span><strong>Development Mode</strong><span>{provider} data provider · permissions and security states are simulated; no live CRM connection is active.</span></span><Button variant="secondary" size="small" onClick={async () => { if (window.confirm("Reset all Data Management & Security development changes to the original fixtures?")) { await reset(); setNotice("Development fixtures restored."); } }}>Reset fixtures</Button></div>
      {notice && <div className="sec-notice" role="status"><RiCheckLine className="size-4 shrink-0" />{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}>Dismiss</button></div>}
      {error && <div className="sec-error" role="alert">{error} <Button variant="secondary" size="small" onClick={() => window.location.reload()}>Reload</Button></div>}
      {loading ? <div className="sec-empty-state" role="status">Loading development records…</div> : section === "Overview" ? <Overview records={records} onMetric={handleMetric} onNavigate={setSectionAndReset} /> : <>
        {section === "Role-Based Access" && <div className="sec-permission-strip"><div><span className="text-caption-1-semibold text-text-tertiary">Action-level controls</span><div className="mt-2 flex flex-wrap gap-1.5">{actionPermissions.map(permission => <Chip key={permission} variant="caption" color="neutral">{permission}</Chip>)}</div></div><Button variant="secondary" size="small" onClick={() => applyAction("Preview effective access")}>Preview effective access</Button></div>}
        {section === "Record-Level Restrictions" && <div className="sec-access-preview"><span className="text-body-2-medium text-text-primary">Effective access preview</span><Select aria-label="Choose profile to preview" selectedKey={profile} onSelectionChange={key => setProfile(String(key) as SecurityProfile)} className="w-64" triggerClassName="h-9">{securityProfiles.map(item => <SelectItem key={item} id={item}>{item}</SelectItem>)}</Select><p className="text-caption-1-regular text-text-secondary">Showing expected record boundaries for {profile}.</p></div>}
        {section === "Authentication & Sessions" && <div className="sec-safety-note"><RiShieldCheckLine className="size-4" /><span>Session and MFA rows are development fixtures. Revocation changes this browser’s demo data; no identity provider is connected.</span></div>}
        {section === "Sensitive Data Protection" && <div className="sec-safety-note"><RiLock2Line className="size-4" /><span>PAN is not used for duplicate detection. Sensitive values are masked in this review dataset.</span></div>}
        <section className="sec-data-panel flex min-h-0 flex-1 flex-col overflow-hidden">
          {(section === "Import Management" || section === "Export Management") && <div className="sec-filters">{section === "Import Management" && <Button variant="secondary" leadingIcon={RiDownload2Line} onClick={() => { downloadCsvFile("contacts-import-template.csv", "Name,Email,Phone\r\n"); void log("Import Management", "Contacts", "Import template downloaded"); setNotice("Contacts CSV template downloaded."); }}>Template</Button>}{section === "Export Management" && <Select aria-label="Export format" selectedKey="CSV" onSelectionChange={key => setNotice(`${String(key)} selected for the export request.`)} className="w-32"><SelectItem id="Excel">Excel</SelectItem><SelectItem id="CSV">CSV</SelectItem><SelectItem id="PDF">PDF</SelectItem></Select>}</div>}
          {selected.length > 0 && <div className="sec-bulk-bar"><strong>{selected.length} selected</strong><span>{section === "Data Directory" ? "Review selected entities" : "Available actions for this selection"}</span>{section === "Export Management" && canBulkTransfer && <Button size="small" onClick={() => applyAction("Export selected records")}>Export selected</Button>}{section === "Authentication & Sessions" && isAdmin && <Button variant="secondary" size="small" onClick={() => applyAction("Revoke selected sessions")}>Revoke sessions</Button>}<Button variant="ghost" size="small" onClick={() => setSelected([])}>Clear selection</Button></div>}
          <div className="sec-table-scroll min-h-0 flex-1 overflow-auto"><Table aria-label={section} size="sm" onRowAction={key => { const row = pageRows.find(item => item.id === String(key)); if (row) applyAction("View details", row); }} className="sec-table"><TableHeader columns={[{ id: "__select", name: "Select" }, ...columns, { id: "__actions", name: "Actions" }]}>{column => <TableColumn id={column.id} isRowHeader={column.isRowHeader} onClick={column.id.startsWith("__") ? undefined : () => { setAscending(sortKey === column.id ? !ascending : true); setSortKey(column.id); }} className={cx(column.id === "__select" && "w-12", column.id === "__actions" && "w-16 text-end", !column.id.startsWith("__") && "cursor-pointer")}>{column.id === "__select" ? <TableSelectionCheckbox label="Select all visible records" isSelected={filteredRows.length > 0 && filteredRows.every(row => selected.includes(row.id))} isDisabled={filteredRows.length === 0} onChange={isSelected => toggleSelected(filteredRows.map(row => row.id), isSelected)} /> : <>{column.name}{sortKey === column.id ? ascending ? " ↑" : " ↓" : ""}</>}</TableColumn>}</TableHeader><TableBody items={pageRows.map(row => ({ ...row, __selected: selected.includes(row.id) ? "true" : "" } as SecurityRecord))} renderEmptyState={() => <div className="p-10 text-center text-body-regular text-text-secondary">No records match these filters.</div>}>{row => <TableRow id={row.id} columns={[{ id: "__select", name: "Select" }, ...columns, { id: "__actions", name: "Actions" }]} className="sec-table-row">{column => column.id === "__select" ? <TableCell><TableSelectionCheckbox label={`Select ${row.id}`} isSelected={row.__selected === "true"} onChange={isSelected => toggleSelected([row.id], isSelected)} /></TableCell> : column.id === "__actions" ? <TableCell><RowActions section={section} row={row} profile={profile} onAction={applyAction} /></TableCell> : <TableCell><CellValue id={column.id} value={row[column.id] || "—"} /></TableCell>}</TableRow>}</TableBody></Table></div>
          <footer className="sec-table-footer"><span>{filteredRows.length} records</span><div className="flex items-center gap-2"><Button variant="secondary" size="small" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</Button><span>Page {page} of {pageCount}</span><Button variant="secondary" size="small" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}>Next</Button></div></footer>
        </section>
      </>}
    </div>
    {workflow && <WorkflowModal workflow={workflow} section={section} profile={profile} columns={columns} recordDraft={recordDraft} setRecordDraft={setRecordDraft} selectedCount={selected.length} requestText={requestText} setRequestText={setRequestText} ownerReference={ownerReference} setOwnerReference={setOwnerReference} incidentStatus={incidentStatus} setIncidentStatus={setIncidentStatus} permissionSummary={records["Role-Based Access"]?.find(item => item.Role === profile)?.Permissions ?? permissionsMatrix.find(item => item.role === profile)?.allowed ?? "View only"} importName={importName} importPreview={importPreview} onFile={handleImportFile} onClose={() => setWorkflow(null)} onNext={() => { if (workflow.mode === "Upload import file") { try { if (!importCsv) throw new Error("Choose a CSV file first."); const preview = prepareCsvImport(importCsv, records["Data Directory"].filter(item => item.Entity === "Contacts")); setImportPreview(preview); setWorkflow(current => current ? { ...current, step: 1 } : null); } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Could not validate the CSV."); } } else setWorkflow(current => current ? { ...current, mode: current.mode === "Compare records" ? "Review merge" : current.mode, step: (current.step ?? 0) + 1 } : null); }} onConfirm={finishWorkflow} />}
  </ReviewShell></DirectionProvider>;
}

function CellValue({ id, value }: { id: string; value: string }) {
  if (isStatusColumn(id)) return <Chip variant="caption" color={statusColor(value)}>{value}</Chip>;
  return <span className={cx(id === "id" && "font-medium", "sec-cell-value")} title={value}>{value}</span>;
}

function Overview({ records, onMetric, onNavigate }: { records: SecurityDataset; onMetric: (name: string, target: SecuritySection, filter?: string) => void; onNavigate: (section: SecuritySection) => void }) {
  const countStatus = (section: keyof SecurityDataset, value: RegExp) => records[section].filter(row => value.test(row.Status ?? row.Result ?? "")).length;
  const metrics: { name: string; value: string; note: string; section: SecuritySection; filter?: string }[] = [
    { name: "Directory records", value: String(records["Data Directory"].length), note: "Development fixture records", section: "Data Directory" },
    { name: "Duplicate reviews", value: String(countStatus("Duplicate Management", /review/i)), note: "Awaiting a manual decision", section: "Duplicate Management", filter: "Review" },
    { name: "Open import jobs", value: String(countStatus("Import Management", /ready|failed|partial|validat/i)), note: "From local import workflows", section: "Import Management" },
    { name: "Recorded exports", value: String(records["Export Management"].length), note: "Created in this browser", section: "Export Management" },
  ];
  const audit = records["Audit Logs"].slice(0, 4);
  const issues = [
    ["Open incidents", countStatus("Security Incidents", /detected|investigation|open/i), "Security Incidents"],
    ["Failed sync jobs", countStatus("Data Synchronization", /failed/i), "Data Synchronization"],
    ["Backup fixture rows", records["Backup & Recovery"].length, "Backup & Recovery"],
    ["Active session fixtures", countStatus("Authentication & Sessions", /active/i), "Authentication & Sessions"],
  ] as const;
  const quality = [
    ["Duplicate candidates", countStatus("Duplicate Management", /review/i), "Duplicate Management"],
    ["Imports with errors", countStatus("Import Management", /failed|partial/i), "Import Management"],
    ["Privacy requests", records["Privacy & Compliance"].length, "Privacy & Compliance"],
  ] as const;
  return <div className="min-h-0 flex-1 overflow-y-auto"><div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(item => <button type="button" key={item.name} className="sec-metric text-start" onClick={() => onMetric(item.name, item.section, item.filter)}><span className="text-body-2-regular text-text-secondary">{item.name}</span><strong className="text-title-2-medium text-text-primary">{item.value}</strong><small className="text-caption-1-regular text-text-tertiary">{item.note}</small><span className="mt-1 inline-flex items-center gap-1 text-caption-1-medium text-accent-700">Open section <RiArrowRightSLine className="size-4" /></span></button>)}</div>
    <div className="mt-4 grid gap-4 xl:grid-cols-2">
      <section className="sec-panel"><div className="sec-panel-heading"><div><h3>Access & reliability</h3><p>Development fixture status</p></div><Button variant="secondary" size="small" onClick={() => onNavigate("Security Monitoring")}>Review controls</Button></div><div className="sec-status-list">{issues.map(([label, value, target]) => <button key={label} type="button" onClick={() => onNavigate(target)}><span><strong>{label}</strong><small>{value} sample records</small></span><RiArrowRightSLine className="size-4 text-text-tertiary" /></button>)}</div></section>
      <section className="sec-panel"><div className="sec-panel-heading"><div><h3>Data quality</h3><p>Counts from local development records</p></div><Button variant="secondary" size="small" onClick={() => onNavigate("Duplicate Management")}>Review matches</Button></div><div className="sec-quality">{quality.map(([label, value, target]) => <button key={label} type="button" onClick={() => onNavigate(target)}><span>{label}</span><strong>{value}</strong></button>)}<p>Phone and email matches remain separate until a person reviews and merges the records.</p></div></section>
      <section className="sec-panel"><div className="sec-panel-heading"><div><h3>Recent security activity</h3><p>Actions saved in this browser’s mock data</p></div><Button variant="secondary" size="small" onClick={() => onNavigate("Audit Logs")}>View audit log</Button></div><div className="sec-status-list">{audit.length ? audit.map(row => <div key={row.id}><span><strong>{row.Action}</strong><small>{row.User} · {row.Record}</small></span><Chip variant="caption" color={statusColor(row.Result)}>{row.Result}</Chip></div>) : <p className="sec-muted">No development actions recorded yet.</p>}</div></section>
      <section className="sec-panel"><div className="sec-panel-heading"><div><h3>Pending reviews</h3><p>Items awaiting a mock workflow action</p></div><Button variant="secondary" size="small" onClick={() => onNavigate("Security Incidents")}>Review queue</Button></div><div className="sec-status-list">{[["Duplicate candidates", "Duplicate Management", countStatus("Duplicate Management", /review/i)], ["Import jobs", "Import Management", countStatus("Import Management", /ready|failed|partial|validat/i)], ["Security incidents", "Security Incidents", countStatus("Security Incidents", /detected|investigation|open/i)], ["Privacy requests", "Privacy & Compliance", records["Privacy & Compliance"].length]].map(([label, target, count]) => <button key={label} type="button" onClick={() => onNavigate(target as SecuritySection)}><span><strong>{label}</strong><small>{count} fixture records</small></span><RiArrowRightSLine className="size-4 text-text-tertiary" /></button>)}</div></section>
      <div className="sec-compliance-note xl:col-span-2"><RiLock2Line className="size-4 shrink-0" /> Mock permission checks demonstrate the interface only. Real authorization, audit protection, backups and compliance require backend controls.</div>
    </div></div>;
}

function WorkflowModal({ workflow, section, profile, columns, recordDraft, setRecordDraft, selectedCount, requestText, setRequestText, ownerReference, setOwnerReference, incidentStatus, setIncidentStatus, permissionSummary, importName, importPreview, onFile, onClose, onNext, onConfirm }: { workflow: Workflow; section: SecuritySection; profile: SecurityProfile; columns: Column[]; recordDraft: SecurityRecord; setRecordDraft: (value: SecurityRecord) => void; selectedCount: number; requestText: string; setRequestText: (value: string) => void; ownerReference: string; setOwnerReference: (value: string) => void; incidentStatus: string; setIncidentStatus: (value: string) => void; permissionSummary: string; importName: string; importPreview: ImportPreview | null; onFile: (file: File) => void; onClose: () => void; onNext: () => void; onConfirm: () => void }) {
  const row = workflow.row;
  const mode = workflow.mode;
  const fieldClassName = "border border-border-button-default bg-background-primary-default text-text-primary";
  const detailMode = /^(view\b|preview\b)/i.test(mode) || mode === "Compare records";
  const dangerMode = /revoke session|deletion|recovery|confirm import|retry synchronization/i.test(mode);
  const title = mode === "Add review record" ? `Add ${section} record` : mode === "Upload import file" ? "Upload and validate import" : mode === "Create export" ? "Configure data export" : mode === "Review merge" || mode === "Compare records" ? "Compare contact records" : mode === "Preview effective access" ? "Effective access preview" : mode === "Change status" || mode === "Update investigation" ? "Update security incident" : mode === "Request recovery test" ? "Request recovery test" : mode;
  const description = mode === "Create export" || mode.includes("export") ? `${profile} · this role’s export permission is a mock UI demonstration.` : undefined;
  return <Modal isOpen onOpenChange={open => { if (!open) onClose(); }} size={mode === "Compare records" || mode === "Review merge" || mode === "Preview effective access" ? "xl" : "lg"} className="sec-modal"><ModalHeader title={title} description={description} icon={sectionIcons[section]} /><ModalBody>
    {detailMode && row && mode !== "Compare records" && <div className="sec-detail-grid">{Object.entries(row).filter(([key]) => key !== "id").map(([key, value]) => <div key={key}><span>{key}</span><strong>{value}</strong></div>)}</div>}
    {(mode === "Compare records" || mode === "Review merge") && <div className="sec-compare"><div className="sec-compare-note"><RiAlertLine className="size-4" />Matching contact details do not prove two enquiries belong to one person. Review linked records before merging; the mock merge retains history and marks the secondary contact as merged.</div><div className="sec-compare-columns"><article><span>Contact</span><h3>{row?.Contact ?? "Select a duplicate candidate"}</h3><p>Matched fields: {row?.["Matching fields"] ?? "—"}</p><p>Linked history: {row?.["Linked records"] ?? "—"}</p></article><article><span>Possible match</span><h3>{row?.["Potential match"] ?? "—"}</h3><p>Confidence: {row?.Confidence ?? "—"}</p><p>Source: {row?.Source ?? "—"}</p></article></div><Input label="Primary contact ID to keep" placeholder="e.g. CON-18420" value={ownerReference} onChange={setOwnerReference} fieldClassName={fieldClassName} /><div className="sec-preserve-note"><RiCheckLine className="size-4" />No automatic merge occurs; linked references stay attached to the retained contact.</div></div>}
    {(mode === "Upload import file" || mode === "Download import template") && ((workflow.step ?? 0) === 0 ? <div className="sec-form-grid"><div className="col-span-full flex flex-wrap items-center gap-3"><FileTrigger acceptedFileTypes={["text/csv"]} onSelect={files => { const file = files?.[0]; if (file) onFile(file); }}><Button variant="secondary" leadingIcon={RiUpload2Line}>Choose CSV</Button></FileTrigger><span className="text-body-2-regular text-text-secondary">{importName || "CSV only · up to 5 MB"}</span></div><div className="sec-inline-note"><RiFileList3Line className="size-4" />Required column: Name. Optional columns: Email, Phone, Owner. Invalid rows are kept out of the import; matching records go to duplicate review.</div></div> : <div className="sec-import-preview"><Chip variant="caption" color={importPreview?.invalidRows.length ? "yellow" : "lime"}>{importPreview?.invalidRows.length ? "Review validation errors" : "Validated"}</Chip><h3>{importName || "CSV validation"}</h3><p>{importPreview?.validRows.length ?? 0} valid rows · {importPreview?.invalidRows.length ?? 0} invalid rows · {importPreview?.duplicateRows.length ?? 0} possible duplicates</p>{importPreview?.invalidRows.map(item => <div key={item.row}><span>Row {item.row}</span><strong>{item.errors.join(" · ")}</strong></div>)}{importPreview?.invalidRows.length ? <Button variant="secondary" leadingIcon={RiDownload2Line} onClick={() => downloadCsvFile("import-errors.csv", exportCsv(importPreview.invalidRows.map(item => ({ id: String(item.row), Row: String(item.row), Errors: item.errors.join("; "), ...item.values }))))}>Download error rows</Button> : null}</div>)}
    {mode === "Create export" && <div className="sec-form-grid"><Select label="CRM module" selectedKey={recordDraft.Scope || "Contacts"} onSelectionChange={key => setRecordDraft({ ...recordDraft, Scope: String(key) })}><SelectItem id="Contacts">Contacts</SelectItem><SelectItem id="Enquiries">Enquiries</SelectItem><SelectItem id="Opportunities">Opportunities</SelectItem><SelectItem id="Duplicate reviews">Duplicate reviews</SelectItem><SelectItem id="Audit events">Audit events</SelectItem></Select><Select label="File format" selectedKey={recordDraft.Format || "CSV"} onSelectionChange={key => setRecordDraft({ ...recordDraft, Format: String(key) })}><SelectItem id="CSV">CSV</SelectItem></Select><Input label="Filters / scope" placeholder="Filter by text, owner, status or date" value={recordDraft.Filters || ""} onChange={value => setRecordDraft({ ...recordDraft, Filters: value })} fieldClassName={fieldClassName} /><div className="sec-inline-note"><RiLock2Line className="size-4" />Only permitted records and fields are included. Sensitive fields are excluded from non-admin exports.</div></div>}
    {(mode === "Create incident" || mode === "Record incident") && <div className="sec-form-grid">{["Type", "Severity", "Description", "Resource", "Owner", "Notes"].map(key => <Input key={key} label={key} value={recordDraft[key] ?? ""} placeholder={key === "Severity" ? "Low, Medium, High or Critical" : undefined} onChange={value => setRecordDraft({ ...recordDraft, [key]: value })} fieldClassName={fieldClassName} />)}<div className="sec-inline-note"><RiHistoryLine className="size-4" />Mock incidents save to local development data and create an audit event.</div></div>}
    {(mode === "Add review record" || mode === "Edit record") && <div className="sec-form-grid">{mode === "Edit record" && <p className="col-span-full text-body-2-regular text-text-secondary">Record ID: {workflow.row?.id}</p>}{columns.map(column => <Input key={column.id} label={column.name} value={recordDraft[column.id] ?? ""} onChange={value => setRecordDraft({ ...recordDraft, [column.id]: value })} fieldClassName={fieldClassName} />)}{mode === "Add review record" && <><Input className="col-span-full" label="Owner or review reference" placeholder="Name or ticket reference" value={ownerReference} onChange={setOwnerReference} fieldClassName={fieldClassName} /><Input className="col-span-full" label="Notes" placeholder="Add a short note" value={requestText} onChange={setRequestText} fieldClassName={fieldClassName} /></>}</div>}
    {mode === "Edit permissions" && <div className="sec-form-grid"><Input className="col-span-full" label="Mock permissions" value={recordDraft.Permissions || ""} onChange={value => setRecordDraft({ ...recordDraft, Permissions: value })} fieldClassName={fieldClassName} /><div className="sec-inline-note"><RiShieldCheckLine className="size-4" />This edits the displayed demo role grants. Backend authorization remains unconnected.</div></div>}
    {mode === "Preview effective access" && <div className="sec-detail-grid"><div><span>Demonstration role</span><strong>{profile}</strong></div><div><span>Configured permissions</span><strong>{permissionSummary}</strong></div><p className="col-span-full text-caption-1-regular text-text-secondary">This is a UI preview. It does not grant or enforce access in a connected service.</p></div>}
    {(mode === "Change status" || mode === "Update investigation" || mode === "Update request" || mode === "Assign record" || mode === "Configure field" || mode === "Start correction" || mode === "Request archive review" || mode === "Request deletion review" || mode === "Request recovery test" || mode === "Request download" || mode === "Update") && <div className="sec-form-grid">{(mode === "Change status" || mode === "Update investigation") && <Select label="Incident status" selectedKey={incidentStatus} onSelectionChange={key => setIncidentStatus(String(key))}><SelectItem id="Detected">Detected</SelectItem><SelectItem id="Under Investigation">Under Investigation</SelectItem><SelectItem id="Contained">Contained</SelectItem><SelectItem id="Resolved">Resolved</SelectItem><SelectItem id="Closed">Closed</SelectItem></Select>}<Input label="Owner or review reference" placeholder="Name or ticket reference" value={ownerReference} onChange={setOwnerReference} fieldClassName={fieldClassName} /><Input className="col-span-full" label="Notes" placeholder="Add a short note" value={requestText} onChange={setRequestText} fieldClassName={fieldClassName} /></div>}
    {mode === "Delete record" && <div className="sec-confirm-copy"><strong>Remove this development record?</strong><p>{row?.id} · {row?.[columns[0]?.id] || section}</p><p>Related references shown on this row: {row?.Relationships || "none listed"}. This mock delete removes only this row from the local fixture dataset.</p></div>}
    {mode === "Revoke session" && <div className="sec-confirm-copy"><strong>Mark this mock session revoked?</strong><p>This changes the local sample row only; it does not end a real sign-in session.</p><div className="sec-detail-grid">{row && Object.entries(row).slice(0, 5).map(([key, value]) => <div key={key}><span>{key}</span><strong>{value}</strong></div>)}</div></div>}
    {mode === "Revoke selected sessions" && <div className="sec-confirm-copy"><strong>Mark {selectedCount} mock session{selectedCount === 1 ? "" : "s"} revoked?</strong><p>Only local fixture rows change. A real identity provider is not connected.</p></div>}
    {mode === "Retry synchronization" && <div className="sec-confirm-copy"><strong>Queue a mock retry?</strong><p>This updates the local job state; it does not contact an external integration.</p>{row && <div className="sec-inline-note">{row.Record} · {row.Conflict}</div>}</div>}
    {mode === "Confirm import" && <div className="sec-confirm-copy"><strong>Complete import job {row?.File}?</strong><p>{row?.Records} rows · {row?.Errors} validation errors · {row?.Duplicates} duplicate candidates. This action updates the local job state only.</p></div>}
    {["Approve duplicate", "Dismiss duplicate", "Approve request", "Reject request", "Approve retention request", "Reject retention request"].includes(mode) && <div className="sec-confirm-copy"><strong>{mode.replaceAll(" ", " ")}{row ? ` · ${row.id}` : ""}</strong><p>This records a review decision in the local development data and adds an audit event.</p>{/reject|dismiss/i.test(mode) && <Input label="Review note" placeholder="Optional reason for this decision" value={requestText} onChange={setRequestText} fieldClassName={fieldClassName} />}</div>}
    {(mode === "Export selected records" || mode === "Download preview") && <div className="sec-confirm-copy"><strong>Review the export scope</strong><p>{selectedCount} selected records will use the current filters and permission scope.</p></div>}
  </ModalBody><ModalFooter><Button variant="secondary" onClick={onClose}>{detailMode ? "Done" : "Cancel"}</Button>{detailMode && mode !== "Compare records" ? null : detailMode && mode === "Compare records" ? <Button onClick={onNext}>Review merge</Button> : mode === "Review merge" ? <Button onClick={onConfirm}>Merge contacts</Button> : mode === "Upload import file" && (workflow.step ?? 0) === 0 ? <Button leadingIcon={RiCheckLine} onClick={onNext}>Validate file</Button> : mode === "Upload import file" ? <Button onClick={onConfirm}>Import valid rows</Button> : <Button variant={dangerMode || mode === "Revoke selected sessions" || mode === "Delete record" ? "danger" : "primary"} onClick={onConfirm}>{mode === "Delete record" ? "Delete record" : mode === "Edit record" ? "Save changes" : mode === "Approve duplicate" ? "Approve for merge" : mode === "Dismiss duplicate" ? "Dismiss match" : mode === "Approve request" || mode === "Approve retention request" ? "Approve request" : mode === "Reject request" || mode === "Reject retention request" ? "Reject request" : mode === "Revoke session" ? "Revoke session" : mode === "Revoke selected sessions" ? "Revoke sessions" : mode === "Retry synchronization" ? "Queue retry" : mode === "Request deletion review" ? "Submit review request" : mode === "Request recovery test" ? "Request test" : mode === "Confirm import" ? "Confirm import" : mode === "Export selected records" || mode === "Download preview" ? "Download CSV" : mode === "Preview protected file" ? "Request preview" : mode.startsWith("Request") ? "Submit request" : mode === "Add review record" ? "Add record" : "Save"}</Button>}</ModalFooter></Modal>;
}
