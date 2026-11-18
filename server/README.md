# Backend

Express/MongoDB API for Shuddle Arena. See [api.md](../api.md) for setup,
environment variables, all implemented endpoints, payloads, and current limits.

```text
server/
  src/
    app.js                 Express composition; no listener or database side effects
    index.js               Startup, HTTP listener, graceful shutdown
    config/
      env.js               Validated environment configuration
      db.js                MongoDB connection and replica-set requirement
      session.js           Cookie and Mongo session-store configuration
    controllers/           Request handlers grouped by domain
    routes/                URLs, HTTP methods, guards, and validation wiring
    middleware/            Authentication, authorization, validation, security, errors
    models/                Mongoose models derived from the root db/schema.js
    services/              Session/identity and transactional booking operations
    validators/            Zod schemas and shared domain validation rules
    utils/                 HTTP errors, identifiers, pagination, database lookups
  scripts/
    setup-db.js            Non-destructive validator/index installation
    create-admin.js        Explicit first-administrator provisioning
  tests/
    api.test.js            HTTP integration tests on an isolated replica set
```

Request flow: **route → middleware/validation → controller → service/model → response**.
Routes do not query MongoDB. Controllers translate HTTP requests and responses;
services own reusable or transactional operations. Models derive from the
authoritative `db/schema.js`, preserving its collection names, enums, and indexes.
Factories receive their dependencies explicitly so tests can inject an isolated
database without changing application code.

To add an endpoint, define its input validation, add its controller and any
business service, register the route with the appropriate guards, then document
and test it. Change persistent fields in `db/schema.js`, not a second model copy.

```powershell
npm.cmd ci
Copy-Item .env.example .env
# Set MONGODB_URI to the local replica-set URI and add a random SESSION_SECRET.
npm.cmd run db:setup

# Set SEED_PASSWORD temporarily in .env or the shell. This is local-only data.
$env:SEED_PASSWORD = 'change-this-local-password'
npm.cmd run db:seed

npm.cmd run dev
```

`db:seed` only accepts a localhost MongoDB URI and refuses to run in
production. It upserts one superadmin, court owner, staff member, player,
facility, court, facility-staff assignment, and future booking. It does not
delete unrelated data. Seed accounts are:

```text
superadmin@shuddle.local
owner@shuddle.local
staff@shuddle.local
player@shuddle.local
```

All seeded accounts use the `SEED_PASSWORD` value. Do not commit that value.
The local MongoDB process must run as a replica set because the API uses
transactions.

Tests: `npm.cmd test`. Lint: `npm.cmd run lint`.

## Isolated tournament test app

For clicking through the tournament flow without touching your local
database, run these in two terminals from the repo root:

```powershell
npm.cmd --prefix server run test:tournament-app   # in-memory API on :4010
npm.cmd --prefix app run dev:test-tournament      # frontend on http://localhost:5174
```

The API seeds one open tournament with 24 Under Review entries. Sign in as
`organizer@shuddle.local`, `player@shuddle.local` or `player2@shuddle.local`
with the test-only password printed at startup. All data disappears on Ctrl+C.
