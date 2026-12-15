import "server-only";
import type { PoolClient } from "pg";
import { SecurityError, type SecurityPrincipal } from "./database";

export type SecurityAction = "read" | "create" | "update" | "delete" | "export" | "merge" | "revoke" | "configure" | "approve";
export type FieldVisibility = "editable" | "read_only" | "masked" | "hidden";
const actionMap: Record<SecurityAction, string> = { read: "read", create: "create", update: "update", delete: "delete", export: "export", merge: "merge", revoke: "revoke", configure: "configure", approve: "approve" };
const policyCache = new WeakMap<PoolClient, Map<string, Map<string, { visibility: FieldVisibility; mask_pattern: string | null }>>>();

export async function enforceRBACAndRecordScope(client: PoolClient, principal: SecurityPrincipal, moduleKey: string, action: SecurityAction) {
  const permission = await client.query<{ allowed: boolean }>(
    `WITH RECURSIVE inherited_roles(id) AS (
       SELECT id FROM security_roles WHERE tenant_id=$1 AND id=$2
       UNION SELECT parent.parent_role_id FROM security_roles parent JOIN inherited_roles child ON parent.tenant_id=$1 AND parent.id=child.id WHERE parent.parent_role_id IS NOT NULL
     )
     SELECT COALESCE(bool_or(p.allowed),false) AS allowed FROM security_role_permissions p
     WHERE p.tenant_id=$1 AND p.role_id IN (SELECT id FROM inherited_roles)
       AND p.allowed=true AND (p.module_key=$3 OR p.module_key='*') AND (p.action_key=$4 OR p.action_key='*')`,
    [principal.tenantId, principal.roleId, moduleKey, actionMap[action]],
  );
  if (!permission.rows[0]?.allowed) throw new SecurityError(`Permission denied for ${action} on ${moduleKey}.`, 403, "PERMISSION_DENIED");
}

/** Correlated SQL predicate used by every CRM record query. Ownership includes manager descendants and explicit, unexpired sharing grants. */
export function recordScopePredicate(alias: "r" | "m" | "l" | "d" = "r", requiredAccess: "read" | "edit" = "read") {
  return `(
    current_setting('app.user_id',true) IS NOT NULL AND (
      current_setting('app.role_key',true)='tenant_admin'
      OR ${alias}.owner_id IN (
        WITH RECURSIVE report_tree(user_id) AS (
          SELECT current_setting('app.user_id',true)
          UNION SELECT p.user_id FROM security_principals p JOIN report_tree tree ON p.tenant_id=current_setting('app.tenant_id',true) AND p.manager_user_id=tree.user_id WHERE p.status='active'
        ) SELECT user_id FROM report_tree
      )
      OR EXISTS (
        SELECT 1 FROM security_sharing_rules share
        WHERE share.tenant_id=current_setting('app.tenant_id',true) AND (share.expires_at IS NULL OR share.expires_at>now())
          AND (share.access_level='edit' OR '${requiredAccess}'='read')
          AND (share.subject_user_id=current_setting('app.user_id',true) OR share.subject_role_id=ANY(string_to_array(current_setting('app.role_ids',true),',')::uuid[]))
          AND (share.record_id=${alias}.id OR (share.record_id IS NULL AND (share.entity_type IS NULL OR share.entity_type=${alias}.entity_type)))
      )
    )
  )`;
}

const defaultVisibility = (field: string): FieldVisibility => /password|secret|token|ssn|tax.?id|bank.?account|routing.?number/i.test(field) ? "hidden" : /email|phone|mobile|address|birth|salary|compensation|government.?id/i.test(field) ? "masked" : "editable";
function maskValue(value: unknown, field: string, customMask?: string | null): unknown {
  if (value === null || value === undefined || typeof value !== "string") return value;
  if (customMask && customMask.includes("{last4}")) return `${customMask.replace("{last4}", value.replace(/\D/g, "").slice(-4))}`;
  if (/email/i.test(field)) { const [name, domain] = value.split("@"); return domain ? `${name.slice(0, 1)}•••@${domain}` : "••••"; }
  if (/phone|mobile/i.test(field)) return `••••${value.replace(/\D/g, "").slice(-4)}`;
  return value.length > 4 ? `${"•".repeat(Math.min(12, value.length - 4))}${value.slice(-4)}` : "••••";
}

export async function applyFieldLevelSecurity(client: PoolClient, principal: SecurityPrincipal, entityType: string, value: Record<string, unknown>, mode: "read" | "write"): Promise<Record<string, unknown>> {
  let requestPolicies = policyCache.get(client);
  if (!requestPolicies) { requestPolicies = new Map(); policyCache.set(client, requestPolicies); }
  const cacheKey = `${principal.tenantId}:${principal.roleId}:${entityType}`;
  let policies = requestPolicies.get(cacheKey);
  if (!policies) {
    const configured = await client.query<{ field_key: string; visibility: FieldVisibility; mask_pattern: string | null }>(
      `SELECT fp.field_key,fp.visibility,fp.mask_pattern FROM security_field_policies fp
       WHERE fp.tenant_id=$1 AND fp.entity_type=$2 AND fp.role_id IN (
         WITH RECURSIVE inherited_roles(id) AS (SELECT $3::uuid UNION ALL SELECT r.parent_role_id FROM security_roles r JOIN inherited_roles i ON r.tenant_id=$1 AND r.id=i.id WHERE r.parent_role_id IS NOT NULL) SELECT id FROM inherited_roles
       )`,
      [principal.tenantId, entityType, principal.roleId],
    );
    policies = new Map(configured.rows.map(row => [row.field_key, row]));
    requestPolicies.set(cacheKey, policies);
  }
  const safe: Record<string, unknown> = {};
  for (const [field, fieldValue] of Object.entries(value)) {
    const policy = policies.get(field);
    const visibility = policy?.visibility ?? defaultVisibility(field);
    if (mode === "write") {
      // Default PII masking is a read-time privacy safeguard. Only an explicit
      // field policy may make that field unwritable.
      if (policy && visibility !== "editable") throw new SecurityError(`Field ${field} cannot be changed with the current access policy.`, 403, "FIELD_WRITE_DENIED");
      safe[field] = fieldValue;
      continue;
    }
    if (visibility === "hidden") continue;
    safe[field] = visibility === "masked" ? maskValue(fieldValue, field, policy?.mask_pattern) : fieldValue;
  }
  return safe;
}
