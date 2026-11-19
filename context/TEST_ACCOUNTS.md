# Local Test Accounts

For complete collaborator setup instructions, see
[LOCAL_SETUP.md](./LOCAL_SETUP.md).

These credentials are for the local seeded database only. Do not use them in
production, demos exposed to the internet, or real user accounts.

## Database

Use the same local replica-set URI as `LOCAL_SETUP.md`:

```text
mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0
```

If you chose another port, update `server/.env` and this URI accordingly.

## Accounts

All accounts use the local seed password:

```text
ShuddleLocalSeed!2026
```

| Role | Email | Seeded data |
|---|---|---|
| Superadmin | `superadmin@shuddle.local` | Platform access |
| Court owner | `owner@shuddle.local` | Owns Local Shuddle Arena |
| Staff | `staff@shuddle.local` | Assigned to Local Shuddle Arena with all staff permissions |
| Player | `player@shuddle.local` | Owns the seeded future booking |

The application role value for **Superadmin** is `superadmin`.

## Reseed locally

From repository root:

```powershell
$env:SEED_PASSWORD = 'ShuddleLocalSeed!2026'
npm.cmd --prefix server run db:seed
```

The local seed upserts these records and does not delete unrelated data. Seeded
booking is moved to tomorrow on each run. The
seed script refuses to run when `NODE_ENV=production` or when the MongoDB URI
is not localhost.

If the password changes, update `SEED_PASSWORD` before running the seed again
and update this document only for local development use. Never commit a real
production password here.
