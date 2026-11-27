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
    models/                Mongoose models derived from the root db/dbschema.js
    services/              Session/identity and transactional booking operations;
                           edit-locks.js holds edit locks in the `locks` collection (respectLock middleware guards writes)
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
authoritative `db/dbschema.js`, preserving its collection names, enums, and indexes.
Factories receive their dependencies explicitly so tests can inject an isolated
database without changing application code.

To add an endpoint, define its input validation, add its controller and any
business service, register the route with the appropriate guards, then document
and test it. Change persistent fields in `db/dbschema.js`, not a second model copy.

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

For a full demo dataset (every collection, consistent payments and refunds), use the
destructive mongosh seed `db/seed.js` on a **local** database only. It deletes the
demo collections first and refuses non-localhost URIs:

```powershell
$hash = node -e "require('bcrypt').hash(process.argv[1], 12).then(console.log)" "<local demo password>"
mongosh "mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0" --eval "var SEED_PASSWORD_HASH='$hash'" ../db/seed.js
```

### Migrating pickleball live-scoring data

Pickleball is no longer scored live: results are entered once after the match.
`db:migrate:pickleball` cleans data written by the old live scoring. It drops
`tournaments.pickleballRules`, removes `matches.scoreState` from pickleball matches, and
puts matches left `live` without a result back to `scheduled` (clearing their partial
points) so a final result can be entered. Completed results are kept. Badminton data is
not touched. Like `db:normalize`, it refuses production and non-localhost targets.

```powershell
npm.cmd run db:migrate:pickleball            # dry run: counts what would change
npm.cmd run db:migrate:pickleball -- --apply
```

Until it runs, the API reads old live pickleball matches as `scheduled`.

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

It also applies phase 2 (`context/DB_NORMALIZATION_PHASE2_PLAN.md`, items 1 to 3):

1. **Orphans.** Deletes `notifications` and `tournament_organizers` rows whose user
   no longer exists. Orphaned `bookings` and `payments` are money history: they stay
   and are only counted under `orphans`.
2. **Cash ledger backfill.** A booking or entry marked `paid` with no `payments` row
   (counter and walk-in cash from before every payment had a row) gets a `cash`
   payment row. Walk-ins have no account, so that row's `userId` is `null`. Targets
   with no `amount` are listed under `paymentAmountMissing` and left alone.
3. **Refunds merge.** `refund_requests` and `tournament_refunds` are copied into
   `refunds` with their original `_id`s, so `admin_audit` rows still resolve. Each
   old collection is dropped only after all of its ids are present in `refunds`.
4. **paymentStatus recompute.** `bookings.paymentStatus` and
   `tournament_registrations.paymentStatus` are rebuilt from payments and refunds.
   The dry run lists every change under `paymentStatusChanges`, because each one
   moves revenue numbers. Review that list before `--apply`. A `refunded` record
   that the ledger cannot explain is never downgraded. It is listed under
   `paymentStatusUnresolved` for a person to fix.

It stops without writing if two emails differ only by case or spaces, and it
reports staff invited by email with no account (not migrated: re-invite them
after they sign up). Running it again changes nothing. It refuses
`NODE_ENV=production`, and a non-localhost URI also needs `--i-have-a-backup`.
To roll back, restore the backup with
`mongorestore --drop --uri "$env:MONGODB_URI" backup-2026-11-18` and deploy the
previous app version; the code and data change together.
The local MongoDB process must run as a replica set because the API uses
transactions.

### Data rules: wire every reader and writer

These rules keep the normalized schema correct. A change that breaks one is not done.

- **`paymentStatus` has one writer.** `syncPaymentStatus(models, { bookingId | registrationId }, session)`
  in `services/payments.js` is the only code that sets it. Any code that creates or
  changes a payment or a refund calls it in the same transaction, after the ledger
  write. Code can still *filter* on `paymentStatus`, for example as a guard that a
  target is unpaid. Never `$set` it directly. The `db:normalize` dry run lists any drift under
  `paymentStatusChanges`.
- **Refunds live in `refunds` only.** Booking refunds have `type: 'booking'` and
  tournament refunds have `type: 'tournament'`. Every query filters on `type`.
  Tournament, category, players and entry code are read through `registrationId`
  with `withEntries` / `tournamentRefundFilter` (`services/refunds.js`), never copied
  onto the refund.
- **Users are never hard-deleted.** Set `users.status: 'deleted'`, so bookings,
  payments and audit rows keep a valid reference.
- **When you move, merge, rename or drop a stored field or collection**, wire the
  change through before calling it done:
  1. Grep `server/src`, `server/scripts`, `server/tests`, `app/src` and `db/` for
     the old name, and update every reader and writer: services, controllers,
     routes, edit locks (`services/edit-locks.js`), reports and exports.
  2. Keep API response shapes stable, or update `api.md` and the frontend in the
     same change.
  3. Add a `db:normalize` step for existing data, with a dry run, one transaction
     per step, and a second run that changes nothing. Cover it in
     `tests/normalize-db.test.js`.
  4. Mirror the change in `db/seed.js`, then run `npm.cmd run db:sql` to regenerate
     `db/dbschema.sql` from `db/dbschema.js`. Don't hand-edit the SQL file.
  5. Run `npm.cmd run lint` and the **full** `npm.cmd test`. A missed caller shows
     up as a failing test, so leftover old names must grep to zero outside
     `scripts/normalize-db.js` and its test.

Tests: `npm.cmd test`. Lint: `npm.cmd run lint`.
