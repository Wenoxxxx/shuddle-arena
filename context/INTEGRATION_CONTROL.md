# Superadmin integration controls

Superadmins can enable or disable Google sign-in, Leaflet maps, Resend password recovery, Google reCAPTCHA, and Cal.com scheduling at `/superadmin/settings`. Changes take effect on subsequent integration checks. The controls do not delete accounts, map data, Cal.com bookings, or existing sessions.

## Code structure and edit locations

| Concern | File | Responsibility |
| --- | --- | --- |
| Settings route | `app/src/App.jsx` | Maps `/superadmin/settings` to the settings page inside the superadmin dashboard. |
| Sidebar link | `app/src/app/role-config.js` | Adds Settings to the superadmin navigation. |
| Buttons and confirmation | `app/src/pages/superadmin/Settings.jsx` | Loads state and activity, labels controls, confirms changes, handles errors and retry. Edit button styling and dialog text here. |
| HTTP client | `app/src/lib/api.js` | Defines `integrationApi.list`, `history`, `status`, `setGoogle`, and `setEnabled`. |
| Public UI state | `app/src/lib/use-integration-status.js` | Reads public status for individual features; defaults to unavailable if request fails. |
| Authorization and validation | `server/src/routes/auth.js` | Exposes integration endpoints. Read/write and history require an authenticated superadmin; public status does not. |
| Persistence and effective status | `server/src/services/integrations.js` | Checks configuration and saved switches; writes setting and audit entry in one MongoDB transaction. |
| Database shape | `db/schema.js` | Defines `integration_settings` and `integration_audit`; `server/src/models/index.js` creates their Mongoose models. |

## Enable/disable flow

1. Settings page fetches `GET /api/auth/integrations` and `GET /api/auth/integrations/history`. Each control shows its effective `enabled` and `configured` status. If status cannot load, controls remain visible but disabled with a retry option.
2. Selecting **Enable** or **Disable** opens a confirmation dialog. Cancel closes it without a request; Confirm sends `{ "enabled": true }` or `{ "enabled": false }` via `PATCH /api/auth/integrations/google` for Google, or `PATCH /api/auth/integrations/:key` for `leaflet` and `resend`.
3. Server validates the boolean body and superadmin role, applies safety checks, then calls `setIntegration`. That service upserts the setting and records who changed it in `integration_audit` within a MongoDB transaction. Repeating the same stored value makes no new audit entry.
4. Settings page reloads effective status and history. Recent activity shows up to 50 changes, newest first. Request errors display on the page; switches must not be assumed changed merely because a request was sent.

### Behavior and safety rules

- **Google sign-in** uses storage key `google_auth` (UI/API key `google`). Enabling requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Disabling is rejected while active Google-only accounts lack passwords; those users must set passwords first. Existing sessions remain active. Server checks availability in `server/src/controllers/auth.js`; UI checks in `app/src/components/auth/GoogleAuthButton.jsx`.
- **Leaflet map** uses key `leaflet`. Its public availability controls the map/maintenance display in `app/src/components/landing/CourtMap.jsx`.
- **Resend recovery** uses key `resend`. Enabling requires `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. Server enforces availability in `server/src/services/password-recovery.js`; UI checks in `app/src/pages/auth/ForgotPassword.jsx`.
- **Cal.com** uses key `calcom`. Enabling requires `CALCOM_API_KEY`, either from the environment or a superadmin override. The read-only endpoint `GET /api/calendar/events?date=YYYY-MM-DD` serves enabled staff and court owners; `app/src/components/shared/CalendarEvents.jsx` renders bookings on both Schedule pages. The key is created under Cal.com → Settings → Developer → API keys.
- Missing settings default to enabled in `integrationEnabled`, but Google and Resend are effectively disabled unless their required server configuration exists. `GET /api/auth/integrations/status` returns effective public booleans; it does not expose configuration secrets.

To add another integration, update database key enum, server route allowlist and effective-status response, settings labels/icons and API behavior, then gate the actual feature at its point of use. A UI-only toggle does not protect a server-side integration.
