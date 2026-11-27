# Shuddle Arena

Shuddle Arena is a badminton court booking and tournament management platform. It provides role-based dashboards for platform administrators, court owners, arena staff, tournament organizers, and players.

The project contains a React frontend and an Express/MongoDB backend. All five
role dashboards (superadmin, court owner, staff, organizer, and player) are
implemented. Tournament organizer and player competition workflows use real
API data; several court-owner, staff, and platform-admin screens still use
demo data. See
[API documentation](api.md) for setup, endpoints, examples, and implementation
boundaries, and [backend structure](server/README.md) for the code organization.
Contribution and PR title conventions are in [CONTRIBUTING.md](CONTRIBUTING.md).

### 3.1 Registration and profile fields

Accounts have an optional profile picture. Use **My profile** to upload, replace, or remove your own picture. Upload a JPG, PNG, or WebP of up to 5 MB. Profiles without a picture show initials.

Locked out of an old account? From a new signed-in account, open Settings > Recover account and submit the old name and birthdate, a note, and a photo of your valid ID (max 3 requests per email per day). A Super Admin compares the new ID against the old account's stored documents, then approves with a 48-hour hold: the old address gets a one-time objection link, and the transfer applies only if nobody objects. Approval moves the old account to the new verified email, clears its sessions and password, sends a set-password link, and removes the new duplicate account. Entries and history stay. The requester only ever sees their own request status.

There are two tiers: a **general account** (email + password, for court booking) and a **Tournament Player** (a general account that passed tournament verification). Only Tournament Players can enter tournaments, be invited as partners, or register others. Minors sign up for their own accounts; under-18 verification requires a guardian ID.

The optional name suffix must match the player's ID. Choose Jr., Sr., II, III, IV, or V, or leave it blank. Tournament displays, letters, and exports include the suffix. Match cards show surname first, followed by given name, middle initial when available, and suffix. Lists sort by surname and given name. Identity checks ignore the middle name and suffix.

### 3.2 Tournament Player verification and private storage

Tournament verification is decided by the Super Admin, never by entry approval. When a general account tries to enter a tournament (or opens Profile > Tournament), it submits a verification form: first name, last name, middle name (optional), suffix, birthdate (date picker), sex, address (PSGC cascading), contact number, team (optional), valid ID photo, birth certificate photo (PSA/NSO), and a guardian ID photo if under 18, plus the confirmation "I confirm my birthdate is correct. It cannot be changed." Status is `none -> pending -> verified | rejected`; the queue shows "usually confirmed within 24 hours", requests older than 24 hours are marked Overdue, and Super Admins get a reminder email. Approval assigns a unique random Tournament Player ID (`TP-XXXXXXXX`); until verified, the entry form is blocked and shows the status.

After verification, first name, last name, middle name, suffix, sex, birthdate, and the identity documents are locked. The birthdate can never be changed on any path. Contact number, address, team, profile picture, and account security stay editable. Name and sex corrections go through "Request a change" with preset reasons and proof documents; one open request per user, up to 3 per month, and new entries are blocked while a request is pending.

The identity key is normalized last name | first name | birthdate (lowercase, accents, punctuation, and extra spaces removed; middle name and suffix ignored), unique across verified Tournament Players only. A verified clash blocks submission with a non-revealing message pointing at login, password reset, and Settings > Recover account.

### 3.3 Profile pictures and private storage

Profile pictures are optional and have no effect on ID verification, required documents, or eligibility. The server checks the file contents, applies orientation, crops the center to a square, and stores clean 512 px and 96 px JPEGs in a private GridFS bucket. It discards the original and its metadata, including EXIF and GPS. Replacing or removing a picture deletes both previous sizes.

The default viewing policy allows the player, their representative, a manager reviewing an entry that includes the player in a tournament they manage, and the Super Admin. Signed links expire within five minutes, require the viewer's session, and recheck access on use. The policy lives in `server/src/services/profile-pictures.js`.

### 4.1 Tournament courts and scheduling

