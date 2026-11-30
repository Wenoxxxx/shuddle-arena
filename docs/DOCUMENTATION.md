# ShuddleArena — System Documentation

> **System:** ShuddleArena: Badminton and Pickleball Court and Tournament Management System
> **Institution:** Bukidnon State University — College of Technologies, Information Technology Department
> **Courses:** IT133 – Systems Integration and Architecture 1 · IT137 – Integrative Programming and Technologies 2 · IT132 – Advanced Database Systems · IT135 – Information Assurance and Security 1
> **Target date:** November 2026

---

## Chapter 1 — Introduction

### 1.1 Background of the Organization

#### 1.1.1 Nature of Operations

Shuddle Arena is a badminton court booking and tournament management platform. It provides role-based dashboards for platform administrators, court owners, arena staff, tournament organizers, and players (`README.md`). The requirements state the aim as a single web/mobile platform where these users “manage bookings, tournaments, payments, and communication through role-specific dashboards, with a Super Admin overseeing the entire system” (`context/court-tournament-system-spec (1).md`).

Documented operating cycles:

- **Booking:** browse courts → select court and time slot → payment → booking confirmed → notification → staff daily schedule → check-in → play → check-out → optional court rating/review (`context/court-tournament-system-spec (1).md`, “Booking Flow”). Payments are recorded manually (GCash QR or bank details plus proof upload); there is no payment gateway (`context/badminton-player-tournament-manager-fr.md`, `api.md`).
- **Tournament:** organizer creates tournament (rules, dates, venue, fees) → players register and pay → organizer reviews entries and the player masterlist → draw/bracket generated → matches scheduled → players notified → matches played with live scoring → results feed standings, history and seeding → tournament completed and moved to history → reports (`context/court-tournament-system-spec (1).md`, “Tournament Flow”; `context/badminton-player-tournament-manager-fr.md`).

The implementation is single-arena: the API reference describes “single arena, no facilities collection”, and `facilityAccess` in the server allows admin, court owner or staff for that one arena (`api.md`, `server/src`). Tournament rules are configured per tournament rather than hard-coded (`context/badminton-player-tournament-manager-fr.md`).

#### 1.1.2 Demographics

The system serves five documented account roles (`context/court-tournament-system-spec (1).md`; `README.md`):

| Role | Documented description |
|---|---|
| Superadmin | Owns and governs the platform; full CRUD and cross-dashboard access. Provisioned separately, not via public sign-up (`api.md`, `context/court-tournament-system-spec (1).md`). |
| Court owner | Manages court listings, staff, revenue and reports (`context/court-tournament-system-spec (1).md`). |
| Staff | Runs day-to-day on-site court operations; accounts are created and managed by a court owner (`context/court-tournament-system-spec (1).md`). |
| Tournament organizer | A player upgraded to create and run tournaments; never a public signup role (`context/court-tournament-system-spec (1).md`, `api.md`). |
| Player | Books courts, enters tournaments, pays, builds a profile and match history (`context/court-tournament-system-spec (1).md`). |

Only `player` and `court_owner` are accepted by public signup at the API (`api.md`, `POST /auth/signup`). In the current frontend, `SignUp.jsx` defines `SIGNUP_ROLE = 'player'` and uses it for both password and Google sign-up, while `app/src/lib/access.js` declares `SIGNUP_ROLES = ['player', 'court_owner']`; the signup screen therefore submits only `player` (`app/src`). Organizer access comes from a staff-approved request or a six-digit co-organizer invite code; an umpire is a registered player invited to score one court on one day (`context/badminton-player-tournament-manager-fr.md`, `api.md`).

Profile data describes eligibility rather than statistics: birthdate (age drives age-group and under-18 rules), sex (men’s/women’s/mixed eligibility), address from the official Philippine geographic list, team/club, valid ID, guardian ID for under-18 players, and birth certificate for age-group categories (`context/badminton-player-tournament-manager-fr.md`, `db/schema.js`). **No demographic statistics, population figures or user counts are stated in the supplied sources.**

#### 1.1.3 Organization Chart

TODO: not found in code

### 1.2 Background of the System

The documented problem is that sports facility operators, organizers and players rely on “fragmented, manual processes — phone calls, spreadsheets, cash payments, and paper brackets” (`context/court-tournament-system-spec (1).md`, “Problem Statement”). The listed consequences are double-bookings and unclear availability, no centralized owner visibility into revenue or usage, error-prone manual brackets and scheduling, no unified player view for booking/entry/ranking/reviews, and delayed communication about changes, cancellations and refunds (`context/court-tournament-system-spec (1).md`).

Main functions are organized by dashboard: account registration/sign-in, notifications, court browsing and booking, check-in/check-out, court status, tournament creation and entry review, draws, scheduling, umpire scoring, results, history, reports and exports (`README.md`, `api.md`, `context/court-tournament-system-spec (1).md`). Tournament formats provided are `group_then_knockout`, `round_robin` and `single_elimination`; entry type is singles or doubles (`api.md`, `db/schema.js`).

Programming techniques and computing concepts documented in the code include a React 19/Vite single-page frontend calling an Express 5 JSON API, MongoDB/Mongoose persistence with document validators and indexes, opaque server-side sessions in MongoDB, Zod boundary validation, bcrypt password hashing, MongoDB transactions for reservations/capacity/organizer grants, revision counters and short-lived edit locks for concurrency, Asia/Manila time semantics with UTC storage, and in-app/email notifications (`README.md`, `api.md`, `db/schema.js`, `context/EDIT_LOCKING_PLAN.md`).

**Hardware required:** no hardware specification is present in the sources. The documented runtime requirements are software-level: Node.js 22.13+ or 24+, MongoDB 7+ as a replica set (or Atlas), a local `mongod` on port 27018 for development, and a browser for the frontend (`README.md`, `api.md`).

**Expected impact:** the sources describe the intended result rather than measured outcomes: centralized booking and tournament workflows, fewer double-bookings through transactional overlap checks, immediate notification of changes, and role-scoped access to private data (`context/court-tournament-system-spec (1).md`, `api.md`). No measured impact study is included.

**Relation to the four courses:** TODO: not found in code

### 1.3 Objectives

#### 1.3.1 General Objective

The stated goal is the single web/mobile platform described in §1.1, serving Superadmin, Court Owner, Staff, Organizer and Player through role-specific dashboards (`context/court-tournament-system-spec (1).md`). The target users and technologies are those listed in §1.1.2 and §1.2; the frontend is React 19.2 with React Router 7.18 and Vite 8.2, and the backend is Node.js 22.13+/Express 5 with MongoDB/Mongoose 8 (`README.md`, `app/package.json`, `server/package.json`).

#### 1.3.2 Specific Objectives

Documented milestones and their status:

1. Define MongoDB collections, validators and indexes in one authoritative schema (`db/schema.js`; “implemented”, `README.md`).
2. Derive Mongoose models from that schema and layer routes → middleware/validation → controller → service/model (`server/src`, `context/API_DESIGN.md`).
3. Implement cookie authentication, scoped authorization, organizer requests and court/booking flows (`README.md`, `api.md`).
4. Implement tournament registration, payment proof review, draws, scheduling, umpire scoring, standings, corrections, withdrawals, refunds, history, reports and exports (`README.md`, `api.md`).
5. Provide five role dashboards with shared responsive layout components (`README.md`, `app/src`).
6. Cover non-trivial logic with API tests, frontend tests and end-to-end smoke/responsive specs; CI runs the server and frontend unit/integration tests, lint and build, but the Playwright specs are not part of the workflow (`api.md`, `.github/workflows/ci.yml`, `app/src`).
7. Keep documentation aligned with behavior through an alignment report and explicit `[OPEN]` product decisions (`context/FUNCTIONAL_REQUIREMENTS_ALIGNMENT_REPORT.md`, `README.md`).

The FRS recommends converting requirements into a traceability matrix with priority, acceptance criteria, assigned developer, implementation status and test case ID; no such matrix is present in the repository (`context/FUNCTIONAL_REQUIREMENTS.md`).

### 1.4 Scope and Limitations

**Included features.** The README feature list covers shared account/notifications/profile features and the five dashboards; the API reference lists the implemented endpoints across health/auth, courts/staff, bookings, tournaments/entries, payments/refunds, draws/results, scheduling/umpires, history/reports, reviews/notifications/admin and edit locks (`README.md`, `api.md`). Tournament workflows backed by real API data include registration, doubles entries, manual payment verification, draws, Asia/Manila scheduling, scoring, standings, advancement, corrections, withdrawals, refunds, postponement/cancellation, history, player records, reports, CSV exports, audit views and edition linking (`api.md`, “Implementation boundaries”). Booking rules enforce future slots of 30–480 whole minutes within each court’s `openTime`/`closeTime` (default 08:00–22:00 Asia/Manila), derive the amount from the hourly rate, and reject overlaps or tournament court blocks with 409; staff walk-ins may start immediately (`server/src`, `api.md`). A court with bookings, matches, reviews or issue reports cannot be deleted and must be taken offline instead (`server/src`).

**System requirements.** Node.js 22.13+ (Node 24+ recommended) and npm; MongoDB 7+ as a replica set or Atlas (standalone is deliberately rejected because reservations, capacity checks, cancellations and organizer grants must be transactional); separate `app/` and `server/` npm packages; ESLint; Vitest/Testing Library; Node test runner, Supertest and mongodb-memory-server (`README.md`, `api.md`, `server/package.json`, `app/package.json`).

**Limits and not-implemented objectives** (each with the reason stated in the sources, where one is given):

