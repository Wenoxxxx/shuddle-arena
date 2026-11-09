# Google Drive Report Storage: Implementation Plan

Status: implemented (per-user OAuth, owner-only links, local download fallback). Setup steps below still apply.

Implementation notes (differs from the plan where noted):
- Drive uses the existing Google OAuth client (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, admin overrides) with a new redirect URI `GOOGLE_DRIVE_REDIRECT_URI`. No separate `integrationCatalog` entry; availability = Google OAuth configured.
- No folder ID cache: folders are looked up by name each upload. Uploads are serialized per user in process.
- Each role saves to its own Drive (staff → staff, court owner → court owner). Superadmin "Download PDF" is still a local download.
- New collection `drive_connections` (run `npm run db:setup` on existing databases).

## Goal

When a report PDF is generated, save it to the user's own Google Drive and return a link.

- Root folder: `shuddle-arena reports`
- Date folder inside root: `M-D-YY` (example `11-9-26`, no zero padding)
- All report files for that day go inside the date folder.
- Only the user who generated the report can see the files. Nobody else on the platform, including superadmin, can open them through the app or Drive.

## Decisions (made)

| Topic | Decision | Reason |
|---|---|---|
| Auth | Per-user OAuth, one refresh token per user | Files stay in the user's own Drive, so only they can see them |
| Scope | `https://www.googleapis.com/auth/drive.file` | Only sees files the app creates. Not a sensitive scope. |
| HTTP client | Raw `fetch` to Drive v3 REST | No new dependency. Matches existing `fetch` use in `auth.js`. |
| Token storage | Encrypted with `security/integration-secrets.js` (same as other secrets) | Refresh token equals long-term Drive access |
| Config gating | Add `drive` entry to `integrationCatalog` in `server/src/services/integrations.js` | Gets admin enable/disable and status reporting for free |
| Fallback | Keep local PDF download | Users who have not connected Drive still get their file |

## Open decisions (must answer before coding)

1. **Staff and facility reports:** save to the staff member's Drive or the court owner's Drive? Recommendation: court owner's Drive, since these are business records. This changes whose token the server uses and who can see the files.
2. **Link access:** links open only for the Drive owner (recommended), or "anyone with link"?
3. **Disconnect behavior:** if a user revokes access, do old `fileUrl` links keep working? (They should, because the file still exists in their Drive. Only new uploads fail.)
4. **Upload failure:** block the report and show an error, or download the PDF locally and show a "not saved to Drive" warning? Recommendation: download locally and warn.

## Google Cloud setup (manual, one time)

1. Google Cloud Console → project already used for Google sign-in (or new one).
2. Enable **Google Drive API**.
3. OAuth consent screen: add scope `drive.file`. Keep app in Testing mode until ready. Add test users.
4. OAuth client: reuse existing web client if possible. Add redirect URI for Drive, for example `http://localhost:4000/api/integrations/drive/callback` (local) and the production equivalent.
5. Record the client ID and secret in `.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` already exist; add `GOOGLE_DRIVE_REDIRECT_URI` to `server/src/config/env.js`).

## Backend work

### 1. Data

- New collection `drive_connections` (or fields on `users`):
  - `userId` (unique index)
  - `refreshTokenEncrypted`
  - `driveFolderIds`: `{ root: string, byDate: { "11-9-26": string } }`, cache only
  - `connectedAt`, `revokedAt`
- Update `db/schema.js` (validator + index) and `db/dbschema.sql` if it is still used. Check both for consistency.
- Update `db/seed.js` only if a test user needs a connection (probably not).

### 2. Config

- `server/src/config/env.js`: add `GOOGLE_DRIVE_REDIRECT_URI` with default.
- `server/src/services/integrations.js`:
  - `driveCredentials(setting, config)` → `{ clientId, clientSecret, redirectUri }`
  - Add `drive: { key: 'google_drive', credentials: driveCredentials, required: ['clientId', 'clientSecret'] }` to `integrationCatalog`.

### 3. OAuth connect flow (mirror `controllers/auth.js` startGoogle / finishGoogle)

- `GET /api/integrations/drive/connect`: require session user. Generate state, store in session, redirect to Google with `scope=drive.file`, `access_type=offline`, `prompt=consent` (needed to get a refresh token).
- `GET /api/integrations/drive/callback`: check state, exchange code at `https://oauth2.googleapis.com/token`, encrypt refresh token, upsert `drive_connections`, redirect back to the app with `?drive=connected`.
- `DELETE /api/integrations/drive`: remove stored token. Optionally call `https://oauth2.googleapis.com/revoke`.
- `GET /api/integrations/drive/status`: returns `{ connected: boolean }` for the UI.