Use the tournament's Courts tab to plan each Manila day, including its court count, hours, optional lunch and dinner breaks (each with start and end, off by default), and optional booking links. No match may start inside a break or run into one. Added days copy the previous day's settings. Review the fit and confirm a suggested change (add a court, extend hours, add a day, shorten or remove a break, switch a bracket to One game to 31, or allow back-to-back matches), or schedule what fits. The generator shares courts across brackets, reserves a full preceding slot of rest by default, keeps a one-slot buffer after feeder matches, and places bracket matches before knockout rounds in order with the final last. Schedule remaining preserves existing placements. Conflicts are explained in plain words; any conflicting match can be moved to its earliest valid time (previewed before applying, audited).

### 4.2 Category scoring

Choose a bracket format and a knockout format when adding or editing a category. One game to 31 takes 20 minutes. Best of three to 21, cap 30, takes 30 minutes. A custom slot is the total time a match occupies a court. Scoring and slots lock when a category match starts or the schedule is published.

### 6.2 Registration screening and letters

Registration review shows each entrant's picture or initials beside their name. Managers can use the picture as a visual reference while checking the required ID. The server records manager picture views in the audit log. Letters, emails, and exports contain names without profile pictures or picture links.

### 11. Matches

Tournament blocks appear as **Tournament** cells in the player booking calendar. Select one to open the tournament.

The player tab is **Matches** (the old "My matches" name and the separate tournament schedule page are gone; old schedule links redirect). One page per tournament: a tournament picker, inner day tabs generated from the court-planner days ("Day 1 - Aug 22", …; today by default while running, else Day 1). A filter bar searches player, team, category and court, filters by category, court and status, and toggles "My matches" (on by default when the player has an entry in the tournament). Pages hold 20 matches sorted by scheduled time then court, and refresh every few seconds. Matches involving the signed-in player carry WON/LOST badges. Only published schedules are visible. Players never see unscheduled matches; the organizer-only Unscheduled list holds what did not fit, and publishing is blocked until it is empty ("N matches still need a time").

Every match has a scheduled time, including knockout matches with placeholder sides and bye-fed matches (scheduled right after their feeder plus one slot). Standings and live scoring use the category’s stage rules.

### Scoring is done only by the umpire

Organizers cannot enter or edit results: score entry, correction, manual completion, walkovers, retirements and disqualifications return 403 on organizer endpoints. The organizer keeps read-only live monitoring (with a "No umpire assigned" warning on matches without one), umpire assignment, code issuing, regeneration and reassignment.

At the court the assigned umpire records points and undo, retirement (reason required), withdrawal/no-show (five-minute default timer, then walkover; double default when both sides are absent), and disqualification (reason required). When an entry withdraws before its match, the system records the walkover automatically.

Correction window: the umpire may reopen a match they just completed until the next match on that court starts or 10 minutes pass, and only if the match it feeds has not started; otherwise the result is final and there is no other correction path. Reopening recomputes standings and downstream slots and is audited.

For an existing installation, stop the API and run `npm.cmd --prefix server run db:setup` before starting the updated server. This backfills category formats, preserves historical round rules, records match completion times, and updates the booking block index for daily windows.

### 12. Spectator and player-facing views

Every match list uses the same match card: date and time (Asia/Manila) with a colored court pill and the status (PENDING, LIVE, COMPLETED, W.O., RET.) in the header; two side rows with player names as "SURNAME, GIVEN NAME M. SUFFIX", team below, and the score on the right (points for one-game matches; games won with per-game scores for best-of-3); and a footer with the category and stage (for example "MID-LEVEL MEN'S DOUBLES [BRACKET G]"). The winner's row is emphasized, WON/LOST badges mark the signed-in player's decided matches. Live cards show a muted one-line "Next: <category> - <names> vs <names>" teaser for the next match on the same court, truncated with a tooltip. The umpire's court list uses a compact form.

Official player lists, partner search, brackets, match cards, and history use initials avatars. These views never request private pictures. Existing sign-in and tournament publication rules still apply.

## System Features

### Shared User Features

- Account registration and sign in
- Password recovery foundation
- Role-specific dashboards
- Notifications for bookings, matches, payments, and schedule changes
- Shared profile management (contact, address, team, and profile picture stay editable; verified identity fields are locked)
- Tournament Player verification with Super Admin review, unique TP IDs, and name/sex change requests

### Superadmin

