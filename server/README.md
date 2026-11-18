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
    services/              Session/identity and transactional booking operations;
                           edit-locks.js holds per-record edit locks (respectLock middleware guards writes)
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
facility, court, active staff record (`users.staff`), and future booking. It does not
delete unrelated data. Seed accounts are:

```text
superadmin@shuddle.local
owner@shuddle.local
staff@shuddle.local
player@shuddle.local
```

All seeded accounts use the `SEED_PASSWORD` value. Do not commit that value.

### Normalizing an existing database

`db:normalize` applies `context/DB_NORMALIZATION_PLAN.md` to a database created
before staff moved onto `users.staff`. It cleans user emails and profiles, folds
`facility_staff` and `staff_invitations` into `users.staff`, points staff audit rows
at user ids, moves `integration_audit` into `admin_audit`, applies the validators,
and drops `facility_staff`, `staff_invitations`, `integration_audit` and
`player_rankings`. It never grants access: an account keeps exactly the staff
role it had.

```powershell
npm.cmd run db:normalize            # dry run: prints the scan and planned changes
mongodump --uri "$env:MONGODB_URI" --out backup-2026-11-18
npm.cmd run db:normalize -- --apply
```

It stops without writing if two emails differ only by case or spaces, and it
reports staff invited by email with no account (not migrated: re-invite them
after they sign up). Running it again changes nothing. It refuses
`NODE_ENV=production`, and a non-localhost URI also needs `--i-have-a-backup`.
To roll back, restore the backup with
`mongorestore --drop --uri "$env:MONGODB_URI" backup-2026-11-18` and deploy the
previous app version; the code and data change together.
The local MongoDB process must run as a replica set because the API uses
transactions.

Tests: `npm.cmd test`. Lint: `npm.cmd run lint`.
