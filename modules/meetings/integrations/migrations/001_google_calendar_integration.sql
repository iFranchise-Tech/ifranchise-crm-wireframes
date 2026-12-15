-- Clerk organization IDs are the tenant key; Clerk user IDs own each Google connection.
CREATE TABLE IF NOT EXISTS workspace_integration_entitlements (
  workspace_id text PRIMARY KEY,
  can_use_calendar_integration boolean NOT NULL DEFAULT false,
  requires_admin_approval boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_calendar_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES workspace_integration_entitlements(workspace_id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google')),
  status text NOT NULL CHECK (status IN ('not_connected', 'pending_admin_approval', 'connected', 'token_expired', 'error')),
  account_type text CHECK (account_type IN ('google_workspace', 'personal_gmail')),
  provider_email text,
  selected_calendar_id text,
  sync_direction text NOT NULL DEFAULT 'one_way_crm_to_google' CHECK (sync_direction IN ('one_way_crm_to_google', 'two_way')),
  user_timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  access_token_ciphertext text,
  refresh_token_ciphertext text,
  token_expires_at timestamptz,
  granted_scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  connected_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, workspace_id, provider)
);

CREATE TABLE IF NOT EXISTS meeting_calendar_sync (
  workspace_id text NOT NULL REFERENCES workspace_integration_entitlements(workspace_id) ON DELETE CASCADE,
  meeting_id text NOT NULL,
  user_id text NOT NULL,
  provider text NOT NULL DEFAULT 'google' CHECK (provider IN ('google')),
  external_event_id text,
  external_conference_id text,
  meeting_link text,
  conference_provider text NOT NULL DEFAULT 'none' CHECK (conference_provider IN ('google_meet', 'none')),
  sync_state text NOT NULL DEFAULT 'pending_sync' CHECK (sync_state IN ('not_applicable', 'pending_sync', 'synced', 'sync_failed')),
  last_synced_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, meeting_id)
);

CREATE TABLE IF NOT EXISTS google_calendar_sync_channels (
  workspace_id text NOT NULL REFERENCES workspace_integration_entitlements(workspace_id) ON DELETE CASCADE,
  user_id text NOT NULL,
  calendar_id text NOT NULL,
  channel_id text NOT NULL UNIQUE,
  resource_id text NOT NULL,
  channel_token_hash text NOT NULL,
  channel_expires_at timestamptz NOT NULL,
  sync_token_ciphertext text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id, calendar_id)
);

CREATE TABLE IF NOT EXISTS google_calendar_event_snapshots (
  workspace_id text NOT NULL REFERENCES workspace_integration_entitlements(workspace_id) ON DELETE CASCADE,
  user_id text NOT NULL,
  calendar_id text NOT NULL,
  external_event_id text NOT NULL,
  event_status text NOT NULL DEFAULT 'confirmed',
  summary text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  starts_at timestamptz,
  ends_at timestamptz,
  timezone text,
  meeting_link text,
  external_conference_id text,
  event_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id, calendar_id, external_event_id)
);

CREATE INDEX IF NOT EXISTS user_calendar_integrations_workspace_status_idx
  ON user_calendar_integrations (workspace_id, status);
CREATE INDEX IF NOT EXISTS meeting_calendar_sync_user_updated_idx
  ON meeting_calendar_sync (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS google_calendar_event_snapshots_observed_idx
  ON google_calendar_event_snapshots (workspace_id, user_id, observed_at DESC);
