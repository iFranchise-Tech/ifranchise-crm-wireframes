import type { Enquiry } from "../types";
import { initialEnquiries } from "../data";
import type { ActiveCrmProfile } from "@/modules/screen-library/lib/table-columns";

const directoryStorageKey = "ifranchise-lead-directory:v1";
const uidRegistryStorageKey = "ifranchise-lead-uid-registry:v1";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createUid() {
  return crypto.randomUUID();
}

function parseRecords(value: string | null): Enquiry[] | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every(item => item && typeof item.id === "string" && typeof item.name === "string")
      ? parsed as Enquiry[]
      : null;
  } catch {
    return null;
  }
}

function withUniqueUids(records: Enquiry[]) {
  let registry: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(uidRegistryStorageKey) || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) registry = parsed as Record<string, string>;
  } catch {
    registry = {};
  }

  const seen = new Set<string>();
  const nextRegistry = { ...registry };
  const result = records.map(record => {
    const savedUid = uuidPattern.test(record.uid ?? "") ? record.uid : nextRegistry[record.id];
    const uid = savedUid && uuidPattern.test(savedUid) && !seen.has(savedUid) ? savedUid : createUid();
    seen.add(uid);
    nextRegistry[record.id] = uid;
    return { ...record, uid };
  });

  window.localStorage.setItem(uidRegistryStorageKey, JSON.stringify(nextRegistry));
  return result;
}

export function loadLeadDirectory() {
  const stored = parseRecords(window.localStorage.getItem(directoryStorageKey));
  const records = withUniqueUids(stored ?? initialEnquiries);
  window.localStorage.setItem(directoryStorageKey, JSON.stringify(records));
  return records;
}

export function saveLeadDirectory(records: Enquiry[]) {
  const uniqueRecords = withUniqueUids(records);
  window.localStorage.setItem(directoryStorageKey, JSON.stringify(uniqueRecords));
}

export function leadUrl(uid: string) {
  return `/leads/view/${encodeURIComponent(uid)}`;
}

/** Demo-only access simulation. Replace this check with server authorization when auth is connected. */
export function canDemoProfileAccessLead(profile: ActiveCrmProfile, lead: Enquiry) {
  if (/super.?admin|\badmin\b/i.test(`${profile.title} ${profile.label ?? ""}`)) return true;
  return profile.name.trim().toLocaleLowerCase() === lead.owner.trim().toLocaleLowerCase();
}
