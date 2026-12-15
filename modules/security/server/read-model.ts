import "server-only";
import type { PoolClient } from "pg";
import { enforceRBACAndRecordScope, applyFieldLevelSecurity, recordScopePredicate } from "./authorization";
import { SecurityError, type SecurityPrincipal } from "./database";

export const securitySections = [
  "Data Directory", "Duplicate Management", "Data Merge & Corrections", "Import Management", "Export Management",
  "Role-Based Access", "Record-Level Restrictions", "Authentication & Sessions", "File & Document Security",
  "Sensitive Data Protection", "Audit Logs", "Security Monitoring", "Backup & Recovery", "Data Synchronization", "Privacy & Compliance",
] as const;
export type SecurityDataSection = typeof securitySections[number];
export type SecurityDataset = Record<SecurityDataSection, Array<Record<string, string> & { id: string }>>;
export const moduleForSection: Record<SecurityDataSection, string> = {
  "Data Directory": "data_directory", "Duplicate Management": "duplicate_management", "Data Merge & Corrections": "data_merge_corrections",
  "Import Management": "import_management", "Export Management": "export_management", "Role-Based Access": "role_based_access",
  "Record-Level Restrictions": "record_level_restrictions", "Authentication & Sessions": "authentication_sessions",
  "File & Document Security": "file_document_security", "Sensitive Data Protection": "sensitive_data_protection",
  "Audit Logs": "audit_logs", "Security Monitoring": "security_monitoring", "Backup & Recovery": "backup_recovery",
  "Data Synchronization": "data_synchronization", "Privacy & Compliance": "privacy_compliance",
};
function asString(value: unknown) { return value == null ? "" : typeof value === "string" ? value : typeof value === "object" ? JSON.stringify(value) : String(value); }
function makeRow(id: unknown, data: Record<string, unknown>) { return { id: asString(id), ...Object.fromEntries(Object.entries(data).map(([key, value]) => [key, asString(value)])) }; }
function moduleScopePredicate() { return `(current_setting('app.role_key',true)='tenant_admin' OR m.owner_id IN (WITH RECURSIVE report_tree(user_id) AS (SELECT current_setting('app.user_id',true) UNION SELECT p.user_id FROM security_principals p JOIN report_tree t ON p.tenant_id=current_setting('app.tenant_id',true) AND p.manager_user_id=t.user_id WHERE p.status='active') SELECT user_id FROM report_tree))`; }

