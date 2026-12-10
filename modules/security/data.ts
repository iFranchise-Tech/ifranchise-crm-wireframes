import type { SecuritySection } from "./types";
export { securityProfiles } from "./types";
export type { SecurityProfile, SecurityRecord, SecuritySection } from "./types";

export const securityGroups: { title: string; sections: SecuritySection[] }[] = [
  { title: "Data Management", sections: ["Data Directory", "Duplicate Management", "Data Merge & Corrections", "Import Management", "Export Management"] },
  { title: "Access Control", sections: ["Role-Based Access", "Record-Level Restrictions", "Authentication & Sessions"] },
  { title: "Data Protection", sections: ["File & Document Security", "Sensitive Data Protection", "Data Retention & Deletion"] },
  { title: "Audit & Monitoring", sections: ["Audit Logs", "Security Monitoring", "Security Incidents"] },
  { title: "Data Reliability", sections: ["Backup & Recovery", "Data Synchronization"] },
  { title: "Privacy & Compliance", sections: ["Privacy & Compliance"] },
];

export const sectionDescriptions: Record<SecuritySection, string> = {
  Overview: "Data quality, access, security and reliability across the CRM.",
  "Data Directory": "Find core CRM entities and understand their relationships and ownership.",
  "Duplicate Management": "Review possible contact matches without merging legitimate enquiries or opportunities.",
  "Data Merge & Corrections": "Review proposed contact changes and preserve every linked business record.",
  "Import Management": "Validate files and records before an authorized import is confirmed.",
  "Export Management": "Scope, review and record authorized data exports.",
  "Role-Based Access": "Review module and action permissions by role.",
  "Record-Level Restrictions": "Preview the data boundaries applied to each CRM role.",
  "Authentication & Sessions": "Monitor access history and active sessions without exposing credentials.",
  "File & Document Security": "Review protected files, their linked records and access classification.",
  "Sensitive Data Protection": "Track sensitive fields, approved purposes and restricted access.",
  "Data Retention & Deletion": "Review retention windows and authorized archive or deletion requests.",
  "Audit Logs": "Search the read-only history of important data and security operations.",
  "Security Monitoring": "Review signals that may need an administrator’s attention.",
  "Security Incidents": "Assign investigations and track incidents through resolution.",
  "Backup & Recovery": "Verify backup evidence and review controlled recovery requests.",
  "Data Synchronization": "Monitor sync status and retry eligible events without overwriting newer data.",
  "Privacy & Compliance": "Manage privacy requests, purposes and data handling responsibilities.",
};

