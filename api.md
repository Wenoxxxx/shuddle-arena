# Shuddle Arena API

The backend lives in `server/`. It uses Express 5, Mongoose 8, MongoDB, and
opaque sessions stored in MongoDB. The authoritative schema is
[`db/dbschema.js`](db/dbschema.js); the API imports its collection definitions
and indexes directly. `db/dbschema.sql` is a legacy relational reference and
is **not** used by this server.

The backend is organized into `src/config`, `controllers`, `routes`,
`middleware`, `models`, `services`, `validators`, and `utils`.
See [server/README.md](server/README.md) for responsibilities and request flow.

## Setup

Requires Node.js 22.13+ LTS or Node 24+ (recommended) and MongoDB 7+ running as a replica
set, or an Atlas cluster. Standalone MongoDB is deliberately rejected because
booking reservations, capacity checks, cancellations, and organizer grants
must be transactional.

From the repository root, in PowerShell:

```powershell
cd server
npm.cmd ci
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Set `SESSION_SECRET` in `.env` to the generated value and `MONGODB_URI` to your
database, including its database name, for example
`mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0`.
Also generate a separate 32-byte key with
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`
and set `CONFIG_ENCRYPTION_KEY_HEX`. Keep this key stable in deployment
secrets management and separate from the database; losing it makes encrypted
integration overrides unrecoverable. New custom Google, Brevo, and reCAPTCHA secret overrides are encrypted using AES-256-GCM before being stored.
If the database already contains plaintext overrides, stop the API after
setting the key and run `npm.cmd run db:encrypt-integration-secrets` from
`server/` before restarting it. This migration is idempotent and reports only
the number of values encrypted, never their contents.

Custom credentials saved through `PATCH /api/auth/integrations/{google,recaptcha,resend}`
are checked with the provider before they are stored. The check covers the full
set the change would produce, so a new key is tested against the saved other half.
Google gets a probe of its token endpoint. reCAPTCHA needs a `verificationToken`
solved with the site key being saved. Brevo checks the API key and that the from
address is an active sender or belongs to an authenticated domain. Fake,
mismatched or incomplete sets return `422` (`INVALID_CREDENTIALS` or
`INCOMPLETE_CREDENTIALS`). If the provider can't be reached, the response is
`503 VERIFICATION_UNAVAILABLE`. Sending every field as `null` resets the
integration to the `.env` defaults without a check. `GET /api/auth/integrations`
reports `defaultsConfigured`, which says whether those defaults exist.

`GET /api/auth/integrations/history` (superadmin) returns the newest 50 integration
changes as `{_id,key,action,enabled,previousEnabled,changedFields,changedAt,changedBy,changedByName,changedByEmail}`,
where `action` is `enabled_changed` or `credentials_updated` and `changedFields` names fields, never values.
They are stored in `admin_audit` (`targetType: "integration"`, written in the same transaction as the change);
names come from the current user profile.

`POST /api/auth/integrations/reset-defaults` (superadmin, body `{}`) removes every
custom Google sign-in, reCAPTCHA and Brevo credential, so each one falls back to
`.env`. It also clears the custom Leaflet location, so maps centre on each court
again. On/off switches are kept. It returns 409 `ACCESS_AT_RISK`, before using up
the approval, when Google sign-in is on with custom credentials, `.env` has no
Google credentials, and Google-only accounts exist. It
requires a code requested with `POST /api/auth/integrations/request-otp`
`{ "force": true }`, then `verify-otp` and `verify-pin`. `request-otp` also takes an
optional `purpose` (`integration` default, `integration_reset` default with `force`,
`account_deletion`, `grant_superadmin`, `grant_staff`, `admin_pin`) that picks the email subject
and wording; any other value is `400`. A PIN approval from an
ordinary unlocked session returns `403 CONFIRMATION_REQUIRED`. The response is
`{ "data": { "reset": ["google", "resend"] } }`.

**Superadmin confirmation and personal admin PINs.** Every confirmation code is emailed to the signed-in
superadmin's own address. `request-otp` then `verify-otp` unlocks the session for 30 minutes, and each
protected change (integration changes, account deletion, granting superadmin or staff) needs one
`POST /api/auth/integrations/verify-pin` `{ "pin": "######" }` with that admin's own PIN. Errors:
`403 CONFIRMATION_REQUIRED` (no unlocked session), `403 INVALID_PIN`, `409 ADMIN_PIN_NOT_SET`, and
`429 ADMIN_PIN_LOCKED` after 5 wrong PINs. The lock lasts 15 minutes, is stored on the account so a new
session does not lift it, and also ends the session unlock.

| Method | Path | Roles | Body | Notes |
|---|---|---|---|---|
| GET | `/api/auth/admin-pin` | superadmin | — | `{ configured, setAt }`; the PIN hash is never returned |
| PUT | `/api/auth/admin-pin` | superadmin | `{ pin, password? }` | Needs `request-otp` `{ "purpose": "admin_pin" }` then `verify-otp` first (one PIN change per code, valid 10 minutes). A first PIN needs only the code; replacing one also needs the account `password`. Errors: `400 VALIDATION_ERROR` (not 6 digits, a repeated digit, a straight sequence or a common pattern), `400 INVALID_PASSWORD`, `400 SAME_PIN`, `403 CONFIRMATION_REQUIRED` |

`GET /api/auth/me` includes `adminPinConfigured` for superadmins only; the dashboard asks for a PIN
before anything else while it is `false`. Creating, resetting and locking a PIN are recorded in
`admin_audit` (`admin_pin_created`, `admin_pin_reset`, `admin_pin_locked`). No superadmin can see or
clear another superadmin's PIN.
Do not commit `.env`. For local dev only, `.env` is optional: without it the
server uses the local replica-set URI and an ephemeral session secret (sessions
reset on restart), and refuses to boot this way in production.

For a new local database, run these commands from the repository root in a
separate terminal. This uses port 27018 and a dedicated directory, leaving
any existing MongoDB service alone:

```powershell
New-Item -ItemType Directory -Force .local/mongo
mongod --dbpath .local/mongo --port 27018 --replSet rs0 --bind_ip 127.0.0.1
```

In another terminal, initialize this replica set once:

```powershell
mongosh "mongodb://127.0.0.1:27018" --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})'
```

Then, from `server/`:

```powershell
npm.cmd run db:setup
$env:SEED_PASSWORD = 'change-this-local-password'
npm.cmd run db:seed
npm.cmd run dev
```

`db:seed` is local-only, accepts only localhost MongoDB URIs, and upserts
development records without deleting unrelated data. It creates one account for
each requested role: `superadmin`, `court_owner`, `staff`, and `player`, plus a
court, staff assignment, and future booking. All four accounts use
the `SEED_PASSWORD` value.

The API connection URI must include `?replicaSet=rs0`; MongoDB Compass can use
the same URI to browse `shuddle_arena`.

`db:setup` applies validators and indexes without deleting documents. Run it
before the first start and after schema changes. Existing duplicate data can
make unique-index creation fail and must be resolved before continuing.
The application connection needs normal collection/session CRUD privileges;
the setup command additionally needs collection/index administration rights.

Start the frontend in a separate terminal:

```powershell
cd app
npm.cmd ci
npm.cmd run dev
```

Vite proxies `/api` to `http://localhost:4000`. The browser therefore uses
same-origin cookies. Production must similarly proxy `/api`, or set
`VITE_API_URL=https://api.your-domain.example/api` and configure the exact
frontend origin in `CORS_ORIGIN`. Use a same-site deployment with HTTPS;
unrelated cross-site frontend/API domains are not supported by the Lax cookie.

### Environment

| Variable | Purpose/default |
| --- | --- |
| `MONGODB_URI` | Required replica-set/Atlas URI including the database name |
| `SESSION_SECRET` | Required random secret, at least 32 characters |
| `PORT` | `4000` |
| `CORS_ORIGIN` | `http://localhost:5173`; one exact allowed browser origin |
| `COOKIE_SECURE` | `false` locally; must be `true` with `NODE_ENV=production` |
| `TRUST_PROXY` | `0`; set only to the number of trusted reverse-proxy hops |
| `SESSION_MAX_AGE_MS` | `86400000` (24 hours); absolute and idle session limit |
| `BCRYPT_ROUNDS` | `12`, permitted range 10–14 |
| `CONFIG_ENCRYPTION_KEY_HEX` | Separate, stable 32-byte hex key for encrypted integration overrides; required to save custom secret keys |

For the initial administrator, set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12–72
UTF-8 bytes), and optionally `ADMIN_FIRST_NAME`/`ADMIN_LAST_NAME` in the
environment, then run `npm.cmd run db:admin`. Remove the provisioning password
afterward. This command refuses to overwrite an existing account. There is
no public staff, organizer, or administrator signup.

`db/seed.js` is a **destructive local demo seed** (mongosh). It refuses any
non-localhost URI and needs a bcrypt hash of a local demo password passed as
`SEED_PASSWORD_HASH` (see the file header). Never run it against real data.
For a real deployment, provision an administrator instead.

Player names accept an optional ID suffix of `Jr.`, `Sr.`, `II`, `III`, `IV`, or `V`. An omitted or empty suffix displays as blank. Duplicate checks compare given name, surname, and birthdate regardless of suffix. The profile `duplicateFlag` (`PATCH /profile`, `db:normalize`) is stricter: it is set only when first name, last name, middle initial, suffix, birthdate and sex all match (case and spacing ignored; a blank field matches only a blank), since people can share a name and birthday. It only compares live player-only accounts (`roles` is exactly `["player"]`): deleted accounts and any account that also holds a staff, owner or admin role are never flagged and never flag a player.

## Calling the API

Base URL: `http://localhost:4000/api`.

- All writes require `Content-Type: application/json`, including empty `{}`
  bodies for logout, check-in, and invite creation.
- Authenticated calls send the session cookie. Browser calls use
  `credentials: 'include'`; never store passwords or session tokens in localStorage.
- Cookie name is `sid` locally and `__Host-sid` when secure cookies are enabled.
  Cookies are HttpOnly, SameSite=Lax, and Secure when configured.
- IDs are 24-character MongoDB ObjectId strings. Dates are ISO 8601 with a
  timezone, stored in UTC. Money is PHP in major units, rounded at booking creation.
- Single resource: `{ "data": { ... } }`. Domain documents use `_id`;
  authentication identity uses `id`.
- Lists: `{ "data": [], "meta": { "page": 1, "limit": 20, "total": 0 } }`.
  `page` defaults to 1, `limit` to 20 (maximum 100). Unsupported query keys
  are ignored; malformed supported values return 400.