export async function loadSecurityDataset(client: PoolClient, principal: SecurityPrincipal, allowed: SecurityDataSection[]): Promise<SecurityDataset> {
  const dataset = Object.fromEntries(securitySections.map(section => [section, []])) as unknown as SecurityDataset;
  for (const section of allowed) await enforceRBACAndRecordScope(client, principal, moduleForSection[section], "read");
  const has = (section: SecurityDataSection) => allowed.includes(section);
  if (has("Data Directory")) {
    const result = await client.query<any>(`SELECT r.id,r.display_ref,r.entity_type,r.payload,r.owner_id,r.brand_id,r.classification,r.version,r.created_at,r.updated_at,r.deleted_at,r.merged_into_id FROM crm_records r WHERE r.tenant_id=$1 AND ${recordScopePredicate("r")} ORDER BY r.updated_at DESC LIMIT 500`, [principal.tenantId]);
    dataset["Data Directory"] = await Promise.all(result.rows.map(async row => makeRow(row.id, { Reference: row.display_ref, Entity: row.entity_type, ...(await applyFieldLevelSecurity(client, principal, row.entity_type, row.payload, "read")), Owner: row.owner_id, Brand: row.brand_id, Classification: row.classification, Version: row.version, "Created at": row.created_at, "Updated at": row.updated_at, Status: row.deleted_at ? "Deleted" : row.merged_into_id ? "Merged" : "Active" })));
  }
  if (has("Duplicate Management")) {
    const result = await client.query<any>(`SELECT d.id,d.left_record_id,d.right_record_id,d.score,d.signals,d.state,d.created_at,l.display_ref AS left_ref,l.payload AS left_payload,r.display_ref AS right_ref,r.payload AS right_payload FROM security_duplicate_candidates d JOIN crm_records l ON l.tenant_id=d.tenant_id AND l.id=d.left_record_id JOIN crm_records r ON r.tenant_id=d.tenant_id AND r.id=d.right_record_id WHERE d.tenant_id=$1 AND ${recordScopePredicate("l")} AND ${recordScopePredicate("r")} ORDER BY d.score DESC,d.created_at DESC LIMIT 500`, [principal.tenantId]);
    dataset["Duplicate Management"] = result.rows.map(row => makeRow(row.id, { Contact: asString(row.left_payload.Name ?? row.left_ref), "Potential match": row.right_ref, "Master ID": row.left_record_id, "Duplicate ID": row.right_record_id, "Matching fields": row.signals, Confidence: row.score, Status: row.state, "Created at": row.created_at }));
  }
  if (has("Data Merge & Corrections")) {
    const result = await client.query<any>(`SELECT h.id,h.master_record_id,h.duplicate_record_id,h.actor_id,h.reason,h.before_state,h.after_state,h.created_at,m.display_ref AS master_ref,d.display_ref AS duplicate_ref FROM security_merge_history h JOIN crm_records m ON m.tenant_id=h.tenant_id AND m.id=h.master_record_id JOIN crm_records d ON d.tenant_id=h.tenant_id AND d.id=h.duplicate_record_id WHERE h.tenant_id=$1 ORDER BY h.created_at DESC LIMIT 500`, [principal.tenantId]);
    dataset["Data Merge & Corrections"] = result.rows.map(row => makeRow(row.id, { Contact: row.master_ref, Primary: row.master_record_id, Merged: row.duplicate_ref, Reason: row.reason, "Performed by": row.actor_id, "Before state": row.before_state, "After state": row.after_state, "Updated at": row.created_at, Status: "Completed" }));
  }
  if (has("Import Management")) {
    const result = await client.query<any>("SELECT id,entity_type,object_key,state,total_rows,accepted_rows,rejected_rows,created_at,updated_at FROM security_import_jobs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 500", [principal.tenantId]);
    dataset["Import Management"] = result.rows.map(row => makeRow(row.id, { File: row.object_key, Module: row.entity_type, Records: row.total_rows, Errors: row.rejected_rows, "Rows imported": row.accepted_rows, Status: row.state, "Updated at": row.updated_at }));
  }
  if (has("Export Management")) {
    const result = await client.query<any>("SELECT id,entity_type,allowed_fields,format,row_limit,state,expires_at,created_at FROM security_export_jobs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 500", [principal.tenantId]);
    dataset["Export Management"] = result.rows.map(row => makeRow(row.id, { Scope: row.entity_type, Fields: row.allowed_fields, Format: row.format, "Row limit": row.row_limit, Status: row.state, "Expires at": row.expires_at, "Created at": row.created_at }));
  }
  if (has("Role-Based Access")) {
    const result = await client.query<any>(`SELECT r.id,r.name,r.role_key,r.parent_role_id,COALESCE(string_agg(p.module_key||':'||p.action_key,', ' ORDER BY p.module_key,p.action_key) FILTER (WHERE p.allowed),'') AS permissions FROM security_roles r LEFT JOIN security_role_permissions p ON p.tenant_id=r.tenant_id AND p.role_id=r.id WHERE r.tenant_id=$1 GROUP BY r.id ORDER BY r.name`, [principal.tenantId]);
    dataset["Role-Based Access"] = result.rows.map(row => makeRow(row.id, { Role: row.name, Key: row.role_key, Scope: row.parent_role_id ? "Inherited" : "Workspace", Permissions: row.permissions || "No explicit permissions" }));
  }
  if (has("Record-Level Restrictions")) {
    const result = await client.query<any>("SELECT id,record_id,entity_type,subject_role_id,subject_user_id,access_level,expires_at,created_by,created_at FROM security_sharing_rules WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 500", [principal.tenantId]);
    dataset["Record-Level Restrictions"] = result.rows.map(row => makeRow(row.id, { Record: row.record_id, Entity: row.entity_type, Role: row.subject_role_id, User: row.subject_user_id, Access: row.access_level, "Expires at": row.expires_at, "Assigned by": row.created_by, "Created at": row.created_at }));
  }
  if (has("Authentication & Sessions")) {
    const result = await client.query<any>(`SELECT session_id,user_id,device_label,last_seen_at,mfa_verified_at,revoked_at,created_at FROM security_sessions WHERE tenant_id=$1 ${principal.roleKey === "tenant_admin" ? "" : "AND user_id=$2"} ORDER BY last_seen_at DESC LIMIT 500`, principal.roleKey === "tenant_admin" ? [principal.tenantId] : [principal.tenantId, principal.userId]);
    dataset["Authentication & Sessions"] = result.rows.map(row => makeRow(row.session_id, { User: row.user_id, Device: row.device_label, "Last active": row.last_seen_at, MFA: row.mfa_verified_at ? "Verified" : "Not recorded", Status: row.revoked_at ? "Revoked" : "Active", "Created at": row.created_at }));
  }
  if (has("File & Document Security")) {
    const result = await client.query<any>("SELECT id,record_id,owner_id,original_name,detected_mime,size_bytes,classification,scan_state,created_at FROM security_documents WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 500", [principal.tenantId]);
    dataset["File & Document Security"] = result.rows.map(row => makeRow(row.id, { Record: row.record_id, Owner: row.owner_id, File: row.original_name, Type: row.detected_mime, Size: row.size_bytes, Classification: row.classification, "Scan status": row.scan_state, "Created at": row.created_at }));
  }
  if (has("Sensitive Data Protection")) {
    const result = await client.query<any>("SELECT fp.role_id,r.name AS role_name,fp.entity_type,fp.field_key,fp.visibility,fp.mask_pattern FROM security_field_policies fp JOIN security_roles r ON r.tenant_id=fp.tenant_id AND r.id=fp.role_id WHERE fp.tenant_id=$1 ORDER BY fp.entity_type,fp.field_key LIMIT 1000", [principal.tenantId]);
    dataset["Sensitive Data Protection"] = result.rows.map(row => makeRow(`${row.role_id}:${row.entity_type}:${row.field_key}`, { Role: row.role_name, Entity: row.entity_type, Field: row.field_key, Visibility: row.visibility, Mask: row.mask_pattern ?? "Default" }));
  }
  if (has("Audit Logs")) {
    const result = await client.query<any>("SELECT id,actor_id,action,resource_type,resource_id,request_id,outcome,before_state,after_state,created_at FROM security_audit_logs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 500", [principal.tenantId]);
    dataset["Audit Logs"] = result.rows.map(row => makeRow(row.id, { User: row.actor_id, Module: row.resource_type, Record: row.resource_id, Action: row.action, "Previous value": row.before_state, "New value": row.after_state, "Date and time": row.created_at, Result: row.outcome, "Request ID": row.request_id }));
  }
  if (has("Security Monitoring")) {
    const result = await client.query<any>(`SELECT id,incident_type AS type,severity,description,state AS status,owner_id,related_record_id,created_at,updated_at FROM security_incidents WHERE tenant_id=$1 UNION ALL SELECT id::text,COALESCE(payload->>'Type','Security signal'),COALESCE(payload->>'Severity','medium'),COALESCE(payload->>'Description',''),COALESCE(payload->>'Status','open'),owner_id,NULL,created_at,updated_at FROM security_module_records m WHERE tenant_id=$1 AND module_key='security_monitoring' AND deleted_at IS NULL ${principal.roleKey === "tenant_admin" ? "" : `AND ${moduleScopePredicate()}`} ORDER BY created_at DESC LIMIT 500`, [principal.tenantId]);
    dataset["Security Monitoring"] = result.rows.map(row => makeRow(row.id, { Type: row.type, Severity: row.severity, Description: row.description, Status: row.status, Owner: row.owner_id, Record: row.related_record_id, "Created at": row.created_at, "Updated at": row.updated_at }));
  }
  if (has("Backup & Recovery")) {
    const result = await client.query<any>("SELECT id,provider_run_ref,snapshot_at,encryption_algorithm,checksum,verified_at,evidence FROM security_backup_runs WHERE tenant_id=$1 ORDER BY snapshot_at DESC LIMIT 500", [principal.tenantId]);
    dataset["Backup & Recovery"] = result.rows.map(row => makeRow(row.id, { Backup: row.provider_run_ref, "Snapshot at": row.snapshot_at, Encryption: row.encryption_algorithm, Checksum: row.checksum, Verification: row.verified_at ? "Verified" : "Pending", Evidence: row.evidence, Status: row.verified_at ? "Verified" : "Review" }));
  }
  if (has("Data Synchronization")) {
    const result = await client.query<any>("SELECT id,provider,record_id,state,attempt_count,next_attempt_at,last_error_code,created_at,updated_at FROM security_sync_jobs WHERE tenant_id=$1 ORDER BY updated_at DESC LIMIT 500", [principal.tenantId]);
    dataset["Data Synchronization"] = result.rows.map(row => makeRow(row.id, { Service: row.provider, Record: row.record_id, Status: row.state, Attempts: row.attempt_count, "Next retry": row.next_attempt_at, Error: row.last_error_code, "Created at": row.created_at, "Updated at": row.updated_at }));
  }
  if (has("Privacy & Compliance")) {
    const [requests, policies] = await Promise.all([
      client.query<any>("SELECT id,subject_record_id,request_type,lawful_basis,status,due_at,reviewed_by,completed_at,created_at FROM security_privacy_requests WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 500", [principal.tenantId]),
      client.query<any>("SELECT id,entity_type,retention_days,action,enabled,legal_hold_required,updated_at FROM security_retention_policies WHERE tenant_id=$1", [principal.tenantId]),
    ]);
    dataset["Privacy & Compliance"] = [
      ...requests.rows.map(row => makeRow(row.id, { Request: row.request_type, Record: row.subject_record_id, Basis: row.lawful_basis, Status: row.status, "Due at": row.due_at, "Reviewed by": row.reviewed_by, "Completed at": row.completed_at, "Created at": row.created_at })),
      ...policies.rows.map(row => makeRow(row.id, { Request: "Retention policy", Entity: row.entity_type, "Retention days": row.retention_days, Action: row.action, Status: row.enabled ? "Active" : "Disabled", "Updated at": row.updated_at })),
    ];
  }
  return dataset;
}

