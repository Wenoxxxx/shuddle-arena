# Local Setup for Collaborators

This guide runs Shuddle Arena with Windows PowerShell. First-time setup installs
dependencies and initializes MongoDB once. For each later run, start MongoDB,
start the backend and wait for its health check, then start the frontend.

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

## 1. Clone and install dependencies

From the repository root, install both dependency sets:

```powershell
npm.cmd --prefix server ci
npm.cmd --prefix app ci
```

If `npm ci` reports an `EPERM` error for `bcrypt.node`, stop any running
backend, tests, or Node processes and run the command again. The file is
locked while Node is using it.

## 2. Start MongoDB as a replica set

The API uses MongoDB transactions. MongoDB must therefore run as a
single-node replica set; starting the normal MongoDB Windows service without
`--replSet rs0` will not work.

This project uses `.local/mongo`, port `27018`, and replica set `rs0`. Open
**Terminal 1** at the repository root:

```powershell
$dbPath = Join-Path (Get-Location) '.local/mongo'
New-Item -ItemType Directory -Force $dbPath | Out-Null
mongod --dbpath $dbPath --port 27018 --replSet rs0 --bind_ip 127.0.0.1
```

Keep Terminal 1 open. Open **Terminal 2** and initialize the replica set:

```powershell
mongosh "mongodb://127.0.0.1:27018/?directConnection=true" --eval "try { rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27018'}]}) } catch (e) { print(e.codeName || e.message) }"
```

`already initialized` is expected when reusing this database directory. Verify
the replica set:

```powershell
mongosh "mongodb://127.0.0.1:27018/?replicaSet=rs0" --quiet --eval "rs.status().ok"
```

Expected output:

```text
1
```

If verification times out or shows the member as `127.0.0.1:27017`, repair the
old local member address once:

```powershell
mongosh "mongodb://127.0.0.1:27018/?directConnection=true" --eval "cfg=rs.conf(); cfg.members[0].host='127.0.0.1:27018'; rs.reconfig(cfg,{force:true})"
```

If port `27018` is already in use, choose another local port and use that
same port in the `mongod` command, every MongoDB URI below, and `server/.env`.

Do not use `mongodb://localhost:27017` for this setup unless you have
configured that MongoDB instance as a replica set.

## 3. Configure and seed the backend

From the repository root, create the backend environment file (optional for
local dev — without it the server defaults to the local replica-set URI and an
ephemeral session secret; sessions reset on restart):

```powershell
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
```

Set these values for persistent sessions and non-default ports. Google sign-in
is optional; email/password login and seeded accounts work without it:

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

To enable Google sign-in, create a Google Cloud OAuth **Web application**
client and authorize `http://localhost:4000/api/auth/google/callback` as a
redirect URI. Add these values to `server/.env` (not `app/.env`):

```env
GOOGLE_CLIENT_ID=your-web-client-id
GOOGLE_CLIENT_SECRET=your-web-client-secret
GOOGLE_REDIRECT_URI=http://localhost:4000/api/auth/google/callback
```

Keep client secret out of version control. If backend port changes, update
redirect URI in both Google Cloud and `server/.env`.

New Google users choose a role and create a **Shuddle Arena password** after
Google verifies their identity. They can then sign in using either method.
Accounts created before this flow may still lack a usable password. To let
those accounts set one, configure password recovery using a Resend API key and
a verified sender/domain in `server/.env`:

```env
RESEND_API_KEY=your-resend-api-key
RESEND_FROM_EMAIL=Shuddle Arena <noreply@your-verified-domain.example>
```

Replace example domain with your verified Resend sender. Never commit real
keys. Use **Forgot password?** to email a single-use 15-minute link; Google
accounts must set an application password before Google sign-in is disabled.
Superadmins manage Google sign-in in **Settings → Integrations**. Disabling is
blocked while active Google-only users remain. Current sessions remain active.
After pulling this feature into an existing local database, rerun
`npm.cmd --prefix server run db:setup` to add integration settings and indexes.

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

## 4. Start the backend

Open **Terminal 3** at the repository root after MongoDB verification succeeds:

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

## 5. Start the frontend

After the backend starts, verify it before opening the frontend:

```powershell
Invoke-RestMethod http://localhost:4000/api/health
```

Continue only when the response reports `ok`. The frontend proxies `/api` to
port `4000`. Open **Terminal 4** at the repository root:

```powershell
if (!(Test-Path app/.env)) { Copy-Item app/.env.example app/.env }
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
# Terminal 1: keep this running
$dbPath = Join-Path (Get-Location) '.local/mongo'
mongod --dbpath $dbPath --port 27018 --replSet rs0 --bind_ip 127.0.0.1

# Terminal 2: verify MongoDB, then start the backend
mongosh "mongodb://127.0.0.1:27018/?replicaSet=rs0" --quiet --eval "rs.status().ok"
npm.cmd --prefix server run dev

# Terminal 3: start after the API health check succeeds
Invoke-RestMethod http://localhost:4000/api/health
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

From repository root, run backend checks:

```powershell
npm.cmd --prefix server test
npm.cmd --prefix server run lint
```

Then frontend checks:

```powershell
npm.cmd --prefix app test
npm.cmd --prefix app run lint
npm.cmd --prefix app run build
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
npm.cmd --prefix server run db:seed
```

Each collaborator should use a separate local MongoDB data directory. Do not
share `.env` files, session secrets, or production database credentials.
