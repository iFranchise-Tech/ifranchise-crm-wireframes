import type { AuditEntry, DataSection, ImportPreview, SecurityProfile, SecurityRecord, SecuritySection } from "../types";
import type { SecurityRepository } from "../repositories/security-repository";

export type PermissionAction = "view" | "create" | "edit" | "delete" | "assign" | "approve" | "revoke" | "export" | "configure" | "administer";

const grants: Record<SecurityProfile, PermissionAction[]> = {
  "CEO / Super Admin": ["view", "create", "edit", "delete", "assign", "approve", "revoke", "export", "configure", "administer"],
  "Reporting Manager": ["view", "create", "edit", "assign", "approve"],
  "BDA / Sales Employee": ["view", "create", "edit"],
  Marketing: ["view", "create", "edit", "export"],
  Finance: ["view", "edit", "approve", "export"],
  "MIS / Operations": ["view", "export"],
  "Brand Administrator": ["view", "create", "edit", "assign"],
  "Brand Representative": ["view"],
  HR: ["view", "create", "edit", "export"],
  "IT Administrator": ["view", "edit", "configure", "revoke"],
};

/** Demo-only policy evaluation for the mock UI. This is not a security boundary. */
export function evaluateMockPermission(profile: SecurityProfile, action: PermissionAction) {
  return grants[profile].includes(action);
}

const viewableSections: Record<SecurityProfile, SecuritySection[]> = {
  "CEO / Super Admin": ["Overview", "Data Directory", "Duplicate Management", "Data Merge & Corrections", "Import Management", "Export Management", "Role-Based Access", "Record-Level Restrictions", "Authentication & Sessions", "File & Document Security", "Sensitive Data Protection", "Data Retention & Deletion", "Audit Logs", "Security Monitoring", "Security Incidents", "Backup & Recovery", "Data Synchronization", "Privacy & Compliance"],
  "Reporting Manager": ["Overview", "Data Directory", "Duplicate Management", "Data Merge & Corrections", "Role-Based Access", "Record-Level Restrictions", "Privacy & Compliance"],
  "BDA / Sales Employee": ["Overview", "Data Directory", "Duplicate Management", "Data Merge & Corrections", "Record-Level Restrictions"],
  Marketing: ["Overview", "Data Directory", "Duplicate Management", "Data Merge & Corrections", "Export Management", "Record-Level Restrictions"],
  Finance: ["Overview", "Data Directory", "Export Management", "Audit Logs", "Record-Level Restrictions"],
  "MIS / Operations": ["Overview", "Data Directory", "Export Management", "Audit Logs", "Data Synchronization", "Record-Level Restrictions"],
  "Brand Administrator": ["Overview", "Data Directory", "Record-Level Restrictions", "File & Document Security"],
  "Brand Representative": ["Overview", "Data Directory", "Record-Level Restrictions"],
  HR: ["Overview", "Data Directory", "Export Management", "Data Retention & Deletion", "Audit Logs", "Privacy & Compliance"],
  "IT Administrator": ["Overview", "Data Directory", "Role-Based Access", "Record-Level Restrictions", "Authentication & Sessions", "File & Document Security", "Sensitive Data Protection", "Data Retention & Deletion", "Audit Logs", "Security Monitoring", "Security Incidents", "Backup & Recovery", "Data Synchronization"],
};

/** Presentation-only navigation scope for the mock interface; never use as server authorization. */
export function canAccessMockSection(profile: SecurityProfile, section: SecuritySection) {
  return viewableSections[profile].includes(section);
}

export function validateRecord(section: DataSection, record: Partial<SecurityRecord>): string[] {
  const errors: string[] = [];
  if (section === "Data Directory") {
    if (!record.Name?.trim()) errors.push("Name is required.");
    if (record.Email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.Email.trim())) errors.push("Enter a valid email address.");
  }
  if (section === "Security Incidents") {
    if (!record.Type?.trim()) errors.push("Incident type is required.");
    if (!record.Description?.trim()) errors.push("Incident description is required.");
  }
  return errors;
}

let auditSequence = 0;
export function makeAuditEntry(actor: SecurityProfile, section: DataSection, recordId: string, action: string, before?: SecurityRecord, after?: SecurityRecord, now = new Date()) : AuditEntry {
  return {
    id: `AUD-${now.getTime()}-${String(++auditSequence).padStart(4, "0")}`,
    actor,
    action,
    section,
    recordId,
    at: now.toISOString(),
    outcome: "Succeeded",
    ...(before ? { before: { ...before } } : {}),
    ...(after ? { after: { ...after } } : {}),
  };
}

export function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    if (char === '"' && quoted && csv[index + 1] === '"') { cell += '"'; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && csv[index + 1] === "\n") index += 1;
      row.push(cell); cell = "";
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