export async function loadSecurityOverview(client: PoolClient, principal: SecurityPrincipal, allowed: SecurityDataSection[]) {
  const counts: Record<string, number> = {};
  if (allowed.includes("Data Directory")) counts.records = Number((await client.query("SELECT count(*) FROM crm_records WHERE tenant_id=$1 AND deleted_at IS NULL", [principal.tenantId])).rows[0].count);
  if (allowed.includes("Duplicate Management")) counts.duplicates = Number((await client.query("SELECT count(*) FROM security_duplicate_candidates WHERE tenant_id=$1 AND state='pending'", [principal.tenantId])).rows[0].count);
  if (allowed.includes("Import Management")) counts.imports = Number((await client.query("SELECT count(*) FROM security_import_jobs WHERE tenant_id=$1 AND state IN ('queued','processing')", [principal.tenantId])).rows[0].count);
  if (allowed.includes("Export Management")) counts.exports = Number((await client.query("SELECT count(*) FROM security_export_jobs WHERE tenant_id=$1", [principal.tenantId])).rows[0].count);
  if (allowed.includes("Security Monitoring")) counts.incidents = Number((await client.query("SELECT count(*) FROM security_incidents WHERE tenant_id=$1 AND state IN ('open','investigating')", [principal.tenantId])).rows[0].count);
  if (allowed.includes("Data Synchronization")) counts.failedSyncs = Number((await client.query("SELECT count(*) FROM security_sync_jobs WHERE tenant_id=$1 AND state='failed'", [principal.tenantId])).rows[0].count);
  if (allowed.includes("Authentication & Sessions")) counts.activeSessions = Number((await client.query("SELECT count(*) FROM security_sessions WHERE tenant_id=$1 AND revoked_at IS NULL", [principal.tenantId])).rows[0].count);
  if (allowed.includes("Privacy & Compliance")) counts.privacyRequests = Number((await client.query("SELECT count(*) FROM security_privacy_requests WHERE tenant_id=$1 AND status IN ('pending','approved','processing')", [principal.tenantId])).rows[0].count);
  const role = await client.query<{ name: string; role_key: string }>("SELECT name,role_key FROM security_roles WHERE tenant_id=$1 AND id=$2", [principal.tenantId, principal.roleId]);
  let roles = [{ id: principal.roleId, name: role.rows[0]?.name ?? principal.roleKey, roleKey: principal.roleKey, permissions: [] as string[] }];
  if (allowed.includes("Role-Based Access")) {
    const available = await client.query<any>(`SELECT r.id,r.name,r.role_key,COALESCE(array_agg(DISTINCT p.module_key||':'||p.action_key) FILTER (WHERE p.allowed),'{}') AS permissions FROM security_roles r LEFT JOIN security_role_permissions p ON p.tenant_id=r.tenant_id AND p.role_id=r.id WHERE r.tenant_id=$1 GROUP BY r.id ORDER BY r.name`, [principal.tenantId]);
    roles = available.rows.map(row => ({ id: row.id, name: row.name, roleKey: row.role_key, permissions: row.permissions }));
  }
  return { counts, principal: { userId: principal.userId, roleId: principal.roleId, roleKey: principal.roleKey, roleName: role.rows[0]?.name ?? principal.roleKey }, roles, generatedAt: new Date().toISOString() };
}

export function parseSecuritySection(value: string | null): SecurityDataSection | null {
  return securitySections.find(section => section === value) ?? null;
}
