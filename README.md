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

## System Features

### Shared User Features

- Account registration and sign in
- Password recovery foundation
- Role-specific dashboards
- Notifications for bookings, matches, payments, and schedule changes
- Shared profile management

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
- Tournament, registration, payment and refund management
- Draws, scheduling, umpire scoring, results and tournament history
- Live dashboard, reports, CSV exports, audit history and edition linking

### Player

- Player dashboard
- Court browsing and booking creation/history/cancellation
- Tournament browsing and organizer application
- Entries, payments, live scores, umpiring and match schedule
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
| Superadmin | `/superadmin/dashboard`, `users`, `staff`, `courts`, `disputes`, `tournaments`, `reports`, `audit`, `settings`, `profile` |
| Court Owner | `/court-owner/dashboard`, `courts`, `bookings`, `schedule`, `earnings`, `staff`, `settings`, `profile` |
| Staff | `/staff/dashboard`, `check-ins`, `schedule`, `members`, `reports`, `settings`, `profile` |
| Organizer | `/organizer/dashboard`, `tournaments`, `registrations`, `payments`, `brackets`, `matches`, `schedule`, `players`, `reports`, `profile` |
| Player | `/player/dashboard`, `book`, `bookings`, `tournaments`, `entries`, `matches`, `organizer`, `live`, `umpire`, `history`, `players/:id`, `reviews`, `settings`, `profile` |

All tournament routes require sign-in. Organizer routes require the organizer
role and scope manager data to linked tournaments. The player
`/player/organizer` page is where a player applies.
The old `/organizer/earnings` route redirects to Reports; `/organizer/settings`
redirects to Profile.

## Database Schema

The MongoDB schema is defined in [db/dbschema.js](db/dbschema.js). [db/dbschema.sql](db/dbschema.sql) is a MySQL reference mirror generated from it. The schema creates or updates collections for:

- Users (with staff records on `users.staff`), password resets, and notifications
- Courts, court blocks, and bookings
- Payments and refunds (booking and tournament refunds in one `refunds` collection)
- Tournaments, categories, registrations, courts, umpires, matches, and score events
- Organizer requests, invites, and links
- Court reviews, issue reports, reports, and Drive connections

Apply the schema with the backend setup script (preferred):

```bash
cd server
npm run db:setup
```

Or run it directly against the local replica set:

```bash
mongosh "mongodb://127.0.0.1:27018/?directConnection=true" db/dbschema.js
```

The script uses the `shuddle_arena` database, applies MongoDB document validators, and creates indexes for authentication, ownership, scheduling, reporting, and tournament lookups.

## Current Development Status

- Role-based dashboard layouts and screens are implemented for Superadmin, Court Owner, Staff, Organizer, and Player.
- Shared responsive sidebar, profile, settings, navigation groups, and dashboard components are implemented.
- MongoDB collection definitions, validators, and indexes cover shared and tournament workflows.
- Cookie authentication, scoped authorization, organizer requests, court browsing, and booking flows are connected to the API.
- Frontend tests run with Vitest; backend tests use the Node.js test runner, Supertest, and `mongodb-memory-server`.
- GitHub Actions runs backend/frontend tests, lint, build, and the PR title/description check on pull requests.
- Tournament registration, proof and manual cash payments, draws, scheduling, umpire scoring, standings, corrections, withdrawals, refunds, history, reports, exports and audit views are API-backed.
- Cancelled entries can be hidden from organizer lists without deleting records or history.
- Admin rankings and the platform-wide player masterlist are not implemented.
- Other demo-data screens and backend limits are listed in [api.md](api.md#implementation-boundaries).

### Open product decisions [OPEN]

These are deliberately not decided in code:

- Court Owner approval for blocking tournament courts, and handling of existing bookings (spec section 8).
- Whether a Tournament Manager can enter their own tournament.
- Retention period for ID, guardian ID and birth certificate files.
- Waitlist behavior when a category is full.
- Whether the maximum player count means entries (current default) or individual players.
- Which role approves organizer applications: Staff or Superadmin.
- Disqualification placement policy; current behavior keeps bracket place and uses confirmed walkovers.
- Whether other signed-in players may view completed player records; current API exposes names, teams and results only.
- Manual seed controls remain, although the spec says seeds are for defending champions only.
- Refund policy calculation, treatment of unverified submitted payments on cancellation, and missing-cutoff behavior.
- Spectator/public access.
- Admin rankings ownership and platform-wide masterlist timing.

## Design References

Product requirements and design conventions are maintained in:

- [context/USERS.md](context/USERS.md)
- [context/DESIGN.md](context/DESIGN.md)
- [context/BACKEND_PLAN.md](context/BACKEND_PLAN.md)
- [CODE_STANDARDS.md](CODE_STANDARDS.md)
- [CONTRIBUTING.md](CONTRIBUTING.md)
