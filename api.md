# Shuddle Arena API

The backend lives in `server/`. It uses Express 5, Mongoose 8, MongoDB, and
opaque sessions stored in MongoDB. The authoritative schema is
[`db/schema.js`](db/schema.js); the API imports its 19 collection definitions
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
| `SU_PIN` | PIN required before any superadmin integration change; set a strong private value |
| `SU_EMAIL` | Recipient for the Brevo confirmation OTP; falls back to the signed-in superadmin's email |

For the initial administrator, set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12–72
UTF-8 bytes), and optionally `ADMIN_FIRST_NAME`/`ADMIN_LAST_NAME` in the
environment, then run `npm.cmd run db:admin`. Remove the provisioning password
afterward. This command refuses to overwrite an existing account. There is
no public staff, organizer, or administrator signup.

The existing `db/seed.js` is a **destructive demo seed** with placeholder
password hashes, not an authentication setup command. Do not run it against
real data. Sign up fresh accounts or provision an administrator instead.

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
| `POST /auth/signup` | Public | `{firstName,lastName,email,password,role}`; role is `player` or `court_owner`; 201 identity |
| `POST /auth/login` | Public | `{email,password}`; 200 identity and rotated session cookie |
| `GET /auth/me` | Signed in | Identity with `id,email,profile,roles,status,label,organizerTournaments` |
| `POST /auth/logout` | Any | `{}`; destroys session, clears cookie; 204 |
| `POST /auth/forgot-password` | Public | `{email}`; currently 503 `NOT_CONFIGURED` |

Signup requires an 8-character password, maximum 72 UTF-8 bytes; names are
trimmed and limited to 100 characters. Emails are normalized to lowercase.
Accounts become active immediately; email verification is not implemented.
Signup does not automatically log in. Login errors are generic. Every
authenticated request reloads account status and roles, so suspension or role
revocation takes effect immediately. Identity never includes password hashes.

