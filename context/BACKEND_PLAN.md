# Backend Plan — Shuddle Arena API (Node + Express)

## Implementation status (2026-09-26)

The runnable backend now lives in `server/` (reusing the existing directory),
with `src/config`, `controllers`, `routes`, `middleware`, `models`, `services`,
`validators`, and `utils`. The original roadmap below remains the target;
[`../api.md`](../api.md) lists the implemented HTTP surface and remaining work.
Mongoose models derive directly from the exported definitions in `db/schema.js`
instead of duplicating 19 hand-maintained schema files. Node's built-in test
runner, Supertest, and mongodb-memory-server test the current slice.

Auth and booking frontend integration is implemented. Transactions require a
replica set. Internal optional revision counters serialize booking, registration,
and organizer-request creation. Signup currently activates accounts without
email verification; recovery returns an explicit unavailable response until mail
delivery exists. Staff assignment currently uses administrator-provisioned
accounts. Approval grants an organizer role; a main link is created when the
approved player creates a tournament, since requests have no tournamentId.
Manual booking/tournament payment recording, payment transitions, linked booking
refund review/processing, facility assignment updates, ranking ordering, and
tournament transition timing are implemented. Full seed parity, bracket/scoring,
manual team registration, report generation, and the remaining security roadmap
are not yet implemented.

> Living plan. Followed throughout backend development. When the plan changes,
> update this file in the same commit as the code change.
> Decisions locked: **Mongoose ODM · opaque server-side sessions in Mongo ·
> manual payment recording — no payment gateways, now or later**.
> HTTP contract: `context/API_DESIGN.md` (normative for routes, methods,
> guards, and abuse controls).

## 1. Source-of-truth inputs (already in repo)

* Data model: `db/schema.js` — 19 collections, validators, indexes. Mongoose
  schemas must mirror these 1:1 (same required fields, enums, uniques).
* Role model: `frontend/src/lib/access.js` — 5 roles, spec §6 capability
  matrix, organizer = player upgrade (never a signup path).
* Domain logic to port server-side: `frontend/src/lib/inviteCode.js`
  (6-digit generation/validation), `frontend/src/lib/bracket.js`
  (single-elimination builder).
* Flows: `context/court-tournament-system-spec (1).md` §5 (auth, booking,
  tournament, reporting) and §6 (permission matrix).
* Seed/verify: `db/seed.js`, `db/verify.js` — the API must reproduce every
  seed story end-to-end (12 users, facility + 4 courts, 7 bookings,
  10 payments, refunds, 2 tournaments, 7 registrations, organizer
  requests/invites/links, 5 matches, reviews, rankings, issues, reports).

## 2. Stack & layout

* Node 22 LTS, Express 5, Mongoose 8, `connect-mongo` session store,
  `bcrypt` (cost 12), `zod` request validation, `vitest` + `supertest` +
  `mongodb-memory-server` for tests.
* Layout (`backend/`, greenfield — does not exist yet):
  * `src/index.js` — bootstrap (connect DB, apply session store, mount routes).
  * `src/config/` — `env.js` (validated env), `db.js` (Mongoose connect),
    `session.js` (opaque session + `connect-mongo` store).
  * `src/models/` — one file per Mongoose model, mirroring `db/schema.js`.
  * `src/routes/` — `auth`, `users`, `facilities`, `courts`, `bookings`,
    `payments`, `refunds`, `tournaments`, `registrations`, `matches`,
    `invites`, `requests`, `reviews`, `rankings`, `issues`, `reports`,
    `notifications`.
  * `src/middleware/` — `requireAuth`, `requireRole`, `requireCapability`,
    `validate` (zod), `errorHandler`, `auditLog`.
  * `src/services/` — `bracket` (port of `lib/bracket.js`), `inviteCode`
    (port of `lib/inviteCode.js`), `pricing` (rate snapshot + fee snapshot),
    `notifications` (writer; in_app now, email/push stubs).
  * `src/utils/` — `asyncHandler`, `pagination`.
  * `src/tests/` — per-route integration suites (in-memory Mongo).
* `backend/.env.example`:
  `MONGODB_URI, SESSION_SECRET, SESSION_MAX_AGE_MS, PORT, CORS_ORIGIN,
  BCRYPT_ROUNDS, COOKIE_SECURE`.

## 3. Auth & sessions (opaque, server-side)

* `POST /api/auth/signup` — body: firstName, lastName, email, password, role
  `player|court_owner` only (spec §5.1: no organizer/staff/superadmin
  self-signup; staff via owner invite, organizer via upgrade, superadmin
  seeded). Creates `users` pending → email-verified stub → active.
* `POST /api/auth/login` — `bcrypt.compare`, session regeneration, stores
  `{ userId, roles }` server-side in Mongo via `connect-mongo`; httpOnly +
  Secure + SameSite cookie. `POST /api/auth/logout` destroys the session.
  `GET /api/auth/me` returns profile + roles + unlocked organizer tournaments.