- Platform dashboard
- User management
- Court and facility management
- Tournament management
- Reports and platform settings
- Access to platform-wide activity and analytics

### Court Owner

- Facility dashboard
- Court listing and status management
- Booking and schedule management
- Revenue and utilization summaries
- Staff account management foundation

### Staff

- Daily operations dashboard
- Booking check-in and check-out workflows
- Court availability and status updates
- Member and schedule views
- Issue reporting and operational reports foundation

### Tournament Organizer

- Organizer dashboard and event overview
- One current tournament per organizer, chosen in Settings and kept on the server
- Tournament, registration, payment and refund management
- Draws, scheduling, umpire scoring, results and tournament history
- Fixed automatic standings ranking with a read-only "How ranking works" note
- Live dashboard, reports, CSV exports, audit history and edition linking

### Player

- Player dashboard
- Court browsing and booking creation/history/cancellation
- Tournament browsing and organizer application
- Entries, payments, live scores, umpiring and match schedule
- Tournament Player verification under Profile > Tournament; only verified players can enter, be invited as partners, or be registered by another player
- Register another player (singles) and doubles partner invites: searchable by name (min 3 letters), exact Tournament Player ID, or exact email; in-app plus email invites with one-time signed Accept/Decline links, 48-hour expiry, and a 24-hour reminder
- Guest players (no account): tournament-scoped entries with a guest check, organizer-validated documents, and a 30-day document retention after completion
- Settings > Recover account: claim a verified identity from a new account with a 48-hour hold, old-address objection link, and set-password link
- Submitter-only payment proof; a doubles partner sees a read-only payment notice; the submitter always pays the full fee
- Tournament history and signed-in public completed-player records
- Court reviews and settings

Organizer and player workflows that are not listed under the implemented API
endpoints in [api.md](api.md) still use demo data.

## Technology Stack

### Frontend

- React 19.2 and React Router 7.18
- Vite 8.2 with the React Compiler
- Tailwind CSS 4.3
- Base UI and shadcn/ui components
- TanStack Table 9, dnd-kit, and Recharts 3
- Leaflet/React Leaflet maps, react-calendar, and jsPDF
- Lucide React icons, Geist, next-themes, and Sonner

### Backend and data

- Node.js 22.13+ and Express 5
- MongoDB with Mongoose 8; transactions require a replica set
- Express sessions stored in MongoDB with connect-mongo
- Zod validation, bcrypt password hashing, Helmet, CORS, and express-rate-limit

### Development and testing

- npm, with separate packages in `app/` and `server/`
- ESLint
- Vitest and Testing Library for frontend tests
- Node.js test runner, Supertest, and mongodb-memory-server for API tests

## Project Structure

```text
shuddle-arena/
├── .github/
│   ├── workflows/ci.yml     # Tests, lint, build, and PR title/description checks
│   └── PULL_REQUEST_TEMPLATE.md
├── context/                 # System requirements, design references, setup guides
├── db/
│   ├── dbschema.js          # MongoDB collections, validators, and indexes (source of truth)
│   ├── dbschema.sql         # MySQL reference mirror generated from dbschema.js
│   └── seed.js              # Destructive local demo seed (mongosh)
├── app/
│   ├── public/
│   ├── src/
│   │   ├── app/             # Role configuration and application metadata
│   │   ├── assets/
│   │   ├── components/      # Shared UI and dashboard components
│   │   ├── hooks/
│   │   ├── layouts/         # Landing and dashboard layouts
│   │   ├── lib/             # API client and shared helpers
│   │   ├── pages/
│   │   │   ├── auth/
│   │   │   ├── landing/
│   │   │   ├── superadmin/
│   │   │   ├── court-owner/
│   │   │   ├── staff/
│   │   │   ├── tournament-organizer/
│   │   │   ├── player/
│   │   │   └── views/       # Shared views such as Profile
│   │   ├── App.jsx          # Application routes
│   │   ├── App.css
│   │   └── index.css
│   └── package.json
├── server/
│   ├── scripts/             # Database setup, admin, seed, and migration scripts
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── security/
│   │   ├── services/
│   │   ├── utils/
│   │   ├── validators/
│   │   ├── app.js
│   │   └── index.js
│   ├── tests/
│   └── package.json
├── CONTRIBUTING.md
├── CODE_STANDARDS.md
└── README.md
```