| Item | Status / documented reason |
|---|---|
| Pickleball tournaments | Out of scope, “later phase” (`context/badminton-player-tournament-manager-fr.md`); listed as not implemented (`api.md`). |
| Payment gateways | Deliberately excluded: “manual payment recording — no payment gateways, now or later” (`context/API_DESIGN.md`, `context/badminton-player-tournament-manager-fr.md`, `api.md`). |
| Spectator / guest mode | Deliberately removed for now; team to decide later (`context/badminton-player-tournament-manager-fr.md`, `README.md`). |
| Double elimination | Not in v1 (`context/badminton-player-tournament-manager-fr.md`, `api.md`). |
| Server-side tournament PDF generation | Not implemented. The `pdf_reports` integration gates `GET /admin/reports?format=csv`, while `POST /drive/reports` accepts a client-generated PDF and archives it to the user’s Drive (`api.md`, `server/src`). |
| Admin player rankings and platform-wide player masterlist | Not built; ownership and timing are `[OPEN]` team decisions (`context/badminton-player-tournament-manager-fr.md`, `README.md`). Per-tournament masterlist CSV exists (`api.md`). |
| Email verification | Not implemented; accounts activate immediately (`api.md`, `context/FUNCTIONAL_REQUIREMENTS_ALIGNMENT_REPORT.md`). |
| Password recovery email | Returns 503 rather than claiming an email was sent (`api.md`). |
| Staff email invitations and new-account staff signup | Outside this slice; invitations target existing active accounts (`api.md`). |
| Issue updates, distributed rate-limit storage | Outside this slice; rate-limit counters are in-process (`api.md`). |
| Frontend demo/placeholder screens | `court-owner/Earnings.jsx` renders hard-coded revenue/report values; `/court-owner/settings`, `/staff/settings` and `/player/settings` use `RoleSection` with “Coming next”; the landing-map config contains sample HQ details marked for replacement (`app/src`; `README.md`, `api.md`). |
| Referee role | Removed from the badminton module; only umpires exist (`context/badminton-player-tournament-manager-fr.md`). |

Twelve product questions remain deliberately undecided in code, including court-owner approval for blocking tournament courts, whether a manager may enter their own tournament, retention of ID files, waitlist behavior, and refund-policy details (`README.md`, “Open product decisions”; `context/badminton-player-tournament-manager-fr.md`, §19).

### 1.5 Definition of Terms

Definitions are taken from the project glossary and domain primer where available; the remainder are used as used in the code/docs.

- **API** — the `/api` HTTP JSON interface exposed by the Express server (`api.md`).
- **bcrypt** — password-hashing library; cost (`BCRYPT_ROUNDS`) defaults to 12, permitted 10–14 (`server/src`, `api.md`).
- **Bracket** — knockout draw; matches are sorted by `(round, matchNumber)` and there is no separate brackets collection (`db/schema.js`).
- **Bye** — a free pass to the next round (`context/badminton-player-tournament-manager-fr.md`).
- **Category** — event type plus optional age group and level label, defined by the manager (`context/badminton-player-tournament-manager-fr.md`).
- **CORS** — cross-origin resource sharing; the API allows one exact configured browser origin with credentials (`api.md`, `server/src`).
- **Court** — a bookable arena surface with type `standard`, `tournament` or `vip`, hourly rate and status (`api.md`, `db/schema.js`).
- **Draw** — assignment of entries to groups/brackets; a category draw is `draft` or `locked`, with a revision counter (`db/schema.js`, `api.md`).
- **Edit lock** — short-lived row in the `locks` collection (`key`, `owner`, `expiresAt`) that blocks a second editor; active only while `expiresAt` is in the future, and a TTL index removes stale rows (`db/schema.js`, `context/EDIT_LOCKING_PLAN.md`).
- **Entry** — a registration for one category: one player in singles, a pair in doubles; slots, brackets, fees and standings count entries, not players (`context/badminton-player-tournament-manager-fr.md`).
- **Express** — Node.js web framework used for the API; version 5.2.1 is pinned in `server/package.json` (`server/package.json`).
- **GridFS** — MongoDB storage used for private player documents, payment proofs and refund proofs; file IDs are never public URLs (`db/schema.js`, `server/src`).
- **Helmet** — middleware that sets security HTTP headers (`server/src`, `api.md`).
- **Leaflet** — map library used on the landing page with OpenStreetMap tiles; no Google Maps key is needed (`context/COURT_LOCATION.md`, `app/src`).
- **Match** — a scheduled or played fixture between two entries, with stages `group`/`knockout` and statuses `scheduled`, `live`, `completed`, `walkover`, `cancelled`, `bye` (`db/schema.js`).
- **Mongoose** — ODM; its models derive from `db/schema.js` rather than a second schema copy (`server/src`, `context/API_DESIGN.md`).
- **NoSQL injection** — passing unvalidated request objects into Mongo filters; the project forbids it and casts IDs with the shared `id` validator (`CODE_STANDARDS.md`, `server/src`).
- **ObjectId** — 24-character MongoDB identifier used for resource IDs (`api.md`, `server/src`).
- **OTP** — one-time code; used for superadmin integration confirmation (emailed) and password recovery (`server/src`, `api.md`).
- **PHP** — currency for court rates, tournament fees and booking amounts (`db/schema.js`, `api.md`).
- **Point difference** — points scored minus points conceded (`context/badminton-player-tournament-manager-fr.md`).
- **Rally point** — every rally scores a point for its winner; a typical game is first to 21, win by 2, with a cap, and a typical match is best of three games (`context/badminton-player-tournament-manager-fr.md`).
- **reCAPTCHA** — Google v2 Invisible challenge used on signup/login/recovery when configured (`server/src`).
- **RBAC** — role-based access control through `roles(...)` middleware plus per-resource scope checks (`server/src`, `api.md`).
- **Refund request** — record created when a paid booking is cancelled or a paid tournament entry is withdrawn/cancelled; refunds are decided manually (`db/schema.js`, `api.md`).
- **Revision** — counter (booking, registration, draw, results, schedule, score) used to serialize concurrent operations and reject stale writes (`db/schema.js`, `api.md`).
- **Round robin** — every entry in a group plays every other entry once (`context/badminton-player-tournament-manager-fr.md`).
- **Seed** — an entry placed so strong entries do not meet early (`context/badminton-player-tournament-manager-fr.md`).
- **Separation** — keeping the same team/club (or city) apart in the draw; a soft rule (`context/badminton-player-tournament-manager-fr.md`).
- **Session** — opaque server-side session in MongoDB; cookie is `sid` locally or `__Host-sid` with secure cookies, HttpOnly and SameSite=Lax (`api.md`, `server/src`).
- **Single elimination** — knockout bracket where one loss eliminates an entry; bracket size is a power of two (`context/badminton-player-tournament-manager-fr.md`).
- **Transaction** — MongoDB transaction requiring a replica set, used for bookings, capacity and organizer grants (`api.md`, `server/src`).
- **TTL** — time-to-live; used for sessions, signed document links, edit locks and invitations (`api.md`, `server/src`).
- **Umpire** — the person who scores a match on the court (`context/badminton-player-tournament-manager-fr.md`).
- **Walkover / default** — win because the opponent did not show up (`context/badminton-player-tournament-manager-fr.md`).
- **Zod** — schema-validation library used for bodies, params, query values and environment configuration (`server/src`, `api.md`).

---

## Chapter 2 — Risk & System Analysis

### 2.1 Risk Analysis

#### 2.1.1 Likelihood Scale

TODO: not found in code

#### 2.1.2 Risk Impact Scale

TODO: not found in code

#### 2.1.3 Risk Rating Worksheet

TODO: not found in code

#### 2.1.4 Risk Control Strategy

No document named “risk control strategy” is present. The controls that are actually implemented or specified are listed here with their sources:

| Concern | Documented control |
|---|---|
| Invalid/untrusted input | Zod schemas through `validate` → `req.input`; strict allowlists reject unknown fields; shared `id` validator; allowlisted query keys (`server/src`, `api.md`, `CODE_STANDARDS.md`). |
| Unauthorized access | `auth`, `roles(...)`, `facilityAccess`, `facilityOperationalAccess`, `tournamentAccess`; admin bypass with audit (`server/src`, `api.md`). |
| Concurrent bookings/organizer grants | MongoDB transactions with a per-court `bookingRevision`, `registrationRevision` and `requestRevision` counters (`db/schema.js`, `api.md`). |
| Conflicting edits | Short-lived edit locks plus `expectedUpdatedAt` optimistic backstop (`db/schema.js`, `context/EDIT_LOCKING_PLAN.md`, `api.md`). |
| Abuse | Global 300/15 min/IP; auth 5/15 min/IP; invite 10/hour/IP; umpire code 20/15 min/IP plus assignment lockout; reCAPTCHA (`server/src`, `api.md`). |
| Secret exposure | AES-256-GCM encrypted integration overrides and Drive refresh tokens; masked secrets; redaction of code/token/salt/password/signature fields in audits and exports (`server/src`, `api.md`). |
| Data loss / change safety | MongoDB validators, non-destructive `db:setup`, local-only non-destructive seed, transaction-based migration design with backup/restore commands (`api.md`, `context/DB_NORMALIZATION_PLAN.md`). |
| Errors / information leak | Central error handler with generic 500 message, no internal details; health endpoint reports DB state (`server/src`, `api.md`). |
| Regression | API and Vitest tests run in CI but are currently `continue-on-error`; lint/build block the workflow, and the Playwright specs exist outside CI (`api.md`, `.github/workflows/ci.yml`, `app/src`). |

### 2.2 Requirements

#### 2.2.1 Functional Requirements