### Courts and staff (single arena, no facilities collection)

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /courts` | Public | `available`/`booked` courts only |
| `GET /courts/all` | Owner/staff | Every court, including offline |
| `GET /courts/:id` | Public | Same visibility rules |
| `POST /courts` | Owner/admin | `{name,courtNumber,type,hourlyRate}`; 201, initially `available` |
| `POST /courts/auto-number` | Owner/staff | Auto-names next court; 201 |
| `PATCH /courts/:id` | Owner/staff | Partial `name,courtNumber,type,description,hourlyRate,status,statusNote` |
| `PATCH /courts/:id/status` | Owner/staff | `{status, statusNote?}`; offline statuses require a reason |
| `PATCH /courts/:id/rate` | Owner/staff | `{hourlyRate}`; 0–1,000,000 |
| `GET /courts/:id/availability` | Public | Required `startAt,endAt`; returns `{courtId,startAt,endAt,available}` without player details |
| `GET /staff` | Owner/admin | Assigned staff |
| `POST /staff` | Owner/admin | `{userId,permissions}`; assigns an already-provisioned staff account; 201 |

Staff invitation option (existing active account, no email delivery): `POST /staff-invitations` accepts `{inviteeId,permissions}` from owner/admin and creates a seven-day pending invitation. `GET /staff-invitations` lists all invitations for owner/admin, or invitations addressed to the current account. `PATCH /staff-invitations/:id` accepts `{status:"accepted"|"declined"}` from invitee or `{status:"revoked"}` from owner/admin. Accepting transactionally creates/activates the staff assignment and adds staff role. Revoking a pending invitation does not remove an accepted assignment; use `PATCH /facility-staff/:id` for that. Existing direct staff assignment endpoint remains available; invitations do not send email. Expired pending invitations return 409 on response and are marked expired when the same target is re-invited.

Court types: `standard,tournament,vip`. Hourly rates: 0–1,000,000 PHP.
Court PATCH status: `available,maintenance,inactive`. Taking a court offline
requires `statusNote`. Existing bookings are retained, not silently cancelled.
Staff permissions: `bookings,check_ins,reports,issues,refunds`. Staff need the
staff role for operational access.
Direct assignment still requires an administrator-provisioned staff role. New invitation acceptance can grant staff role to an existing active account; email invitation delivery and staff-shell signup remain planned.

### Bookings

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /bookings` | Signed in | Own bookings by default; full list with `date` filter for owner/staff/admin |
| `POST /bookings` | Player/organizer/admin | `{courtId,startAt,endAt}`; 201 |
| `PATCH /bookings/:id/confirm` | Staff (`bookings`)/admin | `{}`; pending → confirmed |
| `PATCH /bookings/:id/check-in` | Staff (`check_ins`)/admin | `{}`; confirmed → checked_in |
| `PATCH /bookings/:id/check-out` | Staff (`check_ins`)/admin | `{}`; checked_in → completed |
| `PATCH /bookings/:id/reopen` | Staff/admin | `{}`; completed → checked_in (undo a mistaken check-out) |
| `PATCH /bookings/:id` | Staff/owner | `{courtId,startAt,endAt}`; reschedule with conflict check |
| `PATCH /bookings/:id/color` | Staff/owner | `{color}`; staff color tag, one of yellow/green/blue/purple/pink/orange/teal |
| `PATCH /bookings/:id/cancel` | Booking player or staff (`bookings`)/admin | `{reason}`; pending/confirmed → cancelled |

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
| `GET /tournaments` | Public | Published, registration_open, in_progress, completed only |
| `GET /tournaments/mine` | Organizer/admin | Linked tournaments (including drafts); admin sees all |
| `GET /tournaments/:id` | Public | Same visibility as list |
| `POST /tournaments` | Organizer/admin | Creation payload below; 201 draft and main-organizer link |
| `PATCH /tournaments/:id` | Linked organizer/admin | Partial `{name,description,rules,status}` |
| `GET /registrations` | Signed in | Registrations where current user is a player |
| `GET /organizer/registrations` | Organizer/admin | Every entry across managed tournaments (admin sees all); hides `pending_partner` entries and returns `meta.pendingPartnerCount`; supports `page`, `limit`, `status`, `tournamentId` |
| `GET /organizer/registrations/:id` | Linked organizer/admin | Review payload: player details (age, sex, address, contact, team, ID status), partner, category and fee, tournament payment and contact, document metadata (no file IDs), screening `flags`, and read-only `decision` once decided |
| `PATCH /organizer/registrations/:id` | Linked organizer/admin | `{action:"approve"}` or `{action:"reject", rejectionReason, note?, playerId?}`. Only `under_review` entries can be decided (409 otherwise). Approve issues a unique `ENT-XXXXXX` code, snapshots the tournament payment deadline, verifies both players' IDs, and enforces category capacity. Reject requires a preset reason; document reasons (`id_unclear`, `guardian_id_missing`, `birth_certificate_invalid`) require `playerId` and mark that player's ID rejected. `other` requires a note. Each decision sends in-app and email letters and writes an audit entry with before/after |
| `GET /organizer/registrations/:id/documents/:documentId/url` | Linked organizer/admin | Short-lived manager-scoped signed content URL (`DOCUMENT_URL_TTL_SECONDS`, default 300) for a document belonging to a player on this entry |
| `GET /organizer/registrations/:id/documents/:documentId/content?token=` | Signed link holder who is still a linked organizer | Streams the private document inline with `Cache-Control: private, no-store`; every view is audited as `document_viewed` |
| `GET /entries/:id/payment` | Either partner of the entry (`player`) | Payment details (GCash QR, bank details, refund policy), amount, deadline, `canSubmit`/`blockReason`, jersey players (only when the tournament offers jerseys), and submitted proofs. Runs the deadline sweep first |
| `POST /entries/:id/payment` | Either partner of the entry (`player`), multipart | Fields: `reference` (3–50 chars), `method` (`gcash` or `bank`), `amountPaid` (must equal the entry amount exactly), `confirmed=true`, `jerseySizes` (JSON; one `{playerId,size}` per player, only when `jerseyOption` is on; sizes XS–XXXL), file `proof` (image or PDF, `DOCUMENT_MAX_BYTES`). Moves the entry to `payment_submitted`. Errors: `PAYMENT_CLOSED` after the deadline, `PAYMENT_PENDING` if a proof is waiting, `AMOUNT_MISMATCH`, `JERSEY_NOT_OFFERED`, `DUPLICATE_REFERENCE` |
| `GET /organizer/payments` | Organizer/admin | Entries with payment state for managed tournaments. Filters: `tournamentId`, `categoryId`, `status` (`unpaid`, `to_verify`, `paid`, `expired`), `q`, `page`, `limit`. `meta` has totals (collected, to verify, unpaid, counts), per-category totals, and category options |
| `GET /organizer/payments/:paymentId` | Linked organizer/admin | Review payload: amount vs expected (`amountMismatch`), reference, submitter, jersey sizes, proof metadata (no file IDs), `canDecide`, and the read-only `decision` once decided |
| `PATCH /organizer/payments/:paymentId` | Linked organizer/admin | `{action:"confirm"}` or `{action:"reject", rejectionReason, note?}` (reasons: `amount_not_exact`, `unclear_proof`, `wrong_account_or_reference`, `other` with a note). Only a pending proof on a `payment_submitted` entry can be decided (409 otherwise). Confirm → entry `active`, payment `paid`. Reject → entry back to `approved` before the deadline, or `expired` after it |
| `GET /organizer/payments/:paymentId/proof/url` | Linked organizer/admin | Short-lived manager-scoped link to the proof (`DOCUMENT_URL_TTL_SECONDS`) |
| `GET /organizer/payments/:paymentId/proof/content?token=` | Signed link holder who is still a linked organizer | Streams the proof inline, `Cache-Control: private, no-store`; every view is audited as `payment_proof_viewed` |
| `GET /tournaments/:id/official-players` | Any signed-in user | Names, category and team only (no IDs, documents, contacts, or payment data). Hidden (`data: []`, `meta.visible: false`) until the tournament's `officialPlayersFrom` time; managers of the tournament always see it. Query: `paid=true` (active entries only), `categoryId`, `q` |

