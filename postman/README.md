# Postman collection

Postman files for testing the Shuddle Arena API by hand. The collection has every route in `server/src/routes`, in one folder per feature. Roles, payloads and error codes for each route are in [api.md](../api.md).

| File | What it is |
| --- | --- |
| `shuddle-arena.postman_collection.json` | All requests. Write requests come with an example JSON body, or `{}` when you need to fill one in |
| `render.postman_environment.json` | `baseUrl` = `https://shuddle-arena.onrender.com/api` (direct to Render) |
| `vercel.postman_environment.json` | `baseUrl` = `https://shuddle-arena.vercel.app/api`. `app/vercel.json` forwards `/api/*` to Render, so this also tests the proxy |
| `local.postman_environment.json` | `baseUrl` = `http://localhost:4000/api` |

## Setup

1. In Postman, go to **Import** and drop in all four JSON files.
2. Pick an environment from the top-right menu. Set `email` and `password` to a **test account**. `password` is a secret variable, so keep the real value in Postman and never commit it.
3. Run **Health > GET /health** and wait for `{"data":{"status":"ok"}}`. On the free Render plan, the first request can take 30–60 seconds while the server wakes up.
4. Run **Auth > POST /auth/login**. Postman stores the session cookie (`__Host-sid` on Render/Vercel, `sid` locally) and sends it with every later request to the same domain. You don't need a token header.
5. Fill in path variables such as `:id` in each request's **Params** tab. Use the ids returned by list requests like `GET /courts` or `GET /tournaments/mine`.

## Things that block Postman requests

These rules come from `server/src/middleware/security.js`:

- Every POST/PATCH/PUT/DELETE must send `Content-Type: application/json` with a JSON body. Without it you get `415 UNSUPPORTED_MEDIA_TYPE`. The requests here already send `{}` as the body, including DELETE. The only exceptions are the file uploads, which use form-data, and `POST /drive/reports`, which sends a PDF.
- Don't add an `Origin` header unless it matches `CORS_ORIGIN` exactly, and don't send `Sec-Fetch-Site: cross-site`. Either one returns `403 FORBIDDEN`. Postman sends neither by default.
- Rate limits apply: login, signup and recovery share 5 attempts per 15 minutes per IP. If you get `429 RATE_LIMITED`, wait for the window to reset.
- Each domain keeps its own cookies. Logging in on Render does not log you in on Vercel, so log in once per environment.

## Tests

The collection runs one check after every request: the response must not be a 5xx error. `GET /health` and `POST /auth/login` have their own checks too. Add more in a request's **Scripts > Post-response** tab, for example:

```javascript
pm.test("200", () => pm.response.to.have.status(200));
```

**Run collection** runs requests in folder order, so Health and Auth run first.

> **Warning:** Render and Vercel are connected to the production database. Every write you send changes real data, so use test accounts only.
