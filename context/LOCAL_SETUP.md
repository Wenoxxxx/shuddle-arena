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

The API requires transactions, so MongoDB must run as a replica set. Use a
separate local data directory and port to avoid interfering with an existing
MongoDB service:

```powershell
New-Item -ItemType Directory -Force .local/mongo
mongod --dbpath .local/mongo --port 27018 --replSet rs0 --bind_ip 127.0.0.1
```

Keep this terminal open. In a second terminal, initialize the replica set once:

```powershell
mongosh "mongodb://127.0.0.1:27018/?directConnection=true" --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27018"}]})'
```

Verify it:

```powershell
mongosh "mongodb://127.0.0.1:27018/?replicaSet=rs0" --quiet --eval "rs.status().ok"
```

Expected output:

```text
1
```

If port `27018` is already in use, choose another local port and use that
same port in every MongoDB command and in `server/.env`.

## Configure and seed the backend

Create the backend environment file:

```powershell
cd server
Copy-Item .env.example .env
notepad .env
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
npm.cmd run db:setup
```

Seed local test accounts and development records:

```powershell
$env:SEED_PASSWORD = 'ShuddleLocalSeed!2026'
npm.cmd run db:seed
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

In the `server/` directory:

```powershell
npm.cmd run dev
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

## Configure and start the frontend

In another terminal:

```powershell
cd app
Copy-Item .env.example .env
npm.cmd run dev
```

Open the URL printed by Vite, normally:

```text
http://localhost:5173
```

The Vite development server proxies `/api` to:

```text
http://localhost:4000
```

The frontend uses same-origin session cookies through this proxy. Do not add
API tokens or passwords to frontend local storage.

## Compass connection

Use this URI in MongoDB Compass:

```text
mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0
```

Browse the `shuddle_arena` database after running `npm.cmd run db:setup`.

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