## Frontend Setup

Requirements:

- Node.js 22.13+ or Node.js 24+
- npm

Install dependencies and start the development server:

```bash
cd app
npm ci
npm run dev
```

The Vite development server will print the local URL in the terminal and proxies
`/api` to the backend at `http://localhost:4000`.

For full-stack setup (MongoDB replica set, environment variables, seeding,
Compass, and test accounts), see [context/LOCAL_SETUP.md](context/LOCAL_SETUP.md)
or the [API setup instructions](api.md#setup).

## Available Scripts

Frontend, from `app/`:

```bash
npm run dev       # Start the Vite development server
npm run build     # Create a production build
npm test          # Run Vitest tests
npm run test:e2e  # Run Playwright smoke and responsive checks
npm run lint      # Run ESLint
npm run preview   # Preview the production build
```

Install Playwright Chromium once with `npx playwright install chromium` before
running `test:e2e`.

Backend, from `server/`:

```bash
npm run dev       # Start the API with file watching
npm start         # Start the API without watching
npm test          # Run Node.js API tests
npm run lint      # Run ESLint
npm run db:setup  # Apply MongoDB validators and indexes
npm run db:admin  # Create the initial superadmin account
npm run db:seed   # Seed local development accounts and data
```

## Continuous Integration

Pull requests run the backend and frontend test, lint, and build jobs in
[.github/workflows/ci.yml](.github/workflows/ci.yml). CI also checks that the PR
title follows the `feat:`, `fix:`, `chore:` style convention and that the PR
description is filled in. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Dashboard Routes

The current frontend routes are:

| Role | Routes |
|---|---|
| Public | `/` |
| Auth | `/auth/login`, `/auth/signup`, `/auth/forgot-password`, `/auth/reset-password` |
| Superadmin | `/superadmin/dashboard`, `users`, `staff`, `courts`, `problems`, `tournaments`, `reports`, `audit`, `settings`, `profile` |
| Court Owner | `/court-owner/dashboard`, `courts`, `bookings`, `schedule`, `earnings`, `staff`, `settings`, `profile` |
| Staff | `/staff/dashboard`, `check-ins`, `schedule`, `members`, `verifications`, `problems`, `reports`, `settings`, `profile` |
| Organizer | `/organizer/dashboard`, `tournaments`, `settings`, `registrations`, `payments`, `brackets`, `matches`, `schedule`, `players`, `reports`, `profile` |
| Player | `/player/dashboard`, `book`, `bookings`, `tournaments`, `entries`, `matches`, `organizer`, `live`, `umpire`, `history`, `players/:id`, `reviews`, `settings`, `profile` |

All tournament routes require sign-in. Organizer routes require the organizer
role and scope manager data to linked tournaments. The organizer works in one
current tournament, chosen only on `/organizer/settings`; a `?tournament=<id>`
deep link selects it when the account manages it. The player
`/player/organizer` page is where a player applies.
The old `/organizer/earnings` route redirects to Reports.

## Database Schema

The MongoDB schema is defined in [db/dbschema.js](db/dbschema.js): 97 normalized (3NF) collections, one per table of the logical design in `context/NORMALIZATION_IMPLEMENTATION_BRIEF.md` and its two split addenda (long tables such as tournaments, matches and payments keep a short core plus 1-to-1 collections grouped by concern). [db/dbschema.sql](db/dbschema.sql) is a MySQL reference mirror generated from it, with the foreign keys. The schema covers:

- Accounts: users, roles, player profiles, admin PINs, staff memberships, terms acceptances, owner invites, documents, verification change requests, account recovery, audit
- Places and teams: PSGC regions, provinces, cities, barangays; teams; stored file metadata (`stored_files`, one row per GridFS file)
- Courts, court blocks, bookings, reviews, issue reports, payments and refunds
- Tournaments with their payment, scoring, round-override and postponement settings; organizers and invites; categories with stage formats, round formats and placements; tournament courts and their windows
- Registrations with their players, invites, withdrawals, withdrawal requests, guests and guest documents
- Matches with their entries, games, live state, court positions, absent players, schedule changes and result entries; umpire assignments and score events

Derived values (payment status, durations, labels of known entries, tournament ids reached through a category) are computed when read, and the API keeps returning the earlier document shapes (`server/src/data`). The deliberate deviations from pure 3NF are listed at the top of `db/dbschema.js`.

Apply the schema with the backend setup script (preferred):

```bash
cd server
npm run db:setup
```

Or run it directly against the local replica set:

```bash
mongosh "mongodb://127.0.0.1:27018/?directConnection=true" db/dbschema.js
```

The script uses the `shuddle_arena_normalized` database (set `DB_NAME` with `--eval` for another), applies MongoDB document validators, and creates indexes for authentication, ownership, scheduling, reporting, and tournament lookups.

## Current Development Status

- Role-based dashboard layouts and screens are implemented for Superadmin, Court Owner, Staff, Organizer, and Player.
- Shared responsive sidebar, profile, settings, navigation groups, and dashboard components are implemented.
- MongoDB collection definitions, validators, and indexes cover shared and tournament workflows.
- Cookie authentication, scoped authorization, organizer requests, court browsing, and booking flows are connected to the API.
- Frontend tests run with Vitest; backend tests use the Node.js test runner, Supertest, and `mongodb-memory-server`.
- GitHub Actions runs backend/frontend tests, lint, build, and the PR title/description check on pull requests.
- Tournament registration, proof and manual cash payments, draws, scheduling, umpire scoring, standings, corrections, withdrawals, refunds, history, reports, exports and audit views are API-backed.
- Organizers keep one current tournament, switch it in Settings, and see its name in the header. Deep links are accepted only for managed tournaments.
- Only the entry submitter submits payment proof; partners and other players see a read-only notice. Reminders and refunds go to the submitter. The submitter pays the full fee for every entry they submit, including entries for another player.
- Team names are not case-sensitive: one normalized key per team, shared spelling, and bracket separation by key. A key is one `teams` row, so spellings cannot drift apart; `npm run teams:duplicates` lists teams and their use, and `npm run teams:merge -- --keep X --remove Y [--confirm]` sets the stored spelling.
- Tournament Player verification (Super Admin queue, unique TP IDs, locked identity, name/sex change requests) replaces managed player profiles; no co-representatives, claim codes, or representative fields exist.
- Guest players are tournament-scoped (no accounts, history, notifications, or seeding); the organizer validates their documents at review, edits freeze on approval, and guest documents are deleted 30 days after the tournament completes (`GUEST_DOCUMENT_RETENTION_DAYS`).
- Standings use a fixed ranking chain: match wins, head-to-head when exactly two are tied, game difference, point difference, total points, then defending champion and earlier registration. Ranking is not configurable.
- Cancelled entries can be hidden from organizer lists without deleting records or history.
- Admin rankings and the platform-wide player masterlist are not implemented.
- Part 2 assumptions: the 24-hour invite reminder is sent once per invite when expiry is within 24 hours (checked lazily on entry reads); guest city is free text used for place separation (PSGC cascading for guests is future work); "None" is never a team and never matches another team in separation.
- Part 3 assumptions: the new email must equal the signed-in new account's email (verified at signup); the 48-hour hold starts at approval and the objection link is single-use via status change; the set-password link is a 64-hex token valid 24 hours and consumable through the existing reset-password endpoint; unmatched identities can only be declined, never approved.
- Other demo-data screens and backend limits are listed in [api.md](api.md#implementation-boundaries).
- Part 1 assumptions: pre-existing `idStatus: verified` rows do not auto-become Tournament Players (everyone starts at `verificationStatus: none`); the 3-per-month change-request limit uses a rolling 30 days; a rejected verification can be resubmitted but the birthdate still cannot change.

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

## Design References

Product requirements and design conventions are maintained in:

- [context/USERS.md](context/USERS.md)
- [context/DESIGN.md](context/DESIGN.md)
- [context/BACKEND_PLAN.md](context/BACKEND_PLAN.md)
- [CODE_STANDARDS.md](CODE_STANDARDS.md)
- [CONTRIBUTING.md](CONTRIBUTING.md)
