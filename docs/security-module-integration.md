# Data Management & Security backend

The browser workspace reads persisted records from authenticated `/api/security` routes. It contains no seeded record fixtures and never chooses the acting role. Clerk identity and organization claims are resolved server-side; authorization, field filtering, record scope and audit writes run in PostgreSQL transactions.

## Local setup

1. Configure `DATABASE_URL`, Clerk server and publishable keys, and join a Clerk organization.
2. Apply the additive schema with `npm run db:migrate:security-platform`.
3. Start the app. A workspace owner/admin receives the initial `tenant_admin` role from the verified Clerk organization role. Members default to no CRM permissions; an administrator must grant roles and actions before access is available.

The migration is not run by app startup. Use a dedicated PostgreSQL application account that is not a superuser and does not have `BYPASSRLS`. RLS isolates tenant rows through transaction-local `app.tenant_id`. Keep the migration account separate from the runtime account.

## Data and access model

- `crm_records` stores tenant-owned business records in JSONB with optimistic versions, soft-delete timestamps and a self-reference for merged records.
- `security_principals`, `security_roles`, and `security_role_permissions` define reporting and role inheritance. `security_sharing_rules` adds explicit expiring read/edit access.
- `security_field_policies` filters response fields and blocks writes to read-only, masked or hidden fields. Sensitive names are masked or hidden by default.
- Each persistence table is tenant constrained and has RLS enabled and forced. Security request queries also apply server-side permission and reporting-tree/share scope predicates.
- `security_audit_logs` is append-only at the database trigger level. State mutations and audit entries commit in the same transaction. Before/after payloads redact common PII fields.
- `MergeService` locks both source records, checks versions and scope, reparents link/document/sync/import references, soft-deletes the duplicate and writes merge/audit history atomically.
- `SessionSecurityService` stores only session identifiers and device metadata. API requests check revocation state, including existing Clerk-backed Google Calendar routes.
- `ComplianceService` requires approval, checks legal holds, removes PII keys from record payloads and preserves non-PII business metrics.
- `ImportExportService` validates bounded CSV uploads and produces scope-filtered, field-filtered, row-limited CSV exports with audit events.

## Infrastructure that must be connected before production use

The application does not yet have an object-storage bucket, malware scanner, durable worker/queue, backup provider or external MFA/IP-policy provider configured. Document upload/download, asynchronous worker execution, backup creation/restore and external sync adapters must remain disabled until those providers and their credentials are provisioned. The schema records provider evidence and queues where applicable; it does not claim that a provider has run. XLSX parsing is not enabled; imports currently accept CSV only.

The migration is additive and does not seed business records. It creates empty tenant data tables. Do not run production retention, erasure, merge or recovery operations until organization roles, field policies, legal holds and retention policy are reviewed and populated.