Tournament fields: `officialPlayersFrom` (ISO date or `null`, editable on any non-draft tournament; other fields only while draft) and `payment.reminderLeadHours` (1–168, default 24, draft only). Entry payment deadline is snapshotted from `payment.paymentDeadline` at approval.

Scheduled job: `npm run jobs:run` (server folder) expires approved entries past their deadline and sends one payment reminder per entry inside the lead window. Run it every 15 minutes with Windows Task Scheduler (dev) or the host's cron (production). The same checks also run on entry reads, entry creation, and organizer approval, so slots are released even without the job.
| `GET /tournaments/:id/registrations` | Linked organizer/admin | Tournament entries |
| `POST /tournaments/:id/registrations` | Player/organizer/admin | `{}`; singles only, self-registration; 201 pending/unpaid with server-copied amount/currency snapshot |
| `GET /organizer-requests` | Signed in | Own requests; staff/admin see review queue |
| `POST /organizer-requests` | Player/admin | `{message}`; 201 pending; duplicate pending request → 409 |
| `PATCH /organizer-requests/:id` | Staff/admin | `{status:"approved"}` or `"rejected"`; approval atomically grants organizer role |
| `POST /tournaments/:id/invites` | Linked main organizer/admin | `{}`; 201 `{id,code,expiresAt}`; six-digit code shown once, expires in 24 hours |
| `GET /tournaments/:id/invites` | Linked main organizer/admin | Paged invite status/history, excluding secret codes |
| `PATCH /tournaments/:id/invites/:inviteId/revoke` | Linked main organizer/admin | `{}`; revoke a pending active code |
| `GET /tournaments/:id/organizers` | Linked main organizer/admin | Paged contextual assignments, including revoked history |
| `PATCH /tournaments/:id/organizers/:userId/revoke` | Linked main organizer/admin | `{}`; remove active co-organizer access; preserves attribution |
| `POST /invites/redeem` | Player/admin | `{code}`; atomic single-use redemption, co-organizer link, role grant, session rotation |
| `GET /matches` | Signed-in player/organizer/admin | Optional `tournamentId,page,limit`; organizers see only managed tournaments; players see published schedule rows only |
| `GET /tournaments/:id/schedule` | Linked tournament organizer | Paginated manager schedule, courts, categories and conflicts |
| `PATCH /tournaments/:id/scoring-settings` | Linked tournament organizer | Tournament defaults, round overrides, duration/gaps and rest/reminder settings |
| `POST /tournaments/:id/schedule/courts` | Linked tournament organizer | Court name, Manila availability windows, optional booking-court link and schedule revision |
| `POST /tournaments/:id/schedule/generate` | Linked tournament organizer | `{scheduleRevision}`; locked draws only |
| `PATCH /tournaments/:id/schedule/:matchId` | Linked tournament organizer | `{scheduleRevision,courtId,date,startTime,locked}`; stale revision → 409 |
| `POST /tournaments/:id/schedule/swap` | Linked tournament organizer | `{scheduleRevision,firstMatchId,secondMatchId}` |
| `GET /tournaments/:id/schedule/conflicts` | Linked tournament organizer | Paginated conflict list |
| `POST /tournaments/:id/schedule/publish` | Linked tournament organizer | `{scheduleRevision}`; severe conflicts or existing bookings → 409 |
| `POST /tournaments/:id/schedule/courts/:courtId/cancel` | Linked tournament organizer | `{scheduleRevision}`; returns affected matches and releases blocks |
| `GET /tournaments/:id/schedule/player` | Signed-in player | Published schedule only; paginated filters: category, court, Manila date, player/team |
| `GET /my/matches` | Signed-in player | Paginated upcoming/past matches and next-match highlight |
| `GET /organizer/players` | Linked tournament organizer | Required `tournamentId`; active, paid entries only; paginated category/search filters |