| Role | Function | Description |
|---|---|---|
| Shared | Sign up | Public signup for `player` or `court_owner` only at the API; the current UI submits only `player` (`api.md`, `app/src`). |
| Shared | Sign in / sign out | Login rotates the session cookie; logout destroys the session and clears the cookie (`api.md`, `server/src`). |
| Shared | View dashboard | Role-specific dashboard with relevant bookings/tournaments (`README.md`, `context/FUNCTIONAL_REQUIREMENTS.md`/`USERS`). |
| Shared | Notifications | In-app notifications for bookings, matches, payments and schedule changes; email letters for tournament decisions (`README.md`, `api.md`). |
| Shared | Profile | Shared profile management, including private document upload with allowed MIME types (`README.md`, `api.md`, `server/src`). |
| Superadmin | Platform dashboard and analytics | Platform-wide activity and analytics (`README.md`). |
| Superadmin | User management | Paginated user list without password hashes; change roles/status; cannot change own account; superadmin grant needs OTP+PIN confirmation (`api.md`, `server/src`). |
| Superadmin | Court, tournament and dispute management | Court/tournament management and disputes screens; admin bypasses role/scope checks (`README.md`, `api.md`). |
| Superadmin | Reports and settings | Reports, audit, integration credentials, reset-to-defaults and organizer-role changes (`api.md`, `app/src`). |
| Court Owner | Facility dashboard | Court listing and status management (`README.md`, `api.md`). |
| Court Owner | Create/manage courts | Create courts; patch name, number, type, description, rate, status and status note; offline status requires a reason (`api.md`). |
| Court Owner | Revenue and utilization | Revenue and utilization summaries (`README.md`). |
| Court Owner | Staff account management | Direct staff assignment and staff invitations for existing accounts (`api.md`). |
| Court Owner | View arena bookings/payments | Full arena booking/payment/refund views, but no staff check-in/out by virtue of owner role (`api.md`). |
| Staff | Daily operations dashboard | Daily schedule, members and operational views (`README.md`). |
| Staff | Booking check-in/out | Confirm → check-in → check-out, with reopen to undo a mistaken check-out (`api.md`). |
| Staff | Court status and color tags | Update availability/status and staff color tag (`api.md`). |
| Staff | Reschedule and cancel bookings | Reschedule with conflict check; cancel with reason (`api.md`). |
| Staff | Issue reports and reports | Create/list issues and generate operational reports (`api.md`, `README.md`). |
| Staff | Organizer applications | Approve/reject organizer requests; approval grants the organizer role (`api.md`). |
| Organizer | Tournament creation | Create draft tournaments, add categories, publish through defined status transitions (`api.md`). |
| Organizer | Registration review | Approve/reject entries, verify IDs, enforce capacity, issue entry codes and send decision letters (`api.md`, `context/badminton-player-tournament-manager-fr.md`). |
| Organizer | Payments and refunds | Review submitted proofs, record manual cash payments, decide refunds (`api.md`). |
| Organizer | Draws and scheduling | Generate/lock/reset draws, configure courts and availability, generate/publish schedules, detect conflicts (`api.md`). |
| Organizer | Scoring and results | Record/correct results, manage walkovers and disqualifications, view standings and placements (`api.md`). |
| Organizer | Reports and audit | Tournament reports, CSV exports, audit history and edition linking (`api.md`). |
| Organizer | Co-organizers | Issue six-digit invite codes, revoke access, search players (`api.md`). |
| Player | Court booking | Browse courts, check availability, create future bookings, view/cancel booking history (`api.md`, `README.md`). |
| Player | Tournament entry | Browse tournaments, submit singles/doubles entries, accept/decline partner invites (`api.md`). |
| Player | Payment and withdrawal | Submit proof with exact amount, view payment details, withdraw before cutoff or request after it (`api.md`). |
| Player | Live scores and schedule | View published schedule, live scores, own matches and umpire assignments (`api.md`). |
| Player | Umpire | Accept assignment, unlock with code, run coin toss, scoring, undo, retirement, default timer and completion (`api.md`). |
| Player | History and record | Completed tournament history, own record and another player’s completed-only record (`api.md`). |
| Player | Reviews and settings | Review a completed booking (one per booking) and manage settings (`api.md`, `README.md`). |
| Player | Organizer application | Apply for organizer status and redeem organizer invite codes (`api.md`). |

#### 2.2.3 Database Schema

The authoritative schema is `db/schema.js`; the API imports its collection definitions and indexes directly, and `db/dbschema.sql` is a legacy relational reference that is **not** used (`api.md`, `db/schema.js`). It defines 26 collections in the `shuddle_arena` database with `$jsonSchema` validators at `validationLevel: 'strict'` and `validationAction: 'error'`, plus indexes for authentication, ownership, scheduling, reporting and tournament lookups (`db/schema.js`, `README.md`). The latest normalization moved staff assignments onto `users.staff`, merged integration audit rows into `admin_audit`, and retired `facility_staff`, `staff_invitations`, `integration_audit` and `player_rankings`; `server/scripts/normalize-db.js` reports the retired names and migrates existing rows (`server/scripts/normalize-db.js`, `context/DB_NORMALIZATION_PHASE2_PLAN.md`). The server connects with `autoIndex: false`, so `db:setup` installs the schema indexes non-destructively (`db/schema.js`, `server/src`).

Notable indexes include unique `users.email`, sparse unique `users.googleId`, one `player_documents` document per user+kind, one `court_reviews` document per player+booking, one `tournament_organizers` link per tournament+user, one `umpire_assignments` assignment per court/day, unique `score_events` per match+sequence, and a TTL index on `password_resets.expiresAt` (`db/schema.js`). Fields use BSON types such as `objectId`, `string`, `date`, `int`, `bool`, arrays and nested objects, with enums declared inline; the table below summarizes main fields rather than every validator constraint (`db/schema.js`). Derived values such as entries count, W–L records, ratings, open slots, court counts, booking counts and last visit are explicitly **not stored**; neither are brackets (matches are sorted by `(round, matchNumber)`) (`db/schema.js`).

| Collection | Main fields / keys | Relationships and notes |
|---|---|---|
| `users` | `email` (unique), `passwordHash`, `googleId`, `roles[]`, `profile`, `status`, `staff`, `requestRevision`, edit-lock fields | Account; roles are `player`, `staff`, `court_owner`, `tournament_organizer`, `superadmin`; `staff.status` is `invited/active/inactive/declined/revoked/expired` and `roles` holds `staff` only while it is active; profile ID status `unverified/verified/rejected` (`db/schema.js`, `server/src/services/staff.js`). |
| `player_documents` | `userId`, `kind`, `fileId`, `contentType`, `size` | One document per user+kind; GridFS ID never exposed as a public URL (`db/schema.js`, `server/src`). |
| `admin_audit` | `actorId`, `targetId`, `targetType`, `action`, `reason`, `before`, `after`, `createdAt` | Actor may be null for system actions; redacted on write/read; also holds integration changes after the `integration_audit` merge (`db/schema.js`, `server/src/services/activity.js`). |
| `password_resets` | `userId`, `tokenHash` (unique), `expiresAt`, `usedAt` | TTL index on `expiresAt` (`db/schema.js`). |
| `integration_settings` | `key` (unique), `enabled`, provider fields, `updatedBy` | Keys include `google_auth`, `leaflet`, `resend`, `recaptcha`, `drive`, `pdf_reports`, `calendar`; `resend` is the stored key for the Brevo mail integration (`db/schema.js`, `server/src`). |
| `notifications` | `userId`, `type`, `channel`, `related`, `readAt` | `related` links booking, registration, tournament, match or umpire assignment (`db/schema.js`). |
| `courts` | `name` (unique), `courtNumber`, `type`, `hourlyRate`, `status`, `openTime`, `closeTime`, `bookingRevision` | Referenced by bookings and optional tournament court links (`db/schema.js`). |
| `bookings` | `courtId`, `playerId`, `guestName`, `startAt`, `endAt`, `amount`, `status`, `paymentStatus`, `source`, color, edit-lock fields | Court FK; amount is PHP snapshot; half-open `[startAt,endAt)` overlap rule (`db/schema.js`, `api.md`). |
| `payments` | `userId`, `type`, `bookingId`, `registrationId`, `amount`, `currency`, `method`, `status`, proof fields, jersey sizes | Ledger for booking or tournament payments; `providerReference` unique sparse; proof GridFS ID private (`db/schema.js`, `api.md`). |
| `refund_requests` | `bookingId`, `paymentId`, `requestedBy`, `amount`, `reason`, `status` | Booking refunds; player sees Requested/Refunded (`db/schema.js`, `api.md`). |
| `tournaments` | `organizerId`, `name`, `venue`, dates, `payment`, `scoringSettings`, `status`, `seriesId`, `previousEditionId`, revisions | Main organizer is a user; status `draft/open/closed/ongoing/completed/postponed/cancelled`; editions link via series (`db/schema.js`, `api.md`). |
| `tournament_categories` | `tournamentId`, `type`, `gender`, `ageGroup`, `entryFee`, `slotLimit`, `format`, draw/results fields, `resultsRevision` | Tournament FK; format `group_then_knockout`, `round_robin`, `single_elimination` (`db/schema.js`, `api.md`). |
| `tournament_registrations` | `tournamentId`, `categoryId`, `playerIds[]`, `partnerId`, `status`, `entryCode` (unique sparse), `paymentDeadline`, withdrawal fields | 1 player for singles, 2 for doubles; statuses include `under_review`, `approved`, `payment_submitted`, `active`, `expired`, `withdrawn`, `disqualified` (`db/schema.js`, `api.md`). |
| `tournament_refunds` | `tournamentId`, `registrationId` (unique), `amount`, `source`, `status`, proof fields | One refund record per entry; private proof access (`db/schema.js`, `api.md`). |
| `tournament_courts` | `tournamentId`, `name`, `courtListingId`, `windows[]`, `status` | Optional link to a bookable court; windows are start/end dates (`db/schema.js`, `api.md`). |
| `court_blocks` | `tournamentId`, `matchId` (unique), `courtId`, `startAt`, `endAt`, `status` | Serializes tournament blocks with booking reservations (`db/schema.js`, `api.md`). |
| `umpire_assignments` | `tournamentId`, `tournamentCourtId`, `day`, `playerId`, `codeHash`, `codeSalt`, `codeExpiresAt`, `wrongAttempts` | Six-digit code stored only as salted hash; one assignment per court/day (`db/schema.js`, `api.md`). |
| `score_events` | `matchId`, `sequence` (unique with match), `actorId`, `action`, `before`, `after` | Append-only scoring history; unique sequence serializes umpire scoring (`db/schema.js`, `api.md`). |
| `organizer_requests` | `playerId`, `status`, `reviewedBy` | Staff-reviewed request for main organizer status (`db/schema.js`, `api.md`). |
| `organizer_invites` | `tournamentId`, `createdBy`, `code` (unique), `status`, `expiresAt` | Six-digit co-organizer code; never listed with the secret (`db/schema.js`, `api.md`). |
| `tournament_organizers` | `tournamentId`, `userId` (unique pair), `role` (`main`/`co`), `status` | Per-tournament grant; revoked links retain history but lose access (`db/schema.js`, `api.md`). |
| `matches` | `tournamentId`, `categoryId`, `stage`, `round`, `matchNumber`, `entryA/B`, `nextMatchId`, `score`, `scoreState`, `status`, outcome fields | Draw/schedule/score record; brackets and standings are derived from it (`db/schema.js`, `api.md`). |
| `court_reviews` | `courtId`, `playerId`, `bookingId` (unique with player), `rating`, `comment` | One review per completed booking; rating 1–5 (`db/schema.js`, `api.md`). |
| `issue_reports` | `courtId`, `reportedBy`, `priority`, `status` | Priority `low/medium/high/critical` (`db/schema.js`, `api.md`). |
| `reports` | `requestedBy`, `type`, `period`, `format`, `status`, `fileUrl` | Report records; Drive saves write here (`db/schema.js`, `context/DB_NORMALIZATION_PLAN.md`). |
| `drive_connections` | `userId` (unique), `refreshTokenEncrypted`, `connectedAt`, `folderUrl` | Encrypted per-user Google Drive connection (`db/schema.js`, `server/src`). |

