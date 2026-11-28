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
    models/                Mongoose models of the API document shapes, stored through src/data
    data/                  Normalized storage: shapes.js (API document shapes), satellites.js (1-to-1 splits), specs/ (how each shape is
                           rebuilt from and written to the db/dbschema.js collections), virtual-collection.js
    services/              Session/identity and transactional booking operations;
                           edit-locks.js holds edit locks in the `locks` collection (respectLock middleware guards writes)
    validators/            Zod schemas and shared domain validation rules
    utils/                 HTTP errors, identifiers, pagination, database lookups
  scripts/
    setup-db.js            Non-destructive validator/index installation
    create-admin.js        Explicit first-administrator provisioning
    migrate-normalize.js   Copy a pre-normalization database into the normalized schema
    seed-places.js         PSGC regions, provinces, cities and barangays
  tests/
    api.test.js            HTTP integration tests on an isolated replica set
```

Request flow: **route → middleware/validation → controller → service/model → response**.
Routes do not query MongoDB. Controllers translate HTTP requests and responses;
services own reusable or transactional operations. The database is normalized
(`db/dbschema.js`, 97 collections). Long tables keep a short core and 1-to-1 collections
(`src/data/satellites.js` lists them; reads merge them back onto the core). Services still work with the earlier document
shapes (`src/data/shapes.js`): each model reads through one aggregation that rebuilds
its shape and writes through a transaction that splits it across the normalized
collections (`src/data/specs`). Derived values (payment status, durations, labels of
known entries, tournament ids reached through a category) are computed on read.
Factories receive their dependencies explicitly so tests can inject an isolated
database without changing application code.

To add an endpoint, define its input validation, add its controller and any
business service, register the route with the appropriate guards, then document
and test it. Change stored columns in `db/dbschema.js` and the matching spec in
`src/data/specs`; change `src/data/shapes.js` only when the API shape changes.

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
mongosh "mongodb://127.0.0.1:27018/?replicaSet=rs0" --eval "var SEED_PASSWORD_HASH='$hash'" ../db/seed.js
```

It writes the normalized collections of `shuddle_arena_normalized` (set `DB_NAME` with
`--eval` for another database). `npm.cmd run db:places` seeds every PSGC place; the API
also adds the places a profile or guest uses when it saves them.

### Migrating pickleball live-scoring data

Pickleball is no longer scored live: results are entered once after the match.
`db:migrate:pickleball` cleans data written by the old live scoring. It clears the rally
scoring and timeout rules in `tournament_scoring_settings`, removes the live score state of
pickleball matches, and
puts matches left `live` without a result back to `scheduled` (clearing their partial
points) so a final result can be entered. Completed results are kept. Badminton data is
not touched. Like `db:normalize`, it refuses production and non-localhost targets.

```powershell
npm.cmd run db:migrate:pickleball            # dry run: counts what would change
npm.cmd run db:migrate:pickleball -- --apply
```

Until it runs, the API reads old live pickleball matches as `scheduled`.

### Moving a database to the normalized schema

`db:migrate:normalize` copies a pre-normalization database (the source, only read) into a
new database with the normalized schema (the target). It follows
`context/NORMALIZATION_IMPLEMENTATION_BRIEF.md` section 4: GridFS buckets and their
`stored_files` rows, PSGC places, every record through the same mapping the API uses,
and the legacy `refund_requests` / `tournament_refunds` merged into `refunds`. A record
marked paid with no payment gets the cash payment `db:normalize` would add; every such
backfill, skipped record and stored-vs-derived difference goes to the mismatch log.

```powershell
mongodump --uri "<source uri>" --out backups/2026-11-27-pre-normalize
npm.cmd run db:migrate:normalize -- --source "<source uri>" --target "<local target uri>" --dry-run
npm.cmd run db:migrate:normalize -- --source "<source uri>" --target "<local target uri>" --apply --report report.json
```

`--dry-run` writes nothing and prints the expected counts and the mismatch totals.
`--apply` is idempotent and prints the verification report: parent and child counts,
orphaned references, rows that fail their validator, and a sample comparison of
rebuilt documents against the source. A person reviews the mismatch log before the
cut-over. The source must already be through `db:normalize`; the script stops if a
retired collection remains. A non-local target needs `--allow-remote-target`: that is
the cut-over (brief section 4, step 11), only with the team's written go-ahead. Against Atlas, pass
`--batch 10`: each record costs several network round trips and a transaction must finish within 60 seconds. Roll back
by pointing `MONGODB_URI` at the source again; the source is never modified.

### Normalizing an existing database (pre-normalization source only)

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

- **Only `src/data` touches the normalized collections.** Services read and write the
  document shapes through `models`; a spec in `src/data/specs` maps each shape onto its
  collections inside a transaction. Raw `connection.db.collection(...)` writes are for
  GridFS, sessions and scripts that say so.
- **Derived values are never stored.** `paymentStatus` (from payments and refunds, the
  rule in `derivePaymentStatus`), `refundStatus` (latest refund), `durationMinutes`,
  match `loserRegistrationId`, `resultStats` and the labels of known entries are computed
  when read. Code may filter on them or `$set` them as a concurrency guard; the write is
  ignored. To make an entry paid, record a payment.
- **Refunds live in `refunds` only.** `type`, `bookingId`, `registrationId` and
  `currency` come from the refund's payment (stored on the refund only while it has none).
- **Users are never hard-deleted.** Set `users.status: 'deleted'`, so bookings,
  payments and audit rows keep a valid reference.
- **When you add, move or drop a stored field or collection**, wire the change through
  before calling it done:
  1. Change `db/dbschema.js` (validator and indexes) and the spec in `src/data/specs`. A column moved
     into a 1-to-1 collection changes both `split()` in `db/dbschema.js` and `src/data/satellites.js`.
     Change `src/data/shapes.js` only if the API shape changes, and then update
     `api.md` and the frontend in the same change.
  2. Grep `server/src`, `server/scripts`, `server/tests`, `app/src` and `db/` for the
     old name and update every reader and writer.
  3. For existing data, extend `scripts/migrate-normalize.js` (dry run, idempotent apply,
     verification) and `tests/migrate-normalize.test.js`.
  4. Mirror the change in `db/seed.js`, then run `npm.cmd run db:sql` to regenerate
     `db/dbschema.sql` from `db/dbschema.js`. Don't hand-edit the SQL file.
  5. Run `npm.cmd run lint` and the **full** `npm.cmd test`.

Tests: `npm.cmd test`. Lint: `npm.cmd run lint`.