- Mutation payloads are strict allowlists. Unknown fields are rejected,
  including forged `ownerId`, `playerId`, `amount`, or signup roles.

Use the shared frontend helper at `app/src/lib/api.js`:

```javascript
import { authApi, apiRequest } from './lib/api'; // relative to app/src

await authApi.login({ email: 'player@example.com', password });
const { data: courts, meta } = await apiRequest('/courts?page=1&limit=12');
const { data: booking } = await apiRequest('/bookings', {
  method: 'POST',
  body: {
    courtId: courts[0]._id,
    startAt: '2027-01-10T10:00:00+08:00',
    endAt: '2027-01-10T11:00:00+08:00',
  },
});
await authApi.logout();
```

The helper returns the response envelope, throws errors with `message`,
`status`, and `code`, and times out after 15 seconds. Logout returns `null`.
The example date is illustrative: booking dates must be in the future.

## Implemented endpoints

All paths below are relative to `/api`. `:id` identifies the resource being
acted on. Administrator bypasses role/scope checks unless a restriction is
explicitly noted. No generic collection CRUD endpoint is exposed.

### Health and authentication

| Method/path | Access | Body/result |
| --- | --- | --- |
| `GET /health` | Public | `{data:{status:"ok"}}`; 503 if disconnected |
| `POST /auth/signup/request-code` | Public | `{email}`; emails a 6-digit signup code valid 15 minutes; 200 `{data:{required:true}}`, or `{required:false}` while Brevo email is off; 409 `CONFLICT` if registered; 429 `TOO_SOON` within 60s of the last code; 503 `DELIVERY_FAILED`; 10 requests per 15 minutes per IP and address; reCAPTCHA when enabled |
| `POST /auth/signup` | Public | `{firstName,lastName,suffix?,email,password,role,code?,termsVersion?}`; role is `player` or `court_owner`; while Brevo email is on, `code` is required (400 `CODE_REQUIRED` / `INVALID_CODE`; a code locks after 5 wrong tries) and replaces reCAPTCHA; `termsVersion` is the accepted Terms of Service version, stored with the acceptance timestamp on the account; 409 `CONFLICT` if registered; 201 identity |
| `GET /auth/google/pending` | Pending Google sign-up (session) | `{email,role,codeRequired}` or `null` when none or expired (10 minutes). `codeRequired` is true until the emailed code is verified while Brevo email is on |
| `POST /auth/google/request-code` | Pending Google sign-up (session) | Body `{}`; emails a 6-digit code to the Google email, same rules as `/auth/signup/request-code`; 400 `GOOGLE_EXPIRED` without a pending sign-up; 10 requests per 15 minutes per IP and address |
| `POST /auth/google/verify-code` | Pending Google sign-up (session) | `{code}`; marks the pending sign-up verified → 200 `{verified:true}`; 400 `INVALID_CODE` (a code locks after 5 wrong tries) or `GOOGLE_EXPIRED`; 10 requests per 15 minutes per IP and address |
| `POST /auth/google/complete` | Pending Google sign-up (session) | `{role,password,suffix?,termsVersion?}`; `termsVersion` is stored with the acceptance timestamp as proof of consent; 400 `CODE_REQUIRED` until `/auth/google/verify-code` succeeds while Brevo email is on; 409 `ACCOUNT_EXISTS`; 201 identity; 10 requests per 15 minutes per IP and address |
| `POST /auth/email-available` | Public | `{email}`; 200 `{data:{available}}`; 30 checks per 15 minutes/IP; 400 `VALIDATION_ERROR` for a malformed email |
| `POST /auth/login` | Public | `{email,password}`; 200 identity and rotated session cookie |
| `POST /auth/change-password/request-code` | Signed in | `{}`. Only for accounts with no password yet (Google sign-ups): emails a 6-digit code (15 minutes, 5 tries) to the account email. 200 `{required:true}`, or `{required:false}` while email delivery is off. 409 `PASSWORD_SET` when the account already has a password, 429 `TOO_SOON` within a minute of the last code, 503 `DELIVERY_FAILED`, 429 after 10 requests per 15 minutes |
| `POST /auth/change-password` | Signed in | `{currentPassword?, password, code?}`; `currentPassword` is required whenever the account has a password. An account with no password sends instead the 6-digit `code` from `/auth/change-password/request-code` (not needed while email delivery is off). Same password rules as signup. 200 `{updated:true}`; the caller gets a fresh session and every other session of the account is signed out. 400 `INVALID_PASSWORD` wrong current password, 400 `SAME_PASSWORD` unchanged, 400 `CODE_REQUIRED` / `INVALID_CODE` for a missing, wrong or expired code, 429 after 10 tries per 15 minutes |
| `GET /auth/me` | Signed in | Identity with `id,email,profile,roles,status,label,organizerTournaments,organizerSport` (`badminton` or `pickleball` for organizers, `null` otherwise), `organizerSportChosen` (false when no sport is saved yet, so the organizer can pick one), `hasPassword` (false for a Google sign-up that has not set a password) |
| `POST /auth/logout` | Any | `{}`; destroys session, clears cookie; 204 |
| `POST /auth/forgot-password` | Public | `{email}`; currently 503 `NOT_CONFIGURED` |
| `POST /auth/reset-password` | Public | `{token,password}`; accepts the 6-digit emailed code or a 64-hex link token (recovery set-password links); single use, 400 when invalid or expired |
| `GET /auth/recovery/objection/:id?token=` | Public, logged out OK | One-time objection link from the old-address email; cancels the transfer and flags the request for review. 409 once decided |
| `POST /profile/recovery` | Signed in (new account), multipart | `{firstName,lastName,middleName?,suffix?,birthdate,note}` + ID photo under `file`. Max 3 requests per email per day (429). Matches the name and birthdate against verified accounts; the requester only ever sees their own status |
| `GET /profile/recovery` | Signed in | Own recovery requests (no old-account data is ever returned here) |
| `GET /profile/recovery/:id/id/url` | Own request | Short-lived signed content URL for the requester's own ID photo; views are audited |
| `GET /profile/recovery/:id/id/content?token=` | Own request with signed link | Streams the requester's own ID photo; views are audited |
| `GET /admin/recovery-requests?status=` | Superadmin | Oldest-first queue (`pending\|approved_hold\|applied\|declined\|objected\|cancelled\|all`) with the matched old account and both sides' document metadata; lazy hold application included in `meta.holdsApplied` |
| `POST /admin/recovery-requests/:id/decision` | Superadmin | `{action:"approve"\|"decline",reason?,note?}`. Approve starts a 48-hour hold and emails the old address a one-time objection link. Decline needs a preset reason and notifies the requester |
| `GET /admin/recovery-requests/:id/id/url`, `GET /admin/recovery-requests/:id/id/content?token=` | Superadmin | Signed access to the new ID photo; views are audited |
| `GET /admin/recovery-requests/:id/old-documents/:kind/url`, `GET /admin/recovery-requests/:id/old-documents/:docId/content?token=` | Superadmin | Signed access to the old account's stored documents for side-by-side comparison; views are audited |

Signup, Google sign-up completion and password reset require a password of
at least 8 characters with an uppercase letter, a lowercase letter, a number
and a symbol, maximum 72 UTF-8 bytes; otherwise 400 `VALIDATION_ERROR`. Login
still accepts any existing password; names are
trimmed and limited to 100 characters. Emails are normalized to lowercase.
Accounts become active immediately. While Brevo email is on, password signups
must prove the email with the code first and get `emailVerifiedAt`; while it is
off, signup skips the code and the email stays unverified.
Signup does not automatically log in. Login errors are generic. Every
authenticated request reloads account status and roles, so suspension or role
revocation takes effect immediately. Identity never includes password hashes.

### Profile and Tournament Player verification

| Method/path | Access | Body/result |
| --- | --- | --- |
| `GET /profile` | Signed in | Own profile, documents and completeness flags |
| `PATCH /profile` | Signed in | Partial `firstName,lastName,middleName,middleInitial,suffix,birthdate,sex,address,phone,team`. Identity fields (`firstName,lastName,middleName,middleInitial,suffix,sex,birthdate`) are locked while verification is `pending`/`verified` (409 `FIELD_LOCKED`); `birthdate` can never change once set (409 `BIRTHDATE_LOCKED`; resending the stored date is accepted) |
| `GET /profile/documents` | Signed in | Own document metadata (no file IDs) |
| `POST /profile/documents/:kind` | Signed in, multipart | `kind` is `valid_id`, `guardian_id`, `birth_certificate`, `school_id`, `marriage_certificate`, `court_order`, `corrected_birth_certificate` or `new_valid_id`; file under `file`. Identity documents are locked while verification is `pending`/`verified` (409 `DOCUMENT_LOCKED`) |
| `GET /profile/documents/:kind/url` | Signed in | Short-lived signed content URL |
| `GET /profile/documents/:id/content?token=` | Signed link holder | Streams the private file; every view is audited |
| `GET /profile/verification` | Signed in | `{status, tournamentPlayerId, submittedAt, decidedAt, reason, reasonLabel, note, overdue}` |
| `POST /profile/verification` | Signed in | `{firstName,lastName,middleName?,suffix?,birthdate,sex,address,phone,team?,birthdateConfirmed:true}`; requires `valid_id` + `birth_certificate` (+ `guardian_id` if under 18). 409 `IDENTITY_TAKEN` with a non-revealing message when a verified player already has the name and birthdate |
| `GET /profile/verification/change-requests` | Verified player | Own name/sex change requests |
| `POST /profile/verification/change-requests` | Verified player | `{reason: marriage\|legal_name_change\|correction\|other, explanation, requestedFirstName, requestedLastName, requestedMiddleName?, requestedSuffix?, requestedSex}`; proofs required by reason plus `new_valid_id` on name changes. One open request, max 3 per 30 days |
| `GET /staff/verifications?status=` | Staff | Oldest-first queue with pending collisions, `overdueCount`, and one-time overdue reminders emailed to staff; `status` is `pending\|verified\|rejected\|all` |
| `POST /staff/verifications/:id/decision` | Staff | `{action: approve\|reject, reason?, note?}`; approve assigns `TP-XXXXXXXX` atomically with a verified-identity recheck |
| `GET /staff/verifications/:id/documents` | Staff | Document metadata for the request; all views are audited |
| `GET /staff/verifications/:id/documents/:kind/url` | Staff | Short-lived signed content URL |
| `GET /staff/verifications/:id/documents/:docId/content?token=` | Staff with signed link | Streams the private file; every view is audited |
| `GET /staff/change-requests?status=` | Staff | Oldest-first change-request queue with current vs requested values |
| `POST /staff/change-requests/:id/decision` | Staff | `{action: approve\|reject, reason?, note?}`; approval is atomic with a verified-identity recheck, applies names/sex, swaps changed identity documents, and archives replaced files in the request |

