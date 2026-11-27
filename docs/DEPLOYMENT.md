# Deployment guide

Vercel hosts `app/`, Render hosts `server/`, and MongoDB Atlas stays as it is. All use free plans.
Status as of 2026-11-25: checks done, **nothing deployed yet**.

## Continue here

- [x] Branch: deploy `deploy/test-qa` as is, without merging `main`. It is QA only and lacks PRs #122 and #123.
- [x] Database: the existing `shuddle_arena`. QA actions change real data (see Warnings).
- [x] Push: `git push -u origin deploy/test-qa`.
- [ ] Allow Render's outbound IPs in Atlas and deploy the API on Render.
- [ ] Open `https://YOUR-API.onrender.com/api/health` and expect `ok`.
- [ ] Add `app/vercel.json` with the Render URL, then push.
- [ ] Deploy the frontend on Vercel.
- [ ] Replace the placeholder URLs in Render with the Vercel URL and redeploy.
- [ ] Update Google Cloud, reCAPTCHA and Brevo.
- [ ] Run the final checks.

Both hosts use the branch `deploy/test-qa`. A local, unpushed `deploy` branch also exists and is not used.

## Why this setup

- The API is a long-running Express process with in-memory rate limits and native modules (`bcrypt`, `sharp`), so it does not fit Cloudflare Workers.
- The session cookie is `SameSite=Lax` and `requestSecurity` rejects cross-site writes. Vercel must proxy `/api`; calling `onrender.com` directly from the browser breaks login.
- Vercel Hobby is for non-commercial use. If that becomes a problem, use Cloudflare Pages with a Pages Function that proxies `/api`.
- Render Free sleeps after 15 minutes idle, and waking takes up to a minute. It includes 750 hours per month.

## 1. Render (API)

| Setting | Value |
|---|---|
| Branch | `deploy/test-qa` |
| Root directory | blank (`server/` imports `../shared` and `../db`) |
| Region | nearest to the Atlas cluster |
| Build command | `npm ci --prefix server --omit=dev` |
| Start command | `npm start --prefix server` |
| Health check | `/api/health` |

Quick path: in Render's Environment page choose **Add variable > Import from .env** and paste the local, gitignored `server/.env.render` if you have it. It holds everything below, for the `shuddle_arena` database.

Set these. Until the Vercel URL is known, use `https://example.com` as its placeholder:

```
NODE_VERSION=22.13.0
NODE_ENV=production
COOKIE_SECURE=true
TRUST_PROXY=1
TZ=Asia/Manila
CORS_ORIGIN=https://YOUR-APP.vercel.app
GOOGLE_REDIRECT_URI=https://YOUR-APP.vercel.app/api/auth/google/callback
GOOGLE_DRIVE_REDIRECT_URI=https://YOUR-APP.vercel.app/api/drive/callback
```

`CORS_ORIGIN` must be the exact Vercel origin. A trailing slash is ignored. Leave optional variables out rather than setting them blank. `TZ` keeps Drive's daily folder names on Manila dates.

Copy from `server/.env`, without quotes: `MONGODB_URI`, `CONFIG_ENCRYPTION_KEY_HEX`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `RECAPTCHA_SITE_KEY`, `RECAPTCHA_SECRET_KEY`. Each superadmin creates their own admin PIN on first sign-in; there is no shared `SU_PIN` anymore.

Generate a new `SESSION_SECRET`:

