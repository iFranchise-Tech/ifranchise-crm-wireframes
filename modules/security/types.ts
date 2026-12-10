export type SecuritySection =
  | "Overview" | "Data Directory" | "Duplicate Management" | "Data Merge & Corrections"
  | "Import Management" | "Export Management" | "Role-Based Access"
  | "Record-Level Restrictions" | "Authentication & Sessions" | "File & Document Security"
  | "Sensitive Data Protection" | "Data Retention & Deletion" | "Audit Logs"
  | "Security Monitoring" | "Security Incidents" | "Backup & Recovery"
  | "Data Synchronization" | "Privacy & Compliance";

export type DataSection = Exclude<SecuritySection, "Overview">;
export type SecurityRecord = Record<string, string> & { id: string };
export type SecurityDataset = Record<DataSection, SecurityRecord[]>;

export const securityProfiles = [
  "CEO / Super Admin", "Reporting Manager", "BDA / Sales Employee", "Marketing", "Finance",
  "MIS / Operations", "Brand Administrator", "Brand Representative", "HR", "IT Administrator",
] as const;
export type SecurityProfile = (typeof securityProfiles)[number];

export type AuditEntry = {
  id: string;
  actor: SecurityProfile;
  action: string;
  section: DataSection;
  recordId: string;
  at: string;
  outcome: "Succeeded" | "Rejected";
  before?: SecurityRecord;
  after?: SecurityRecord;
};

export type ImportPreview = {
  headers: string[];
  validRows: Record<string, string>[];
  validRowNumbers: number[];
  invalidRows: { row: number; values: Record<string, string>; errors: string[] }[];
  duplicateRows: number[];
};

export type OperationResult<T> = { ok: true; value: T } | { ok: false; error: string };

export type SecurityQuery = {
  section: DataSection;
  search?: string;
  filters?: Record<string, string>;
  sort?: { field: string; direction: "asc" | "desc" };
  page?: number;
  pageSize?: number;
};

export type SecurityPage<T> = { items: T[]; page: number; pageSize: number; total: number };
export type SecurityApiResponse<T> = {
  data?: T;
  error?: { code: string; message: string; fields?: Record<string, string> };
  requestId?: string;
};
export type SecurityMutation<T> = { value: T; expectedVersion?: string; idempotencyKey?: string; reason?: string };