Profile pictures use a separate private GridFS bucket. All operations require a session.

| Method and path | Access and response |
| --- | --- |
| `POST /profile/pictures/:subjectId` | Account owner only. Send one multipart `file` (JPG, PNG or WebP, up to 5 MB). Creates or replaces the square portrait and thumbnail. Returns 200 with `{ "data": { "hasPicture": true } }`. |
| `DELETE /profile/pictures/:subjectId` | Account owner only. Deletes both stored files and returns 200 with `{ "data": { "hasPicture": false } }`. |
| `GET /profile/pictures/:subjectId/url` | Owner or Super Admin. A tournament manager supplies `entryId` for a registration containing the subject. Optional `size=thumb` (default) or `size=full`. Returns `data: null` for an empty picture, otherwise an API-relative signed `path` and `expiresAt`. |
| `GET /profile/pictures/:subjectId/content` | Use the issued path with the same signed-in account. A link expires within five minutes and stops working after replacement, removal, or loss of access. Full-size reads by managers and Super Admins are logged; thumbnail reads in a list are not. |

### Courts and staff (single arena, no facilities collection)

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /courts` | Public | `available`/`booked` courts only |
| `GET /courts/all` | Owner/staff/admin | Every court, including offline |
| `GET /courts/:id` | Public | Same visibility rules |
| `POST /courts` | Owner/staff/admin | `{name,courtNumber,type,hourlyRate}`; 201, initially `available` |
| `POST /courts/auto-number` | Owner/staff/admin | Auto-names next court; 201 |
| `PATCH /courts/rates` | Owner/staff/admin | `{hourlyRate}`; sets every court, audits each changed court and sends players one rate notice when any changed; returns `{updated}` |
| `PATCH /courts/:id` | Owner/staff/admin | Partial `name,courtNumber,type,description,hourlyRate,openTime,closeTime,status,statusNote`; a changed rate notifies players |
| `PATCH /courts/:id/status` | Owner/staff/admin | `{status, statusNote?}`; offline statuses require a reason |
| `PATCH /courts/:id/rate` | Owner/staff/admin | `{hourlyRate}`; 0–1,000,000 |
| `GET /courts/:id/availability` | Public | Required `startAt,endAt`; returns `{courtId,startAt,endAt,available}` without player details |
| `GET /staff` | Owner/admin | Newest 100 staff (`invited`, `active` or `inactive`) as `{_id,userId,status,createdAt,user:{_id,email,status,profile:{firstName,lastName}}}`; `_id` is the user id, `createdAt` the join or invite date; superadmin rows also carry `awaitingSetup` (emailed invite whose password was never set); no paging meta |
| `POST /staff` | Owner/admin | `{userId}`; activates an already-provisioned staff account; 201; 409 when not provisioned or already active |
| `PATCH /facility-staff/:id` | Owner/admin | `{status:"active"\|"inactive"}`; `:id` is the **user id**; 404 for an account without a staff record, 409 while an invite is pending or closed |

Staff live on `users.staff` (`status: invited|active|inactive|declined|revoked|expired`). An account has the `staff` role **if and only if** `staff.status` is `active`: activating adds the role, any other status removes it, and an account left with no role becomes `player`.

Staff invitation option (existing active account, no email delivery): `POST /staff-invitations` accepts `{inviteeId}` from owner/admin and opens a seven-day pending invitation. The invitation id is the invitee's user id. `GET /staff-invitations` (`page,limit`) lists invitations for owner/admin, or the current account's own, as `{_id,inviteeId,invitedBy,status,expiresAt,respondedAt,createdAt}` with `status` `pending|accepted|declined|revoked|expired`. `PATCH /staff-invitations/:id` accepts `{status:"accepted"|"declined"}` from the invitee or `{status:"revoked"}` from owner/admin; 404 when the user has no staff record, 409 when no invitation is pending or it expired. Accepting activates the staff record and adds the staff role in one transaction. Revoking a pending invitation does not remove accepted staff; use `PATCH /facility-staff/:id` for that. Invitations do not send email. A pending invite that ran out is marked expired when the same account is re-invited.

Court types: `standard,tournament,vip`. Hourly rates: 0–1,000,000 PHP.
Court PATCH status: `available,maintenance,inactive`. Taking a court offline
requires `statusNote`; setting it to `available` clears the note. `description` may be empty. Existing bookings are retained, not silently cancelled.
Staff have no per-permission scopes; a staff record only has a status. Operational access follows the staff role.
Direct assignment still requires an administrator-provisioned staff role. New invitation acceptance can grant staff role to an existing active account; a superadmin can also invite a brand-new email with `POST /admin/staff/invite`, which creates the staff account and emails a one-time set-password link.

### Bookings

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /bookings` | Signed in | Own bookings by default; owner/staff/admin get the full list (`page,limit` max 100, `meta.total`), start order with `date`, newest first without it. Everyone may filter by booking `status` (400 on an unknown value). Rows include `courtName` |
| `GET /bookings/summary?month=YYYY-MM` | Staff/court owner | Active bookings per Manila day: `[{date,bookings,bookedMinutes}]`; 400 on a bad month |
| `GET /bookings/members?page=&limit=&q=` | Staff/court owner | Players who have booked, newest visit first: `[{playerId,name,visits,bookings,noShows,lastVisitAt,nextBookingAt}]` with `meta {page,limit,total,active}`. `visits` counts checked-in/completed bookings, `bookings` excludes cancelled ones, `active` counts players who visited in the last 30 days. `q` (up to 100 chars) matches every word against first or last name. Walk-in guests are not listed |
| `GET /bookings/revenue?month=YYYY-MM` | Court owner | `{month,collected,outstanding,refunded,days:[{date,revenue,bookings}],payments:[{status,count,amount}]}`; `days` counts paid bookings only, unpaid/pending cancellations and no-shows are excluded; 400 on a bad month, 403 for other roles |
| `POST /bookings` | Player/organizer/admin | `{courtId,startAt,endAt}`; 201 |
| `PATCH /bookings/:id/confirm` | Staff/admin | `{}`; pending → confirmed |
| `PATCH /bookings/:id/check-in` | Staff/admin | `{}`; confirmed → checked_in |
| `PATCH /bookings/:id/check-out` | Staff/admin | `{}`; checked_in → completed |
| `PATCH /bookings/:id/reopen` | Staff/admin | `{}`; completed → checked_in (undo a mistaken check-out) |
| `PATCH /bookings/:id` | Staff | `{courtId,startAt,endAt}`; reschedule with booking and tournament-block checks (409 `CONFLICT` / `TOURNAMENT_BLOCKED`). A different court or length is repriced; 409 when the price would change after a payment was recorded |
| `PATCH /bookings/:id/color` | Staff | `{color}`; staff color tag, one of yellow/green/blue/purple/pink/orange/teal |
| `PATCH /bookings/:id/cancel` | Booking player or staff/admin | `{reason}`; pending/confirmed → cancelled |

Bookings must start in the future and last 30–480 whole minutes. Amount is
calculated from the current court rate; clients cannot submit prices or
identity fields. New bookings are pending/unpaid. Half-open time ranges
`[startAt,endAt)` allow adjacent sessions, but overlap with pending, confirmed,
or checked-in bookings returns 409. A per-court transaction revision serializes
concurrent reservation attempts across server processes. Availability reads
are advisory; booking creation is authoritative.

Creation also writes an in-app notification. Cancelling a paid booking creates
a pending refund request in the same transaction. Cancellation does not itself
refund money. Owners may view all arena bookings but cannot perform staff
check-in/out merely by holding the owner role.

