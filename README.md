# Shuddle Arena

Shuddle Arena is a badminton court booking and tournament management platform. It gives platform administrators, court owners, arena staff, tournament organizers and players their own role-based dashboards.

## Features

| Role | What they can do |
|---|---|
| Superadmin | Manage users, staff, courts, tournaments, Tournament Player verification, account recovery, reports, audit and platform settings |
| Court Owner | Manage courts, bookings, schedule, earnings and staff |
| Staff | Run daily check-ins and check-outs, the court schedule, members, payment confirmation, issue reports and operational reports |
| Tournament Organizer | Run a tournament end to end: registrations, payments and refunds, draws, scheduling, umpire assignment, live monitoring, standings, reports and CSV exports |
| Player | Book courts, enter tournaments (singles, doubles, guests), pay, follow matches and live scores, umpire assigned matches, and keep a match history |

All accounts share sign-in (email or Google), notifications, and a profile. Only verified Tournament Players can enter tournaments. Payments are recorded manually (proof upload or cash); there is no payment gateway.

## Tech stack

- **Frontend (`app/`):** React 19, Vite, React Router, Tailwind CSS, shadcn/ui, Leaflet, Recharts
- **Backend (`server/`):** Node.js 22.13+, Express 5, Mongoose 8, MongoDB replica set, Zod, bcrypt, Helmet
- **Testing:** Vitest and Playwright (frontend), Node.js test runner with Supertest and mongodb-memory-server (backend)

## Getting started

Requirements: Node.js 22.13+ or 24+, npm, and a MongoDB replica set (transactions need one).

```bash
# Backend
cd server
npm ci
cp .env.example .env    # set MONGODB_URI and SESSION_SECRET
npm run db:setup        # apply the schema, validators and indexes
npm run db:admin        # create the first superadmin
npm run dev             # API on http://localhost:4000

# Frontend (second terminal)
cd app
npm ci
npm run dev             # proxies /api to the backend
```

For the full setup (local replica set, environment variables, demo seed data), see [api.md](api.md#setup).

## Scripts

| Where | Command | Purpose |
|---|---|---|
| `app/` | `npm run dev` / `npm run build` | Dev server / production build |
| `app/` | `npm test` / `npm run test:e2e` / `npm run lint` | Vitest / Playwright / ESLint |
| `server/` | `npm run dev` / `npm start` | API with / without file watching |
| `server/` | `npm test` / `npm run lint` | API tests / ESLint |
| `server/` | `npm run db:setup` / `npm run db:seed` | Apply schema / seed local demo data (localhost only) |

The full list of database and maintenance scripts is in [server/README.md](server/README.md).

## Project structure

```text
app/      React frontend
server/   Express API (routes, middleware, controllers, services, tests)
db/       MongoDB schema (dbschema.js, source of truth), MySQL mirror, local seed
shared/   Helpers used by both the frontend and the backend
docs/     System documentation, frontend routes, security
```

## Documentation

- [docs/](docs/README.md): system documentation, frontend routes, security measures and tests
- [api.md](api.md): API reference, setup, implementation boundaries and open product decisions
- [server/README.md](server/README.md): backend structure and database scripts
- [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_STANDARDS.md](CODE_STANDARDS.md): PR conventions and code rules

## License

[MIT](LICENSE)
