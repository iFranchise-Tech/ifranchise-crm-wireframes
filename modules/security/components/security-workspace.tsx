"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FileTrigger } from "react-aria-components";
import {
  RiAlertLine, RiArrowRightSLine, RiCheckLine, RiDatabaseLine, RiDownload2Line, RiFileList3Line,
  RiFileShield2Line, RiGroupLine, RiHistoryLine, RiLock2Line, RiRefreshLine, RiShieldCheckLine,
  RiShieldUserLine, RiTimeLine, RiUpload2Line,
} from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Chip } from "@/components/base/badges/chip";
import { SearchField } from "@/components/base/search-field/search-field";
import { Select, SelectItem } from "@/components/base/select/select";
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from "@/components/base/table/table";
import { DirectionProvider } from "@/components/foundations/direction/direction";
import { ReviewShell } from "@/modules/screen-library/components/review-shell";
import { createErasureRequest, exportSecurityCsv, fulfillErasureRequest, importSecurityCsv, mergeSecurityRecords, processSecurityImport, revokeSecuritySession } from "../api/security-api";
import { securityGroups, sectionDescriptions } from "../data";
import { useSecurityData } from "../hooks/use-security-data";
import type { SecurityOverview, SecurityRecord, SecuritySection } from "../types";

const icons = {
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
  "Audit Logs": RiHistoryLine,
  "Security Monitoring": RiAlertLine,
  "Backup & Recovery": RiDatabaseLine,
  "Data Synchronization": RiRefreshLine,
  "Privacy & Compliance": RiFileList3Line,
} satisfies Record<Exclude<SecuritySection, "Overview">, typeof RiDatabaseLine>;

const labels: Record<string, string> = {
  records: "Directory records", duplicates: "Duplicate reviews", imports: "Open imports", exports: "Recorded exports",
  incidents: "Open incidents", failedSyncs: "Failed sync jobs", activeSessions: "Active sessions", privacyRequests: "Privacy requests",
};

function Metric({ label, value, onClick }: { label: string; value: number; onClick: () => void }) {
  return <button className="sec-metric text-start" onClick={onClick}><span className="text-body-2-regular text-text-secondary">{label}</span><strong className="text-title-1-medium text-text-primary">{value.toLocaleString()}</strong><span className="inline-flex items-center gap-1 text-body-2-medium text-text-secondary">Open section <RiArrowRightSLine className="size-4" /></span></button>;
}

function RolePreview({ overview, value, onChange }: { overview: SecurityOverview | null; value: string; onChange: (value: string) => void }) {
  if (!overview) return null;
  return <div className="sec-toolbar-role flex items-center gap-2">
    <span className="hidden text-caption-1-regular text-text-secondary sm:inline">Preview role</span>
    <Select aria-label="Preview role permissions" selectedKey={value} onSelectionChange={key => key != null && onChange(String(key))} className="min-w-48">
      {overview.roles.map(role => <SelectItem key={role.id} id={role.id}>{role.name}</SelectItem>)}
    </Select>
  </div>;
}