### Tournaments and organizer access

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /tournaments` | Signed in | Non-draft tournaments; filters `status,venue,type,sport,page,limit`. `sport=badminton` also matches older tournaments saved without a sport. Unknown `sport` → 400 `VALIDATION_ERROR` |
| `GET /tournaments/mine` | Organizer/admin | Linked tournaments (including drafts); admin sees all |
| `GET /organizer/current-tournament` | Organizer/admin | The one tournament the organizer works in, plus every managed tournament. Optional `?tournament=<id>` accepts a managed deep link (403 otherwise) and makes it current. With no stored choice, auto-selects the only tournament or the most recently updated one, and persists the choice |
| `PATCH /organizer/current-tournament` | Organizer/admin | `{tournamentId}`; switches the current tournament and records `current_tournament_changed`. 403 when the account does not manage it |
| `PATCH /organizer/sport` | Organizer | `{sport}` (`badminton` or `pickleball`); one-time choice for organizers with no saved `organizerSport` (approved before sports existed). Already set → 409 `CONFLICT` (staff/admin change it); other sport values → 400; audited as `organizer_sport_chosen` |
| `GET /tournaments/:id` | Signed in | Non-draft details; linked organizer/admin can also see drafts. Registration is open when the registration window is open and at least one category has a free slot |
| `POST /tournaments` | Organizer/admin | Creation payload below; 201 draft and main-organizer link. The sport comes from the organizer's `organizerSport`: a different `sport` → 403 `FORBIDDEN`, `pickleballRules` from a badminton organizer → 422 |
| `PATCH /tournaments/:id` | Linked organizer/admin | Draft fields and valid status transitions; after publish only `officialPlayersFrom` is editable. Publishing a pickleball tournament (`status: "open"`) with no categories → 422 `VALIDATION_ERROR`; badminton publishing is unchanged |
| `POST /tournaments/:id/postpone` | Linked organizer/admin | `{startsAt,endsAt,reason?}`; dedicated action releases schedule blocks and notifies players |
| `POST /tournaments/:id/reopen-registration` | Linked organizer/admin | `{registrationClosesAt}`; reopens entries on a `closed` tournament, or an `open` one whose deadline passed, by setting `status: "open"` and the new closing time (the opening time becomes now if it was missing). Audited as `tournament_registration_reopened`; every player gets an in-app notice. Errors: 403 not a manager, 409 `CONFLICT` other statuses or registration still open, 409 `SCHEDULE_PUBLISHED`, 409 `DRAW_LOCKED` when any category draw is locked, 422 closing time not in the future or not before play starts, 400 invalid body |
| `POST /tournaments/:id/cancel` | Linked organizer/admin | `{reason,confirm?}`; dedicated action queues eligible refunds; may require confirmation |
| `GET /tournaments/:id/categories` | Signed in | Categories for visible tournaments; draft categories require linked organizer/admin |
| `POST /tournaments/:id/categories` | Linked organizer/admin | Create category on a draft tournament. Pickleball tournaments default `stageFormats` to one game to 11, win by 2; pickleball `pointsPerGame` must be 11, 15 or 21 (also on PATCH) → 422 `VALIDATION_ERROR`. `gamesPerMatch` is 1 or 3, or 5 for pickleball only (5 on a badminton category → 422) |
| `PATCH /tournaments/:id/categories/:catId` | Linked organizer/admin | Any category field (partial). Allowed while the tournament is `draft`, `open`, `closed` or `postponed` and the category draw is not locked (409 otherwise). On a published tournament: `type`, `gender`, `ageGroup` and `requiresBirthCert` cannot change once the category has a live entry (409 `CATEGORY_HAS_ENTRIES`); `slotLimit` cannot drop below the entries holding a slot (409); a new `entryFee` applies to new entries only. Returns `meta {changed, regenerateDraw}`; `regenerateDraw` is true when format/bracket fields changed and a draft draw exists. Published edits are audited as `category_settings_changed` |
| `DELETE /tournaments/:id/categories/:catId` | Linked organizer/admin | Delete draft category before draw lock |
| `GET /tournaments/:id/organizers` | Linked main organizer/admin | Active main/co-organizer assignments |
| `POST /tournaments/:id/co-managers` | Linked main organizer/admin | `{userId}`; add a co-manager |
| `PATCH /tournaments/:id/organizers/:userId/revoke` | Linked main organizer/admin | `{}`; revoke co-manager access |
| `GET /users/search` | Organizer/admin | Player name, team and email search for co-manager selection |
| `GET /entries/mine` | Player | Paginated own entries. Optional `entryId` limits results to one visible entry. Also triggers invite expiry and 24-hour invite reminders |
| `POST /tournaments/:id/entries` | Verified Tournament Player | Singles: `{categoryId,teamName?,registrantId?}` — register yourself or another verified player (who must accept within 48 hours, otherwise the entry is cancelled and the slot released), or `{categoryId,teamName?,guests:[guest]}` for a tournament-scoped guest (see below). Doubles: `{categoryId,teamName?,partnerId}`; the verified partner accepts within 48 hours. The submitter is always verified, pays the full fee, and is the only payer |
| `PATCH /entries/:id/partner` | Invited partner | `{action:"accept"|"decline",token?}`. New emails direct the player to My entries. Previously emailed tokens remain single-use and expire with the invite. Decided invites answer 409 |
| `PATCH /entries/:id/invite` | Invited registrant | Same shape as partner response, for register-another-player singles entries |
| `POST /tournaments/:id/guests/check` | Verified Tournament Player | `{firstName,lastName,birthdate}`; 200 `{match:false}` when no verified/pending account and no same-tournament guest shares the name and birthdate, otherwise 409 with a non-revealing message. Rate-limited with partner search |
| `GET /entries/:id/guests/documents` | Submitter, tournament manager, or Super Admin | Guest document metadata for the entry (no file IDs) |
| `POST /entries/:id/guests/:index/documents/:kind` | Entry submitter, multipart | `kind` is `valid_id`, `guardian_id` or `birth_certificate`; file under `file`. Blocked once the entry is approved |
| `GET /guest-documents/:docId/url` | Tournament manager or Super Admin | Short-lived signed content URL for a guest document; every view is audited |
| `GET /guest-documents/:docId/content?token=` | Signed link holder who still manages the tournament (or Super Admin) | Streams the guest document inline (`Cache-Control: private, no-store`); every view is audited. Guest documents are deleted 30 days after the tournament is completed (`GUEST_DOCUMENT_RETENTION_DAYS`, default 30) |
| `PATCH /organizer/registrations/:id/guests/:index` | Linked organizer/admin | Edit guest details (name, birthdate, sex, city, team, relationship) until the entry is approved; frozen after (409). Every edit is audited |
| `PATCH /entries/:id/cancel` | Submitting player, or the doubles partner | `{reason,note?}`; only eligible pending/unpaid entries. Cancelling a pending invite notifies both sides |
| `PATCH /entries/:id/archive` | Either player on the entry | `{}`; remove a `cancelled` or `withdrawn` entry from this player's `GET /entries/mine` only (the partner and organizers still see it; the record is kept). `canArchive` on each entry says when it is allowed. Errors: 404 not your entry, 409 `CONFLICT` other statuses, 409 `REFUND_PENDING` while a refund is pending |
| `GET /players/partner-search` | Verified Tournament Player | `?q=&categoryId=`. Min 3 characters for name search (case-insensitive, partial words; or an exact Tournament Player ID like `TP-XXXXXXXX`, any case, or an exact email). `data` lists verified, active players with a complete tournament profile only, never the searcher, max 20 results. With `categoryId`, `data` also leaves out players who already have a live entry or a pending invite in that category and players who fail its sex or age-group rule (mixed doubles lists the opposite sex). Matching verified players left out of `data` for these reasons are returned in `meta.unavailable` (max 10) as `{id, name, reason}`, and can't be picked. Errors: 422 short query, 400 invalid `categoryId`, 404 unknown category. Returns full name with middle name and suffix, age, city/municipality, team, and namesake notices — never birthdates or barangays. Rate-limited (30/min) |
| `GET /registrations` | Signed-in player | Legacy own-registration listing |
| `GET /organizer/registrations` | Organizer/admin | Every entry across managed tournaments (admin sees all); hides `pending_partner` entries and returns `meta.pendingPartnerCount`; supports `page`, `limit`, `status`, `tournamentId` |
| `GET /organizer/registrations/:id` | Linked organizer/admin | Review payload: player details (age, sex, address, contact, team, ID status), partner, category and fee, tournament payment and contact, document metadata (no file IDs), screening `flags`, and read-only `decision` once decided |
| `PATCH /organizer/registrations/:id` | Linked organizer/admin | `{action:"approve"}` or `{action:"reject", rejectionReason, note?, playerId?, guestIndex?}`. Only `under_review` entries can be decided (409 otherwise). Approve issues a unique `ENT-XXXXXX` code and snapshots the tournament payment deadline; it never sets identity status. The review shows the Verified badge and Tournament Player ID plus the Guest badge with guest documents, and documents stay viewable with signed access. Reject requires a preset reason; account document reasons (`id_unclear`, `guardian_id_missing`, `birth_certificate_invalid`) require `playerId` and are rejected with `DOCUMENT_VERIFIED` when every player in the entry is verified — use an eligibility reason instead; guest document reasons (`guest_id_unclear`, `guest_birth_certificate_invalid`) require `guestIndex`. `other` requires a note. Each decision sends in-app and email letters and writes an audit entry with before/after |
| `PATCH /organizer/registrations/:id/archive` | Linked organizer/admin | `{}`; hide a cancelled entry from organizer lists while retaining its record, history and audit |
| `GET /organizer/registrations/:id/documents/:documentId/url` | Linked organizer/admin | Short-lived manager-scoped signed content URL (`DOCUMENT_URL_TTL_SECONDS`, default 300) for a document belonging to a player on this entry |
| `GET /organizer/registrations/:id/documents/:documentId/content?token=` | Signed link holder who is still a linked organizer | Streams the private document inline with `Cache-Control: private, no-store`; every view is audited as `document_viewed` |
| `GET /entries/:id/payment` | Entry submitter or a player on the entry (`player`) | Payment details (GCash QR, bank details, refund policy), amount, deadline, `canSubmit`/`blockReason`, `readOnly` and `handledBy`, jersey players (only when the tournament offers jerseys), and submitted proofs. A partner who is not the submitter gets a read-only payload. Runs the deadline sweep first |
| `POST /entries/:id/payment` | Entry submitter only (`player`), multipart | Fields: `reference` (3-50 chars), `method` (`gcash` or `bank`), `amountPaid` (must equal the entry amount exactly), `confirmed=true`, `jerseySizes` (JSON; one `{playerId,size}` per player, only when `jerseyOption` is on; sizes XS-XXXL), file `proof` (image or PDF, `DOCUMENT_MAX_BYTES`). Moves the entry to `payment_submitted`. Non-submitters get 403. Errors: `PAYMENT_CLOSED` after the deadline, `PAYMENT_PENDING` if a proof is waiting, `AMOUNT_MISMATCH`, `JERSEY_NOT_OFFERED`, `DUPLICATE_REFERENCE` |
| `GET /organizer/payments` | Organizer/admin | Entries with payment state for managed tournaments. Filters: `tournamentId`, `categoryId`, `status` (`unpaid`, `to_verify`, `paid`, `expired`), `q`, `page`, `limit`. `meta` has totals (collected, to verify, unpaid, counts), per-category totals, and category options |
| `POST /organizer/payments/manual` | Linked organizer/admin | `{registrationId,reference?}`; record exact entry fee as cash received in person for an approved, unpaid entry before its deadline; activates entry, notifies players and audits manager |
| `GET /organizer/payments/:paymentId` | Linked organizer/admin | Review payload: amount vs expected (`amountMismatch`), reference, submitter, jersey sizes, proof metadata (no file IDs), `canDecide`, and the read-only `decision` once decided |
| `PATCH /organizer/payments/:paymentId` | Linked organizer/admin | `{action:"confirm"}` or `{action:"reject", rejectionReason, note?}` (reasons: `amount_not_exact`, `unclear_proof`, `wrong_account_or_reference`, `other` with a note). Only a pending proof on a `payment_submitted` entry can be decided (409 otherwise). Confirm → entry `active`, payment `paid`. Reject → entry back to `approved` before the deadline, or `expired` after it |
| `GET /organizer/payments/:paymentId/proof/url` | Linked organizer/admin | Short-lived manager-scoped link to the proof (`DOCUMENT_URL_TTL_SECONDS`) |
| `GET /organizer/payments/:paymentId/proof/content?token=` | Signed link holder who is still a linked organizer | Streams the proof inline, `Cache-Control: private, no-store`; every view is audited as `payment_proof_viewed` |
| `GET /tournaments/:id/official-players` | Any signed-in user | Names, category and team only (no IDs, documents, contacts, or payment data). Hidden (`data: []`, `meta.visible: false`) until the tournament's `officialPlayersFrom` time; managers of the tournament always see it. Query: `paid=true` (active entries only), `categoryId`, `q` |

Tournament fields: `sport` (`badminton` or `pickleball`; set on create from the organizer account's `organizerSport`, which is `badminton` when missing; optional in the create body and must match; never editable, so `sport` in a PATCH → 400; picks the scoring rules: badminton is scored live by the umpire, pickleball results are entered after the match), `officialPlayersFrom` (ISO date or `null`, editable on any non-draft tournament; other fields only while draft) and `payment.reminderLeadHours` (1–168, default 24, draft only). Entry payment deadline is snapshotted from `payment.paymentDeadline` at approval.

Scheduled job: `npm run jobs:run` (server folder) expires approved entries past their deadline, sends one payment reminder per entry inside the lead window, and applies account-recovery transfers whose 48-hour hold has passed. Run it every 15 minutes with Windows Task Scheduler (dev) or the host's cron (production). The same checks also run on entry reads, entry creation, organizer approval, and the Super Admin recovery queue, so slots are released and transfers applied even without the job.
| `GET /tournaments/:id/registrations` | Linked organizer/admin | Legacy manager entry listing |
| `POST /tournaments/:id/registrations` | Signed-in player/organizer/admin | Legacy placeholder; returns 501 `NOT_IMPLEMENTED`. Use `POST /tournaments/:id/entries` |
| `GET /organizer-requests` | Signed in | Own requests; staff/admin see review queue, each row with `playerName` |
| `POST /organizer-requests` | Player/admin | `{message, sport?}` (`badminton` by default, or `pickleball`); 201 pending; duplicate pending request → 409 |
| `PATCH /organizer-requests/:id` | Staff/admin | `{status:"approved"}` or `{status:"rejected", reason?}` (reason up to 500 chars, saved as `rejectionReason`); approval atomically grants organizer role and sets `organizerSport` to the request's sport; rejection grants nothing. Both send the player an in-app `system` notification linking to `/player/organizer` (the rejection one includes the reason) |
| `POST /tournaments/:id/invites` | Linked main organizer/admin | `{}`; 201 `{id,code,expiresAt}`; six-digit code shown once, expires in 24 hours |
| `GET /tournaments/:id/invites` | Linked main organizer/admin | Paged invite status/history, excluding secret codes |
| `PATCH /tournaments/:id/invites/:inviteId/revoke` | Linked main organizer/admin | `{}`; revoke a pending active code |
| `PATCH /tournaments/:id/organizers/:userId/revoke` | Linked main organizer/admin | `{}`; remove active co-organizer access; preserves attribution |
| `POST /invites/redeem` | Player/admin | `{code}`; atomic single-use redemption, co-organizer link, role grant, session rotation |
| `GET /matches` | Signed-in player/organizer/admin | Optional `tournamentId,page,limit`; organizers see only managed tournaments; players see published schedule rows only |
| `GET /tournaments/:id/schedule` | Linked tournament organizer | Paginated manager schedule, courts, categories and conflicts |
| `PATCH /tournaments/:id/scoring-settings` | Linked tournament organizer | Updates player rest, reminders, umpire code limits and the no-show timer. Matches can start five minutes early. Walkovers credit the round's point target to zero for each game needed to win |
| `POST /tournaments/:id/schedule/courts` | Linked tournament organizer | Court name, Manila availability windows, optional booking-court link and schedule revision |
| `POST /tournaments/:id/schedule/generate` | Linked tournament organizer | `{scheduleRevision}`; locked draws only |
| `PATCH /tournaments/:id/schedule/:matchId` | Linked tournament organizer | `{scheduleRevision,courtId,date,startTime,locked}`; stale revision → 409 |
| `POST /tournaments/:id/schedule/swap` | Linked tournament organizer | `{scheduleRevision,firstMatchId,secondMatchId}` |
| `GET /tournaments/:id/schedule/conflicts` | Linked tournament organizer | Paginated conflict list with plain-word `message` per conflict (no raw codes) |
| `GET /tournaments/:id/schedule/:matchId/earliest` | Linked tournament organizer | Preview the first slot satisfying all hard rules (feeder buffer, player overlap, court window, breaks) |
| `POST /tournaments/:id/schedule/:matchId/earliest` | Linked tournament organizer | `{scheduleRevision}`; moves the match to that slot and audits the change; 409 when locked or no slot fits |
| `POST /tournaments/:id/schedule/publish` | Linked tournament organizer | `{scheduleRevision}`; severe conflicts or existing bookings → 409 |
| `POST /tournaments/:id/schedule/courts/:courtId/cancel` | Linked tournament organizer | `{scheduleRevision}`; returns affected matches and releases blocks |
| `GET /tournaments/:id/schedule/player` | Signed-in player | Published schedule only; day tabs from court days, `date`, `tba`, `status`, `mine`, paginated filters: category, court, player/team; `mySide` and `gamesPerMatch` per match |
| `GET /my/matches` | Signed-in player | Paginated upcoming/past matches and next-match highlight |
| `GET /organizer/players` | Linked tournament organizer | Required `tournamentId`; active, paid entries only; paginated category/search filters |

Tournament schedule timestamps are stored in UTC and interpreted in `Asia/Manila`.
Booking reservations and tournament blocks serialize through the linked court's
revision inside transactions. A blocked slot returns `TOURNAMENT_BLOCKED` with an
`actionUrl` to the tournament schedule.

### Withdrawals and refunds

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /entries/:id/withdrawal` | Either player on the entry | Current cutoff, payment/refund policy and draw-lock consequences |
| `POST /entries/:id/withdraw` | Either player on the entry | `{reason,note?}`; withdraw before cutoff or submit a request after it |
| `GET /organizer/withdrawals` | Linked organizer/admin | `view=requests|withdrawn`, optional `tournamentId,page,limit` |
| `PATCH /organizer/withdrawals/:id/request` | Linked organizer/admin | `{action:"approve"|"deny",note?}` |
| `POST /organizer/withdrawals/:id/walkovers` | — | Removed: walkovers are recorded automatically on withdrawal (`403`) |
| `POST /organizer/registrations/:id/late-entry` | Linked organizer/admin | `{action:"refund"|"reset_draw",confirm?,reason?,note?}`; reset only when existing matches have no scores |
| `POST /organizer/registrations/:id/cancel` | Linked organizer/admin | `{reason (3–500 chars), confirm?}`; cancel an `approved`, `payment_submitted` or `active` entry before the tournament day (Manila midnight). Without `confirm` → 409 `CONFIRMATION_REQUIRED` with `details {refund, paid, drawLocked, walkovers, amount}`. Paid entries go to the refund queue (source `organizer_cancelled`) only while the category draw is unlocked; once the draw is locked there is no refund, and the entry's unplayed matches become walkovers immediately. A draft draw that lists the entry must be regenerated (`regenerateDraw: true`). Players are notified in-app and by email. Errors: 403 not your tournament, 409 `CONFLICT` wrong status, live match or closed tournament, 409 `CANCELLATION_CLOSED` on or after the tournament day |
| `GET /organizer/refunds` | Linked organizer/admin | Optional `tournamentId,status,q,page,limit`; queue totals |
| `GET /organizer/refunds/:refundId` | Linked organizer/admin | Private refund detail; includes proof metadata, never file ID |
| `PATCH /organizer/refunds/:refundId` | Linked organizer/admin | Multipart `{decision:"refunded"|"denied",amount?,reference?,note?,proof?}`; one final decision |
| `GET /organizer/refunds/:refundId/proof/url` | Linked organizer/admin | Short-lived manager-scoped proof URL |
| `GET /organizer/refunds/:refundId/proof/content?token=` | Signed link holder who remains a linked organizer | Streams private proof; every view is audited |

