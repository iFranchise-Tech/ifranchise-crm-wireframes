# Data Management & Security integration contract

The module currently runs through the mock repository only. Set `NEXT_PUBLIC_SECURITY_DATA_PROVIDER=mock` (the default) for local use. The selector accepts `supabase` and `api` as future adapter names, but deliberately fails closed until those adapters are implemented. This is not production authorization, audit storage, MFA, backup verification, or secure file storage. Never put credentials or real sensitive data in this browser demo.

## Architecture

- `types.ts`: shared section, record, role, audit and import contracts.
- `services/security-service.ts`: CSV parsing/export safety, input validation, mock permission evaluation and duplicate merge orchestration.
- `repositories/security-repository.ts`: async provider boundary used by the UI hook.
- `repositories/mock/`: localStorage-backed development implementation with deterministic seeds and reset.
- `repositories/adapters/`: adapter implementation notes; no connected provider exists yet.
- `hooks/use-security-data.ts`: loads and mutates records through the factory; components do not read fixture arrays.

Repository methods return promises to match a network-backed implementation. A future provider should map those methods to authenticated server endpoints or Supabase RPCs, not directly expose privileged tables to the browser.

## Proposed entities and relationships

Use UUID primary keys in a connected database; keep current human-readable IDs as unique display references only.

| Entity | Important fields | Relationships |
| --- | --- | --- |
| `crm_records` | `id`, `entity_type`, `display_ref`, `payload`, `owner_id`, `brand_id`, `classification`, timestamps, `merged_into_id`, `deleted_at` | self-reference for merges; links to activities, files and jobs |
| `crm_record_links` | `id`, `source_record_id`, `target_record_id`, `relationship_type`, timestamps | foreign keys to `crm_records`; enables safe reparenting and history retention |
| `duplicate_candidates` | `id`, `left_record_id`, `right_record_id`, match signals, confidence, status, reviewer, timestamps | references records; never merge automatically |
| `merge_history` | `id`, primary/secondary record IDs, actor, reason, before/after snapshots, timestamps | references records and immutable audit event |
| `import_jobs` / `import_rows` | uploader, file metadata, mapping, counts, row errors, status, idempotency key | row results reference imported records where applicable |
| `export_jobs` | requester, scope, filter, allowed fields, format, status, expiry, object key | authorized server-generated export; time-limited download |
| `roles` / `permissions` / `role_permissions` | stable role and permission keys, scope and assignment metadata | many-to-many grants; changes require an audit trail |
| `record_access_grants` | subject, record or scope, access level, expiry, grantor | scoped access exceptions with explicit expiry |
| `security_sessions` | provider subject, device metadata, last activity, status, MFA metadata | user identity reference; never store session tokens or recovery secrets |
| `documents` | safe metadata, storage key, classification, linked record, checksum, retention date | private Storage object; access through signed server-side authorization |
| `sensitive_field_policies` | entity/field, purpose, visibility and export rules | policy metadata only; sensitive values remain in protected business tables |
| `retention_policies` / `retention_requests` | category, duration, legal hold, request state, reviewer | requests are reviewed; deletion is a server-side job |
| `audit_events` | actor, action, resource, outcome, request ID, timestamp, redacted before/after | append-only; no client update/delete |
| `security_incidents` | type, severity, description, owner, state, timestamps | optional audit events and affected record links |
| `backup_runs` / `recovery_requests` | provider run reference, verified metadata, state, reviewer | records provider evidence; never imply a mock row is a real backup |
| `sync_jobs` / `sync_events` | provider, idempotency key, cursor, attempts, error code, state | retryable jobs with conflict checks and immutable attempt history |
| `privacy_requests` | subject reference, request type, lawful basis, state, reviewer, due date | connects to retention and deletion workflow |

All business tables should use `created_at`, `updated_at`, and an organization/tenant key. Apply tenant-scoped foreign keys and indexes for tenant, owner, entity type, status, timestamps, and idempotency keys.

## API and job contracts

Expose authenticated endpoints equivalent to `load`, `create`, `update`, `remove`, `appendAudit`, and `reset` only for local mock mode. Production reset must not exist. Production endpoints should accept a request ID and idempotency key where mutation/retry may be repeated, return the persisted entity plus a version/ETag, and return structured validation and permission errors. The current `OperationResult<T>` is the UI result envelope; a future wire response should add `requestId`, `code`, and field-level errors.

Suggested background job payloads:

- Import: `{ jobId, tenantId, actorId, objectKey, mapping, duplicatePolicy, idempotencyKey }`.
- Export: `{ jobId, tenantId, actorId, scope, filter, allowedFields, format, expiresAt }`.
- Sync: `{ jobId, tenantId, provider, cursor, idempotencyKey, expectedVersion }`.
- Retention: `{ requestId, tenantId, recordIds, policyVersion, legalHoldCheck, approverId }`.
- Backup/recovery: provider references and approval evidence only; execution belongs to the infrastructure provider.

Jobs must be retry-safe, scoped to a tenant, observable by state, and append audit events on state transitions. Never include raw credentials, access tokens, full payment data, or unnecessary PII in job metadata or logs.

## Supabase preparation (not applied)

When a backend is explicitly connected, create the tables above in reviewed migrations and enforce Row Level Security on every tenant table. Derive the user and tenant from verified server-side claims; never trust a client-supplied role, owner, tenant, or permission. Policies should default deny and cover `SELECT`, `INSERT`, `UPDATE`, and `DELETE` separately. Require assigned-record/team/brand scope in policies or trusted RPCs. Keep `audit_events` append-only and write audit events from trusted server code or database triggers. Restrict role and grant changes to an authorized administrative service; require explicit approval for merges, exports, retention, deletion, and recovery. Test cross-tenant reads/writes, revoked roles, expired grants, and linked-record reparenting before enabling RLS in production.

Create a private Storage bucket such as `crm-secure-documents`; disable public listing and public URLs. Store only object keys in `documents`. Authorize upload/download through server-side checks and short-lived signed URLs; enforce file size/type validation, malware scanning, retention and deletion rules, and audit every access. Do not put document content or signed URLs in localStorage.

No migrations, API connections, auth integrations, or bucket changes have been executed for this implementation.
