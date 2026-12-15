import type { SecuritySection } from "./types";
export type { SecuritySection, SecurityRecord } from "./types";

export const securityGroups: { title: string; sections: SecuritySection[] }[] = [
  { title: "Data Management", sections: ["Data Directory", "Duplicate Management", "Data Merge & Corrections", "Import Management", "Export Management"] },
  { title: "Access Control", sections: ["Role-Based Access", "Record-Level Restrictions", "Authentication & Sessions"] },
  { title: "Data Protection", sections: ["File & Document Security", "Sensitive Data Protection"] },
  { title: "Audit & Monitoring", sections: ["Audit Logs", "Security Monitoring"] },
  { title: "Data Reliability", sections: ["Backup & Recovery", "Data Synchronization"] },
  { title: "Privacy & Compliance", sections: ["Privacy & Compliance"] },
];

export const sectionDescriptions: Record<SecuritySection, string> = {
  Overview: "Live data quality, access, security and reliability across this workspace.",
  "Data Directory": "Search authorized CRM records and review their ownership, classification and retention state.",
  "Duplicate Management": "Review candidate matches and decide whether records represent the same entity.",
  "Data Merge & Corrections": "Merge records transactionally while preserving linked history and audit evidence.",
  "Import Management": "Validate CSV imports and track accepted and rejected rows.",
  "Export Management": "Create permission-gated, row-limited and audited data exports.",
  "Role-Based Access": "Review the workspace role hierarchy and effective module/action grants.",
  "Record-Level Restrictions": "Review time-limited record sharing and reporting-line scope.",
  "Authentication & Sessions": "Review active workspace sessions and revoke access immediately.",
  "File & Document Security": "Review private document metadata, classifications and malware scan state.",
  "Sensitive Data Protection": "Configure field visibility, masking and write restrictions by role.",
  "Audit Logs": "Search immutable before/after records for security and data changes.",
  "Security Monitoring": "Review open security incidents and assign investigations.",
  "Backup & Recovery": "Review provider-backed encrypted snapshots and controlled recovery requests.",
  "Data Synchronization": "Track external sync attempts and eligible retries.",
  "Privacy & Compliance": "Manage erasure requests, lawful bases, retention policies and legal holds.",
};