Tournament schedule timestamps are stored in UTC and interpreted in `Asia/Manila`.
Booking reservations and tournament blocks serialize through the linked court's
revision inside transactions. A blocked slot returns `TOURNAMENT_BLOCKED` with an
`actionUrl` to the tournament schedule.

Tournament creation payload:

```json
{
  "name": "Arena Singles Open",
  "format": "singles",
  "category": "Open",
  "registration": {
    "opensAt": "2027-01-01T00:00:00Z",
    "closesAt": "2027-01-20T00:00:00Z",
    "fee": 500,
    "capacity": 32
  },
  "startsAt": "2027-01-21T00:00:00Z",
  "endsAt": "2027-01-22T00:00:00Z"
}
```

Optional fields: `description,rules`. Formats: `singles,doubles,team`, but
registration currently supports singles only. Capacity: 2–1024. Registration
must close after it opens, tournament start must follow registration close,
and tournament end must follow start. Fees cannot be changed after creation.
Registration checks the time window, capacity and duplicates within a
serialized transaction. Tournament transitions follow
`draft → published → registration_open → in_progress → completed`; cancellation
is allowed from each nonterminal state. Skips and changes from terminal states
return 409.

Organizer approval has no target tournament in the schema, so it grants the
role; the main-organizer link is created when that player creates a tournament.
Invalid, expired, and consumed invite codes all return 409. An existing
organizer link cannot be downgraded by redeeming another code.
Only main organizers (and admins) can issue/revoke organizer codes and revoke co-organizer access.
Revoked co-organizers retain a historical link but lose scoped access immediately;
re-redeeming a fresh code can restore access. Account-level organizer role can remain
after revocation and alone grants no tournament access. Invite codes are never listed.

### Reviews, notifications, records, and administration

