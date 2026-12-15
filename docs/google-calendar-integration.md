# Google Calendar and Meet integration

The live integration uses Clerk's active user and organization IDs as its tenant boundary and PostgreSQL for encrypted connections, settings, sync checkpoints, event mappings, and webhook snapshots. Google credentials and refresh tokens are never returned to the browser.

## Configure the application

1. Configure Clerk's `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`. The selected Clerk organization is the workspace ID; a member must select an organization before connecting a calendar.
2. Configure `DATABASE_URL` for the private PostgreSQL database. Keep the connection string server-only and use the provider's TLS-required URL in production.
3. In Google Cloud, enable the Google Calendar API, create a Web application OAuth client, and register `GOOGLE_REDIRECT_URI` exactly as `/api/integrations/google/callback` on the deployed origin.
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI`.
5. Generate a 32-byte key and set it as base64 in `GOOGLE_TOKEN_ENCRYPTION_KEY` (for example, `openssl rand -base64 32`). Keep this key stable and back it up securely; losing it makes stored Google tokens unreadable.
6. Apply the schema with `npm run db:migrate:google-calendar`. The migration is explicit and is not run by the app at startup.
7. Run the migration to enable the integration entitlement for existing Clerk organizations recorded in the database. New Clerk organizations are enabled automatically. Set `can_use_calendar_integration = false` for workspaces whose plan does not include this feature, or set `requires_admin_approval = true` while workspace-level approval is pending.

The unauthenticated health endpoint `/api/integrations/google/health` reports missing variable names and the configured callback URL. It does not return client secrets, database URLs, or encryption keys.

## Two-way sync notifications

Two-way sync additionally needs a publicly reachable HTTPS `GOOGLE_WEBHOOK_URI`, pointed at `/api/integrations/google/webhook`, plus a strong `CRON_SECRET`. The webhook validates Google's channel ID, resource ID, and hashed channel token before fetching incremental changes. Google sync tokens are encrypted in PostgreSQL. If Google expires a sync token (HTTP 410), the adapter performs a full resync and stores the replacement token.

Schedule `POST /api/cron/google-calendar-watch` at least every 12 hours with `Authorization: Bearer <CRON_SECRET>` so expiring Google watch channels are renewed. Do not expose the cron secret to browser code.

## Boundaries

- Calendar access is limited to calendars where the connected Google account has owner or writer access.
- OAuth state is HMAC signed, short-lived, stored in an HTTP-only SameSite=Lax cookie, and bound to the Clerk user and organization active at connect time.
- Access tokens, refresh tokens, and Google incremental sync tokens use AES-256-GCM encryption at rest.
- Calendar events created from the browser-local CRM meeting store are mapped to a specific Google calendar in PostgreSQL. Google webhooks persist updates and cancellations to `google_calendar_event_snapshots`; open CRM clients poll the mapped-change endpoint every five seconds and reconcile those edits into their local meeting store. Newly created Google events are not added to CRM because they have no CRM customer/opportunity mapping.
- OAuth scopes are fixed in `config/integrations.google.ts`: Calendar, Calendar Events, and email identity.
