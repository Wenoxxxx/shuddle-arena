# API Design — Shuddle Arena (HTTP contract + security)

> Implementation status (2026-09-26): this document is the target contract.
> [`../api.md`](../api.md) documents the runnable `server/` API and explicitly
> identifies unimplemented routes and current differences. The current slice
> adds `PATCH /bookings/:id/confirm`, `GET /facilities/mine`,
> `GET /tournaments/mine`, read-only personal ledger endpoints, manual payment
> recording/transitions, linked booking refund processing, facility assignment
> updates, rank-ordered rankings, and tournament transition timing. Invalid,
> expired and consumed invite codes currently share 409. Signup/login/recovery
> share an IP rate limit; identifier-based/distributed limiting, audit
> persistence, session caps, and remaining workflows stay on the roadmap.

> Contract companion to `context/BACKEND_PLAN.md`. Routes, methods, guards,
> and abuse controls below are normative for backend development: implement
> exactly this surface, and extend this file when the surface changes.
> Decisions locked: **opaque server-side sessions · standard abuse controls**.

## 1. Conventions

* Base `/api`, JSON only. Requests without
  `Content-Type: application/json` on body routes → 415. Version via URL
  major bump only (`/api/v2` when breaking).
* Methods by semantics:
  * **GET** — safe, idempotent reads. Never mutates state. No state-changing
    GETs anywhere (no logout-via-link, no redeem-via-link) — blocks
    CSRF-by-navigation and crawler/prefetch exploits.
  * **POST** — creates plus non-idempotent actions (login, redeem, bracket
    generation; the latter guarded by conflict checks).
  * **PATCH** — partial updates and status transitions.
  * **PUT** — unused (no full-replace resources).
  * **DELETE** — soft-delete only (`users.status = deleted`). Cancellations
    and refunds use PATCH flows; bookings are never hard-deleted (audit trail).
* Resource naming: plural nouns; actions as sub-resources
  (`/bookings/:id/check-in`, `/invites/redeem`, `/tournaments/:id/bracket`).
  Never verbs in paths, never role names in paths — role comes from the
  session, not the URL (prevents role-forgery).
* Pagination on every list: `?page&limit` (limit capped at 100), response
  `{ data, meta: { page, limit, total } }`. Filtering via allowlisted query
  keys only; unknown keys are ignored, never passed to Mongo (injection-safe
  by construction).
* Errors: `{ error: { code, message, details? } }` with stable machine codes:
  `VALIDATION_ERROR, UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, CONFLICT,
  RATE_LIMITED`.

## 2. Auth (opaque sessions)

* Cookie `sid`: httpOnly + Secure + SameSite=Lax, `__Host-` prefix in
  production. Server-side session `{ userId, roles, rotatedAt }` stored in
  Mongo via `connect-mongo`, with absolute + idle expiry. Session rotated on
  login and on privilege change (organizer grant).
* `POST /api/auth/signup` — body: firstName, lastName, email, password, role
  `player|court_owner` only. Any other role → 422 (spec §5.1: organizer is an
  upgrade, staff is owner-created, superadmin is provisioned).
* `POST /api/auth/login` — generic "invalid credentials" either way (no
  account enumeration), constant-time compare path, strictest rate limit.
* `POST /api/auth/logout` — destroys the server-side session; client drops
  local state. (Already the frontend's single call site:
  `fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })`.)
* `GET /api/auth/me` — the single identity source: profile + roles +
  unlocked organizer tournaments, derived from the session.
* `POST /api/auth/forgot-password` / `POST /api/auth/reset-password` —
  single-use `tokenHash` (bcrypt-hashed at rest, TTL-purged); responses
  identical whether or not the email exists.
* Guard order on every non-public route: `requireAuth` → `requireRole` →
  `requireCapability` (spec §6 matrix port). Organizer-scoped routes also
  verify the `tournament_organizers` link for the target tournament (main/co
  scoping). Superadmin bypass writes an audit entry.
* Object-level authorization (IDOR prevention): owners see own facilities,
  players see own bookings/registrations, staff see own facility scope.
  Client-supplied user ids are never trusted — ownership derives from the
  session.

## 3. Endpoint map (method + guard)

* **Auth** — POST signup/login/logout/forgot-password/reset-password ·
  GET me (auth).
* **Users** — GET /users (superadmin) · PATCH /users/:id (superadmin;
  roles/status; cannot demote or delete self).
