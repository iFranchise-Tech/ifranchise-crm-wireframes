-- Additive PostgreSQL schema for the Data Management & Security platform.
-- Apply with the project migration runner after DATABASE_URL is configured.
CREATE TABLE IF NOT EXISTS security_roles (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  role_key text NOT NULL,
  name text NOT NULL,
  parent_role_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, role_key),
  FOREIGN KEY (tenant_id, parent_role_id) REFERENCES security_roles (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS security_principals (
  tenant_id text NOT NULL,
  user_id text NOT NULL,
  role_id uuid NOT NULL,
  manager_user_id text,
  brand_ids text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id),
  FOREIGN KEY (tenant_id, role_id) REFERENCES security_roles (tenant_id, id),
  FOREIGN KEY (tenant_id, manager_user_id) REFERENCES security_principals (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS security_principals_manager_idx ON security_principals (tenant_id, manager_user_id);

CREATE TABLE IF NOT EXISTS security_role_permissions (
  tenant_id text NOT NULL,
  role_id uuid NOT NULL,
  module_key text NOT NULL,
  action_key text NOT NULL,
  allowed boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant_id, role_id, module_key, action_key),
  FOREIGN KEY (tenant_id, role_id) REFERENCES security_roles (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS security_sharing_rules (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  record_id uuid,
  entity_type text,
  subject_role_id uuid,
  subject_user_id text,
  access_level text NOT NULL CHECK (access_level IN ('read','edit')),
  expires_at timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, subject_role_id) REFERENCES security_roles (tenant_id, id),
  CHECK (record_id IS NOT NULL OR entity_type IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS security_sharing_lookup_idx ON security_sharing_rules (tenant_id, subject_user_id, subject_role_id, expires_at);

CREATE TABLE IF NOT EXISTS crm_records (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  display_ref text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  owner_id text NOT NULL,
  brand_id text,
  classification text NOT NULL DEFAULT 'internal' CHECK (classification IN ('public','internal','confidential','restricted')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  merged_into_id uuid,
  deleted_at timestamptz,
  purge_after timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, entity_type, display_ref),
  FOREIGN KEY (tenant_id, owner_id) REFERENCES security_principals (tenant_id, user_id),
  FOREIGN KEY (tenant_id, merged_into_id) REFERENCES crm_records (tenant_id, id),
  CHECK (merged_into_id IS NULL OR merged_into_id <> id)
);
CREATE INDEX IF NOT EXISTS crm_records_owner_idx ON crm_records (tenant_id, owner_id, entity_type) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_records_brand_idx ON crm_records (tenant_id, brand_id, entity_type) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_records_payload_gin_idx ON crm_records USING gin (payload jsonb_path_ops);
CREATE INDEX IF NOT EXISTS crm_records_deleted_idx ON crm_records (tenant_id, deleted_at) WHERE deleted_at IS NOT NULL;
DO $$ BEGIN
  ALTER TABLE security_sharing_rules ADD CONSTRAINT security_sharing_record_fk FOREIGN KEY (tenant_id, record_id) REFERENCES crm_records (tenant_id, id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS crm_record_links (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  source_record_id uuid NOT NULL,
  target_record_id uuid NOT NULL,
  relationship_type text NOT NULL CHECK (relationship_type IN ('note','deal','task','file','activity','sync','custom')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, source_record_id) REFERENCES crm_records (tenant_id, id),
  FOREIGN KEY (tenant_id, target_record_id) REFERENCES crm_records (tenant_id, id),
  UNIQUE (tenant_id, source_record_id, target_record_id, relationship_type),
  CHECK (source_record_id <> target_record_id)
);
CREATE INDEX IF NOT EXISTS crm_record_links_target_idx ON crm_record_links (tenant_id, target_record_id, relationship_type);

-- Operational rows for sub-modules whose domain payload is tenant-specific. Core
-- entities (records, roles, sessions, documents, jobs and audit) stay normalized.
CREATE TABLE IF NOT EXISTS security_module_records (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  module_key text NOT NULL CHECK (module_key IN (
    'duplicate_management','data_merge_corrections','import_management','export_management',
    'record_level_restrictions','file_document_security','sensitive_data_protection',
    'data_retention_deletion','security_monitoring','security_incidents','backup_recovery',
    'data_synchronization','privacy_compliance'
  )),
  display_ref text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  owner_id text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, module_key, display_ref),
  FOREIGN KEY (tenant_id, owner_id) REFERENCES security_principals (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS security_module_records_owner_idx ON security_module_records (tenant_id, module_key, owner_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS security_module_records_payload_idx ON security_module_records USING gin (payload jsonb_path_ops);

CREATE TABLE IF NOT EXISTS security_duplicate_candidates (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  left_record_id uuid NOT NULL,
  right_record_id uuid NOT NULL,
  score numeric(5,4) NOT NULL CHECK (score >= 0 AND score <= 1),
  signals jsonb NOT NULL DEFAULT '{}'::jsonb,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','dismissed','merged')),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, left_record_id) REFERENCES crm_records (tenant_id, id),
  FOREIGN KEY (tenant_id, right_record_id) REFERENCES crm_records (tenant_id, id),
  FOREIGN KEY (tenant_id, reviewed_by) REFERENCES security_principals (tenant_id, user_id),
  UNIQUE (tenant_id, left_record_id, right_record_id),
  CHECK (left_record_id <> right_record_id)
);
CREATE INDEX IF NOT EXISTS duplicate_candidate_queue_idx ON security_duplicate_candidates (tenant_id, state, score DESC);

CREATE TABLE IF NOT EXISTS security_merge_history (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  master_record_id uuid NOT NULL,
  duplicate_record_id uuid NOT NULL,
  actor_id text NOT NULL,
  reason text NOT NULL,
  before_state jsonb NOT NULL,
  after_state jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, master_record_id) REFERENCES crm_records (tenant_id, id),
  FOREIGN KEY (tenant_id, duplicate_record_id) REFERENCES crm_records (tenant_id, id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES security_principals (tenant_id, user_id),
  CHECK (master_record_id <> duplicate_record_id)
);

CREATE TABLE IF NOT EXISTS security_import_jobs (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id text NOT NULL,
  entity_type text NOT NULL,
  object_key text NOT NULL,
  mapping jsonb NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','processing','completed','failed','cancelled')),
  source_csv text,
  next_row integer NOT NULL DEFAULT 1,
  total_rows integer NOT NULL DEFAULT 0,
  accepted_rows integer NOT NULL DEFAULT 0,
  rejected_rows integer NOT NULL DEFAULT 0,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES security_principals (tenant_id, user_id),
  UNIQUE (tenant_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS security_import_rows (
  tenant_id text NOT NULL,
  job_id uuid NOT NULL,
  row_number integer NOT NULL,
  row_data jsonb NOT NULL,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  record_id uuid,
  state text NOT NULL CHECK (state IN ('valid','invalid','imported','skipped')),
  PRIMARY KEY (tenant_id, job_id, row_number),
  FOREIGN KEY (tenant_id, job_id) REFERENCES security_import_jobs (tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, record_id) REFERENCES crm_records (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS security_export_jobs (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id text NOT NULL,
  entity_type text NOT NULL,
  query_filter jsonb NOT NULL DEFAULT '{}'::jsonb,
  allowed_fields text[] NOT NULL,
  format text NOT NULL CHECK (format IN ('csv','xlsx','json')),
  row_limit integer NOT NULL CHECK (row_limit BETWEEN 1 AND 100000),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','processing','completed','failed','expired')),
  object_key text,
  expires_at timestamptz,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES security_principals (tenant_id, user_id),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS security_sessions (
  tenant_id text NOT NULL,
  session_id text NOT NULL,
  user_id text NOT NULL,
  device_label text NOT NULL DEFAULT 'Unknown device',
  user_agent_hash text,
  ip_prefix inet,
  mfa_verified_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, session_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES security_principals (tenant_id, user_id),
  FOREIGN KEY (tenant_id, revoked_by) REFERENCES security_principals (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS security_sessions_user_idx ON security_sessions (tenant_id, user_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS security_documents (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  record_id uuid,
  owner_id text NOT NULL,
  object_key text NOT NULL,
  original_name text NOT NULL,
  detected_mime text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  sha256 text NOT NULL,
  classification text NOT NULL DEFAULT 'confidential' CHECK (classification IN ('internal','confidential','restricted')),
  scan_state text NOT NULL DEFAULT 'pending' CHECK (scan_state IN ('pending','clean','blocked','error')),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, object_key),
  FOREIGN KEY (tenant_id, record_id) REFERENCES crm_records (tenant_id, id),
  FOREIGN KEY (tenant_id, owner_id) REFERENCES security_principals (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS security_field_policies (
  tenant_id text NOT NULL,
  role_id uuid NOT NULL,
  entity_type text NOT NULL,
  field_key text NOT NULL,
  visibility text NOT NULL CHECK (visibility IN ('editable','read_only','masked','hidden')),
  mask_pattern text,
  PRIMARY KEY (tenant_id, role_id, entity_type, field_key),
  FOREIGN KEY (tenant_id, role_id) REFERENCES security_roles (tenant_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS security_retention_policies (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  retention_days integer NOT NULL CHECK (retention_days > 0),
  action text NOT NULL CHECK (action IN ('archive','soft_delete','anonymize')),
  enabled boolean NOT NULL DEFAULT false,
  legal_hold_required boolean NOT NULL DEFAULT true,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, entity_type),
  FOREIGN KEY (tenant_id, updated_by) REFERENCES security_principals (tenant_id, user_id)
);
CREATE TABLE IF NOT EXISTS security_legal_holds (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL,
  reason text NOT NULL,
  placed_by text NOT NULL,
  released_by text,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, record_id) REFERENCES crm_records (tenant_id, id),
  FOREIGN KEY (tenant_id, placed_by) REFERENCES security_principals (tenant_id, user_id),
  FOREIGN KEY (tenant_id, released_by) REFERENCES security_principals (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS security_legal_holds_record_idx ON security_legal_holds (tenant_id, record_id) WHERE released_at IS NULL;
CREATE TABLE IF NOT EXISTS security_privacy_requests (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  subject_user_id text,
  subject_record_id uuid,
  request_type text NOT NULL CHECK (request_type IN ('access','export','erasure','rectification','restriction')),
  lawful_basis text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','processing','completed','blocked_legal_hold')),
  due_at timestamptz NOT NULL,
  reviewed_by text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, subject_record_id) REFERENCES crm_records (tenant_id, id),
  FOREIGN KEY (tenant_id, reviewed_by) REFERENCES security_principals (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS security_audit_logs (
  tenant_id text NOT NULL,
  id bigint GENERATED ALWAYS AS IDENTITY,
  actor_id text NOT NULL,
  session_id text,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  request_id text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('succeeded','rejected')),
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, actor_id) REFERENCES security_principals (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS security_audit_timeline_idx ON security_audit_logs (tenant_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS security_audit_resource_idx ON security_audit_logs (tenant_id, resource_type, resource_id, created_at DESC);

CREATE TABLE IF NOT EXISTS security_incidents (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  incident_type text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('low','medium','high','critical')),
  description text NOT NULL,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','investigating','contained','resolved','closed')),
  owner_id text,
  related_record_id uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, owner_id) REFERENCES security_principals (tenant_id, user_id),
  FOREIGN KEY (tenant_id, related_record_id) REFERENCES crm_records (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS security_backup_runs (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  provider_run_ref text NOT NULL,
  snapshot_at timestamptz NOT NULL,
  encryption_algorithm text NOT NULL CHECK (encryption_algorithm = 'AES-256'),
  checksum text NOT NULL,
  verified_at timestamptz,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, provider_run_ref)
);
CREATE TABLE IF NOT EXISTS security_recovery_requests (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  backup_run_id uuid NOT NULL,
  requested_by text NOT NULL,
  approved_by text,
  target_time timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','rejected','running','completed','failed')),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, backup_run_id) REFERENCES security_backup_runs (tenant_id, id),
  FOREIGN KEY (tenant_id, requested_by) REFERENCES security_principals (tenant_id, user_id),
  FOREIGN KEY (tenant_id, approved_by) REFERENCES security_principals (tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS security_sync_jobs (
  tenant_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  record_id uuid,
  idempotency_key text NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','processing','succeeded','failed','cancelled')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at timestamptz,
  cursor jsonb,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, record_id) REFERENCES crm_records (tenant_id, id),
  UNIQUE (tenant_id, provider, idempotency_key)
);
CREATE INDEX IF NOT EXISTS security_sync_retry_idx ON security_sync_jobs (tenant_id, next_attempt_at) WHERE state = 'failed';
CREATE TABLE IF NOT EXISTS security_sync_events (
  tenant_id text NOT NULL,
  id bigint GENERATED ALWAYS AS IDENTITY,
  job_id uuid NOT NULL,
  attempt integer NOT NULL,
  event_type text NOT NULL,
  safe_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, job_id) REFERENCES security_sync_jobs (tenant_id, id),
  UNIQUE (tenant_id, job_id, attempt)
);

CREATE OR REPLACE FUNCTION security_reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'security_audit_logs is append-only'; END; $$;
DROP TRIGGER IF EXISTS security_audit_logs_immutable ON security_audit_logs;
CREATE TRIGGER security_audit_logs_immutable BEFORE UPDATE OR DELETE ON security_audit_logs FOR EACH ROW EXECUTE FUNCTION security_reject_audit_mutation();

-- Tenant isolation is enforced even if an application query forgets its tenant predicate.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'security_roles','security_principals','security_role_permissions','security_sharing_rules','crm_records','crm_record_links','security_module_records',
    'security_duplicate_candidates','security_merge_history','security_import_jobs','security_import_rows','security_export_jobs',
    'security_sessions','security_documents','security_field_policies','security_retention_policies','security_legal_holds','security_privacy_requests',
    'security_audit_logs','security_incidents','security_backup_runs','security_recovery_requests','security_sync_jobs','security_sync_events'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', table_name);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id = nullif(current_setting(''app.tenant_id'', true), '''')) WITH CHECK (tenant_id = nullif(current_setting(''app.tenant_id'', true), ''''))', table_name);
  END LOOP;
END $$;
