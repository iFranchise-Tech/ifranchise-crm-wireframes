export type SecuritySection =
  | "Overview" | "Data Directory" | "Duplicate Management" | "Data Merge & Corrections"
  | "Import Management" | "Export Management" | "Role-Based Access"
  | "Record-Level Restrictions" | "Authentication & Sessions" | "File & Document Security"
  | "Sensitive Data Protection" | "Audit Logs" | "Security Monitoring" | "Backup & Recovery"
  | "Data Synchronization" | "Privacy & Compliance";

export type DataSection = Exclude<SecuritySection, "Overview">;
export type SecurityRecord = Record<string, string> & { id: string };
export type SecurityDataset = Record<DataSection, SecurityRecord[]>;
export type SecurityRole = { id: string; name: string; roleKey: string; permissions: string[] };
export type SecurityOverview = {
  counts: Record<string, number>;
  principal: { userId: string; roleId: string; roleKey: string; roleName: string };
  roles: SecurityRole[];
  generatedAt: string;
};
export type SecurityApiResponse<T> = { data?: T; error?: { code: string; message: string }; requestId?: string };