Selected relationships: a `users` document owns bookings, payments, registrations, documents and notifications, and carries its own staff assignment in `users.staff`; a `courts` document owns bookings and may be linked to `tournament_courts`; a `tournaments` document owns categories, organizer links, invites, courts and matches; a `tournament_registrations` entry belongs to a category and appears in matches; refunds reference entries or bookings (`db/schema.js`). The normalization script `server/scripts/normalize-db.js` produced the 26-collection shape above; the original 30-collection target is still described in `context/DB_NORMALIZATION_PLAN.md` (`server/scripts/normalize-db.js`, `context/DB_NORMALIZATION_PHASE2_PLAN.md`).

---

## Chapter 3 — System Design & Development

### 3.1 Solution Design

The system replaces fragmented manual processes with a single role-scoped web application: players reserve courts and enter tournaments; staff manage on-site operations; organizers run competitions end-to-end; owners view their arena; superadmin governs the platform (`context/court-tournament-system-spec (1).md`, `README.md`). Booking conflicts are prevented by server-side amount calculation, half-open time ranges and transactional per-court revision checks; tournament state is protected by revision counters, status transitions and scoped organizer links (`api.md`, `db/schema.js`).

Platforms and key features:

- **Frontend:** declared dependencies include React 19.2 + React Router 7.18, Vite 8.2 with React Compiler, Tailwind CSS 4.3, Base UI and shadcn/ui components, TanStack Table 9, dnd-kit, Recharts 3, Leaflet/react-leaflet, react-calendar, jsPDF, Lucide icons, Geist, next-themes and Sonner (`README.md`, `app/package.json`). No imports in `app/src` were found for `@dnd-kit`, `@tanstack/react-table`, `zod` or `next-themes`, so those are recorded only as declared dependencies (`app/src`). The API client `apiRequest` uses `VITE_API_URL` or the relative `/api` base and handles credentials, a 15-second timeout and the error envelope (`api.md`, `app/src`). Vite serves on port 5173 and proxies `/api` to `http://localhost:4000` (`app/vite.config.js`, `api.md`).
- **Backend:** Node.js 22.13+/Express 5, Mongoose 8, `connect-mongo` sessions, Zod validation, bcrypt (cost 12), Helmet, exact-origin CORS, express-rate-limit, multer for allowlisted uploads, AES-256-GCM for integration secrets (`README.md`, `server/package.json`, `server/src`).
- **Data:** MongoDB replica set (local `rs0` on port 27018 or Atlas); authoritative validators and indexes in `db/schema.js`; transactions for bookings, capacity and organizer grants (`api.md`, `db/schema.js`).
- **Verification:** Vitest/Testing Library, Node test runner + Supertest + mongodb-memory-server, Playwright smoke/responsive specs (run separately, not in CI), ESLint, and GitHub Actions on pull requests (`README.md`, `api.md`, `.github/workflows/ci.yml`, `app/src`).
- **Locked decisions:** Mongoose ODM, opaque server-side sessions in MongoDB, and manual payment recording with no payment gateways (`context/API_DESIGN.md`).

### 3.2 Architectural Views

The repository contains no Mermaid/use-case/component/C3 diagram files. The views below are reconstructed from the implemented routes, middleware, services and schema, and use Mermaid where a diagram is called for; the one available ASCII layout diagram is reproduced afterward.

#### 3.2.1 Use-Case Diagram

No use-case diagram file is present. The use cases below are assembled from the role-scoped routes in `app/src/App.jsx` and the functional requirements; §2.2.1 lists them in tabular form. Tournament routes require sign-in (`README.md`, `api.md`, `app/src/App.jsx`).

```mermaid
flowchart LR
  Player((Player))
  Staff((Staff))
  Owner((Court owner))
  Organizer((Tournament organizer))
  Admin((Superadmin))

  subgraph Shared["Shared account use cases"]
    A1["Sign up / sign in"]
    A2["Manage profile and private documents"]
    A3["Read notifications"]
  end

  subgraph Booking["Court booking use cases"]
    B1["Browse courts and availability"]
    B2["Create / reschedule / cancel a booking"]
    B3["Check in / check out"]
    B4["Review a completed booking"]
  end

  subgraph Tournament["Tournament use cases"]
    T1["Create and publish a tournament"]
    T2["Submit an entry and pay manually"]
    T3["Review entries and proofs"]
    T4["Generate draws and schedule matches"]
    T5["Score a match as umpire"]
    T6["View results, history and reports"]
  end

  subgraph Govern["Platform governance use cases"]
    G1["Manage users, roles and integrations"]
    G2["Manage courts and staff"]
    G3["Approve organizer requests"]
  end

  Player --> A1 & A2 & A3 & B1 & B2 & B4 & T2 & T5 & T6
  Staff --> A3 & B3 & T3 & G3
  Owner --> A2 & G2 & T6
  Organizer --> T1 & T3 & T4 & T6
  Admin --> G1 & G2 & G3 & T3 & T6
```

Explanation: a player owns booking, entry, payment, umpire and history actions; staff own on-site check-in/out plus organizer-request review; owners own courts, staff and revenue; organizers own tournament setup, entry review, draws, scheduling and reports; superadmin can reach every governance use case (`api.md`, `README.md`, `app/src/App.jsx`).

#### 3.2.2 Component Diagram

No component diagram file is present. The following view is reconstructed from the directory layout and request flow in `server/README.md` (`README.md`, `server/src`, `context/API_DESIGN.md`, `app/src`).

```mermaid
flowchart TB
  subgraph Web["Browser SPA — app/src"]
    Routes["App.jsx route groups"]
    Pages["Role pages (superadmin, court-owner, staff, organizer, player)"]
    Client["lib/api.js — apiRequest / useApiQuery"]
  end

  subgraph Api["Express API — server/src"]
    Edge["app.js — Helmet, CORS, rate limit, requestSecurity, JSON, session"]
    Guards["middleware — auth, roles, facility/tournament access, validate, edit-lock"]
    Routers["routes — auth, courts, bookings, tournaments, entries, payments, draws, scheduling, umpires, results, history, admin"]
    Controllers["controllers — HTTP translation only"]
    Services["services — bookings, draws, scheduling, scoring, standings, payments, refunds, integrations, documents, drive"]
    Models["models — Mongoose models derived from db/schema.js"]
  end

  DB[("MongoDB replica set / Atlas")]
  Files[("GridFS private buckets")]
  Google["Google OAuth / Drive"]
  Brevo["Brevo mail"]
  Captcha["Google reCAPTCHA"]
  OSM["OpenStreetMap tiles"]

  Routes --> Pages --> Client
  Client -->|"JSON over /api"| Edge --> Guards --> Routers --> Controllers --> Services --> Models --> DB
  Services --> Files
  Services --> Google
  Services --> Brevo
  Services --> Captcha
  Pages --> OSM
```

Explanation: the browser never reaches MongoDB directly; every mutation passes the API edge, guard chain, controller and service layer, and models persist through the single schema definition. External calls leave the service layer with timeouts, and private files go to GridFS rather than public URLs (`server/src`, `db/schema.js`, `api.md`).

- Browser SPA: `app/src/pages` by role, shared `components/{ui,shared}`, `lib/api.js`, `hooks`, `layouts`, `App.jsx` routes.
- API: `server/src/app.js` composition and `index.js` listener; `routes/` (auth, courts, bookings, tournaments, entries, scheduling, draws, results, umpires, payments, admin, drive, edit-locks, …); `middleware/` (auth, authorization, require-role, validate, security, recaptcha, edit-lock, error-handler); `controllers/`; `services/` (auth, bookings, draws, scheduling, scoring, standings, entries, payments, refunds, integrations, documents, drive, …); `models/index.js` derived from the schema; `utils/` and `validators/`.
- Data: MongoDB collections and indexes from `db/schema.js`, sessions in `sessions`, private files in GridFS buckets.
- External: Google OAuth/Drive, Brevo, reCAPTCHA, Leaflet/OpenStreetMap tiles; OS scheduler for `jobs:run`.