* **Staff** — POST /facilities/:id/staff (owner of that facility, superadmin)
  creates the invited shell + user record. No self-register route exists by
  design. PATCH /facility-staff/:id (owner; permissions/status) ·
  PATCH /organizer-requests/:id approve/reject (staff) runs atomically:
  request resolved + role granted + `tournament_organizers{main}` inserted
  (transaction).
* **Organizer upgrade** — POST /organizer-requests (player) ·
  POST /tournaments/:id/invites (main/co of that tournament; returns the
  6-digit code once, never re-readable) · POST /invites/redeem (player;
  checks active + unexpired + unused → marks redeemed, inserts
  `tournament_organizers{co}`, rotates the session).
* **Facilities / courts** — GET list/detail (public, active only) · POST
  (owner/superadmin) · PATCH (owner of record, superadmin; status transitions
  validated; taking courts offline requires a maintenance reason).
* **Bookings** — POST (player; server computes `amount` from the current
  `hourlyRate`, validates the slot, enforces the **overlap guard**
  `courtId + [startAt,endAt)` → 409 on collision; client-supplied amounts
  rejected) · GET mine (player), facility-day view (staff/owner of facility) ·
  PATCH /bookings/:id/check-in and /check-out (staff; ordered transitions
  enforced) · PATCH /bookings/:id/cancel (own player, or staff) → creates a
  `refund_requests` row (players never execute refunds directly).
* **Money (manual recording only — no payment gateways in this project)**
  — POST /payments records a staff-confirmed payment
  `{ type, bookingId|registrationId, method, provider }` where `method` /
  `provider` are labels typed in by staff (gcash / maya / card / cash /
  counter, plus the payer's reference number); amount server-derived ·
  PATCH transitions pending → paid/failed (manual confirmation), paid →
  refunded only via a processed `refund_requests` (staff/owner) · GET own
  history. No endpoint accepts card data and no gateway, sandbox, or webhook
  integration exists anywhere in the system.
* **Tournaments** — POST (organizer/superadmin) · PATCH (main/co of that
  tournament; status machine draft → … → completed enforced) ·
  POST /tournaments/:id/registrations (player; capacity + fee snapshot;
  duplicate → 409) · PATCH /registrations/:id (organizer:
  confirm/seed/waitlist/withdraw) · POST /tournaments/:id/bracket (main;
  regenerating after matches are decided → 409) · PATCH /matches/:id
  (schedule/score/live; completion triggers the rankings hook) · GET
  masterlist, tournament history, and my-matches (derived aggregations — no
  new collections, per schema comments).
* **Ops** — POST /reviews (player; played-booking only, unique guard) ·
  issues CRUD scoped by facility role · POST /reports (generate → queued) +
  GET (ready file reference) · GET /notifications mine + PATCH read (own
  only).

## 4. Security controls (standard set)

* Helmet headers. CORS allowlist (`CORS_ORIGIN`, credentials true, never
  `*`). JSON body limit 100kb. `express-mongo-sanitize` plus strict zod
  schemas (unknown keys stripped, ObjectId format-checked before queries) —
  NoSQL injection closed at two layers.
* Rate limits: global 300/15min/IP; login + password-reset 5/15min per
  IP+identifier with 429 + `Retry-After`; invite redeem 10/hr; bracket
  generation 5/hr/tournament. `trust proxy` configured for one hop (correct
  client IP behind a proxy, no spoofing).
* Session fixation: regenerate on login and on role grant; concurrent-session
  cap with oldest evicted; logout destroys server-side (minimizes the
  stolen-cookie window).
* Mass-assignment closed: controllers pick allowlisted fields — roles,
  status, ownerId, amounts, and fees are never client-settable (except the
  superadmin user-admin route for roles/status).
* Abuse extras: invite codes random 6-digit with rate-limited redeem + expiry
  (sufficient without hashing; shown once at creation). Login errors uniform.
  Passwords `bcrypt(12)`. Reset tokens single-use + TTL.

## 5. Test contract (gates every slice)

* Supertest + in-memory Mongo. Required suites: 401 matrix (every route
  unauthenticated) · 403 matrix (each role × guarded route) · IDOR probes
  (player B reads player A's booking → 403/404) · overlap 409 ·
  double-redeem 409 · expired-invite 422 · bracket regen 409 · transition
  skips rejected · login-burst 429 · session fixation + concurrency checks.
* Seed-parity: every `db/seed.js` story replayable through the API;
  `db/verify.js` extended with API-level assertions.