export function SecurityWorkspace({ view = "Overview" }: { view?: string }) {
  const router = useRouter();
  const validSections = ["Overview", ...securityGroups.flatMap(group => group.sections)];
  const section = validSections.includes(view) ? view as SecuritySection : "Overview";
  const { records, overview, allowedSections, visibleGroups, loading, error, refresh } = useSecurityData();
  const [previewRoleId, setPreviewRoleId] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const roleId = previewRoleId || overview?.principal.roleId || "";
  const previewRole = overview?.roles.find(role => role.id === roleId) ?? overview?.roles[0];
  const allRows = section === "Overview" ? [] : records[section as Exclude<SecuritySection, "Overview">] ?? [];
  const filteredRows = useMemo(() => allRows.filter(row => Object.values(row).join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())), [allRows, query]);
  const columns = useMemo(() => [...new Set(filteredRows.flatMap(row => Object.keys(row).filter(key => key !== "id")))], [filteredRows]);

  function navigate(next: SecuritySection) {
    setQuery(""); setNotice("");
    router.push(next === "Overview" ? "/library/modules/security" : `/library/modules/security?view=${encodeURIComponent(next)}`);
  }
  async function runAction(action: () => Promise<unknown>, success: string) {
    setBusy(true); setNotice("");
    try { await action(); setNotice(success); await refresh(); }
    catch (cause) { setNotice(cause instanceof Error ? cause.message : "The operation could not be completed."); }
    finally { setBusy(false); }
  }
  async function handleImport(files: FileList | null) {
    const file = files?.item(0);
    if (!file) return;
    if (!file.name.toLocaleLowerCase().endsWith(".csv") || file.size > 5_000_000) { setNotice("Choose a CSV file up to 5 MB."); return; }
    const csv = await file.text();
    await runAction(async () => {
      const queued = await importSecurityCsv({ entityType: "contact", fileName: file.name, csv, idempotencyKey: crypto.randomUUID() });
      if (!queued.data) throw new Error("Import service returned no job.");
      let progress = queued.data;
      for (let count = 0; progress.status !== "completed" && count < 50; count += 1) {
        const chunk = await processSecurityImport(progress.jobId);
        if (!chunk.data) throw new Error("Import processing returned no status.");
        progress = chunk.data;
      }
      if (progress.status !== "completed") throw new Error("Import remains queued. Use Refresh to check its status.");
      return progress;
    }, "Import complete. Accepted and rejected rows are recorded.");
  }
  async function handleExport() {
    setBusy(true); setNotice("");
    try {
      const { blob } = await exportSecurityCsv({ entityType: "contact", rowLimit: 2_000, idempotencyKey: crypto.randomUUID() });
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `ifranchise-contacts-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url);
      setNotice("Authorized export downloaded and audited."); await refresh();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Export could not be completed."); }
    finally { setBusy(false); }
  }

  const navigation = <nav className="review-navigation sec-navigation" aria-label="Data management and security navigation">
    <Link className="review-overview-link" href="/library/modules/security" aria-current={section === "Overview" ? "page" : undefined}><RiDatabaseLine aria-hidden="true" /><span>Overview</span></Link>
    {visibleGroups.flatMap(group => group.sections).map(item => { const SectionIcon = icons[item as Exclude<SecuritySection, "Overview">]; return <Link key={item} className="review-overview-link" href={`/library/modules/security?view=${encodeURIComponent(item)}`} aria-current={section === item ? "page" : undefined}><SectionIcon aria-hidden="true" /><span>{item}</span></Link>; })}
  </nav>;

  return <DirectionProvider locale="en-US"><ReviewShell className="security-shell" moduleName="Data Management & Security" icon="database" subtitle="Data governance & protection" overviewHref="/library/modules/security" title={section} navigation={navigation} moduleDropdown hideProfileSwitcher>
    <div className="sec-board flex h-full min-h-0 flex-col gap-5 overflow-hidden p-5 text-text-primary sm:p-6">
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h1 className="text-title-2-medium">{section}</h1><p className="mt-1 text-body-regular text-text-secondary">{sectionDescriptions[section]}</p></div><div className="flex flex-wrap items-center justify-end gap-2">{section === "Overview" && <RolePreview overview={overview} value={roleId} onChange={setPreviewRoleId} />}<Button variant="secondary" size="small" onClick={() => void refresh()} disabled={loading || busy} leadingIcon={RiRefreshLine}>Refresh</Button>
        {section === "Import Management" && <FileTrigger acceptedFileTypes={[".csv", "text/csv"]} onSelect={files => { void handleImport(files); }}><Button size="small" disabled={busy} leadingIcon={RiUpload2Line}>Import CSV</Button></FileTrigger>}
        {section === "Export Management" && <Button size="small" disabled={busy} onClick={() => void handleExport()} leadingIcon={RiDownload2Line}>Export contacts</Button>}
      </div></header>
      {notice && <div className="sec-notice" role="status"><RiCheckLine className="size-4 shrink-0" />{notice}<button type="button" aria-label="Dismiss" onClick={() => setNotice("")}>Dismiss</button></div>}
      {error && section !== "Overview" && <div className="sec-error" role="alert"><span>{error}</span><Button variant="secondary" size="small" onClick={() => void refresh()}>Retry</Button></div>}
      {loading ? <div className="sec-empty-state" role="status">Loading workspace security data…</div>
        : section === "Overview" ? <Overview overview={overview} allowedSections={allowedSections} previewRole={previewRole} error={error} onRetry={() => void refresh()} onNavigate={navigate} />
          : <section className={`sec-data-panel flex min-h-0 flex-1 flex-col overflow-hidden${filteredRows.length === 0 ? " sec-data-panel-empty" : ""}`}>
            <div className="sec-filters"><SearchField aria-label={`Search ${section}`} placeholder={`Search ${section.toLocaleLowerCase()}`} value={query} onChange={setQuery} shape="rounded" className="max-w-md" fieldClassName="bg-background-primary-default" /><span className="ms-auto text-caption-1-regular text-text-tertiary">{filteredRows.length} records</span></div>
            {filteredRows.length === 0 ? <div className="sec-empty-state text-body-regular text-text-secondary" role="status">No persisted records are available for this section.</div> : <div className="sec-table-scroll min-h-0 flex-1 overflow-auto"><Table aria-label={section} size="sm" className="sec-table"><TableHeader columns={columns.map(key => ({ id: key, name: key }))}>{column => <TableColumn id={column.id}>{column.name}</TableColumn>}</TableHeader>
              <TableBody items={filteredRows}>{row => <TableRow id={row.id} columns={columns.map(key => ({ id: key, name: key }))}>{column => <TableCell>
                {column.id === "Status" || column.id === "Visibility" || column.id === "Severity" ? <Chip variant="caption" color={/active|complete|verified|clean|succeeded/i.test(row[column.id]) ? "lime" : /failed|critical|blocked/i.test(row[column.id]) ? "rose" : "neutral"}>{row[column.id] || "—"}</Chip> : <span className="sec-cell-value" title={row[column.id]}>{row[column.id] || "—"}</span>}
              </TableCell>}</TableRow>}</TableBody>
            </Table></div>}
            {section === "Authentication & Sessions" && <div className="sec-sessions-list">{filteredRows.map(row => !/revoked/i.test(row.Status ?? "") && <Button key={row.id} variant="secondary" size="small" disabled={busy} onClick={() => void runAction(() => revokeSecuritySession(row.id), "Session revoked. New requests using this session will be rejected.")}>Revoke {row.Device || "session"}</Button>)}</div>}
            {section === "Duplicate Management" && <div className="sec-merge-list">{filteredRows.filter(row => /pending/i.test(row.Status ?? "")).map(row => <Button key={row.id} variant="secondary" size="small" disabled={busy} onClick={() => { const version = Number(records["Data Directory"].find(item => item.id === row["Master ID"])?.Version ?? 1); const reason = window.prompt("Reason for merging these records (required):"); if (reason) void runAction(() => mergeSecurityRecords({ masterId: row["Master ID"], duplicateId: row["Duplicate ID"], reason, expectedMasterVersion: version }), "Records merged and linked history reparented."); }}>Merge {row["Potential match"]}</Button>)}</div>}
            {section === "Data Directory" && <div className="sec-merge-list">{filteredRows.filter(row => !/deleted|merged/i.test(row.Status ?? "")).map(row => <Button key={row.id} variant="secondary" size="small" disabled={busy} onClick={() => { const lawfulBasis = window.prompt("Enter the lawful basis for this erasure request:"); if (lawfulBasis) void runAction(() => createErasureRequest({ recordId: row.id, lawfulBasis }), "Erasure request created for authorized review."); }}>Request erasure · {row.Reference}</Button>)}</div>}
            {section === "Privacy & Compliance" && <div className="sec-merge-list">{filteredRows.filter(row => row.Request === "erasure" && row.Status === "approved").map(row => <Button key={row.id} variant="secondary" size="small" disabled={busy} onClick={() => void runAction(() => fulfillErasureRequest(row.id), "PII anonymized. Financial fields were preserved.")}>Fulfill erasure request</Button>)}</div>}
          </section>}
    </div>
  </ReviewShell></DirectionProvider>;
}

function Overview({ overview, allowedSections, previewRole, error, onRetry, onNavigate }: { overview: SecurityOverview | null; allowedSections: SecuritySection[]; previewRole?: SecurityOverview["roles"][number]; error: string; onRetry: () => void; onNavigate: (section: SecuritySection) => void }) {
  const counts = overview?.counts ?? {};
  const metricSections: Array<[string, SecuritySection, string]> = [
    ["records", "Data Directory", "Data Directory"], ["duplicates", "Duplicate Management", "Duplicate Management"],
    ["imports", "Import Management", "Import Management"], ["exports", "Export Management", "Export Management"],
  ];
  const restSections: Array<[string, SecuritySection]> = [["incidents", "Security Monitoring"], ["failedSyncs", "Data Synchronization"], ["activeSessions", "Authentication & Sessions"], ["privacyRequests", "Privacy & Compliance"]];
  const visibleMetrics = metricSections.filter(([, section]) => allowedSections.includes(section));
  const visibleRest = restSections.filter(([, section]) => allowedSections.includes(section));
  const availableSections = overview ? allowedSections : securityGroups.flatMap(group => group.sections);
  return <div className="min-h-0 flex-1 overflow-y-auto">
    {!overview ? <div className="sec-unavailable" role="status"><span className="sec-unavailable-icon"><RiShieldCheckLine aria-hidden="true" /></span><h2>Live overview unavailable</h2><p>{error || "Connect authentication and the workspace database to load live counts and role permissions."}</p><Button variant="secondary" size="small" onClick={onRetry} leadingIcon={RiRefreshLine}>Retry</Button></div> : <>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{visibleMetrics.map(([key, target, label]) => <Metric key={key} label={label} value={counts[key] ?? 0} onClick={() => onNavigate(target)} />)}</div>
    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      <section className="sec-panel"><div className="sec-panel-heading"><div><h2>Security and reliability</h2><p>Current persisted workspace state</p></div><RiShieldCheckLine className="size-6 text-foreground-icon-primary" /></div><div className="sec-status-list">{visibleRest.map(([key, target]) => <button key={key} onClick={() => onNavigate(target)}><span><strong>{labels[key]}</strong><small>{(counts[key] ?? 0).toLocaleString()} items currently recorded</small></span><RiArrowRightSLine className="size-5 text-text-tertiary" /></button>)}</div></section>
      <section className="sec-panel"><div className="sec-panel-heading"><div><h2>Role preview</h2><p>Read-only permissions preview for the selected workspace role.</p></div><RiShieldUserLine className="size-6 text-foreground-icon-primary" /></div>
        <div className="sec-role-preview"><strong>{previewRole?.name ?? overview?.principal.roleName ?? "Current role"}</strong><span>{previewRole?.roleKey ?? overview?.principal.roleKey}</span><p>Preview only. All data requests continue to use your verified sign-in and server-side permissions.</p>
          <div className="sec-role-grants">{(previewRole?.permissions ?? []).slice(0, 12).map(permission => <Chip key={permission} variant="caption" color="neutral">{permission}</Chip>)}{!previewRole?.permissions.length && <span className="text-caption-1-regular text-text-tertiary">No permissions have been configured for preview.</span>}</div>
        </div>
      </section>
    </div>
    </>}
    <section className="sec-pillar-grid mt-5" aria-label="Security module pillars">{securityGroups.map(group => <div className="sec-pillar-card" key={group.title}><h2>{group.title}</h2>{group.sections.filter(item => availableSections.includes(item)).map(item => <button key={item} onClick={() => onNavigate(item as SecuritySection)}><span>{item}</span><RiArrowRightSLine className="size-4" /></button>)}</div>)}</section>
  </div>;
}