Implemented frontend route groups in `app/src/App.jsx` (`app/src`):

| Area | Routes |
|---|---|
| Public | `/` |
| Auth | `/auth/login`, `/auth/signup`, `/auth/forgot-password`, `/auth/reset-password` |
| Superadmin | `/superadmin/dashboard`, `users`, `staff`, `courts`, `disputes`, `tournaments`, `reports`, `audit`, `settings`, `profile` |
| Court owner | `/court-owner/dashboard`, `courts`, `bookings`, `schedule`, `earnings`, `staff`, `settings`, `profile` |
| Staff | `/staff/dashboard`, `schedule`, `courts`, `members`, `reports`, `settings`, `profile` |
| Organizer | `/organizer/dashboard`, `tournaments`, `registrations`, `registrations/:id`, `payments`, `payments/:paymentId`, `brackets`, `matches`, `schedule`, `players`, `reports`, `profile`; `earnings` redirects to `reports`, `settings` to `profile` |
| Player | `/player/dashboard`, `book`, `bookings`, `tournaments`, `tournaments/:id`, `entries`, `entries/:id/payment`, `tournaments/:id/players`, `tournaments/:id/draw`, `tournaments/:id/schedule`, `matches`, `organizer`, `live`, `umpire`, `history`, `history/:id`, `players/:id`, `reviews`, `settings`, `profile` |
| Fallback | `*` redirects to `/` |

The README route table lists `/staff/check-ins`; the implemented route is `/staff/schedule`, and the README omits `/staff/courts` (`README.md`, `app/src`).

Request flow is “route → middleware/validation → controller → service/model → response”; routes do not query MongoDB, controllers translate HTTP, services own transactions, and factories take dependencies so tests can inject an isolated database (`server/src`).

#### 3.2.3 C3 Diagram (System Context Diagram)

No C3/system-context diagram file is present. The context below is reconstructed from the integrations and runtime setup in `api.md` and `server/src` (`api.md`, `server/src`, `context/COURT_LOCATION.md`).

```mermaid
flowchart LR
  Player["Player"]
  Staff["Staff"]
  Owner["Court owner"]
  Organizer["Tournament organizer"]
  Admin["Superadmin"]
  SPA["Shuddle Arena SPA"]
  API["Shuddle Arena API"]
  DB[("MongoDB replica set / Atlas")]
  Files[("GridFS")]
  Google["Google OAuth / Drive"]
  Brevo["Brevo"]
  Captcha["Google reCAPTCHA"]
  OSM["OpenStreetMap"]
  Scheduler["Windows Task Scheduler / cron"]
  Jobs["jobs:run"]

  Player --> SPA
  Staff --> SPA
  Owner --> SPA
  Organizer --> SPA
  Admin --> SPA
  SPA -->|"same-origin /api"| API
  API --> DB
  API --> Files
  API --> Google
  API --> Brevo
  API --> Captcha
  SPA -->|"tiles"| OSM
  Scheduler --> Jobs
  Jobs --> DB
```

Explanation: users reach one SPA, which calls one API; the API owns all persistence and provider calls. There is no background worker or message queue in the repository; scheduled reminders and expiry run through `jobs:run`, triggered externally (`api.md`, `server/src`).

**Available design view — authentication layout** (`context/DESIGN.md`, verbatim ASCII):

```text
[Mobile — <lg]               [Desktop — lg+]
┌──────────────────────┐     ┌────────────┬───────────────────┐
│                      │     │            │                   │
│  Mobile logo (top)   │     │  Green     │   Form panel      │
│                      │     │  Branding  │   (scrollable)    │
│  Form panel          │     │  Panel     │                   │
│  (full width)        │     │  (hidden   │   - Logo          │
│                      │     │   < lg)    │   - Progress      │
│  - Progress steps    │     │            │   - Social auth   │
│  - Social auth       │     │            │   - Fields        │
│  - Form fields       │     │            │   - Submit        │
│  - Submit            │     │            │                   │
└──────────────────────┘     └────────────┴───────────────────┘
```

Explanation from the source: on mobile/tablet the left branding panel is hidden and the form is full width; on `lg+` a green branding panel occupies half the width and the form panel is scrollable (`context/DESIGN.md`).

### 3.5 Integration Strategies

#### 3.5.1 API Integrations and Interactions

**Internal API groups** (all relative to `/api`; details in `api.md`):

| Group | Function | Inputs / outputs |
|---|---|---|
| Health/auth | Status, signup, login, identity, logout, recovery, integrations | Cookie session; identity `{id,email,profile,roles,status,label,organizerTournaments}`; strict JSON bodies (`api.md`). |
| Courts/staff | Court CRUD/status/rate/availability, staff assignments and invitations | Court filters, `{name,courtNumber,type,hourlyRate}`, `{status,statusNote?}`; availability returns `{courtId,startAt,endAt,available}` without player details (`api.md`). |
| Bookings | Create, reschedule, color-tag, confirm, check-in/out, reopen, cancel | `{courtId,startAt,endAt}`; server computes amount; 409 on overlap; cancellation may create a refund request (`api.md`). |
| Tournaments/entries | Tournament and category management, entries, registration review, partner responses, masterlist | Draft creation payload, category settings, entry `{categoryId,teamName?,partnerId?}`, approve/reject actions; audit entries and letters on decisions (`api.md`). |
| Payments/refunds | Entry proof upload/review, manual cash payments, withdrawal/refund queues | Multipart proof with `reference`, `method`, exact `amountPaid`; signed proof links; one final refund decision (`api.md`). |
| Draws/results | Generate/regenerate/lock/reset/move/seed draws, results, standings, corrections | Revision-guarded actions; standings recomputed from stored matches (`api.md`). |
| Scheduling/umpires | Court windows, generate/swap/publish schedule, umpire assignments, code unlock, scoring | Manila availability windows, `scheduleRevision`, six-digit code, per-point `expectedSequence` (`api.md`). |
| History/reports/audit | Completed history, player records, reports, CSV exports, audit, edition linking | Filters (`q`, `year`, `tournamentId`, …); CSV exports audited and formula-safe (`api.md`). |
| Reviews/notifications/admin | Reviews, notifications, payments/refunds ledger, users, issues, integrations | Ownership-scoped reads/writes; admin-only user/status/role changes (`api.md`). |
| Edit locks | `POST/DELETE /locks/:resource/:id` | `{}` → `{expiresAt,serverNow,ttlSeconds,updatedAt}` or `409 RECORD_LOCKED` with holder id/name (`api.md`, `context/EDIT_LOCKING_PLAN.md`). |

**External integrations** (from code/config):

| Service | Function | Inputs / outputs |
|---|---|---|
| Google sign-in | OAuth authorization code flow | `state` nonce in session; token exchange at `https://oauth2.googleapis.com/token`, userinfo at `https://openidconnect.googleapis.com/v1/userinfo`; requires `email_verified === true`; 10 s timeout (`server/src`). |
| Google Drive | Per-user report PDF saving | OAuth consent `drive.file`; refresh token encrypted with AES-256-GCM; Drive API calls with 30 s timeout; creates “shuddle-arena reports/M-D-YY/” folders; `GET /drive/status` reports `configured`, `connected`, `folderUrl` (`api.md`, `server/src`). |
| Brevo | Transactional mail (OTP, decision letters, confirmations) | `https://api.brevo.com/v3/smtp/email`, API key header, 10 s timeout; sender/domain checks when saving credentials. Outside production, tournament decision letters are not sent: they are logged as `[mail:dev]` and kept in a 50-entry in-memory dev outbox (`server/src`). |
| reCAPTCHA v2 Invisible | Bot check on signup/login/recovery | Token from `recaptchaToken`, verification at `https://www.google.com/recaptcha/api/siteverify` with secret, response and IP; 10 s timeout; disabled when unconfigured (`server/src`). |
| Leaflet / OpenStreetMap | Landing-page court map | Public latitude/longitude from environment or config; OSM tiles require attribution; no published pin until verified coordinates are supplied, and a disabled integration shows an unavailable message (`context/COURT_LOCATION.md`, `app/src`). |
| PSGC helper | Fill Philippine address names from codes | `@jobuntux/psgc` library dependency on the server; no external HTTP API documented (`server/src`, `context/DB_NORMALIZATION_PLAN.md`). |

There is no payment-gateway integration: “no gateway, sandbox, or webhook integration exists anywhere in the system” (`context/API_DESIGN.md`; also `api.md`). Library-only integrations such as Leaflet remain when integration defaults are reset (`api.md`).

#### 3.5.2 Integration of Subject Components

- Backend layers follow route → middleware/validation → controller → service/model; routes never query MongoDB and controllers only translate HTTP (`server/src`, `CODE_STANDARDS.md`).
- Mongoose models derive from the exported `db/schema.js` definitions, so there is no second model copy (`server/src`, `context/API_DESIGN.md`).
- Guard chain: `auth` → `roles(...)` → scope check; organizer operations additionally verify a non-revoked link in `tournament_organizers`, and superadmin bypasses with an audit entry (`server/src`, `context/API_DESIGN.md`).
- Domain services call a notification writer on booking, match and payment transitions, and audit/activity writers redact secrets before storage (`server/src`, `context/API_DESIGN.md`).
- Edit locks are acquired through `POST /locks/:resource/:id`, reused by the resource’s scope check, and enforced on writes by `respectLock`; a successful save deletes the caller's lock row (`context/EDIT_LOCKING_PLAN.md`, `server/src`).
- Frontend components reuse shared `ui`/`shared` modules; the project standard is to call the API through `apiRequest`/`useApiQuery` (`CODE_STANDARDS.md`, `app/src`). `apiRequest` itself wraps `fetch` with credentials, a timeout and error handling; outside that helper, the only direct `fetch` found in `app/src` is the CSV download in `app/src/pages/superadmin/Reports.jsx`, which uses the URL produced by `adminApi.reportUrl` (`app/src`).