* `POST /api/auth/forgot-password` / `POST /api/auth/reset-password` —
  tokenHash flow matching the `password_resets` collection (TTL index purges
  expired tokens).
* Guards (order): `requireAuth` → `requireRole(...roles)` →
  `requireCapability(matrix key)` reusing the `access.js` matrix port.
  Organizer routes additionally check the `tournament_organizers` link for the
  target tournament (main/co scoping). Superadmin bypass writes an audit entry.

## 4. Endpoint map (v1, all under `/api`, paginated lists, zod-validated)

* **Users / staff** — `GET/PATCH /users` (superadmin) ·
  `POST /facilities/:id/staff` owner-invite (creates `facility_staff`
  invited row + user shell; never self-registered) · staff approval of
  `organizer_requests` grants `tournament_organizer` + inserts
  `tournament_organizers{main}`.
* **Organizer upgrade** — `POST /organizer-requests` (player) ·
  `PATCH /organizer-requests/:id` approve/reject (staff) ·
  `POST /tournaments/:id/invites` (main organizer; returns 6-digit code) ·
  `POST /invites/redeem { code }` (checks active + unexpired, marks redeemed,
  inserts `tournament_organizers{co}`, unlocks role on the account).
* **Courts / bookings** — facilities/courts CRUD (owner; status transitions
  staff/owner) · `POST /bookings` with **overlap guard**
  (`courtId + [startAt,endAt)` collision → 409) + `amount` snapshot from
  `hourlyRate` · staff check-in/out transitions · cancellation creates
  `refund_requests` → approve/reject/process.
* **Tournaments** — CRUD (main/co organizer, superadmin) · registrations with
  capacity + fee snapshot · `POST /tournaments/:id/bracket` (bracket service
  seeds confirmed registrations → `matches` with round/matchNumber) · match
  schedule/score/live updates · rankings recompute hook on match completion ·
  player masterlist, tournament history, and match-history aggregations
  (derived queries — no new collections, per schema comments).
* **Money (manual recording only — no payment gateways in this project)** —
  `POST /payments` records a staff-confirmed payment
  `{ type, bookingId|registrationId, method, provider }` where `method` /
  `provider` are labels typed in by staff (gcash / maya / card / cash /
  counter, plus the payer's reference number), with transitions
  pending → paid/failed/refunded(+partial) on manual confirmation;
  `providerReference` unique sparse; refunds set
  `refund_requests.paymentId`.
* **Comms / ops** — notifications writer invoked by booking/match/payment
  transitions (in_app now; email/push stubs) · reviews (one per booking,
  unique guard) · issues · reports (queued → processing → ready with
  period/type/scope).

## 5. Cross-cutting rules (followed throughout development)

1. Validators live in Mongoose **and** stay in `db/schema.js` (the DB remains
   enforceable without the API). Any model change updates both files, plus a
   `dbschema.sql` note and seed data when the shape changes.
2. Money in PHP peso majors (doubles), 2-decimal rounding at snapshot
   boundaries only — same as today.
3. Dates UTC ISO. Overlap checks inclusive-start/exclusive-end. All status
   transitions validated server-side (no pending → completed skips).
4. Errors: `{ error: { code, message, details } }` — 400 validation, 401 auth,
   403 capability (logged for superadmin audit), 404, 409 conflicts.
5. Tests gate every slice: route integration tests on in-memory Mongo (auth
   matrix, overlap 409, invite redeem/expired/double-redeem, bracket seeding
  from confirmed registrations, refund flow) plus the ported inviteCode/bracket
   unit tests. `npm test` → `npm run lint` → boot check before each increment
   lands. Nothing merges red.

## 6. Build order (thin slices, each shippable + tested)

1. Bootstrap + config + health + error middleware + session auth
   (signup/login/me/logout, guards).
2. Users/staff + `facility_staff` invite flow.
3. Facilities/courts CRUD + availability.
4. Bookings + overlap guard + check-in/out + cancellations/refunds +
   payments ledger.
5. Tournaments + registrations + organizer upgrade (requests/invites/redeem)
   + bracket + matches + rankings hook.
6. Reviews, issues, reports, notifications wiring.
7. Seed-parity pass: replay every `db/seed.js` story through the API and
   extend `db/verify.js` with API-level checks.

## 7. Runbook

```bash
cd backend
npm install
cp .env.example .env        # fill MONGODB_URI + SESSION_SECRET
npm run dev                 # nodemon + express, default :4000
npm test                    # vitest + supertest, in-memory mongo
npm run lint
```

Frontend integration (later slice, separate plan): point `VITE_API_URL` at
the API, replace `app/auth.jsx` mock session with cookie-based `me` calls,
keep the `access.js` matrix as the single client-side mirror.

## 8. Open questions (spec §7, deferred by choice)

* Invite-code expiry policy value + usage limits.
* Organizer demotion semantics (history persists).
* Staff across multiple owners (currently one-to-one via `facility_staff`).
* Refund automation vs manual approval (currently manual).
