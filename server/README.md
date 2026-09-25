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
# Configure the database URI and a random session secret first.
npm.cmd run db:setup
npm.cmd run dev
```

Tests: `npm.cmd test`. Lint: `npm.cmd run lint`.