#### 3.5.3 Data Flow and Communication

- Transport is HTTP/JSON under `/api`; writes require `Content-Type: application/json` except the explicit multipart/PDF upload paths (`api.md`, `server/src`).
- Authentication data lives server-side: the cookie carries no identity; the session in MongoDB holds `userId`, `authenticatedAt` and rotation state. Each authenticated request reloads account status and roles (`api.md`, `server/src`). The SPA bootstraps identity by calling `/auth/me`; logout calls `/auth/logout`, clears the local user and resets the theme to light (`app/src`).
- Bodies are parsed by Zod into `req.input`; queries are parsed with allowlisted keys; IDs are cast with the shared `id` validator (`server/src`).
- Multi-document operations run in MongoDB transactions; revision counters and edit locks reject stale/concurrent writes with 409 (`db/schema.js`, `api.md`, `context/EDIT_LOCKING_PLAN.md`).
- Dates are ISO 8601 with timezone and stored in UTC; tournament schedule times are interpreted in `Asia/Manila`; money is PHP in major units rounded at booking creation (`api.md`, `db/schema.js`).
- Private documents and proofs are stored in GridFS and delivered via short-lived, audience-separated signed links; each view is audited (`server/src`, `api.md`).
- Responses use `{data}` / `{data,meta}` envelopes or `{error:{code,message,details?}}`; `/api` responses set `Cache-Control: no-store` (`api.md`, `server/src`).
- Scheduled jobs (`jobs:run`) expire overdue entries and send reminders; the same checks also run on entry reads/creation/approval (`api.md`, `server/src`).

---

## Chapter 4 — Security Policy

### 4.1 IS Policy Document

#### 4.1.1 Software Security Policy

- Secrets are never hardcoded: environment variables or a secrets manager are required; `.env` is never committed (`CODE_STANDARDS.md`, `api.md`).
- All external input is validated at the boundary: Zod schemas via `validate`, strict allowlists, shared `id`/date/email/password validators, and no raw request objects in Mongo filters (`server/src`, `CODE_STANDARDS.md`).
- Dependencies are pinned in `server/package.json` and the project avoids adding new dependencies unnecessarily (`CODE_STANDARDS.md`, `server/package.json`).
- Errors are handled centrally with stable codes; internal details are not returned (`server/src`, `api.md`).
- Changes are linted and built in CI, and tests are run there; the backend and frontend test steps currently use `continue-on-error: true`, so they do not block the workflow. PR titles and descriptions are checked (`.github/workflows/ci.yml`, `CODE_STANDARDS.md`).
- Frontend code is required to call the API only through `apiRequest`/`useApiQuery`, which centralize credentials, timeouts and error shape; the direct CSV-download `fetch` in Superadmin Reports is an exception found in the current code (`CODE_STANDARDS.md`, `app/src`).

#### 4.1.2 Network Communications Policy

- Helmet headers are applied; `x-powered-by` is disabled; trusted proxy hops are configured explicitly via `TRUST_PROXY` (default 0) (`server/src`).
- CORS allows one exact `CORS_ORIGIN` with credentials; `requestSecurity` rejects cross-site writes by `Origin` and `sec-fetch-site: cross-site` and requires JSON except on explicit upload paths. The multipart allowlist is `/api/profile/documents/:kind`, `/api/entries/:id/payment` and `/api/organizer/refunds/:id`; `/api/drive/reports` additionally allows `application/pdf` (`server/src`, `api.md`).
- Production guidance is a same-site deployment with HTTPS and `/api` proxied by the frontend origin; unrelated cross-site frontend/API domains are not supported by the Lax cookie (`api.md`). No reverse-proxy or firewall configuration is included in the repository.
- Cookies are HttpOnly, SameSite=Lax, `Secure` when `COOKIE_SECURE=true` (required in production), named `__Host-sid` when secure and `sid` otherwise (`server/src`, `api.md`).
- Outbound provider calls use timeouts (10 s for auth/Brevo/reCAPTCHA/credential checks, 15 s for Drive token calls, 30 s for Drive API) (`server/src`).
- JSON bodies are limited to 100 kb; upload size is `DOCUMENT_MAX_BYTES` (default 5 MB) and Drive PDF reports are limited to 10 MB with a `%PDF-` magic check (`server/src`, `api.md`).

#### 4.1.3 Data Policy

- **Collection:** profile fields include address from the official Philippine geographic list, birthdate, sex, team and ID status; identity documents, payment proofs and refund proofs are optional private uploads (`context/badminton-player-tournament-manager-fr.md`, `db/schema.js`).
- **Storage:** password hashes are bcrypt and excluded from default queries; uploads go to private GridFS buckets referenced by file ID; integration secret overrides and Drive refresh tokens are encrypted with AES-256-GCM using the stable external `CONFIG_ENCRYPTION_KEY_HEX` (`server/src`, `api.md`).
- **Processing:** amounts are server-derived; mutation payloads are strict allowlists; documents and proofs are never public URLs; access is via short-lived signed links and every view is audited (`api.md`, `server/src`).
- **Privacy:** public tournament views omit IDs, contacts, payment data, documents and umpire codes; only linked managers and superadmin may view sensitive documents; audit and CSV exports are redacted/formula-safe (`context/badminton-player-tournament-manager-fr.md`, `api.md`, `server/src`).
- **Retention/lifetime:** sessions 24 h absolute and idle (`SESSION_MAX_AGE_MS`), signed document URLs default 300 s, edit locks default 300 s, organizer invite codes 24 h, staff invitations 7 days, partner invitations 48 h default, password-reset tokens 15 min with TTL purge (`api.md`, `server/src`, `db/schema.js`). Retention for ID/guardian ID/birth-certificate files is an open decision (`context/badminton-player-tournament-manager-fr.md`, `README.md`).
- **Backup:** the phase-2 normalization plan records a one-off pre-migration EJSON backup made before `db:normalize` ran, and the phase-1 plan documents `mongodump`/`mongorestore` commands; no automated backup schedule exists in the code (`context/DB_NORMALIZATION_PHASE2_PLAN.md`, `context/DB_NORMALIZATION_PLAN.md`).

#### 4.1.4 Account Management Policy

- Public signup accepts only `player` and `court_owner`; emails are normalized, passwords require 8 characters and at most 72 UTF-8 bytes; accounts activate immediately (`api.md`).
- Login uses bcrypt comparison with a dummy hash for timing equalization, rotates the session and records last login; generic errors avoid account enumeration (`server/src`, `api.md`).
- Every authenticated request reloads status and roles, so suspension or role revocation takes effect immediately; identity responses never include password hashes (`api.md`).
- Staff, organizer and administrator accounts are not publicly signable: staff are provisioned/invited by an owner, organizers are upgraded from players, and the initial superadmin is created with `db:admin` (`api.md`, `context/court-tournament-system-spec (1).md`).
- Role changes are restricted: an account cannot change itself; granting `superadmin` requires an emailed OTP plus the six-digit `SU_PIN`, granting `staff` requires the PIN, and resetting integration defaults requires a fresh OTP plus PIN (`server/src`, `api.md`).
- Password recovery issues a six-digit code hashed at rest, valid 15 minutes, at most one per minute per user; the endpoint returns 503 when mail is not configured rather than pretending to send (`server/src`, `api.md`).
- Staff invitations target existing active accounts and can be accepted/declined/revoked; accepting transactionally creates the assignment and grants the staff role (`api.md`, `context/FUNCTIONAL_REQUIREMENTS_ALIGNMENT_REPORT.md`).
- Google sign-in requires Google-verified email and rotates the session; it is optional and subject to integration configuration (`server/src`, `api.md`).

#### 4.1.5 User Roles and Access Policy

Roles are stored in `users.roles`: `player`, `staff`, `court_owner`, `tournament_organizer`, `superadmin`; at least one is required (`api.md`, `db/schema.js`). `roles(...)` fails with 403 unless one role matches or the user is superadmin; `tournamentAccess` requires both the organizer role and a non-revoked per-tournament link (`server/src`).

| Function | Superadmin | Court owner | Staff | Linked organizer | Player | Public |
|---|---|---|---|---|---|---|
| Platform users, roles, integrations | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Create/edit courts and rates | ✓ | ✓ | Patch/status only | ✗ | ✗ | ✗ |
| View all courts including offline | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ |
| Create bookings | ✓ | ✗ | Walk-in | ✓ | ✓ | ✗ |
| Confirm/check-in/check-out/reopen bookings | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ |
| View arena-wide bookings/payments/refunds | ✓ | ✓ | ✓ | ✗ | Own only | ✗ |
| Manage staff accounts/invitations | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ |
| Approve organizer requests | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ |
| Create/manage a linked tournament | ✓ | ✗ | ✗ | ✓ | ✗ | ✗ |
| Review entries, payments, refunds for a linked tournament | ✓ | ✗ | ✗ | ✓ | ✗ | ✗ |
| View private documents/proofs | ✓ | ✗ | ✗ | ✓ (linked) | Own only | ✗ |
| Umpire scoring | ✗ | ✗ | ✗ | ✗ | ✓ (assigned + code) | ✗ |
| Save reports to own Drive | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ |
| Browse public courts, reviews and health | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

Notes: organizer role alone never grants access to another organizer’s tournament; revoked co-organizers lose scoped access immediately; a player’s own booking cancellation is not blocked by a staff edit lock; owners may view all bookings but cannot perform staff check-in/out merely by holding the owner role (`api.md`, `server/src`).