export function prepareCsvImport(csv: string, existing: SecurityRecord[] = []): ImportPreview {
  const rows = parseCsv(csv);
  const headers = (rows[0] ?? []).map(value => value.trim());
  if (!headers.length) throw new Error("The file has no header row.");
  if (headers.some(header => !header) || new Set(headers.map(header => header.toLowerCase())).size !== headers.length) {
    throw new Error("Column names must be present and unique.");
  }
  const nameIndex = headers.findIndex(value => /^(name|full name|contact name)$/i.test(value));
  if (nameIndex < 0) throw new Error("Add a Name or Full Name column before importing contacts.");
  const emailIndex = headers.findIndex(value => /^email$/i.test(value));
  const phoneIndex = headers.findIndex(value => /^(phone|mobile)$/i.test(value));
  const normalizeKeys = (email: string, phone: string) => [email.trim() ? "email:" + email.trim().toLowerCase() : "", phone.replace(/\D/g, "") ? "phone:" + phone.replace(/\D/g, "") : ""].filter(Boolean);
  const existingKeys = new Set(existing.flatMap(row => normalizeKeys(row.Email ?? "", row.Phone ?? row.Mobile ?? "")));
  const validRows: Record<string, string>[] = [];
  const validRowNumbers: number[] = [];
  const invalidRows: ImportPreview["invalidRows"] = [];
  const duplicateRows: number[] = [];
  const seenKeys = new Set<string>();
  rows.slice(1).forEach((values, index) => {
    const record = Object.fromEntries(headers.map((header, headerIndex) => [header, (values[headerIndex] ?? "").trim()]));
    const errors: string[] = [];
    if (values.length > headers.length) errors.push("Row has more values than the header.");
    if (!record[headers[nameIndex]]) errors.push("Name is required.");
    if (emailIndex >= 0 && record[headers[emailIndex]] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record[headers[emailIndex]])) errors.push("Email format is invalid.");
    const rowNumber = index + 2;
    const matchKeys = normalizeKeys(emailIndex >= 0 ? values[emailIndex] ?? "" : "", phoneIndex >= 0 ? values[phoneIndex] ?? "" : "");
    const duplicateValue = matchKeys.find(value => existingKeys.has(value) || seenKeys.has(value));
    if (duplicateValue) duplicateRows.push(rowNumber);
    matchKeys.forEach(value => seenKeys.add(value));
    if (errors.length) invalidRows.push({ row: rowNumber, values: record, errors });
    else { validRows.push(record); validRowNumbers.push(rowNumber); }
  });
  return { headers, validRows, validRowNumbers, invalidRows, duplicateRows };
}

function csvSafe(value: string) {
  const safe = /^[\s\u0000-]*[=+@\-]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function exportCsv(records: SecurityRecord[], fields = [...new Set(records.flatMap(row => Object.keys(row)))]) {
  return [fields.map(csvSafe).join(","), ...records.map(record => fields.map(field => csvSafe(record[field] ?? "")).join(","))].join("\r\n");
}

export async function mergeDuplicateRecords(repository: Pick<SecurityRepository, "load" | "create" | "update">, actor: SecurityProfile, duplicate: SecurityRecord, primaryId: string) {
  const contacts = await repository.load();
  const primary = contacts["Data Directory"].find(row => row.id === primaryId);
  if (!primary) throw new Error("Choose a primary directory record before merging.");
  const date = new Date().toISOString();
  const merged = { ...primary };
  const missing = Object.fromEntries(Object.entries(duplicate).filter(([key, value]) => key !== "id" && !merged[key] && value));
  const duplicateId = duplicate["Potential match"]?.match(/CON-\d+/)?.[0];
  const secondary = duplicateId ? contacts["Data Directory"].find(row => row.id === duplicateId) : undefined;
  const relationships = [primary.Relationships, secondary?.Relationships, duplicate.Relationships].filter(Boolean).join(" · ");
  const after = { ...merged, ...missing, ...(relationships ? { Relationships: relationships } : {}) };
  await repository.update("Data Directory", primaryId, after, makeAuditEntry(actor, "Data Directory", primaryId, "Duplicate merge · retained blank fields", primary, after));
  if (secondary) {
    const secondaryAfter = { ...secondary, Status: "Merged", "Merged into": primaryId, "Relationships": `${secondary.Relationships ?? "Linked history"} · retained under ${primaryId}` };
    await repository.update("Data Directory", secondary.id, secondaryAfter, makeAuditEntry(actor, "Data Directory", secondary.id, "Contact marked merged · history retained", secondary, secondaryAfter));
    for (const relatedRecord of contacts["Data Directory"].filter(row => row.id !== primaryId && row.id !== secondary.id && row.Relationships?.includes(secondary.id))) {
      const reparented = { ...relatedRecord, Relationships: relatedRecord.Relationships!.replaceAll(secondary.id, primaryId) };
      await repository.update("Data Directory", relatedRecord.id, reparented, makeAuditEntry(actor, "Data Directory", relatedRecord.id, "Relationship reference retained under primary contact", relatedRecord, reparented));
    }
  }
  await repository.update("Duplicate Management", duplicate.id, { Status: "Merged", "Merged into": primaryId }, makeAuditEntry(actor, "Duplicate Management", duplicate.id, "Duplicate pair merged", duplicate, { ...duplicate, Status: "Merged", "Merged into": primaryId }));
  await repository.create("Data Merge & Corrections", {
    id: "", Contact: primary.Name ?? primaryId, Primary: primaryId, Merged: duplicate["Potential match"] ?? duplicate.id,
    "Linked enquiries": primary["Linked enquiries"] ?? "Retained", "Activity history": primary["Activity history"] ?? "Retained",
    "Performed by": actor, "Updated at": date, Status: "Completed",
  }, makeAuditEntry(actor, "Data Merge & Corrections", primaryId, "Merge history created", undefined, after));
  return after;
}