```
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Do not set `PORT`, `ADMIN_*`, `SEED_PASSWORD`, `TEST_ACCOUNT_PASSWORD` or `*_OVERRIDE`.

## 2. Vercel (frontend)

Use the Vite preset, root directory `app`, and production branch `deploy/test-qa`. Keep "Include files outside the root directory" on, because `app` imports `../shared`. Preview URLs cannot make writes, since `CORS_ORIGIN` allows one URL.

`app/.env` is gitignored, so set these before building:

```
VITE_API_URL=/api
VITE_COURT_LAT=8.17019616750881
VITE_COURT_LNG=125.11007919792748
```

Create `app/vercel.json`:

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://YOUR-API.onrender.com/api/:path*" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

## 3. Other dashboards

- **Atlas:** allow Render's outbound IPs in Network Access.
- **Google Cloud:** add both callback URLs and enable the Drive API. If the consent screen is in Testing, add test users; refresh tokens then last about 7 days.
- **reCAPTCHA:** add the Vercel domain. The key must be a v2 checkbox key.
- **Brevo:** check Security > Authorized IPs. Blocking unknown IPs would stop mail from Render.

## 4. Final checks

- [ ] Email/password login, and staying logged in after a refresh
- [ ] Google login
- [ ] Drive connect and report upload
- [ ] Email delivery (password recovery code)
- [ ] reCAPTCHA on sign-up
- [ ] Image upload
- [ ] Refresh on a deep route
- [ ] Client IP (see below)

The right `TRUST_PROXY` depends on how many proxies sit between Vercel and the API. Check it with:

```
curl.exe -sI https://YOUR-APP.vercel.app/api/health
```

The `pk=` value in `RateLimit-Policy` is a hash of the visitor's IP. It should stay the same on repeated calls from one network and differ from another network. If it is shared or keeps changing, raise `TRUST_PROXY` by 1, redeploy and repeat, then stop at the first value that works. Until this passes, visitors may share the login limit of 5 attempts per 15 minutes.

Open `/api/health` a few minutes before a demo to wake Render.

## Warnings

- Keep `CONFIG_ENCRYPTION_KEY_HEX` identical to the local value, or saved Drive connections become unreadable.
- `NODE_ENV=production` sends real tournament emails. With the existing database, test actions change real data.
- The final database is `shuddle_arena`. Back it up before running `db:setup` on it, because that also updates existing tournaments and users.
- Never run `db:seed` against Atlas. Never commit `.env`.
- A wrong `TRUST_PROXY` makes visitors share rate limits or lets clients spoof their IP.

## Scheduled jobs

Payment expiry, reminders, recovery holds and umpire code expiry do not run on Render by themselves. With a local `.env` pointing at the right database, run `npm.cmd --prefix server run jobs:run`, or schedule it with Windows Task Scheduler.

The local `.env` lacks `NODE_ENV=production` and has localhost URLs, so emails from a local run are only printed. For real delivery, run jobs with the production values. GitHub Actions is possible, but GitHub runners would practically require opening Atlas to `0.0.0.0/0`.

## Check results (2026-11-25, `deploy/test-qa` at `024ae96`)

| Item | Result |
|---|---|
| Production config | Passes validation with sample production URLs |
| Atlas | Connects to `shuddle_arena`; 5 active superadmins |
| Google | Client ID and secret accepted as a pair |
| Drive | Configured; all 3 saved tokens decrypt |
| Brevo | Key works and the sender is active (free plan) |
| reCAPTCHA | Secret accepted; site key not browser-tested |
| Integration overrides | None in the database, so environment values apply |
| Frontend | Build and lint pass; tests 166/168 |
| Backend | Lint passes; tests 348/349 |

Failing tests, causes not confirmed:

- `app/src/pages/staff/Verifications.test.jsx`: timed out at 5 seconds.
- `app/src/pages/tournament-organizer/Dashboard.test.jsx`: failed in both runs, with different assertions shown.
- `server/tests/umpire-flow.test.js`: `MATCH_START_TOO_EARLY`; looks clock-dependent.

Known bug: `BREVO_FROM_EMAIL` uses the `Name<email>` form. Sending supports it, but the Settings credential check rejects it. A plain address avoids that but drops the display name.

Not tested: email delivery, browser OAuth, Drive upload, e2e, hosted cookies, client IP, and Vercel's proxy timeout during a Render cold start.

## Troubleshooting

| Symptom | Check |
|---|---|
| Login returns 403 | `CORS_ORIGIN` matches the Vercel URL exactly |
| Login does not stick | `COOKIE_SECURE=true`, `TRUST_PROXY`, and the `/api` proxy |
| Google says redirect mismatch | Callback URLs match in Render and Google Cloud |
| Render crashes on start | Logs name the invalid variable or Atlas error |
| First request fails | Render is waking; retry after a minute |
| Emails missing | Brevo Authorized IPs, sender and daily credits |
