-- Store which Google calendar owns each mapped event so inbound snapshots cannot
-- collide with an event ID from another calendar.
ALTER TABLE meeting_calendar_sync
  ADD COLUMN IF NOT EXISTS calendar_id text NOT NULL DEFAULT 'primary';

UPDATE meeting_calendar_sync AS mapping
SET calendar_id = COALESCE(integration.selected_calendar_id, 'primary')
FROM user_calendar_integrations AS integration
WHERE integration.workspace_id = mapping.workspace_id
  AND integration.user_id = mapping.user_id
  AND integration.provider = 'google';

ALTER TABLE google_calendar_event_snapshots
  ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '';

-- New/known Clerk organizations can connect immediately when provider config exists.
ALTER TABLE workspace_integration_entitlements
  ALTER COLUMN can_use_calendar_integration SET DEFAULT true;
UPDATE workspace_integration_entitlements SET can_use_calendar_integration = true;