### Umpire assignments and scoring

When a court code is issued or resent, the umpire receives an in-app notification and an email with the court day, code, and expiry.

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /tournaments/:id/umpire-players` | Linked organizer/admin | Paginated search for eligible signed-in players |
| `GET /tournaments/:id/umpire-eligibility` | Linked organizer/admin | Required `playerId,courtId,day`; eligibility and warnings |
| `GET /tournaments/:id/umpire-assignments` | Linked organizer/admin | Paginated filters `day,courtId,status`. Includes the current unused `code` from the player’s notification and `canSendCode` for an assignment that needs a fresh code |
| `POST /tournaments/:id/umpire-assignments` | Linked organizer/admin | `{playerId}` pool invite (no court/day). The umpire accepts first; the organizer then assigns their court. `{playerId,tournamentCourtId,day,confirmEliminated?}` direct court+day assignment; refused while the player still has unplayed matches |
| `POST /tournaments/:id/umpire-assignments/:assignmentId/assign` | Linked organizer/admin | Assign an accepted pool umpire to a match; `{matchId,confirmEliminated?}`. Court and day come from the match. Returns the code and sends it to the umpire’s in-app notifications immediately |
| `POST /tournaments/:id/umpire-assignments/:assignmentId/regenerate` | Linked organizer/admin | Returns a new code and sends it to the umpire’s in-app notifications. `{playerId?,confirmEliminated?}` swaps the holder for rotation |
| `POST /tournaments/:id/umpire-assignments/:assignmentId/revoke` | Linked organizer/admin | `{}` |
| `POST /tournaments/:id/umpire-assignments/:assignmentId/code-sent` | Linked organizer/admin | `{}`; records manual code delivery |
| `GET /organizer/matches` | Linked organizer/admin | Read-only monitor. Includes `umpireCode` beside the assigned umpire for scheduled and live matches. When applicable, `umpireCodeAssignmentId` lets the organizer send a code to an existing umpire whose old code is unavailable. Required `tournamentId`. Optional `status`, `q` (player or team) and pagination. Rows include `rules {pointsPerGame,winBy,cap,gamesPerMatch}` and `resultEntry {courtLabel,refereeName,notes}` (or `null`); `meta.sport`. Organizers cannot enter or change scores |
| `PATCH /tournaments/:id/matches/:matchId/correction` | Linked organizer/admin | Organizer-only correction of a completed match; `{expectedSequence,outcomeType,winnerSide?,games?,reason}` with a required reason that is logged to the audit trail. Manual umpire result entry was removed: umpires score point by point |
| `POST /tournaments/:id/matches/:matchId/umpire` | Linked organizer/admin | Assign one umpire to a match for rotation; `{assignmentId,confirmEliminated?,resendCode?}` (null clears the umpire from a match that has not started). `resendCode:true` checks that the selected umpire is still assigned. Court and day come from the match. While an umpire is working, a scheduled match on their current court can be queued. An assignment to another court returns `409 UMPIRE_BUSY`. Assigning sends the current code immediately, generating one if needed. The designated umpire can reuse it while assigned to a scheduled or live match on that court day. Each match requires an explicit umpire assignment. Only its assigned umpire can start and score it, and it appears on their dashboard. Live reassignment moves the active claim immediately; logged as `umpire_match_assigned` |
| `POST /tournaments/:id/matches/:matchId/result` | Linked organizer/admin | Pickleball only (badminton → 409 `CONFLICT`). Final result entered once after the match: `{expectedSequence, outcomeType?: "NORMAL"(default)|"RETIRED"|"WALKOVER", games: [{a,b}] (max 5; required for NORMAL), winnerSide? ("A"|"B", required unless NORMAL; NORMAL derives it from the games), format?: {pointsPerGame: 11|15|21, gamesPerMatch: 1|3|5} (defaults to the stage format), courtLabel? (≤60), refereeName? (≤120), notes? (≤500, required for RETIRED), resetDownstream?}`. 201 `{match, resetMatches, categoryCompleted, conflicts}`; the match becomes `completed` with `completedAt`, standings and bracket progression are recalculated. Games must be won by 2 and reach the target (11-10, 12-5 and ties → 422 `VALIDATION_ERROR` naming the game); games after the match is decided and missing deciding games → 422. Match already completed → 409 `RESULT_EXISTS`; stale `expectedSequence` or a repeated submit → 409 `OUT_OF_ORDER`; unknown side → 409; results locked → 409 `RESULTS_LOCKED`; other organizers → 403 |
| `PATCH /tournaments/:id/matches/:matchId/result` | Linked organizer/admin | Edit a completed pickleball result, same body; no time window. Keeps `completedAt`, sets `corrected` and `resultEntry.editedBy/editedAt`, recalculates standings and bracket. Later knockout matches already started → 409 `DOWNSTREAM_STARTED` with `details.matches`; resend with `resetDownstream: true` to clear them. Not completed → 409 `CONFLICT` |
| `POST /umpire/matches/:matchId/result` | Assigned, unlocked umpire | `{assignmentId,expectedSequence,outcomeType,winnerSide?,games? (max 5),reason?}` (reason required for retirement and disqualification); `403` if another umpire owns the match. This is how a pickleball referee records the final score (same win-by-2 checks as the organizer endpoint) |
| `PATCH /umpire/matches/:matchId/correction` | Assigned, unlocked umpire | Correct a result within 10 minutes and before the next court match or fed match starts; `COMPLETED` matches otherwise final |
| `GET /umpire/assignments` | Player | Own invitations and active assignments |
| `PATCH /umpire/assignments/:assignmentId/accept` | Assigned player | `{}` |
| `PATCH /umpire/assignments/:assignmentId/decline` | Assigned player | `{}` |
| `POST /umpire/unlock` | Player | `{assignmentId,code}`; code only, no name. Code attempts limited to 20 per 15 minutes/IP. The code is single-use: first unlock burns it, the session stays unlocked via the assignment |
| `GET /umpire/dashboard?assignmentId=` | Assigned player after code unlock | Matches on that assigned court/day only, with card fields (`category`, `court`, `scores`, `winnerSide`, `outcomeType`). Also `sport`, `pickleballRules` for pickleball, and per-match `rules {pointsPerGame,winBy,cap,gamesPerMatch}` for result forms |
| `POST /umpire/matches/:matchId/start` | Assigned player after unlock | `{assignmentId,expectedSequence}` |
| `POST /umpire/matches/:matchId/coin-toss` | Assigned player after unlock | Serving/receiving players and court ends |
| `POST /umpire/matches/:matchId/point` | Assigned player after unlock | `{assignmentId,expectedSequence,side:"A"|"B"}` |
| `POST /umpire/matches/:matchId/undo` | Assigned player after unlock | `{assignmentId,expectedSequence}` |
| `POST /umpire/matches/:matchId/prompt` | Assigned player after unlock | `{assignmentId,expectedSequence}` |
| `POST /umpire/matches/:matchId/withdraw` | Assigned, unlocked umpire | Record one side withdrawing from this match; preserve points and advance the opponent |
| `POST /umpire/matches/:matchId/retire` | Assigned player after unlock | Losing side and required reason |
| `POST /umpire/matches/:matchId/default-timer` | Assigned player after unlock | `{assignmentId,expectedSequence,absentSide:"A"|"B"|"both",absentPlayerId?,absentPlayerIds?}`; starts the organizer-configured no-show window (default 5 minutes) at scheduled time. Supply `absentPlayerIds` for player-by-player attendance or legacy `absentPlayerId` for one missing partner |
| `POST /umpire/matches/:matchId/default-arrived` | Assigned player after unlock | `{assignmentId,expectedSequence,absentPlayerIds?}`; updates who is still absent while keeping the timer deadline. An empty or omitted list clears the running timer |
| `POST /tournaments/:id/matches/:matchId/default-override` | Linked organizer/admin | `{note?}`; lets a partially absent doubles pair play on, clears the timer, logs `default_overridden` |
| `POST /umpire/matches/:matchId/default-finalize` | Assigned player after unlock | `{assignmentId,expectedSequence}`; records the automatic walkover once the timer expires (timers also expire on their own via the job run). Both sides absent records no result, clears the timer, and notifies the organizer to decide |
| `POST /umpire/matches/:matchId/complete` | Assigned player after unlock | `{assignmentId,expectedSequence}` |
| `GET /tournaments/:id/live` | Player | Paginated scheduled/live/completed matches; signed-in only. Each row has `sport` and, for pickleball, `serve {side, serverNumber, call, timeoutsUsed}` (no player ids) |
| `GET /matches/:matchId/live` | Player | Live score view; signed-in only. Includes `sport`, the pickleball `serve` block, and for badminton `serve {side,server}` plus the scoring `prompt` (`interval`, `change_ends`, `next_game`) |
| `GET /matches/:matchId/point-log` | Player | Point-by-point log for published schedules; `{sequence,side,scorer,server,game,score,at}` per rally, oldest first. Read-only |

### History, reports, exports, audit and editions

All player history routes require sign-in. Other players' records include only
completed-tournament names, teams, placements, match outcomes and scores.

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /history/tournaments` | Signed in | Completed tournaments; `q,year,page,limit`; grouped by linked series and edition |
| `GET /history/tournaments/:id` | Signed in | Completed tournament placements and linked editions |
| `GET /history/tournaments/:id/categories/:catId/matches` | Signed in | Finished match results with per-game scores; paginated |
| `GET /players/me/record` | Player | Own entries and records; paginated |
| `GET /players/:id/record` | Signed in | Own full record or another player's completed results only |
| `GET /organizer/dashboard` | Organizer/admin | Counts and today's matches for managed tournaments; admin sees all |
| `GET /tournaments/:id/report` | Linked organizer/admin | Category registrations, payment and refund totals, schedule/result completion |
| `GET /tournaments/:id/exports/masterlist` | Linked organizer/admin | CSV of active entries only; includes entry code, names, category, team, payment state and contacts |
| `GET /tournaments/:id/exports/payments` | Linked organizer/admin | CSV payment and refund report |
| `GET /tournaments/:id/exports/results` | Linked organizer/admin | CSV placements and completed match results |
| `GET /tournaments/:id/audit` | Linked organizer/admin | Read-only, paginated tournament audit; optional `targetType,action` |
| `PATCH /tournaments/:id/edition` | Linked organizer/admin | `{previousEditionId}`; previous edition must be completed and manager-accessible; `null` unlinks |

