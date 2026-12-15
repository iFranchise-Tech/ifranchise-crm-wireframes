import "server-only";
import type { PoolClient } from "pg";
import type { SecurityPrincipal } from "./database";

const sensitive = /email|phone|mobile|address|birth|salary|compensation|password|secret|token|ssn|tax.?id|bank.?account/i;
function safeAuditValue(value: unknown, key = ""): unknown {
  if (sensitive.test(key)) return value == null || value === "" ? value : "[redacted]";
  if (Array.isArray(value)) return value.map(item => safeAuditValue(item));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([field, child]) => [field, safeAuditValue(child, field)]));
  return value;
}

export function jsonDiff(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const diff: Record<string, { before?: unknown; after?: unknown }> = {};
  for (const key of keys) {
    if (JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key])) {
      diff[key] = {
        ...(key in (before ?? {}) ? { before: safeAuditValue(before?.[key], key) } : {}),
        ...(key in (after ?? {}) ? { after: safeAuditValue(after?.[key], key) } : {}),
      };
    }
  }
  return diff;
}

export async function auditLogInterceptor(
  client: PoolClient,
  principal: SecurityPrincipal,
  requestId: string,
  input: { action: string; resourceType: string; resourceId?: string | null; before?: Record<string, unknown> | null; after?: Record<string, unknown> | null; outcome?: "succeeded" | "rejected" },
) {
  const before = input.before ? safeAuditValue(input.before) as Record<string, unknown> : null;
  const after = input.after ? safeAuditValue(input.after) as Record<string, unknown> : null;
  await client.query(
    `INSERT INTO security_audit_logs (tenant_id,actor_id,session_id,action,resource_type,resource_id,request_id,outcome,before_state,after_state)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb)`,
    [principal.tenantId, principal.userId, principal.sessionId, input.action, input.resourceType, input.resourceId ?? null, requestId, input.outcome ?? "succeeded", before ? JSON.stringify(before) : null, JSON.stringify(jsonDiff(before, after))],
  );
}
