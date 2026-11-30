# CLAUDE.md

Shuddle Arena: a badminton court booking and tournament platform. React 19 + Vite frontend (`app/`), Express 5 + Mongoose backend (`server/`), with the normalized MongoDB schema in `db/dbschema.js`.

The full rules are in [CODE_STANDARDS.md](CODE_STANDARDS.md) and they apply here. This file adds the project-specific parts. Backend layout: [server/README.md](server/README.md). API reference: [api.md](api.md). System documentation: [docs/](docs/README.md).

## Commands

On Windows PowerShell, use `npm.cmd`.

| Where | Command |
|-------|---------|
| `server/` | `npm run dev`, `npm test` (node:test, needs a local replica set), `npm run lint`, `npm run db:setup`, `npm run db:seed` |
| `app/` | `npm run dev`, `npm test` (vitest), `npm run test:e2e` (Playwright), `npm run lint`, `npm run build` |

Before calling work done, run lint and tests in every package you touched.

## Code principles

- Make the smallest change that fully solves the task. Reuse before writing:
  - Frontend: components in `app/src/components/{ui,shared}`, helpers in `app/src/lib`, hooks in `app/src/hooks`.
  - Backend: `server/src/services`, `server/src/validators`, `server/src/utils/http.js`.
- Backend request flow is **route → middleware/validation → controller → service/model**:
  - Routes never query MongoDB.
  - Controllers only translate between HTTP and the rest of the code.
  - Services own business logic and transactions.
- The database is normalized (`db/dbschema.js`). Stored columns change there and in the matching spec in `server/src/data/specs`; models expose the API document shapes in `server/src/data/shapes.js`. Never add a second model copy or write the normalized collections outside `server/src/data`.
- Factories take their dependencies as arguments (`createModels`, `createDrawsService`, ...) so tests can inject an isolated database. Keep that pattern.
- Throw HTTP errors with `fail(status, CODE, message)` or `ApiError` from `server/src/utils/http.js`. The central error handler formats them, so don't hand-build error responses.
- The frontend calls the API only through `apiRequest` / `useApiQuery`. Never use raw `fetch`, because `apiRequest` handles credentials, timeouts and the error shape.
- Match the style around your change. Don't add new dependencies when an installed one or a few lines will do. Pin backend versions exactly, as `server/package.json` already does.
- Non-trivial logic (branches, money, dates, draws, permissions) ships with a test:
  - `server/tests/*.test.js` for the API.
  - Vitest or `app/e2e` for the UI.

## Security

These rules are not optional. Never trade them for speed.

- **Validate at the boundary.** Every route that takes a body runs a Zod schema from `server/src/validators` through the `validate` middleware, and controllers read `req.input`, not `req.body`. Params and query values go through the shared validators (such as `id`) before use.
- **Authorize on the server.** Gate routes with the auth middleware and `roles(...)` from `middleware/require-role.js`, and check resource scope with `tournamentAccess` / `facilityAccess` in `middleware/authorization.js`. Hiding UI by role is not access control.
- **No NoSQL injection.** Never pass raw request objects into Mongo filters. Cast ids with the shared `id` validator and build filters from validated fields only.
- **Keep the existing defenses.** Don't weaken or bypass `requestSecurity` (origin, `sec-fetch-site`, Content-Type checks), rate limits (`limit`), `helmet`, or the session cookie settings in `config/session.js`. A new upload path must be added to the explicit allowlist in `middleware/security.js` and use the existing MIME and size limits (`ALLOWED_DOCUMENT_MIMES`, `MAX_PROOF_BYTES`).
- **Secrets:**
  - Never commit `.env`, keys, or real passwords. `SEED_PASSWORD` stays local.
  - New config goes through `config/env.js` validation and `.env.example`.
  - Integration secrets are stored encrypted (`security/integration-secrets.js`) and shown masked (`maskSecret`). Never return a raw secret to the client.
- **Never log or return sensitive data:** passwords, hashes, session ids, tokens, or payment proofs. Strip them with the profile normalizers before sending a user object.
- **Passwords** use bcrypt only. Auth and recovery flows keep their rate limits and reCAPTCHA.
- **Destructive scripts** (seed, setup, migrations) must refuse non-localhost or production targets, as `db:seed` does.

## Documentation

- When an endpoint is added or changed, update `api.md` in the same change: method, path, roles, payload, errors.
- If you change the backend structure or setup steps, update `server/README.md` or the root `README.md`.
- Comments explain *why*, not *what*. Public helpers get a one-line JSDoc (see `apiRequest`, `requestSecurity`).
- A known shortcut gets a comment: `shortcut: <limit>, <when to upgrade>`.
- Keep `docs/` in step with the code: update `docs/system/FRONTEND_ROUTES.md` when a route changes.
- Commits and PR titles follow Conventional Commits ([CONTRIBUTING.md](CONTRIBUTING.md)). The PR description is one sentence on what changed and why.