### Tournament role scope

| Role | Allowed access |
| --- | --- |
| Signed-in player | Non-draft tournament views, own entries and record, locked draws/results, completed history, another player's public completed record |
| Linked tournament organizer | Manager operations and private tournament data for linked tournaments only |
| Superadmin | Organizer operations across tournaments |
| Unlinked organizer | No manager data or actions for another organizer's tournament |

Every tournament endpoint requires sign-in. Organizer role alone never grants
access to another manager's tournament. Public draw/results/history views omit
player and registration IDs, other players' contacts and payment records,
documents and umpire codes. Document and proof content uses short-lived
manager-scoped signed links; every view is logged.
Audit records redact code, token, salt, password and signature fields on write
and read. CSV exports are audited, formula-safe, and exclude documents and proofs.
Tournament reports have no PDF export.

Tournament creation payload:

```json
{
  "name": "Manila Open",
  "venue": "Shuddle Arena",
  "startsAt": "2027-01-21T02:00:00Z",
  "endsAt": "2027-01-22T10:00:00Z",
  "registrationOpensAt": "2027-01-01T00:00:00Z",
  "registrationClosesAt": "2027-01-20T16:00:00Z",
  "payment": {
    "gcashQrUrl": "https://example.com/gcash.png",
    "paymentDeadline": "2027-01-20T16:00:00Z",
    "refundPolicyText": "Refund requests follow tournament policy."
  },
  "contactPerson": { "name": "Organizer", "email": "organizer@example.com" }
}
```

`name` required; remaining fields optional until publication. The create request
always makes a draft; add categories separately with `POST /tournaments/:id/categories`.
Category formats are `group_then_knockout`, `round_robin`,
`single_elimination`, and `double_elimination` (pickleball tournaments only,
at least 3 entries: winners bracket, losers bracket and one grand final, no
bracket reset; matches carry `bracket` and `sourceMatchA/B` + `sourceTakeA/B`);
entry type is singles or doubles. Draft publication
requires venue, event dates and registration dates. Event and registration
timestamps use Asia/Manila semantics and are stored in UTC.

Status transitions: `draft → open → closed → ongoing → completed`, with
`postponed` and `cancelled`. Postpone and cancel use dedicated actions; a plain
status patch to either returns 409. Completed and cancelled tournaments are
terminal. Skips and other invalid transitions return 409.

Organizer approval has no target tournament in the schema, so it grants the
role; the main-organizer link is created when that player creates a tournament.
Invalid, expired, and consumed invite codes all return 409. An existing
organizer link cannot be downgraded by redeeming another code.
Only main organizers (and admins) can issue/revoke organizer codes and revoke co-organizer access.
Revoked co-organizers retain a historical link but lose scoped access immediately;
re-redeeming a fresh code can restore access. Account-level organizer role can remain
after revocation and alone grants no tournament access. Invite codes are never listed.

