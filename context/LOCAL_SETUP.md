# Local Setup for Collaborators

This guide runs the Shuddle Arena backend, frontend, and local MongoDB database
for development testing. It is written for Windows PowerShell.

## Requirements

Install these tools first:

- Node.js 22.13+ or Node.js 24+
- MongoDB Community Server 7+
- `mongosh`
- MongoDB Compass (optional database browser)
- Git

Verify the command-line tools:

```powershell
node --version
mongod --version
mongosh --version
git --version
```

## Clone and install dependencies

From the repository root:

```powershell
git clone <repository-url>
cd shuddle-arena

cd server
npm.cmd ci

cd ../app
npm.cmd ci

cd ..
```

## Start MongoDB as a replica set

The API uses MongoDB transactions. MongoDB must therefore run as a
single-node replica set; starting the normal MongoDB Windows service without
`--replSet rs0` will not work.

Use a separate local data directory and port so this setup does not interfere
with an existing MongoDB service. Open **Terminal 1** at the repository root:

```powershell
New-Item -ItemType Directory -Force .local/mongo
mongod --dbpath .local/mongo --port 27018 --replSet rs0 --bind_ip 127.0.0.1
```

Keep this terminal open. Open **Terminal 2** and initialize the replica set
the first time only:

```powershell
mongosh "mongodb://127.0.0.1:27018/?directConnection=true" --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})'
```

If you see `already initialized`, that is expected on later setups. Do not run
`rs.initiate` again; continue with the verification command:

```powershell
mongosh "mongodb://127.0.0.1:27018/?replicaSet=rs0" --quiet --eval "rs.status().ok"
```

Expected output:

```text
1
```

If port `27018` is already in use, choose another local port and use that
same port in the `mongod` command, every MongoDB URI below, and `server/.env`.

Do not use `mongodb://localhost:27017` for this setup unless you have
configured that MongoDB instance as a replica set.

## Configure and seed the backend

From the repository root, create the backend environment file:

```powershell
Copy-Item server/.env.example server/.env
notepad server/.env
```

Set these values:

```env
MONGODB_URI=mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0
SESSION_SECRET=generate-a-random-secret-with-at-least-32-characters
PORT=4000
CORS_ORIGIN=http://localhost:5173
COOKIE_SECURE=false
TRUST_PROXY=0
SESSION_MAX_AGE_MS=86400000
BCRYPT_ROUNDS=12
```

Generate a session secret with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Apply the database validators and indexes:

```powershell
npm.cmd --prefix server run db:setup
```

Seed local test accounts and development records:

```powershell
$env:SEED_PASSWORD = 'ShuddleLocalSeed!2026'
npm.cmd --prefix server run db:seed
```

The seed is local-only and idempotent. It creates or updates:

- Superadmin
- Court owner
- Staff member
- Player
- Facility
- Court
- Facility-staff assignment
- Future booking

Do not run `db/seed.js` for normal collaboration testing. That legacy
`mongosh` script is destructive and clears collections.

## Start the backend

Open **Terminal 3** at the repository root. Start the backend only after
MongoDB verification succeeds:

```powershell
npm.cmd --prefix server run dev
```

Wait for:

```text
Shuddle Arena API listening on port 4000
```

Verify the API from another terminal:

```powershell
Invoke-RestMethod http://localhost:4000/api/health
```

Expected response:

```json
{
  "data": {
    "status": "ok"
  }
}
```

If this health check fails, fix the backend/MongoDB connection before
starting the frontend.

## Configure and start the frontend

Open **Terminal 4** at the repository root:

```powershell
Copy-Item app/.env.example app/.env
npm.cmd --prefix app run dev
```

Open:

```text
http://localhost:5173
```

The Vite development server proxies `/api` to:

```text
http://localhost:4000
```

The frontend uses same-origin session cookies through this proxy. Do not add
API tokens or passwords to frontend local storage.

### Subsequent runs

After the one-time replica initialization, database setup, and seed, start
these commands from the repository root in separate terminals:

```powershell
# Terminal 1
mongod --dbpath .local/mongo --port 27018 --replSet rs0 --bind_ip 127.0.0.1

# Terminal 2: wait for "Shuddle Arena API listening on port 4000"
npm.cmd --prefix server run dev

# Terminal 3
npm.cmd --prefix app run dev
```

Do not run `rs.initiate` again during subsequent runs. Do not start the
frontend before the backend health check passes.

Vite must run on port `5173` because it must match `CORS_ORIGIN`. If port
`5173` is occupied, stop the other frontend process before starting this one.

Verify login with a seeded account, reload to confirm the session persists,
then sign out. The dashboard header and sidebar show the authenticated
account's name; the player greeting uses its first name.


## Compass connection

Use this URI in MongoDB Compass:

```text
mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0
```

Browse the `shuddle_arena` database after running
`npm.cmd --prefix server run db:setup`.

## Test accounts

All seeded accounts use:

```text
ShuddleLocalSeed!2026
```

| Role | Email |
|---|---|
| Superadmin | `superadmin@shuddle.local` |
| Court owner | `owner@shuddle.local` |
| Staff | `staff@shuddle.local` |
| Player | `player@shuddle.local` |

See [TEST_ACCOUNTS.md](./TEST_ACCOUNTS.md) for the role relationships and
reseeding instructions.

## Run checks before sharing changes

Backend:

```powershell
cd server
npm.cmd test
npm.cmd run lint
```

Frontend:

```powershell
cd app
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

## Common problems

### `MongoDB must be a replica set`

MongoDB was started without `--replSet rs0`, or the backend URI is missing
`?replicaSet=rs0`. Restart MongoDB with the replica-set command and update
`.env`.

### `ECONNREFUSED`

The MongoDB terminal is not running, or the port in `MONGODB_URI` does not
match the port used by `mongod`.

If the browser reports “The API is unavailable”, check
`http://localhost:4000/api/health` and the backend terminal first. A running
frontend does not mean the API or MongoDB is ready. Empty proxy errors are
reported as backend availability failures rather than JSON-parsing errors.

### `SESSION_SECRET` validation fails

Replace the placeholder with a random value of at least 32 characters.

### `db:setup` fails while creating an index

A duplicate record may already exist. Inspect the collection in Compass before
removing anything. Do not delete the whole database unless the team agrees.

### Seed login fails

Set `SEED_PASSWORD` to the password documented above before running the seed:

```powershell
$env:SEED_PASSWORD = 'ShuddleLocalSeed!2026'
npm.cmd run db:seed
```

Each collaborator should use a separate local MongoDB data directory. Do not
share `.env` files, session secrets, or production database credentials.