### 4.2 IT Security Management Framework

#### 4.2.1 Legal Compliance

The only legal reference in the supplied sources is the privacy treatment of ID photos, guardian IDs and birth certificates as sensitive personal data under the Philippine Data Privacy Act; such files use private storage and short-lived signed URLs, are visible only to tournament managers of entered tournaments and the superadmin, and every view is logged (`context/badminton-player-tournament-manager-fr.md`). The template names RA 10173 (Data Privacy Act of 2012); no other Philippine regulation or compliance certification is documented in the codebase.

### 4.3 Network Security Testing

- **4.3.1 Network and Server Profiling** — TODO: not found in code
- **4.3.2 Web Application Vulnerability Testing** — TODO: not found in code
- **4.3.3 SSL/TLS Assessment (SSL Labs)** — TODO: not found in code

### 4.4 Solution Design

#### 4.4.1 Logical Design (System Architecture)

| Layer | Components | Security controls at this layer |
|---|---|---|
| Client | React SPA, `apiRequest`, role-config, `ProtectedRoute` and `DashboardLayout` | Same-origin cookies, theme keys only in localStorage (no session/token storage), client-side route guards (UI only). Only `/organizer` wraps `DashboardLayout` in `ProtectedRoute require="organizer"`; the other workspaces rely on `DashboardLayout`'s role check and redirect (`api.md`, `app/src`). |
| Edge/API composition | Helmet, CORS, rate limits, `requestSecurity`, JSON parser, session, no-store header | Header policy, exact-origin credentialed CORS, origin/sec-fetch-site checks, 100 kb JSON limit, in-process limits (`server/src`). |
| Request handling | `auth`, `roles(...)`, `facilityAccess`/`tournamentAccess`, `validate`, edit-lock guard | 401/403 gates, scoped queries, Zod `req.input`, `409 RECORD_LOCKED` (`server/src`, `api.md`). |
| Application | Controllers, services (bookings, draws, scoring, payments, integrations, …) | Transactions, revisions, server-derived amounts, secret encryption, redaction, audit (`server/src`, `api.md`). |
| Data | MongoDB collections, sessions, GridFS | Validators, unique/partial indexes, TTL indexes, private buckets (`db/schema.js`, `server/src`). |
| External | Google, Brevo, reCAPTCHA, Leaflet/OSM, OS scheduler | Verified credentials, timeouts, encrypted tokens, pinned key, signed links (`server/src`, `context/COURT_LOCATION.md`). |

#### 4.4.2 Physical / Deployment Design

Documented deployment facts are development- and guidance-level only: local MongoDB started with `mongod --dbpath .local/mongo --port 27018 --replSet rs0 --bind_ip 127.0.0.1` and initialized with `rs.initiate`; API on port 4000; Vite on 5173 proxying `/api`; MongoDB Compass can use the same replica-set URI; Atlas is supported as an alternative (`api.md`). For production, the frontend must proxy `/api` or set `VITE_API_URL` and configure the exact frontend origin in `CORS_ORIGIN`, use same-site HTTPS, set `COOKIE_SECURE=true`, and set `TRUST_PROXY` to the number of trusted hops (`api.md`, `server/src`). Scheduled jobs run every 15 minutes through Windows Task Scheduler or the host’s cron (`api.md`, `server/src`). Outside production, a missing MongoDB URI falls back to the local `shuddle_arena` replica set and a missing, short or placeholder `SESSION_SECRET` becomes an ephemeral dev secret with a warning; production rejects those fallbacks and requires `COOKIE_SECURE=true` (`server/src`). No container, hosting provider, load balancer or network-device configuration is present in the repository.

#### 4.4.3 Authentication and Access Control Implementation

See §4.1.4 and §4.1.5. Implementation details: session middleware uses a MongoStore with TTL from `SESSION_MAX_AGE_MS`, `resave: false`, `saveUninitialized: false`, `rolling: true`, cookie `httpOnly`, `sameSite: 'lax'`, `secure` per config; `rotateSession` calls `regenerate`, sets `userId`/`authenticatedAt` and saves; logout destroys the session and clears the cookie; `authentication` reloads active users and rejects expired sessions (`server/src`). All tournament endpoints require sign-in, and public projections omit private fields (`api.md`).

#### 4.4.4 SSL/TLS Implementation

TODO: not found in code

#### 4.4.5 Secure Process Model

Derived from the documented middleware order in `server/src/app.js` and the guard/domain flow in `server/README.md`:

```text
Request
  → disable x-powered-by / trust proxy / Helmet / exact-origin CORS
  → global rate limit → requestSecurity (Origin, sec-fetch-site, Content-Type)
  → JSON parse (100 kb) → MongoDB-backed session → Cache-Control: no-store
  → requireAuth → roles(...) → facility/tournament scope check
  → Zod validate (req.input)
  → controller → service/model → MongoDB transaction (where needed)
  → response {data} / {data,meta}
       └─ errors → central error handler {error:{code,message,details?}}
       └─ domain events → redacted audit + in-app/email notifications
```

Lock checks run on guarded write routes, and successful writes release the caller’s lock (`api.md`, `context/EDIT_LOCKING_PLAN.md`, `server/src`).

### 4.5 Incident Response and Backup Plan

#### 4.5.1 Incident Response Procedures

TODO: not found in code

#### 4.5.2 Data Backup and Recovery Procedures

TODO: not found in code

---

## Chapter 5 — Conclusion

### 5.1 Reflection on Architecture Decisions

Documented decisions and their trade-offs:

- **Single authoritative schema.** Mongoose models derive from `db/schema.js`, avoiding a second hand-maintained model copy; transactions require a replica set, so standalone MongoDB is deliberately rejected (`server/src`, `api.md`, `context/API_DESIGN.md`).
- **Opaque server-side sessions and same-origin cookies.** Sessions live in MongoDB and the cookie carries no identity; cross-site frontend/API domains are unsupported by the Lax cookie, so production must use a same-site proxy (`api.md`, `context/API_DESIGN.md`).
- **Manual payments.** No gateway, sandbox or webhook exists by decision; this removes external payment dependencies but leaves proof verification and refunds manual (`context/API_DESIGN.md`, `api.md`).
- **Concurrency layers.** Transaction revisions, optimistic stale-write checks and short TTL edit locks coexist; lock writes skip timestamps and locks expire by server time, with documented shortcuts (no release on tab close, no force unlock, non-atomic check-then-write) (`db/schema.js`, `context/EDIT_LOCKING_PLAN.md`, `server/src`).
- **Layered API with factories.** Routes do not query MongoDB and services own transactions; factories take dependencies for isolated tests (`server/src`, `CODE_STANDARDS.md`).
- **Known deviations.** `API_DESIGN.md` is labelled a target contract with a 2026-09-26 snapshot, `BACKEND_PLAN.md` still contains greenfield “backend/” language alongside the runnable `server/` layout, phase 1 of the database normalization has shipped while phase 2 remains “plan only, not implemented”, and the edit-lock plan records three deviations from its generic design (`context/API_DESIGN.md`, `context/DB_NORMALIZATION_PHASE2_PLAN.md`, `context/EDIT_LOCKING_PLAN.md`).
- **Documented inconsistencies.** Requirement sources disagree on the product name (“Collab” vs Shuddle Arena), role count, Referee role, online versus manual payment, organizer-grant authority and email verification (`context/FUNCTIONAL_REQUIREMENTS_ALIGNMENT_REPORT.md`, `context/badminton-player-tournament-manager-fr.md`, `context/court-tournament-system-spec (1).md`, `context/FUNCTIONAL_REQUIREMENTS.md`).

Strengths and weaknesses can only be stated as documented facts: API-backed tournament workflows and validators/tests/CI exist (`api.md`, `.github/workflows/ci.yml`); meanwhile some non-tournament screens still use demo data, rate-limit counters are in-process, and email/staff-invitation features remain outside the slice (`README.md`, `api.md`).

### 5.2 Difficulties Encountered

The sources record constraints and workarounds rather than a narrative of difficulties:

- Standalone MongoDB cannot be used; a replica set or Atlas is mandatory, and local setup uses a dedicated port/directory (`api.md`).
- Password recovery returns 503 until mail delivery exists; court coordinates remain unavailable until verified, so the landing map shows a pending-location message and `app/src/app/maps-config.js` still labels its HQ entry as sample details for replacement (`api.md`, `context/COURT_LOCATION.md`, `app/src`).
- Payments are manual by decision, so proof review, manual cash recording and refund decisions are implemented instead of a gateway (`context/API_DESIGN.md`, `api.md`).
- Concurrent edits and reservations required revisions plus TTL locks, with documented shortcuts accepted (`context/EDIT_LOCKING_PLAN.md`).
- The FRS is explicitly a proposed baseline, not a confirmed implementation record, and the alignment report performed no live database inspection or tests (`context/FUNCTIONAL_REQUIREMENTS.md`, `context/FUNCTIONAL_REQUIREMENTS_ALIGNMENT_REPORT.md`).
- In-process rate-limit counters and a single-process Drive folder serialization are documented limits (`api.md`, `server/src`).

No dropped features beyond the documented scope exclusions are described.

### 5.3 Improvements and Extensions

Documented roadmap/deferred items:

- Distributed/shared rate-limit store before multiple internet-facing API instances; identifier-based limiting, audit persistence and session caps (`api.md`, `context/API_DESIGN.md`).
- Email verification, staff email invitation delivery, new-account staff signup, issue updates and usable password recovery where mail is configured (`api.md`, `context/FUNCTIONAL_REQUIREMENTS_ALIGNMENT_REPORT.md`).
- Admin rankings and platform-wide masterlist once ownership/timing are decided; spectator access if the team decides to add it (`README.md`, `context/badminton-player-tournament-manager-fr.md`).
- Database normalization phase 2 (payment-status single source of truth, merge refund collections, remove remaining derived fields) — explicitly “plan only, not implemented”; phase 1 (staff onto `users.staff`, integration audit merge, dropping four collections) has shipped (`context/DB_NORMALIZATION_PHASE2_PLAN.md`, `server/scripts/normalize-db.js`).
- Pickleball, double elimination and tournament PDF exports are listed as not implemented/out of scope rather than planned near-term work (`api.md`, `context/badminton-player-tournament-manager-fr.md`).
- Open product decisions must be settled rather than inferred from defaults (`README.md`, `context/badminton-player-tournament-manager-fr.md`).

### 5.4 Conclusion

The repository documents a role-based badminton court-booking and tournament platform with five dashboards, an authoritative MongoDB schema, a layered Express API, and API-backed tournament workflows covering entry review, payments, draws, scheduling, scoring, refunds, history, reports and audit (`README.md`, `api.md`, `db/schema.js`). Development status notes also record remaining demo-data screens, `[OPEN]` product decisions and several deliberate scope exclusions (`README.md`, `api.md`). Further work needs both implementation (shared rate limiting, mail/account workflows, phase-2 normalization) and documentation (risk worksheet, security testing results, formal incident/backup procedures, course mapping and member contributions), since these are absent from the supplied sources rather than merely incomplete here.

---

## References

Only hyperlinks that appear in the repository documentation are listed; no publication years are asserted, so APA “n.d.” is used. Alphabetical order.

- Conventional Commits. (n.d.). *Conventional Commits specification*. https://www.conventionalcommits.org/
- Express. (n.d.). *Migrating to Express 5*. https://expressjs.com/en/guide/migrating-5/
- Google. (n.d.). *reCAPTCHA administration console*. https://www.google.com/recaptcha/admin/create
- Mongoose. (n.d.). *Transactions*. https://mongoosejs.com/docs/transactions.html
- OpenStreetMap Foundation. (n.d.). *Tile usage policy*. https://operations.osmfoundation.org/policies/tiles/
- Oxc. (n.d.). *Oxc — JavaScript tooling*. https://oxc.rs
- React. (n.d.). *React Compiler*. https://react.dev/learn/react-compiler
- SWC. (n.d.). *SWC*. https://swc.rs/
- TypeScript ESLint. (n.d.). *typescript-eslint*. https://typescript-eslint.io
- Vite. (n.d.). *@vitejs/plugin-react*. https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react

---

## Appendices

### Summary of Achievements

From `README.md` “Current Development Status” and `api.md` “Implementation boundaries”: five role dashboards and shared responsive components; MongoDB validators/indexes; cookie auth, scoped authorization, organizer grants, court browsing and booking flows on the API; Vitest and Node/Supertest/mongodb-memory-server test suites plus CI workflows; API-backed tournament registration, proof and manual cash payments, draws, scheduling, umpire scoring, standings, corrections, withdrawals, refunds, history, reports, exports and audit; cancelled entries can be hidden without deleting records or history (`README.md`, `api.md`).

### Members' Contributions and Roles

TODO: not found in code

### API Documentation

The complete endpoint reference is `api.md` (base URL `http://localhost:4000/api`), organized as: Health and authentication; Courts and staff; Bookings; Tournaments and organizer access; Withdrawals and refunds; Umpire assignments and scoring; History, reports, exports, audit and editions; Draws, results and standings; Reviews, notifications, records and administration; Edit locks; Errors and controls; Implementation boundaries (`api.md`). Response envelopes, error codes, setup, environment variables and verification commands are documented there.

### External API Documentation

| Service | Documentation/endpoint recorded in the repository |
|---|---|
| Google sign-in | `https://oauth2.googleapis.com/token`, `https://openidconnect.googleapis.com/v1/userinfo`; redirect URI `http://localhost:4000/api/auth/google/callback` (`server/src`, `server/.env.example`). |
| Google Drive | `GET /drive/connect`, `GET /drive/callback`, `DELETE /drive`, `POST /drive/reports`; redirect URI `http://localhost:4000/api/drive/callback`; `drive.file` scope (`api.md`, `server/src`). |
| Brevo | `https://api.brevo.com/v3/smtp/email`, plus sender/domain checks when credentials are saved (`server/src`). |
| reCAPTCHA | `https://www.google.com/recaptcha/api/siteverify`; v2 Invisible keys configured via environment or superadmin Settings (`server/src`, `server/.env.example`). |
| OpenStreetMap / Leaflet | Tiles with visible attribution; tile usage policy link in `context/COURT_LOCATION.md` (`context/COURT_LOCATION.md`). |
| Google Maps directions | `https://www.google.com/maps/search/?api=1&query=<lat>,<lng>` opened by the landing map when coordinates exist; no API key (`app/src`). |
| PSGC | `@jobuntux/psgc` library used by `services/psgc.js` for address names (`server/src`). |

### Design Patterns Documentation

Patterns evidenced in the code and design docs: dependency-injection factories (`createModels`, `createEditLocks`) (`server/src`, `context/EDIT_LOCKING_PLAN.md`); single source of truth with derived Mongoose models (`server/src`, `context/API_DESIGN.md`); layered request flow and guard chain (`server/src`, `context/API_DESIGN.md`); allowlisted queries and strict schemas (`server/src`, `api.md`); snapshot-at-boundary for amounts, fees and results (`db/schema.js`, `context/DB_NORMALIZATION_PLAN.md`); optimistic stale-write checks plus pessimistic TTL locks (`context/EDIT_LOCKING_PLAN.md`); soft delete and audit trails (`context/API_DESIGN.md`, `db/schema.js`); short-lived signed links with audience separation (`server/src`); secret redaction and masking (`server/src`); and shared UI tokens/components with shadcn/ui (`context/DESIGN.md`, `app/src`).

### Sample Code Snippets

API client usage (`api.md`):

```javascript
import { authApi, apiRequest } from './lib/api';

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

Shared edit-lock fields (`db/schema.js`):

```javascript
const editLockFields = {
  locking: { bsonType: 'int', enum: [0, 1], description: '1 = being edited, 0 = open for editing' },
  lockedBy: { bsonType: ['objectId', 'null'], description: 'User holding the edit lock' },
  lockedAt: { bsonType: ['date', 'null'] },
  lockExpiresAt: { bsonType: ['date', 'null'], description: 'Lock frees itself after this time' }
};
```

HTTP error and validation helpers (`server/src/utils/http.js`, `server/src/middleware/validate.js`):

```javascript
export class ApiError extends Error { /* status, code, details */ }
export const fail = (status, code, message, details) => { throw new ApiError(status, code, message, details); };
export const isAdmin = user => user.roles.includes('superadmin');
export const validate = schema => (req, _res, next) => { req.input = schema.parse(req.body); next(); };
```

### Coding Standards and Guidelines

`CODE_STANDARDS.md` sets project-wide rules on naming, explicitness, error handling, security (no hardcoded secrets, input validation, least privilege, no sensitive logging), async handling, testing, documentation, performance, dependencies, version control hygiene and consistency. `CLAUDE.md` adds project rules: smallest change that solves the task, reuse existing components/helpers/services, backend flow route → middleware/validation → controller → service/model, schema changes only in `db/schema.js`, factories take dependencies, HTTP errors through `fail`/`ApiError`, frontend API calls only through `apiRequest`/`useApiQuery`, mandatory server-side authorization and boundary validation, explicit upload allowlist, and no secrets or sensitive data in logs or responses (`CODE_STANDARDS.md`).

### Project Management Artifacts

- CI runs backend tests/lint, frontend tests/lint/build and PR template validation on pull requests. The backend and frontend test steps are `continue-on-error: true`; lint/build and PR validation fail the workflow, and Playwright e2e is not included (`.github/workflows/ci.yml`, `app/package.json`).
- PR titles follow Conventional Commits with an allowed type list; descriptions must state what changed and why (`.github/workflows/ci.yml`, `CONTRIBUTING.md`).
- Backend scripts: `dev`, `start`, `db:setup`, `db:admin`, `db:seed`, `db:normalize`, `db:encrypt-integration-secrets`, `jobs:run`, `test`, `lint` (`server/package.json`). `db:seed` creates local `superadmin@shuddle.local`, `owner@shuddle.local`, `staff@shuddle.local` and `player@shuddle.local` accounts using `SEED_PASSWORD`, and refuses non-localhost or production targets; `db:normalize` migrates and drops the four retired collections; `db:encrypt-integration-secrets` encrypts legacy plaintext integration secrets in place (`server/package.json`, `server/scripts/normalize-db.js`, `api.md`).
- Frontend scripts: `dev`, `build`, `lint`, `preview`, `test`, `test:e2e`; Playwright Chromium must be installed once with `npx playwright install chromium` before e2e runs (`app/package.json`, `README.md`).
- Test suites present: 21 server test files (including `lifecycle.test.js`, `scheduling.test.js`, `scoring.test.js`, `umpire-flow.test.js`, `integration-secrets.test.js`, `edit-locks.test.js`, `normalize-db.test.js`), 16 frontend unit test files, and two e2e specs (`app/e2e/smoke.spec.js`, `app/e2e/tournament-responsive.spec.js`) (`server/tests`, `app/src`, `app/e2e`).
- Design/status references: alignment report, design system, UI refinement guide, backend plan, normalization plan and locking plans under `context/` (`context/FUNCTIONAL_REQUIREMENTS_ALIGNMENT_REPORT.md`, `context/DESIGN.md`, `context/API_DESIGN.md`, `context/DB_NORMALIZATION_PLAN.md`, `context/EDIT_LOCKING_PLAN.md`).

### Screenshots of the System

TODO: not found in code