### Draws, results and standings

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /tournaments/:id/categories/:catId/draw` | Linked organizer/admin | Draft or locked draw with entries, matches, payment warnings and revision |
| `POST /tournaments/:id/categories/:catId/draw/generate` | Linked organizer/admin | `{drawRevision}`; draw revision and warnings. The round-robin bracket format uses active entries to form balanced brackets of 4 or 5. A single bracket finishes by standings. Multiple brackets feed knockout. Draw generation returns 422 when the active entry count cannot fit |
| `POST /tournaments/:id/categories/:catId/draw/regenerate` | Linked organizer/admin | `{drawRevision,confirm}`; replaces a draft draw |
| `POST /tournaments/:id/categories/:catId/draw/lock` | Linked organizer/admin | `{drawRevision,confirm}`; freezes the draw |
| `POST /tournaments/:id/categories/:catId/draw/reset` | Linked organizer/admin | `{drawRevision,confirm}`; removes matches and unlocks |
| `POST /tournaments/:id/categories/:catId/draw/move` | Linked organizer/admin | `{drawRevision,entryA,entryB}`; swap two draft entries |
| `POST /tournaments/:id/categories/:catId/draw/seed` | Linked organizer/admin | `{drawRevision,entryId,seed}`; null clears |
| `GET /tournaments/:id/draw?categoryId=` | Signed in | Locked draw labels for players; no IDs or contact data |
| `GET /tournaments/:id/categories/:catId/results` | Signed in | Locked draw for non-managers. Returns brackets and standings, knockout rounds, placements, fixed ranking steps, manager flag and `resultsRevision`. Manager payloads add entry IDs. Double-elimination rounds carry `bracket` (`winners`, `losers`, `grand_final`) and pending slots read "Winner of G#" or "Loser of G#" |
| `GET /tournaments/:id/results` | Signed in | Per-category completion, champion, runner-up and joint third |
| `GET /public/tournaments?sport=` | Public (no session) | `sport` `badminton` or `pickleball` (else 400). Newest 50 open, closed, ongoing or completed tournaments of that sport: `{id,name,status,venue,startsAt,endsAt}` only |
| `GET /public/tournaments/:id/results` | Public (no session) | Same as `GET /tournaments/:id/results` for a signed-in non-manager: locked categories only; 404 for draft or cancelled tournaments |
| `GET /public/tournaments/:id/categories/:catId/results` | Public (no session) | Same as the signed-in category results for a non-manager: locked draws only, no entry IDs, `mine` always false; 404 otherwise. Shows player and team display names |
| `GET /tournaments/:id/champions` | Linked organizer/admin | Champion player IDs and names, readable by the next edition for defending-champion seeding |
| `POST /tournaments/:id/complete` | Linked organizer/admin | `{confirm}`; 409 `CONFIRMATION_REQUIRED` lists unfinished categories. Sets completed, publishes and locks results |
| `POST /tournaments/:id/categories/:catId/entries/:entryId/disqualify` | — | Removed: only the assigned umpire records disqualifications at the court (`403`) |

Standings are recomputed from stored matches on every read; there is no standings collection. Ranking is fixed: match wins, then head-to-head when exactly two entries are tied, then game difference, point difference and total points for three or more, then defending champion and earlier registration. There is no organizer setting and no random source.

Standings are recomputed from stored matches on every read. In a new knockout draw with byes, qualifier slots resolve after all group results are final. The qualifiers with the greatest point difference receive the byes. Equal differences are broken by bracket finish, total points scored, then bracket letter. Knockout matches carry `gameNumber` (G1, G2, …). Byes keep their slots and receive no number. Winner advancement follows `nextMatchId`/`nextSlot`. Score corrections recalculate automatically. A correction that changes a started downstream match returns 409 `DOWNSTREAM_STARTED` with the affected matches unless `resetDownstream` is confirmed, which clears and audits them. All result changes bump the category `resultsRevision` inside the match transaction.

### Reviews, notifications, records, and administration

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /reviews` | Public | Optional `courtId` |
| `GET /reviews/mine` | Signed-in player or organizer | The caller’s paginated reviews with court names |
| `GET /reviews/bookings` | Signed-in player or organizer | The caller’s completed bookings that are available to review |
| `POST /reviews` | Player/organizer/admin | `{bookingId,rating,comment?}`; own completed booking, integer rating 1–5; one per booking; 201 |
| `PATCH /reviews/:id` | Review author | `{rating,comment?}`; updates the rating and comment |
| `GET /notifications` | Signed in | Own notifications |
| `GET /notifications/unread-count` | Signed in | `{count}` of own unread notifications. For players it first creates a one-time "Court time ending soon" notice for bookings ending within 10 minutes. The header polls this every 60 s |
| `PATCH /notifications/:id` | Notification owner | `{read:true}` |

Each notification carries `related` ids (`bookingId`, `registrationId`, `tournamentId`, `matchId`, `umpireAssignmentId`) and an `actionUrl`, the in-app path it opens (for example `/organizer/registrations/:id?tournament=:id` for managers). The app's `getNotificationRoute` sends the shared umpire link to `/player/umpire` for users without organizer access. Purely informational notices, such as the Google sign-in broadcast, have no `actionUrl`. `PATCH /notifications/:id` can be repeated safely and returns `404` for another user's notice.

Broadcast notifications are limited to public events: Google sign-in turned off or back on (all active users), a tournament moving from draft to open (all players), and a court hourly rate change (all players). Admin actions such as role or status changes, audit entries, credentials and review internals are never broadcast.
| `GET /payments` | Signed in | Own payment records; all booking payments for owner/staff/admin |
| `POST /payments` | Owner/staff/admin | `{type,bookingId|registrationId,method,provider,providerReference?}`; server derives payer, amount, and currency; creates pending payment |
| `PATCH /payments/:id` | Authorized owner/staff/admin | `{status:"paid"|"failed"}`; pending-only transition; a cancelled booking or withdrawn registration accepts only `failed`; the booking/registration `paymentStatus` is then recomputed from its payments and refunds |
| `GET /refunds` | Signed in | Own booking refunds; full booking refund queue for owner/staff/admin. Rows come from `refunds` with `type:"booking"` and use `decidedBy`, `decidedAt`, `note` (formerly `reviewedBy`, `resolvedAt`, `adminNote`) |
| `PATCH /refunds/:id` | Owner/staff/admin | `{status:"approved"|"rejected"|"processed"}`; approval and processing enforce linked payment balance; processing recomputes the booking `paymentStatus`. 404 for a tournament refund id |
| `GET /reports` | Signed in | Own report records |
| `GET /staff/reports/:type` | Staff/superadmin | `type` is `tournaments`, `organizers`, `players` or `revenue`. Query: `from`, `to` (Manila `YYYY-MM-DD`), `format=csv` and `status`: a non-draft tournament status; organizer `active\|suspended`; player `booked\|entered`; revenue payment method. Revenue also takes `group=day\|week`, covers court-booking payments only and is limited to the last 31 days (default 7). Returns `{columns,rows,summary,total,truncated}` (max 1000 rows, no contact details). 400 bad filter, 403 other roles, 422 `INVALID_RANGE`; CSV creates a `reports` record and returns 503 `PDF_REPORTS_DISABLED` when exports are off |
| `GET /drive/status` | Signed in | `{configured,connected,folderUrl}` for the caller's Google Drive link; `folderUrl` is the "shuddle-arena reports" folder (stored on connect and on each saved report), or `null` |
| `GET /drive/connect` | Signed in | Redirects to Google consent (`drive.file` scope); callback stores the refresh token encrypted per user |
| `GET /drive/callback` | Google redirect | Stores the connection, then redirects to the caller's `/{workspace}/profile?drive=connected|failed` |
| `DELETE /drive` | Signed in | Removes the caller's stored Drive connection; 204 |
| `POST /drive/reports?filename=&type=` | Signed in; body `application/pdf` (max 10 MB, `%PDF-` checked) | Saves the PDF to `shuddle-arena reports/M-D-YY/` in the caller's Drive and creates a `reports` record; `409 DRIVE_NOT_CONNECTED` when not connected |
| `GET /issues` | Owner/staff (`issues`)/admin | All arena issues |
| `POST /issues` | Owner/staff (`issues`)/admin | `{title,description,priority,category}`; priority low/medium/high/critical; category `system` (superadmin queue) or `facility` (staff queue); 201 open issue |
| `GET /problems` | Staff/superadmin | Superadmin: `system` issues only. Staff: `facility` issues (uncategorized ones count as facility) plus booking refunds. Items carry `kind: issue\|refund` and `category` |
| `PATCH /problems/:kind/:id` | Staff/superadmin, own scope | `{status, reason}`; `kind` is `issue` (`in_progress\|resolved\|closed`) or `refund` (`approved\|rejected`). A problem outside the caller's scope is 404; a decided one is 409. Audits the decision and notifies the reporter |
| `GET /users` | Admin | Paginated users without password hashes; excludes accounts left with status `deleted` by account recovery |
| `PATCH /users/:id` | Admin | Partial `{roles,status,organizerSport}` plus `reason`; `status` is `active` or `suspended`; `organizerSport` (`badminton` or `pickleball`) sets which tournaments an organizer can create; `roles` must be exactly one of `player`, `court_owner`, `staff`, `superadmin`, or `player`+`tournament_organizer` (else `400`); cannot change own account |
| `DELETE /users/:id` | Admin | `{reason}` (5-1000 chars); needs a fresh email-code + PIN confirmation, consumed on use. Hard deletes the user document plus personal data (identity documents and their files, profile picture, notifications, password resets, Drive connection, verification change and organizer requests, tournament organizer grants, sessions) and their court history (bookings with their cancellations and check-ins, booking payments and their proofs, refunds, court reviews, requested reports, filed issue reports), revokes open umpire assignments and cancels open recovery requests. People lists for every role (members, staff, organizer requests, tournament players, official players) leave deleted accounts out; entries with a remaining partner or guest stay. Organizer registrations hide a deleted player's entry only once it no longer holds a slot. Tournament entries, entry payments and matches keep the old user id so partners, opponents and brackets stay intact. Writes one `account_deleted` audit record whose `before` holds the email, name, roles and status, and copies the user's roles onto audit entries they made as `actorRoles`. `204`. Errors: `400` bad body, `403 FORBIDDEN` own or superadmin account, `403 CONFIRMATION_REQUIRED`, `404` unknown or already deleted |
| `POST /admin/staff/invite` | Superadmin | `{email}` (strict; lowercased). Creates an active staff account (placeholder name, no password) with a 24-hour one-time set-password token, records `staff_invited` audit, and emails `<CORS_ORIGIN>/auth/reset-password?token=<64 hex>`; the link is used with `POST /auth/reset-password`. `201` with the `GET /staff` row plus `user.roles`. Inviting an email whose invite is still `awaitingSetup` resends instead: the old link is voided, a new 24-hour link is emailed, and `staff_invite_resent` is audited (`503 DELIVERY_FAILED` leaves the account in place). Errors: `400` bad body, `403` not superadmin, `409 CONFLICT` email already has an account that set a password or uses Google (change its roles instead), `503 INTEGRATION_UNAVAILABLE` Brevo email not configured or disabled (nothing created), `503 DELIVERY_FAILED` Brevo rejected the email (account removed again). Sent through Brevo directly like password recovery, so it is delivered in development too |
| `GET /admin/owners` | Superadmin | Newest 100 court owners as `{_id,userId,status,createdAt,user:{_id,email,status,profile,roles},awaitingSetup}`; `_id` is the user id, `status` is the account status with `suspended` shown as `inactive`, deleted accounts left out; no paging meta |
| `POST /admin/owners/invite` | Superadmin | `{email}`; same flow, resend rule and errors as `POST /admin/staff/invite`, but creates a `court_owner` account and audits `owner_invited` / `owner_invite_resent`. `201` with the `GET /admin/owners` row. An unused invite resends only for its own role; inviting it for the other role, or while the account is inactive, is `409 CONFLICT` |
| `PATCH /admin/staff/:id/status` | Superadmin | `{status,reason}`; `status` is `active` or `inactive`, `reason` 5-1000 chars. Sets `staff.status`, which adds or removes the staff role, and audits `staff_status_updated`. Returns the staff row. Errors: `400` bad id or body, `403` superadmin account, `404` no staff record, `409` already in that status or an open or closed invite |
| `PATCH /admin/owners/:id/status` | Superadmin | Same body and errors for a court owner; `inactive` suspends the account (signed out, cannot sign in), `active` restores it. Audits `owner_status_updated` and returns the owner row |
| `GET /admin/tournaments` | Superadmin | Paginated tournaments (`page,limit`), optional `sport` (`badminton` also matches tournaments without a sport; unknown → 400). Each row adds `organizer: {email,name}` or `null` when the organizer account was deleted |
| `GET /admin/audit` | Superadmin | Paginated audit (`page,limit`), optional `actorRole` (`superadmin,court_owner,staff,player`) matching live actors with that role or entries whose `actorRoles` holds it. Rows add `actorUser` and `targetUser` (`null` once deleted) |
| `GET /admin/overview` | Superadmin | Platform counts; `users` leaves out accounts with status `deleted` |

