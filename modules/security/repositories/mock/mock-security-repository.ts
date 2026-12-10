import { securityGroups } from "../../data";
import { mockStorageKey } from "../../config/provider";
import { securitySeeds } from "../../mocks/fixtures";
import type { AuditEntry, DataSection, SecurityDataset, SecurityQuery, SecurityRecord } from "../../types";
import type { SecurityRepository } from "../security-repository";

const sections = securityGroups.flatMap(group => group.sections) as DataSection[];
const initial: SecurityDataset = Object.fromEntries(sections.map(section => [section, securitySeeds[section].map(row => ({ ...row }))])) as SecurityDataset;
let memory: SecurityDataset = clone(initial);
let audit: AuditEntry[] = [];

function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function validDataset(value: unknown): value is SecurityDataset {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  return sections.every(section => Array.isArray(data[section]) && (data[section] as unknown[]).every(row => !!row && typeof row === "object" && typeof (row as SecurityRecord).id === "string"));
}
function read(): SecurityDataset {
  if (typeof window === "undefined") return clone(memory);
  try {
    const serialized = window.localStorage.getItem(mockStorageKey);
    const parsed = serialized ? JSON.parse(serialized) as { version?: number; data?: unknown; audit?: unknown } : null;
    if (parsed?.version === 1 && validDataset(parsed.data)) {
      memory = clone(parsed.data);
      memory["Data Directory"].forEach(row => {
        const fixture = initial["Data Directory"].find(item => item.id === row.id && item.Entity === "Contacts");
        if (fixture) {
          row.Email ||= fixture.Email ?? "";
          row.Phone ||= fixture.Phone ?? "";
        }
      });
      audit = Array.isArray(parsed.audit) ? parsed.audit as AuditEntry[] : [];
    } else {
      memory = clone(initial);
      audit = [];
      persist();
    }
  } catch {
    memory = clone(initial);
    audit = [];
  }
  return clone(memory);
}
function persist() {
  if (typeof window === "undefined") return;
  const safe = clone(memory);
  safe["Data Directory"].forEach((row, index) => {
    if (row.Entity === "Contacts") {
      const fixture = initial["Data Directory"].find(item => item.id === row.id && item.Entity === "Contacts");
      row.Name = `Sample contact ${index + 1}`;
      // Keep only unchanged example.com fixture identifiers; imported or edited contact values never persist.
      if (!fixture || row.Email !== fixture.Email || row.Phone !== fixture.Phone) {
        delete row.Email;
        delete row.Phone;
        delete row.Mobile;
      }
      row.Owner = "Demo owner";
    }
  });
  try { window.localStorage.setItem(mockStorageKey, JSON.stringify({ version: 1, data: safe, audit })); } catch { /* Private browsing/quota errors leave this session usable. */ }
}
function nextId(section: DataSection) {
  const prefix = memory[section][0]?.id.replace(/[0-9]+$/, "") || "REC-";
  const last = Math.max(0, ...memory[section].map(row => Number(row.id.match(/(\d+)$/)?.[1] ?? 0)));
  return `${prefix}${String(last + 1).padStart(3, "0")}`;
}
function redact(record?: SecurityRecord, section?: DataSection): SecurityRecord | undefined {
  if (!record) return undefined;
  return Object.fromEntries(Object.entries(record).map(([key, value]) => {
    if (/email/i.test(key) && value.includes("@")) return [key, "[redacted email]"];
    if (section === "Data Directory" && key === "Name") return [key, "[redacted contact name]"];
    if (/phone|mobile/i.test(key) && value.replace(/\D/g, "").length >= 7) return [key, `••••${value.replace(/\D/g, "").slice(-2)}`];
    if (/pan|tax id|token|password|secret/i.test(key)) return [key, "[redacted]"];
    return [key, value];
  })) as SecurityRecord;
}
function recordAudit(entry: AuditEntry) {
  if (entry.section === "Audit Logs") return;
  const safeEntry = { ...entry, before: redact(entry.before, entry.section), after: redact(entry.after, entry.section) };
  audit = [safeEntry, ...audit].slice(0, 500);
  memory["Audit Logs"] = [
    { id: safeEntry.id, User: safeEntry.actor, Module: safeEntry.section, Record: safeEntry.recordId, Action: safeEntry.action,
      "Previous value": safeEntry.before ? JSON.stringify(safeEntry.before) : "—",
      "New value": safeEntry.after ? JSON.stringify(safeEntry.after) : "—", "Date and time": safeEntry.at,
      "IP · device": "Local development", Result: safeEntry.outcome },
    ...memory["Audit Logs"],
  ].slice(0, 500);
}

export function createMockSecurityRepository(): SecurityRepository {
  return {
    async load() { return read(); },
    async query(request: SecurityQuery) {
      let rows = read()[request.section];
      if (request.search?.trim()) {
        const search = request.search.trim().toLocaleLowerCase();
        rows = rows.filter(row => Object.values(row).some(value => value.toLocaleLowerCase().includes(search)));
      }
      for (const [field, value] of Object.entries(request.filters ?? {})) {
        if (value) rows = rows.filter(row => (row[field] ?? "").toLocaleLowerCase().includes(value.toLocaleLowerCase()));
      }
      if (request.sort) {
        const multiplier = request.sort.direction === "asc" ? 1 : -1;
        rows = [...rows].sort((left, right) => (left[request.sort!.field] ?? "").localeCompare(right[request.sort!.field] ?? "") * multiplier);
      }
      const total = rows.length;
      const pageSize = Math.min(100, Math.max(1, request.pageSize ?? 25));
      const page = Math.max(1, request.page ?? 1);
      return { items: rows.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total };
    },
    async create(section, record, entry) {
      read();
      const value = { ...record, id: record.id || nextId(section) };
      memory[section] = [value, ...memory[section]];
      recordAudit({ ...entry, recordId: value.id, after: value });
      persist();
      return clone(value);
    },
    async update(section, id, changes, entry) {
      read();
      if (section === "Audit Logs") throw new Error("Audit entries are read-only.");
      const before = memory[section].find(row => row.id === id);
      if (!before) throw new Error("Record not found.");
      const after = { ...before, ...changes, id };
      memory[section] = memory[section].map(row => row.id === id ? after : row);
      recordAudit({ ...entry, recordId: id, before: clone(before), after: clone(after) });
      persist();
      return clone(after);
    },
    async remove(section, id, entry) {
      read();
      if (section === "Audit Logs") throw new Error("Audit entries are read-only.");
      const before = memory[section].find(row => row.id === id);
      if (!before) throw new Error("Record not found.");
      memory[section] = memory[section].filter(row => row.id !== id);
      recordAudit({ ...entry, recordId: id, before: clone(before) });
      persist();
    },
    async appendAudit(entry) { read(); recordAudit(entry); persist(); },
    async reset() {
      memory = clone(initial);
      audit = [];
      if (typeof window !== "undefined") {
        try { window.localStorage.removeItem(mockStorageKey); } catch { /* keep reset usable in restricted storage contexts */ }
      }
      return clone(memory);
    },
  };
}