### 4. Drive service: `server/src/services/drive.js`

- `accessTokenFor(userId)`: refresh access token from stored refresh token. Cache in memory until expiry.
- `ensureFolder(token, name, parentId)`: query `name='…' and mimeType='application/vnd.google-apps.folder' and '<parent>' in parents and trashed=false`, create if missing.
- `saveReportPdf(userId, { dateName, filename, buffer })`:
  - root folder → date folder → multipart upload (`uploadType=multipart`, mimeType `application/pdf`)
  - returns `{ folderUrl, fileUrl }` (`webViewLink` from responses)
- Concurrency: two reports the same day can race and create two date folders. Guard with a per-user async lock (`async-mutex` is already in `node_modules`, check it is a direct dependency before using) or an in-memory promise cache keyed by `userId + dateName`.
- Date name: generate on the server, `M-D-YY` from the server clock. Decide which timezone to use before implementation (open question, add to the list above if needed).

### 5. Report route: `POST /api/reports/drive` (or `POST /api/reports` if that planned endpoint is built)

- Auth required. Role/permission check: `reports` permission (see `routes/resources.js` `roles(...)`).
- Body (Zod, `.strict()`): `{ filename: string (max 120, safe chars), pdfBase64: string }`.
- Limit body size (for example 10 MB) and reject non-PDF magic bytes (`%PDF-`).
- Steps: decode → `saveReportPdf` → insert `reports` doc (`requestedBy`, `format: 'pdf'`, `status: 'ready'`, `fileUrl`, `createdAt`) → return `{ folderUrl, fileUrl }`.
- Errors: Drive not connected → 409 with a clear code. Drive API error → 502 and do not write a `reports` row with a fake link.

### 6. Tests

- `server/tests/`: unit test for `ensureFolder` query building and date folder naming; route test that rejects bad filename, oversize body, non-PDF body, and missing Drive connection. Mock `fetch` for Drive calls.
- Keep to small assert-based tests, per the existing `node --test` setup.

## Frontend work

- `app/src/lib/pdf-report.js`: add `uploadReportPdf(options)`:
  - build the doc as now (`createReportPdf`), get `doc.output('datauristring')`, strip prefix, POST to `/api/reports/drive`.
  - keep `downloadReportPdf` for fallback.
- Callers to update (same 4 files):
  - `app/src/pages/tournament-organizer/Reports.jsx`
  - `app/src/pages/court-owner/Earnings.jsx`
  - `app/src/pages/superadmin/Reports.jsx`
  - `app/src/pages/staff/Reports.jsx`
  - Change "Generate report" to upload and show a toast with the folder link. Keep "Download PDF" as the local download.
- Settings UI: a "Connect Google Drive" button and status (connected / not connected / disconnect). Put it where the user's account settings live (check existing settings pages first).
- Disabled state: if the admin disabled the `drive` integration or it is not configured, hide the connect button and keep local download only.
- Add to `app/src/lib/pdf-report.test.js` for the base64 prefix stripping.

## Admin / docs

- `context/INTEGRATION_CONTROL.md`: add a Drive section (key `google_drive`, required env vars, how to connect).
- `api.md`: document the new routes and the `reports` row shape.
- `README.md`: add the Drive env vars to setup notes.

## Order of work (after staff schedule)

1. Answer the open decisions above.
2. Google Cloud setup and `.env` values in dev.
3. Schema + env + catalog entry.
4. OAuth connect/callback/disconnect/status routes, with a manual test against real Google.
5. `drive.js` service + folder cache + lock.
6. Report upload route + tests.
7. Frontend upload path, settings UI, and fallback.
8. Docs update.
9. Manual check: generate a report as each role (player with no staff role, staff, court owner, organizer, superadmin). Confirm files appear only in that user's Drive, and that other users cannot open the link.

## Risks

- Refresh token leak = full access to the `drive.file` files for that user. Encrypt, never log, never return to client.
- Google "Testing" mode expires refresh tokens after 7 days. Publish the consent screen before real use, or users must reconnect weekly.
- Financial data in PDFs: links must stay private (owner only).
- Duplicate date folders under concurrent uploads (see lock above).
- Quota: each user's Drive quota is used for their own reports. Fine for small volume.

## Not in scope

- Reading or listing existing Drive files in the app.
- Syncing back edits made in Drive.
- Shared Drives / service accounts (rejected for per-user privacy and personal Gmail support).