User statuses accepted by PATCH: `active,suspended`; omit `status` to keep a `pending` account pending. Roles:
`player,staff,court_owner,tournament_organizer,superadmin`; at least one required.
An organizer role alone does not grant access to another organizer's tournament.

### Edit locks (concurrency control)

An open edit form holds a short lock on its record so two users cannot overwrite each other's changes.
Each held lock is one row in the `locks` collection: `key` (`<collection>:<id>`, unique), `owner` (user id) and `expiresAt`.
A lock counts only while `expiresAt` is in the future and a TTL index deletes stale rows, so a closed tab frees it after
`EDIT_LOCK_TTL_SECONDS` (default 300). The locked record itself is never written, so `updatedAt` does not change.

| Endpoint | Access | Contract |
|---|---|---|
| `POST /locks/:resource/:id` | Same scope as the record's edit routes | Body `{}`. Takes or renews the caller's lock → 200 `{expiresAt,serverNow,ttlSeconds,updatedAt}`. Held by someone else → 409 `RECORD_LOCKED` with `details:{lockedBy:{id,name},expiresAt,serverNow,remainingSeconds}`. Unknown resource → 400, missing record → 404, out of scope → 403 |
| `DELETE /locks/:resource/:id` | Signed in | Releases the caller's own lock → 204. Does nothing when someone else holds it |

`:resource` is one of `court, booking, tournament, category, match, registration, payment, refund,
tournament_refund, user, issue, staff, organizer_request`. `refund` and `tournament_refund` both lock rows in
`refunds`; each accepts only its own `type` (booking / tournament) and answers 404 for the other. The holder's display name is the only profile
data returned, never an email.

Edit routes on those records answer 409 `RECORD_LOCKED` (same details) while another user holds a live lock,
and release the caller's own lock after a successful write. A record nobody has locked stays editable, so
one-click actions keep working. Guarded routes: `PATCH|DELETE /courts/:id`, `PATCH /courts/:id/{status,rate,hours}`,
`PATCH /bookings/:id`, `/color`, `/confirm`, `/check-in`, `/check-out`, `/reopen`,
`PATCH|DELETE /tournaments/:id`, `PATCH|DELETE /tournaments/:id/categories/:catId`,
`PATCH /tournaments/:id/schedule/:matchId`, `PATCH /organizer/registrations/:id` and `/archive`,
`PATCH /organizer/withdrawals/:id/request`, `POST /organizer/registrations/:id/late-entry`,
`PATCH /organizer/payments/:paymentId`, `PATCH /organizer/refunds/:refundId`, `PATCH /payments/:id`,
`PATCH /refunds/:id`, `PATCH /facility-staff/:id`, `PATCH /organizer-requests/:id`, `PATCH /admin/users/:id`, `PATCH /admin/{staff,owners}/:id/status`,
`PATCH /problems/:kind/:id`. A player's own `PATCH /bookings/:id/cancel` is not blocked by a staff lock.

The same routes accept an optional `X-Record-Version` header: the `updatedAt` the editor loaded. When the record has
changed since, the write is refused with 409 `STALE_RECORD`; a malformed value is a 400. Without the header, no version
check runs. Records without `updatedAt` (payments) are not version checked.

## Errors and controls

```json
{"error":{"code":"CONFLICT","message":"This court is already booked during that time"}}
```

| Status | Code/meaning |
| --- | --- |
| 400 | `VALIDATION_ERROR`; optional `details:[{path,message}]` |
| 401 | `UNAUTHENTICATED` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 409 | `CONFLICT`: duplicate, overlap, stale/invalid transition, closed/full registration |
| 413 | `PAYLOAD_TOO_LARGE`: JSON limit 100kb |
| 415 | `UNSUPPORTED_MEDIA_TYPE`: writes must be JSON; multipart is accepted only for profile documents, entry payment proofs and refund decisions (`PATCH /organizer/refunds/:refundId`) |
| 422 | `VALIDATION_ERROR`: prohibited signup role or unsupported team registration |
| 429 | `RATE_LIMITED`; honor `Retry-After` |
| 500 | `INTERNAL_ERROR`; internal details are not returned |
| 503 | `NOT_CONFIGURED` for recovery email; unhealthy DB for health endpoint |

Helmet headers, exact-origin credentialed CORS, write-origin/Fetch-Metadata
checks, strict Zod request validation, scoped database queries, bcrypt password
hashes, and MongoDB validators are enabled. Per IP, API reads allow 120 requests
per minute. Writes and `/auth` traffic each have an independent allowance of 300
requests per 15 minutes. Signup/login/recovery share 5 per 15 minutes/IP; the
email-code endpoints (signup and Google) allow 10 per 15 minutes per IP and
address, so one person's retries cannot lock out everyone behind a shared IP;
invite creation/redemption share 10/hour/IP; umpire code attempts allow 20 per
15 minutes/IP plus the assignment lockout. Counters are in-process; use a shared
limiter store before running multiple API instances exposed to the internet.

## Implementation boundaries

Tournament registration and doubles entries, manual payment verification,
draws, Asia/Manila scheduling, umpire scoring, standings, advancement,
corrections, withdrawals, refunds, postponement/cancellation, history, player
records, organizer reports, CSV exports, audit views and edition linking are
implemented and use real API data.

Not implemented: admin player rankings, platform-wide masterlist, spectator
access, payment gateways, offline scoring, and tournament PDF exports.
Pickleball (result entry after the match, double elimination) is implemented
alongside badminton. Non-tournament dashboard screens may still use demo
data. Staff email invitations/new-account signup, issue
updates and distributed rate-limit storage remain outside this slice.

Do not infer a decision from an implemented default. Unlisted endpoints return
404. Recovery explicitly returns 503 instead of claiming to send an email.
Payments are manual; no gateway is configured.

### Open product decisions [OPEN]

These are deliberately not decided in code:

- Court Owner approval for blocking tournament courts, and handling of existing bookings (spec section 8).
- Whether a Tournament Manager can enter their own tournament.
- Retention period for ID, guardian ID and birth certificate files.
- Whether change-request proof documents should ever be deleted (currently kept; replaced identity files are archived in the change request, visible only to the Super Admin).
- Waitlist behavior when a category is full.
- Whether the maximum player count means entries (current default) or individual players.
- Which role approves organizer applications: Staff or Superadmin.
- Disqualification placement policy; current behavior keeps bracket place and uses confirmed walkovers.
- Whether other signed-in players may view completed player records; current API exposes names, teams and results only.
- Manual seed controls remain, although the spec says seeds are for defending champions only.
- Refund policy calculation, treatment of unverified submitted payments on cancellation, and missing-cutoff behavior.
- Spectator/public access.
- Admin rankings ownership and platform-wide masterlist timing.
- Whether umpires should record disqualifications: currently yes — only the assigned umpire records them at the court, with a required reason; organizers cannot.
- Admin score corrections: none — a completed match can only be reopened by its umpire inside the correction window; there is no other correction path.

## Verification

```powershell
cd server
npm.cmd test
npm.cmd run lint
cd ../app
npm.cmd test
npm.cmd run test:e2e
npm.cmd run lint
npm.cmd run build
```

Install Playwright Chromium once from `app/` with `npx.cmd playwright install chromium`.

`server/tests/lifecycle.test.js` is the full tournament lifecycle on marked
TEST DATA in an in-memory replica set: sign-up, profile and ID upload, entries,
review, payment, withdrawal before the lock and refund, seeded draw with team
separation and a defending champion from the linked previous edition, late
entry left out and refunded, withdrawal after the lock with confirmed
walkovers, schedule and publish, umpire code and scoring in both stages, a
three-way tie ranked by point difference, advancement, a correction that resets
the final, placements, completion, history, player record, report, CSV exports,
audit, and a postponed and a cancelled tournament. Run it alone with
`node --test tests/lifecycle.test.js` from `server/`.

Backend tests use an isolated MongoDB replica set, never your configured
database. `mongodb-memory-server` downloads a test binary when needed. To use
an existing local installation without downloading:

```powershell
$env:MONGOMS_SYSTEM_BINARY = (Get-Command mongod).Source
$env:MONGOMS_SYSTEM_BINARY_VERSION_CHECK = 'false'
npm.cmd test
```

Tests cover auth/session rotation, validation, rate limits, role revocation,
arena scope, concurrent overlaps, adjacent slots, booking price ownership,
ordered check-in/out, review uniqueness, organizer redemption, registration
duplicates, history privacy, report scope, CSV exports, audit redaction and
edition seeding. Schedule/scoring/withdrawal workflows use separate deterministic
integration suites on isolated in-memory replica sets. Framework references:
[Express 5](https://expressjs.com/en/guide/migrating-5/)
and [Mongoose transactions](https://mongoosejs.com/docs/transactions.html).

The organizer can preview `/tournaments/:id/schedule/fit` with GET, or POST a proposed Manila day window. POST `/tournaments/:id/schedule/configuration` with `scheduleRevision` and a day, booking link, or offered option key to apply a change. POST schedule generation with `remaining: true` to preserve existing placements.