| Method/path | Access | Body/filter |
| --- | --- | --- |
| `GET /rankings` | Public | Optional `category`; results ordered by ascending rank |
| `GET /reviews` | Public | Optional `courtId` |
| `POST /reviews` | Player/organizer/admin | `{bookingId,rating,comment?}`; own completed booking, integer rating 1–5; one per booking; 201 |
| `GET /notifications` | Signed in | Own notifications |
| `PATCH /notifications/:id` | Notification owner | `{read:true}` |
| `GET /payments` | Signed in | Own payment records; all booking payments for owner/staff/admin |
| `POST /payments` | Owner/staff with `bookings` permission/admin | `{type,bookingId|registrationId,method,provider,providerReference?}`; server derives payer, amount, and currency; creates pending payment |
| `PATCH /payments/:id` | Authorized owner/staff/admin | `{status:"paid"|"failed"}`; pending-only transition synchronizes the booking/registration |
| `GET /refunds` | Signed in | Own booking refunds; full refund queue for owner/staff/admin |
| `PATCH /refunds/:id` | Owner/staff with `refunds` permission/admin | `{status:"approved"|"rejected"|"processed"}`; approval and processing enforce linked payment balance |
| `GET /reports` | Signed in | Own report records |
| `GET /drive/status` | Signed in | `{configured,connected}` for the caller's Google Drive link |
| `GET /drive/connect` | Signed in | Redirects to Google consent (`drive.file` scope); callback stores the refresh token encrypted per user |
| `GET /drive/callback` | Google redirect | Stores the connection, then redirects to the caller's `/{workspace}/profile?drive=connected|failed` |
| `DELETE /drive` | Signed in | Removes the caller's stored Drive connection; 204 |
| `POST /drive/reports?filename=&type=` | Signed in; body `application/pdf` (max 10 MB, `%PDF-` checked) | Saves the PDF to `shuddle-arena reports/M-D-YY/` in the caller's Drive and creates a `reports` record; `409 DRIVE_NOT_CONNECTED` when not connected |
| `PATCH /facility-staff/:id` | Owner/admin | `{permissions?,status?}`; deactivates or changes an existing staff assignment |
| `GET /issues` | Owner/staff (`issues`)/admin | All arena issues |
| `POST /issues` | Owner/staff (`issues`)/admin | `{title,description,priority}`; priority low/medium/high/critical; 201 open issue |
| `GET /users` | Admin | Paginated users without password hashes |
| `PATCH /users/:id` | Admin | Partial `{roles,status}`; cannot change own account |

User statuses accepted by PATCH: `active,suspended,deleted`. Roles:
`player,staff,court_owner,tournament_organizer,superadmin`; at least one required.
An organizer role alone does not grant access to another organizer's tournament.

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
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 422 | `VALIDATION_ERROR`: prohibited signup role or unsupported team registration |
| 429 | `RATE_LIMITED`; honor `Retry-After` |
| 500 | `INTERNAL_ERROR`; internal details are not returned |
| 503 | `NOT_CONFIGURED` for recovery email; unhealthy DB for health endpoint |

Helmet headers, exact-origin credentialed CORS, write-origin/Fetch-Metadata
checks, strict Zod request validation, scoped database queries, bcrypt password
hashes, and MongoDB validators are enabled. Global rate limit is 300 requests
per 15 minutes/IP; signup/login/recovery share 5 per 15 minutes/IP; invite
creation/redemption share 10/hour/IP. Counters are in-process; use a shared
limiter store before running multiple API instances exposed to the internet.

## Implementation boundaries

This is the runnable backend setup and first functional API slice. All 19
domain collections have models, validators, and indexes; that does **not** mean
every workflow in `context/BACKEND_PLAN.md` has an endpoint yet.

Implemented frontend calls: signup, login, identity, logout, organizer request
and redemption, court browsing, booking creation/history/cancellation, and the
recovery-unavailable error. Other dashboards still use their existing demo data.

Remaining planned workflows: email verification; staff email invitations and new-account signup; team/doubles entry and entry management;
bracket generation, match scoring and ranking recalculation; issue updates;
report generation/download; persistent audit logging; session concurrency caps
and rotation on administrator-issued role grants; distributed rate-limit storage.
Unlisted endpoints return 404. Recovery explicitly returns 503 instead of
claiming to send an email. Payment gateways are out of scope by the existing
project design; payments are manual staff records and booking refunds are
linked to their payment ledger entries.

## Verification

```powershell
cd server
npm.cmd test
npm.cmd run lint
cd ../app
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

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
ordered check-in/out, review uniqueness, organizer redemption, and registration
duplicates. Framework references: [Express 5](https://expressjs.com/en/guide/migrating-5/)
and [Mongoose transactions](https://mongoosejs.com/docs/transactions.html).
