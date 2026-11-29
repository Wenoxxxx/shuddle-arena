# Shuddle Arena API: Real Status Codes and Response Shapes

Built by reading the server code (`server/src`) as of commit `525f14a`, 2026-11-28. Every code, message and JSON shape below comes from the source, not from the planned spec. Use it as the reference when you write Postman tests.

- Base URL: `{{baseUrl}}` = `http://localhost:<PORT>/api`
- Sources: `app.js`, `middleware/*`, `utils/http.js`, `routes/*`, `controllers/*`, `services/*`
- Section 3 lists where the code differs from the planned status tables.
- Each module ends with **Responses by status code**, which gives a real JSON body for each status:
  - **Error bodies:** codes and messages are copied exactly from the source.
  - **Success bodies:** built from the response code (the serializer or the field list in `server/src/data/shapes.js`). The values are made-up samples.
  - `"665f..."` stands for a 24-character hex ObjectId, `"..."` marks fields left out, and every date is an ISO 8601 string.
  - Postman tests should check keys and types, not exact sample values.

---

## 1. Global contract (applies to every module)

### 1.1 Response envelopes

| Case | Status | Body |
|---|---|---|
| Single object | 200 / 201 | `{ "data": { ... } }` |
| Paginated list (`list()` helper) | 200 | `{ "data": [ ... ], "meta": { "page": 1, "limit": 20, "total": 42 } }` |
| No body | 204 | empty |
| Redirect (OAuth) | 302 | `Location` header, no JSON |
| Error | 4xx / 5xx | `{ "error": { "code": "STRING", "message": "Human text", "details": <optional> } }` |

Notes:
- `page` must be from 1 to 100000 and `limit` from 1 to 100 (default 20). A bad value returns a 400 Zod error.
- Some list endpoints return a service object directly, without the `list()` helper. They still use `{ data, meta? }`, but `meta` can carry extra keys. These are umpire players/managers/live matches, withdrawals and refunds lists, the player schedule, `bookings/members` and the history routes.
- Not JSON:
  - `*/content` endpoints stream the file (image or PDF bytes).
  - `GET /tournaments/:id/exports/:kind`, `GET /staff/reports/:type` and `GET /admin/reports` (export) return `text/csv` with `Content-Disposition: attachment`.
  - `GET /live/stream` is Server-Sent Events (`text/event-stream`).
- Every `/api` response has the header `Cache-Control: no-store`.

### 1.2 Error schema (Postman test)

```js
pm.test('error envelope', () => {
  const body = pm.response.json();
  pm.expect(body).to.have.property('error');
  pm.expect(Object.keys(body.error)).to.satisfy(keys => keys.every(k => ['code', 'message', 'details'].includes(k)));
  pm.expect(body.error.code).to.be.a('string');
  pm.expect(body.error.message).to.be.a('string');
});
```

### 1.3 Responses that any endpoint can return

These come from middleware and the central error handler (`middleware/error-handler.js`), so they apply to every module.

| Status | `error.code` | `error.message` (exact) | `details` | Trigger |
|---|---|---|---|---|
| 400 | `VALIDATION_ERROR` | `Invalid request` | `[{ "path": ["field"], "message": "..." }]` | Zod schema fails: body, params, query, or an unknown key in a `.strict()` body |
| 400 | `VALIDATION_ERROR` | `Data does not match the database schema` | none | Mongoose `ValidationError` / `CastError` / `StrictModeError` / Mongo code 121 |
| 400 | `VALIDATION_ERROR` | `Malformed JSON` | none | Body is not valid JSON |
| 400 | `VALIDATION_ERROR` | `Upload one file under the "file" field` | none | Multer: wrong file field name |
| 401 | `UNAUTHENTICATED` | `Sign in to continue` | none | No session, session older than `SESSION_MAX_AGE_MS`, or the user is not `active` |
| 403 | `FORBIDDEN` | `This account cannot perform that action` | none | `roles(...)` gate fails. Superadmin always passes |
| 403 | `FORBIDDEN` | `This tournament is outside your account scope` | none | `tournamentAccess`: organizer not assigned to the tournament |
| 403 | `FORBIDDEN` | `This arena is outside your account scope` | none | `facilityAccess`: not owner, staff or admin |
| 403 | `FORBIDDEN` | `Request origin is not allowed` | none | Write request (not GET/HEAD/OPTIONS) whose `Origin` is not `CORS_ORIGIN` |
| 403 | `FORBIDDEN` | `Cross-site writes are not allowed` | none | Write request with `Sec-Fetch-Site: cross-site` |
| 404 | `NOT_FOUND` | `Endpoint not found` | none | Unknown path |
| 404 | `NOT_FOUND` | `Resource not found` | none | `get()` helper: valid id, no document |
| 409 | `CONFLICT` | `This record already exists` | none | Mongo duplicate key (11000) |
| 409 | `RECORD_LOCKED` | `<Name> is editing this record` | `{ "lockedBy": { "id", "name" }, "expiresAt", "serverNow", "remainingSeconds" }` | Another user holds a live edit lock (routes in section 1.5) |
| 409 | `STALE_RECORD` | `This record changed since you opened it. Reload it and try again.` | none | The `X-Record-Version` header does not match the record's `updatedAt` |
| 413 | `PAYLOAD_TOO_LARGE` | `JSON body exceeds 100kb` | none | JSON body over 100kb |
| 413 | `PAYLOAD_TOO_LARGE` | `The selected file is too large` | none | Multer file size limit |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | `Use Content-Type: application/json` | none | Write request that is not JSON and is not an allowlisted upload path |
| 429 | `RATE_LIMITED` | `Too many requests; try again later` | none | `express-rate-limit`. Also sends `RateLimit` / `RateLimit-Policy` (draft-8) headers |
| 500 | `INTERNAL_ERROR` | `The request could not be completed` | none | Any unhandled error. The message is fixed, so nothing leaks |

### 1.4 Rate limits (real values)

| Scope | Window | Max | Applies to |
|---|---|---|---|
| Global reads | 1 min | 120 | GET/HEAD/OPTIONS on `/api/*` except `/api/auth` |
| Global writes | 15 min | 300 | other methods on `/api/*` except `/api/auth` |
| Auth traffic | 15 min | 300 | everything under `/api/auth` |
| `authLimit` | 15 min | 5 | `POST /auth/signup`, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password` |
| Code requests | 15 min | 10 (keyed by IP + email) | signup and Google code requests |
| Change password | 15 min | 10 | `POST /auth/change-password/request-code`, `POST /auth/change-password` |
| Integrations | 15 min | 30 | `/auth/integrations/*`, `PUT /auth/admin-pin` |
| Email check | 15 min | 30 | `POST /auth/email-available` |
| Partner search | 1 min | 30 | `GET /players/partner-search` |
| Tournament invites | 60 min | 10 | `POST /tournaments/:id/invites`, `POST /invites/redeem` |
| Umpire unlock | 15 min | 20 | `POST /umpire/unlock` |
| Recovery requests | per day | 3 per email | `POST /profile/recovery` returns `429 TOO_MANY_REQUESTS` (from a service, not the limiter) |

> Run login and signup tests carefully: 6 bad logins in 15 minutes from one IP trigger 429 for the rest of the window.

### 1.5 Routes protected by edit locks (`RECORD_LOCKED` / `STALE_RECORD`)

- **Bookings and courts:**
  - `PATCH /bookings/:id*`
  - `PATCH|DELETE /courts/:id*`
  - `POST /bookings/:id/payment/confirm`
- **Tournaments:**
  - `PATCH|DELETE /tournaments/:id`
  - `PATCH|DELETE /tournaments/:id/categories/:catId`
  - `PATCH /tournaments/:id/categories/:catId/cancel`
  - `PATCH /organizer/registrations/:id`, `.../archive`, `.../guests/:index`
  - `PATCH /tournaments/:id/schedule/:matchId`
- **Payments and refunds:**
  - `PATCH /payments/:id`
  - `PATCH /refunds/:id`
  - `PATCH /organizer/payments/:paymentId`
  - `PATCH /organizer/refunds/:refundId`
- **Withdrawals:** `PATCH /organizer/withdrawals/:id/request`, `POST /organizer/registrations/:id/late-entry|cancel`
- **Staff, problems and admin:**
  - `PATCH /facility-staff/:id`
  - `PATCH /problems/:kind/:id`
  - `PATCH|DELETE /admin/users/:id`, `PATCH /admin/staff/:id/status`, `PATCH /admin/owners/:id/status`

### 1.6 Request rules a Postman collection must follow

- Send `Content-Type: application/json` on every write, unless it is an allowlisted upload. Otherwise the server returns 415.
- Uploads are `multipart/form-data` with the field `file`. The allowlisted paths are:
  - `profile/documents/:kind`
  - `profile/recovery`
  - `profile/pictures/:id`
  - `entries/:id/payment`
  - `entries/:id/guests/:i/documents/:kind`
  - `organizer/refunds/:id`
  - `tournaments/:id/poster`
  - `tournaments/:id/payment-qr`
- `POST /drive/reports` takes a raw `application/pdf` body (10 MB max) whose bytes start with `%PDF-`.
- Either send no `Origin` header or send exactly `CORS_ORIGIN`.
- Sessions use the cookie `sid` (`__Host-sid` when `COOKIE_SECURE=true`). Log in first and let Postman's cookie jar carry it.
- ObjectId params must be 24 hex characters. Anything else returns `400 VALIDATION_ERROR` (`Invalid request`).

---

## 2. Modules

Each module lists real success statuses per endpoint group, then module-specific errors. Every module can also return the global responses in section 1.3: 400, 401, 403, 404, 413, 415, 429 and 500. They are not repeated below.

### 2.1 Health

`GET /api/health` (no auth)

| Status | Body |
|---|---|
| 200 | `{ "data": { "status": "ok" } }` |
| 503 | `{ "data": { "status": "unavailable" } }`. **Uses the `data` envelope, not `error`.** |
| 429 | global `RATE_LIMITED` |
| 500 | global `INTERNAL_ERROR` |

#### Responses by status code

**200 OK**: `GET /api/health`
```json
{ "data": { "status": "ok" } }
```
**429 Too Many Requests**
```json
{ "error": { "code": "RATE_LIMITED", "message": "Too many requests; try again later" } }
```
**500 Internal Server Error**
```json
{ "error": { "code": "INTERNAL_ERROR", "message": "The request could not be completed" } }
```
**503 Service Unavailable**: database not connected
```json
{ "data": { "status": "unavailable" } }
```

### 2.2 Authentication and Integrations (`/api/auth`)

Success:
- 200: everything not listed below.
- 201 `{ data: identity }`: `POST /signup`, `POST /google/complete`. Identity fields: `id`, `email`, `roles`, `profile`, `status`, `label`, `organizerSport`, `organizerSportChosen`, `hasPassword`, plus `adminPinConfigured` for superadmin.
- 204: `POST /logout`.
- 302: `GET /google`, `GET /google/callback` redirect to the frontend (`?error=google_role|google_unavailable`, `?google=complete`, or `/<role>/dashboard`).

| Status | code | message |
|---|---|---|
| 400 | `CODE_REQUIRED` | Enter the 6-digit code we emailed you. |
| 400 | `INVALID_CODE` | This code is invalid or expired. |
| 400 | `GOOGLE_EXPIRED` | Google sign-up expired. Continue with Google again. |
| 400 | `INVALID_PASSWORD` | Your current password is incorrect. / Your account password is incorrect. |
| 400 | `SAME_PASSWORD` | Choose a password you are not using now. |
| 400 | `INVALID_RESET` | This reset code is invalid or expired. |
| 400 | `INVALID_OTP` | The confirmation code is invalid or expired. |
| 400 | `SAME_PIN` | Choose a PIN you are not using now. |
| 400 | `RECAPTCHA_REQUIRED` | Complete the reCAPTCHA check to continue. (only when reCAPTCHA is enabled) |
| 400 | `VALIDATION_ERROR` | This integration has no credentials to configure. |
| 401 | `UNAUTHENTICATED` | Invalid credentials (bad login) |
| 403 | `RECAPTCHA_FAILED` | reCAPTCHA verification failed. Please try again. |
| 403 | `CONFIRMATION_REQUIRED` | Confirm this change with the email code and admin PIN first. / Enter the email code first. / Verify the code sent to your email first. / Resetting to defaults needs a new email code and the admin PIN. |
| 403 | `INVALID_PIN` | The admin PIN is incorrect. |
| 404 | `NOT_FOUND` | Unknown integration. |
| 409 | `CONFLICT` | An account with this email already exists. |
| 409 | `ACCOUNT_EXISTS` | This account already exists. Sign in instead. |
| 409 | `PASSWORD_SET` | Your account already has a password. Enter it to change it. |
| 409 | `ADMIN_PIN_NOT_SET` | Create your admin PIN first. |
| 409 | `NOT_CONFIGURED` | Configure `<key>` before enabling it. / Configure Google OAuth before enabling it. |
| 409 | `ACCESS_AT_RISK` | Google-only users must set passwords through verified email recovery before disabling Google. |
| 422 | `VALIDATION_ERROR` | Only players and court owners may sign up |
| 422 | `INCOMPLETE_CREDENTIALS` | Enter every credential for this integration, or reset it to the server defaults. |
| 429 | `TOO_SOON` | Wait a minute before requesting another code. |
| 429 | `OTP_ATTEMPTS_EXCEEDED` | Too many incorrect codes. Request a new one. |
| 429 | `ADMIN_PIN_LOCKED` | Too many incorrect PINs. Try again after `<time>`. / Your PIN is locked for 15 minutes; then verify with a new email code. |
| 503 | `GOOGLE_DISABLED` | Google sign-in is unavailable. |
| 503 | `RECAPTCHA_UNAVAILABLE` | reCAPTCHA verification is unavailable. Please try again. |
| 503 | `DELIVERY_FAILED` | We could not send the code. Please try again later. / Password recovery is temporarily unavailable. / Could not send the confirmation code. |
| 503 | `INTEGRATION_UNAVAILABLE` | Password recovery is currently unavailable or under maintenance. |
| 503 | `CONFIRMATION_UNAVAILABLE` | Configure the Brevo API key and sender before changing integrations. |
| 503 | `VERIFICATION_UNAVAILABLE` | Brevo could not check these credentials. Try again. / Could not reach `<provider>` ... |
| 503 | `INTEGRATION_SECRET_ENCRYPTION_UNAVAILABLE` | Set CONFIG_ENCRYPTION_KEY_HEX on the server before saving custom integration secrets. |

For a signed-in superadmin, `PATCH /auth/integrations/:key` checks the integration name and request fields before asking for confirmation. An unknown name returns 404. A credential field that belongs to another integration returns 400, as does a reCAPTCHA verification token sent on its own. A valid change without confirmation returns 403.

#### Responses by status code

**200 OK**: `POST /auth/login`, `GET /auth/me` (identity)
```json
{ "data": {
  "id": "665f1c2e9b1e8a0012345678", "email": "player@example.com", "roles": ["player"],
  "profile": { "firstName": "Juan", "lastName": "Dela Cruz", "suffix": "", "middleInitial": "", "middleName": "",
               "birthdate": "2000-01-15T00:00:00.000Z", "sex": "male", "address": { "regionCode": "...", "regionName": "...", "provinceCode": "...", "provinceName": "...", "...": "..." } },
  "status": "active", "label": "Juan Dela Cruz",
  "organizerSport": null, "organizerSportChosen": false, "hasPassword": true
} }
```
For a superadmin the object also has `"adminPinConfigured": true|false`. `POST /auth/email-available` returns:
```json
{ "data": { "available": true } }
```
**201 Created**: `POST /auth/signup`, `POST /auth/google/complete` (same identity object as 200)
```json
{ "data": { "id": "665f...", "email": "new@example.com", "roles": ["player"], "profile": { "...": "..." }, "status": "active", "label": "New Player", "organizerSport": null, "organizerSportChosen": false, "hasPassword": true } }
```
**204 No Content**: `POST /auth/logout`. The body is empty.

**302 Found**: `GET /auth/google`, `GET /auth/google/callback`
```
Location: <CORS_ORIGIN>/auth/login?error=google_unavailable
```
**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["email"], "message": "Invalid email address" } ] } }
```
```json
{ "error": { "code": "CODE_REQUIRED", "message": "Enter the 6-digit code we emailed you." } }
```
```json
{ "error": { "code": "INVALID_PASSWORD", "message": "Your current password is incorrect." } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Invalid credentials" } }
```
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "RECAPTCHA_FAILED", "message": "reCAPTCHA verification failed. Please try again." } }
```
```json
{ "error": { "code": "CONFIRMATION_REQUIRED", "message": "Confirm this change with the email code and admin PIN first." } }
```
```json
{ "error": { "code": "FORBIDDEN", "message": "This account cannot perform that action" } }
```
**404 Not Found** (not in the planned table)
```json
{ "error": { "code": "NOT_FOUND", "message": "Unknown integration." } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "An account with this email already exists." } }
```
**415 Unsupported Media Type** (not in the planned table)
```json
{ "error": { "code": "UNSUPPORTED_MEDIA_TYPE", "message": "Use Content-Type: application/json" } }
```
**422 Unprocessable Entity** (not in the planned table)
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Only players and court owners may sign up" } }
```
**429 Too Many Requests**
```json
{ "error": { "code": "RATE_LIMITED", "message": "Too many requests; try again later" } }
```
```json
{ "error": { "code": "TOO_SOON", "message": "Wait a minute before requesting another code." } }
```
**500 Internal Server Error**
```json
{ "error": { "code": "INTERNAL_ERROR", "message": "The request could not be completed" } }
```
**503 Service Unavailable** (not in the planned table)
```json
{ "error": { "code": "GOOGLE_DISABLED", "message": "Google sign-in is unavailable." } }
```

### 2.3 Courts

Endpoints:
- `GET /courts`, `/courts/all`, `/courts/:id`
- `POST /courts`, `/courts/auto-number`
- `PATCH /courts/rates`, `/courts/:id`, `/courts/:id/status`, `/courts/:id/rate`, `/courts/:id/hours`
- `DELETE /courts/:id`

Success: 201 `{ data: court }` for `POST /courts` and `POST /courts/auto-number`. Everything else returns 200.

| Status | code | message |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Taking a court offline requires a reason / ... requires a statusNote |
| 404 | `NOT_FOUND` | Court not found |
| 409 | `CONFLICT` | This court has bookings or history. Set it offline instead of removing it. |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | see section 1.3 |

#### Responses by status code

**200 OK**: `GET /courts/:id`. `GET /courts` returns `data` as an array of the same objects.
```json
{ "data": {
  "_id": "665f...", "name": "Court 1", "courtNumber": "1", "sport": "badminton", "type": "standard",
  "description": "", "hourlyRate": 250, "status": "available", "statusNote": "",
  "openTime": "06:00", "closeTime": "22:00", "bookingRevision": 0,
  "createdAt": "2026-11-01T00:00:00.000Z", "updatedAt": "2026-11-01T00:00:00.000Z"
} }
```
**201 Created**: `POST /courts`, `POST /courts/auto-number` (same court object)

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Taking a court offline requires a reason" } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This account cannot perform that action" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Court not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "This court has bookings or history. Set it offline instead of removing it." } }
```
```json
{ "error": { "code": "RECORD_LOCKED", "message": "Ana Reyes is editing this record",
  "details": { "lockedBy": { "id": "665f...", "name": "Ana Reyes" }, "expiresAt": "2026-11-28T10:05:00.000Z", "serverNow": "2026-11-28T10:01:00.000Z", "remainingSeconds": 240 } } }
```
```json
{ "error": { "code": "STALE_RECORD", "message": "This record changed since you opened it. Reload it and try again." } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.4 Bookings

Endpoints:
- `GET /courts/:id/availability`
- `GET /bookings/availability`, `/bookings`, `/bookings/summary`, `/bookings/members`, `/bookings/revenue`
- `POST /bookings`, `/bookings/walk-in`
- `PATCH /bookings/:id`, `/bookings/:id/color`, `/bookings/:id/{confirm|...}`, `/bookings/:id/cancel`

Success: 201 for `POST /bookings`, which returns `{ data: booking }`, or `{ data: [bookings] }` when `slots` is sent. `POST /bookings/walk-in` also returns 201.

| Status | code | message |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Book a future slot of 30–480 whole minutes / Choose a future slot of 30–480 whole minutes |
| 403 | `FORBIDDEN` | Only the booking player or arena staff may cancel / Online bookings cannot be moved by staff. Ask the player to cancel and rebook. |
| 404 | `NOT_FOUND` | Court not found / No active member with that email |
| 409 | `CONFLICT` | This court is already booked during that time / Court is closed for that time / Court is unavailable / Court pricing is not configured / Only pending or confirmed bookings may be cancelled / ... rescheduled / Booking must be `<from>` before `<action>` / This change alters the price of a booking with a recorded payment. Cancel and rebook it instead. |
| 409 | `TOURNAMENT_BLOCKED` | No courts available - tournament ongoing |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | see section 1.3 |

#### Responses by status code

**200 OK**: `GET /bookings` (paginated)
```json
{ "data": [ {
  "_id": "665f...", "courtId": "665f...", "playerId": "665f...", "guestName": "", "color": "",
  "startAt": "2026-11-29T09:00:00.000Z", "endAt": "2026-11-29T10:00:00.000Z", "durationMinutes": 60,
  "amount": 250, "status": "pending", "paymentStatus": "unpaid", "source": "online",
  "cancellationReason": "", "notes": "", "checkedInAt": null, "checkedOutAt": null,
  "createdAt": "2026-11-28T10:00:00.000Z", "updatedAt": "2026-11-28T10:00:00.000Z"
} ], "meta": { "page": 1, "limit": 20, "total": 1 } }
```
**201 Created**: `POST /bookings`, `POST /bookings/walk-in`. Returns `{ "data": <booking> }`, or `{ "data": [<booking>, ...] }` when the body sends `slots`.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Book a future slot of 30–480 whole minutes" } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "Only the booking player or arena staff may cancel" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Court not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "This court is already booked during that time" } }
```
```json
{ "error": { "code": "TOURNAMENT_BLOCKED", "message": "No courts available - tournament ongoing" } }
```
`RECORD_LOCKED` and `STALE_RECORD` have the same bodies as in 2.3.

**429** / **500**: see the global bodies in section 1.3.

### 2.5 Profile and Verification

Endpoints:
- Profile: `GET|PATCH /profile`, `/profile/teams`, `/profile/address/{regions|provinces|cities|barangays}`
- Documents: `/profile/documents`, `POST /profile/documents/:kind`, `/profile/documents/:kind/url`, `/profile/documents/:id/content`
- Verification: `GET|POST /profile/verification`, `GET|POST /profile/verification/change-requests`
- Recovery: `GET|POST /profile/recovery`, `/profile/recovery/:id/id/{url|content}`
- Pictures: `POST /profile/pictures/:subjectId`, `GET /profile/pictures/:subjectId/{url|content}`

Success: 201 for `POST /profile/documents/:kind`, `POST /profile/verification`, `POST /profile/verification/change-requests` and `POST /profile/recovery`. Everything else returns 200. **No 204 route exists in this module.**

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | This document belongs to another account / This document link is invalid or expired / This picture link is invalid or expired / This profile picture is outside your account scope / You cannot change this profile picture |
| 404 | `NOT_FOUND` | Document not found / Document not uploaded yet / Recovery request not found / Player not found |
| 409 | `BIRTHDATE_LOCKED` | Birthdate cannot be changed. It is locked after verification review. |
| 409 | `FIELD_LOCKED` | Name, sex and birthdate are locked after verification. ... |
| 409 | `DOCUMENT_LOCKED` | Identity documents are locked after verification. Upload change-request proof instead. |
| 409 | `ALREADY_VERIFIED` | This account is already a verified Tournament Player |
| 409 | `IDENTITY_TAKEN` | An account with this name and birthdate already exists. ... |
| 409 | `NOT_VERIFIED` | Only verified Tournament Players can request a name or sex change |
| 409 | `REQUEST_LIMIT` | You can make up to `<n>` change requests per month |
| 409 | `REQUEST_PENDING` | You already have a pending change request. ... |
| 409 | `VERIFICATION_PENDING` | Your verification is pending review. ... |
| 409 | `CONFLICT` | Your verification changed; reload and try again |
| 413 | `PAYLOAD_TOO_LARGE` | Choose an image of 5 MB or less (pictures) / The selected file is too large |
| 422 | `UNSUPPORTED_FILE` | Upload an image or PDF file |
| 422 | `INVALID_PICTURE` | Choose a JPG, PNG or WebP image / Choose a readable JPG, PNG or WebP image |
| 422 | `INVALID_ADDRESS` | Select a valid region / province / city or municipality / barangay ... |
| 422 | `MISSING_DOCUMENT` | Upload `<docs>` on Profile > Documents before submitting ... |
| 422 | `VALIDATION_ERROR` | Choose a file to upload / Enter your name and birthdate / Select a valid birthdate / Enter a reachable contact number / Enter your first and last name as shown on your ID / Change at least your name or sex / Enter the new first and last name / Attach a photo of your valid ID |
| 429 | `TOO_MANY_REQUESTS` | You can submit up to 3 recovery requests per email per day |

#### Responses by status code

**200 OK**: `GET /profile`
```json
{ "data": { "id": "665f...", "email": "player@example.com", "roles": ["player"], "profile": { "firstName": "Juan", "lastName": "Dela Cruz", "suffix": "", "middleInitial": "", "middleName": "", "birthdate": null, "sex": "male", "address": null } } }
```
`GET /profile/documents/:kind/url`:
```json
{ "data": { "url": "/api/profile/documents/665f.../content?token=...", "expiresAt": "2026-11-28T10:15:00.000Z" } }
```
`GET /profile/verification`:
```json
{ "data": { "status": "none", "tournamentPlayerId": "", "submittedAt": null, "decidedAt": null, "reason": "", "reasonLabel": "", "note": "", "overdue": false } }
```
**201 Created**
- `POST /profile/documents/:kind`:
```json
{ "data": { "kind": "valid_id", "contentType": "image/jpeg", "size": 183422, "originalName": "id.jpg", "uploadedAt": "2026-11-28T10:00:00.000Z" } }
```
- `POST /profile/verification` returns the verification object shown above, with `"status": "pending"`.
- `POST /profile/recovery`:
```json
{ "data": { "id": "665f...", "status": "pending", "firstName": "Juan", "lastName": "Dela Cruz", "birthdate": "2000-01-15T00:00:00.000Z", "note": "", "createdAt": "2026-11-28T10:00:00.000Z", "decidedAt": null, "holdUntil": null, "appliedAt": null, "reason": "", "reasonLabel": "", "decisionNote": "", "flagged": false } }
```
**204 No Content**: **no route in this module returns 204.**

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["firstName"], "message": "Too small: expected string to have >=1 characters" } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This document link is invalid or expired" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Document not uploaded yet" } }
```
**409 Conflict**
```json
{ "error": { "code": "FIELD_LOCKED", "message": "Name, sex and birthdate are locked after verification. Use Request a change for name or sex corrections." } }
```
```json
{ "error": { "code": "ALREADY_VERIFIED", "message": "This account is already a verified Tournament Player" } }
```
**413 Payload Too Large**
```json
{ "error": { "code": "PAYLOAD_TOO_LARGE", "message": "The selected file is too large" } }
```
```json
{ "error": { "code": "PAYLOAD_TOO_LARGE", "message": "Choose an image of 5 MB or less" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "UNSUPPORTED_FILE", "message": "Upload an image or PDF file" } }
```
```json
{ "error": { "code": "INVALID_ADDRESS", "message": "Select a valid region" } }
```
**429 Too Many Requests**
```json
{ "error": { "code": "TOO_MANY_REQUESTS", "message": "You can submit up to 3 recovery requests per email per day" } }
```
**500**: see the global body in section 1.3.

### 2.6 Tournaments

Endpoints:
- Tournaments: `/tournaments`, `/tournaments/mine`, `/tournaments/:id`, archive
- Media: poster, payment-qr
- Categories: CRUD plus cancel
- Organizers: `/tournaments/:id/organizers`, co-managers, invites, `/invites/redeem`
- Organizer context: `/organizer/current-tournament`, `/organizer/sport`, `/organizer/registrations*`
- Registrations: `/registrations`, `/tournaments/:id/registrations`
- Other: `/organizer-requests`, `/matches`, `/users/search`

Success:
- 201: `POST /tournaments`, `POST /tournaments/:id/poster`, `POST /tournaments/:id/payment-qr`, `POST /tournaments/:id/categories`, `POST /tournaments/:id/co-managers`, `POST /organizer-requests`, `POST /tournaments/:id/invites` (returns `{ data: { id, code, expiresAt } }`)
- 204: `DELETE /tournaments/:id`, `DELETE /tournaments/:id/categories/:catId`
- **501**: `POST /tournaments/:id/registrations` returns `{ "error": { "code": "NOT_IMPLEMENTED", "message": "Entry form is in a future slice" } }`

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | You do not manage that tournament / Your organizer account is for `<sport>` tournaments / This document link is invalid or expired |
| 404 | `NOT_FOUND` | Tournament not found / Category not found / Registration not found / No poster uploaded for this tournament / No GCash QR uploaded for this tournament / Active player account not found / Document not found for this entry / Guest not found on this entry / Tournament matches not found |
| 409 | `CONFLICT` | Cannot transition from `'<a>'` to `'<b>'` / Only draft tournaments can be deleted / ... edited / Categories can only be added to draft tournaments / Locked draw categories cannot be edited / ... deleted / Code is invalid, expired, or already redeemed / You already organize this tournament / Tournament changed; reload and retry / Tournament is already archived / Only cancelled or completed tournaments can be archived / The slot limit cannot be below the `<n>` entries already holding a slot. (full list in the appendix) |
| 409 | `CATEGORY_FULL` | This category is already full |
| 409 | `CATEGORY_HAS_ENTRIES` | Type, gender, age group and the birth-certificate rule cannot change after players have entered (`<n>` entries). |
| 409 | `GUEST_FROZEN` | Guest details freeze once the entry is approved |
| 409 | `SCORING_LOCKED` | The schedule is published. |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | see section 1.3 |
| 413 | `PAYLOAD_TOO_LARGE` | The selected file is too large |
| 422 | `INVALID_IMAGE` | Choose a JPG, PNG or WebP image |
| 422 | `DOCUMENT_VERIFIED` | These players are verified Tournament Players. Use an eligibility reason ... |
| 422 | `VALIDATION_ERROR` | Add at least one category before publishing / Fields required before publishing: `<list>` / Choose a poster image to upload / Choose a GCash QR image to upload / Choose a valid rejection reason / This registration has no category to approve / Choose which player needs to fix their document / Choose which guest needs to fix their document |
| 422 | `VALIDATION_ERROR` | (sport rules) Best of 5 is available for pickleball tournaments / Double elimination is available for pickleball tournaments / Pickleball games are played to 11, 15 or 21 points |
| 429 | `RATE_LIMITED` | invites and redeem: 10 per hour |

#### Responses by status code

**200 OK**: `GET /tournaments/:id`
```json
{ "data": {
  "_id": "665f...", "organizerId": "665f...", "name": "Open Cup 2026", "sport": "badminton", "venue": "Shuddle Arena",
  "description": "", "rules": "", "startsAt": "2026-12-12T00:00:00.000Z", "endsAt": "2026-12-13T00:00:00.000Z",
  "startTime": "08:00", "endTime": "18:00", "registrationOpensAt": null, "registrationClosesAt": "2026-12-05T00:00:00.000Z",
  "perPlayerCategoryLimit": 2, "jerseyOption": false,
  "payment": { "gcashQrUrl": "", "bankDetails": "", "paymentDeadline": null, "refundPolicyText": "", "withdrawalCutoff": null },
  "scoringSettings": { "pointsPerGame": 21, "winBy": 2, "cap": 30, "gamesPerMatch": 3 },
  "contactPerson": { "name": "", "phone": "", "email": "" },
  "status": "draft", "scheduleRevision": 0, "registrationRevision": 0,
  "createdAt": "2026-11-28T10:00:00.000Z", "updatedAt": "2026-11-28T10:00:00.000Z"
} }
```
**201 Created**
- `POST /tournaments` returns the tournament object above.
- `POST /tournaments/:id/categories`:
```json
{ "data": { "_id": "665f...", "tournamentId": "665f...", "type": "singles", "gender": "mens", "ageGroup": "Open", "levelLabel": "", "entryFee": 500, "slotLimit": 32, "format": "single_elimination", "drawStatus": "draft", "status": "active", "...": "..." } }
```
- `POST /tournaments/:id/invites`:
```json
{ "data": { "id": "665f...", "code": "AB12CD34", "expiresAt": "2026-12-05T10:00:00.000Z" } }
```
**204 No Content**: `DELETE /tournaments/:id`, `DELETE /tournaments/:id/categories/:catId`. The body is empty.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["name"], "message": "Invalid input: expected string, received undefined" } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This tournament is outside your account scope" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Tournament not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "Cannot transition from 'draft' to 'completed'" } }
```
```json
{ "error": { "code": "CATEGORY_FULL", "message": "This category is already full" } }
```
**413 Payload Too Large**
```json
{ "error": { "code": "PAYLOAD_TOO_LARGE", "message": "The selected file is too large" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Add at least one category before publishing" } }
```
```json
{ "error": { "code": "INVALID_IMAGE", "message": "Choose a JPG, PNG or WebP image" } }
```
**429 Too Many Requests**
```json
{ "error": { "code": "RATE_LIMITED", "message": "Too many requests; try again later" } }
```
**500**: see the global body in section 1.3.

**501 Not Implemented**: `POST /tournaments/:id/registrations`
```json
{ "error": { "code": "NOT_IMPLEMENTED", "message": "Entry form is in a future slice" } }
```

### 2.7 Tournament Entries

Endpoints:
- `GET /entries/mine`
- `POST /tournaments/:id/entries`
- `PATCH /entries/:id/{partner|invite|cancel|archive}`
- `GET /players/partner-search`
- `POST /tournaments/:id/guests/check`
- `GET /entries/:id/guests/documents`, `POST /entries/:id/guests/:index/documents/:kind`
- `GET /guest-documents/:docId/{url|content}`

Success: 201 for `POST /tournaments/:id/entries` and `POST /entries/:id/guests/:index/documents/:kind`. Everything else returns 200.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | Only player accounts can enter tournaments / Only the submitter can upload guest documents / This invite link is invalid, expired, or already used. ... / This document link is invalid or expired |
| 404 | `NOT_FOUND` | Tournament not found / Category not found / Entry not found / Entry invite not found / Partner invite not found / Partner player account not found / Registrant player account not found / Guest not found on this entry / Guest document not found |
| 409 | `CATEGORY_FULL` | This category is already full |
| 409 | `REGISTRATION_CLOSED` | Registration has closed / This category is no longer accepting entries |
| 409 | `ENTRY_BLOCKED` | You cannot be your own partner |
| 409 | `CHANGE_REQUEST_PENDING` / `PARTNER_CHANGE_PENDING` / `REGISTRANT_CHANGE_PENDING` | ... pending name/sex change request. ... |
| 409 | `PARTNER_NOT_VERIFIED` / `REGISTRANT_NOT_VERIFIED` | ... must be a verified Tournament Player ... |
| 409 | `GUEST_ALREADY_ENTERED` / `GUEST_MATCHES_ACCOUNT` | (guest duplicate checks) |
| 409 | `INVITE_DECIDED` / `INVITE_EXPIRED` | This invite was already answered or expired / This invite has expired / This partner invite has expired |
| 409 | `REFUND_PENDING` | This entry has a pending refund. Remove it after the refund is recorded. |
| 409 | `CONFLICT` | The entry changed; reload and try again / This entry can no longer be cancelled / Only cancelled or withdrawn entries can be removed / Guest details are frozen once the entry is approved / This category was cancelled and is no longer accepting entries |
| 413 | `PAYLOAD_TOO_LARGE` | The selected file is too large |
| 422 | `UNSUPPORTED_FILE` | Upload an image or PDF file |
| 422 | `VALIDATION_ERROR` | Select a partner account for doubles / Singles entries do not take a partner / Guest players can only be registered for singles / Registering another player is for singles only / Enter the guest name and birthdate / Choose your relationship to the minor guest / Choose a file to upload / Type at least 3 characters to search by name |
| 429 | `RATE_LIMITED` | partner search: 30 per minute |

#### Responses by status code

**200 OK**: `GET /entries/mine` returns `data` as an array of registration documents (fields from `tournament_registrations` in `shapes.js`).
```json
{ "data": [ { "_id": "665f...", "tournamentId": "665f...", "categoryId": "665f...", "playerIds": ["665f..."], "status": "under_review", "paymentStatus": "unpaid", "amount": 500, "currency": "PHP", "entryCode": "", "...": "..." } ] }
```
**201 Created**
- `POST /tournaments/:id/entries` returns `{ "data": <registration> }`.
- `POST /entries/:id/guests/:index/documents/:kind`:
```json
{ "data": { "id": "665f...", "guestIndex": 0, "kind": "birth_certificate", "contentType": "application/pdf", "size": 98213, "originalName": "bc.pdf", "uploadedAt": "2026-11-28T10:00:00.000Z" } }
```
**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["categoryId"], "message": "Invalid input" } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "Only player accounts can enter tournaments" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Entry not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "REGISTRATION_CLOSED", "message": "Registration has closed" } }
```
```json
{ "error": { "code": "PARTNER_NOT_VERIFIED", "message": "Your partner must be a verified Tournament Player before you can invite them." } }
```
**413 Payload Too Large**
```json
{ "error": { "code": "PAYLOAD_TOO_LARGE", "message": "The selected file is too large" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Select a partner account for doubles" } }
```
**429 Too Many Requests**: partner search, 30 per minute
```json
{ "error": { "code": "RATE_LIMITED", "message": "Too many requests; try again later" } }
```
**500**: see the global body in section 1.3.

### 2.8 Tournament Payments

Endpoints:
- `GET|POST /entries/:id/payment`
- `GET /organizer/payments`, `POST /organizer/payments/manual`
- `GET|PATCH /organizer/payments/:paymentId`, `GET /organizer/payments/:paymentId/proof/{url|content}`
- `GET /tournaments/:id/official-players`

Success: 201 for `POST /entries/:id/payment` (multipart proof) and `POST /organizer/payments/manual`. Everything else returns 200.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | Only the entry submitter can send the payment proof / You do not manage that tournament / This proof link is invalid or expired |
| 404 | `NOT_FOUND` | Tournament not found / Entry not found / Payment not found / Payment proof not found |
| 409 | `PAYMENT_PENDING` | A payment proof for this entry is already waiting for review |
| 409 | `DUPLICATE_REFERENCE` | This reference number was already submitted / ... recorded |
| 409 | `ALREADY_DECIDED` | This entry was already decided / This payment proof was already decided ... |
| 409 | `AMOUNT_MISMATCH` | The amount on this proof is not exact; reject it with a reason instead |
| 409 | `CONFLICT` | This entry is not awaiting an unpaid payment / This entry changed or its payment deadline passed ... |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | `PATCH /organizer/payments/:paymentId` |
| 413 | `PAYLOAD_TOO_LARGE` | The selected file is too large |
| 422 | `UNSUPPORTED_FILE` | Upload an image or PDF file |
| 422 | `PROOF_REQUIRED` | Upload a screenshot or receipt of the payment |
| 422 | `AMOUNT_MISMATCH` | The amount must match the entry amount exactly: PHP `<amount>` |
| 422 | `JERSEY_NOT_OFFERED` | This tournament does not offer jerseys |
| 422 | `VALIDATION_ERROR` | Jersey sizes are not valid / Choose one jersey size for each player in this entry |

> `AMOUNT_MISMATCH` exists as both 409 (organizer review) and 422 (player submit).

#### Responses by status code

**200 OK**: `GET /organizer/payments` returns a paginated list of payment review rows.

**201 Created**: `POST /entries/:id/payment` (multipart: `file` plus fields)
```json
{ "data": { "id": "665f...", "status": "pending", "method": "gcash", "reference": "1234567890", "amount": 500,
  "submittedAt": "2026-11-28T10:00:00.000Z", "submittedBy": "Juan Dela Cruz", "rejectionReason": "", "rejectionNote": "",
  "decidedAt": null, "jerseySizes": [ { "playerId": "665f...", "size": "M" } ] } }
```
`POST /organizer/payments/manual` also returns 201 `{ "data": <organizer review row> }`.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["reference"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "Only the entry submitter can send the payment proof" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Payment not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "PAYMENT_PENDING", "message": "A payment proof for this entry is already waiting for review" } }
```
```json
{ "error": { "code": "DUPLICATE_REFERENCE", "message": "This reference number was already submitted" } }
```
**413 Payload Too Large**
```json
{ "error": { "code": "PAYLOAD_TOO_LARGE", "message": "The selected file is too large" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "PROOF_REQUIRED", "message": "Upload a screenshot or receipt of the payment" } }
```
```json
{ "error": { "code": "AMOUNT_MISMATCH", "message": "The amount must match the entry amount exactly: PHP 500" } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.9 Draws

Endpoints:
- `GET /tournaments/:id/categories/:catId/draw`
- `POST .../draw/{generate|regenerate|lock|reset|move|seed}`
- `GET /tournaments/:id/draw`

Success: every endpoint returns 200, including the POSTs. There is no 201.

| Status | code | message |
|---|---|---|
| 404 | `NOT_FOUND` | Tournament not found / Category not found / Locked draw not found / Active entry not found |
| 409 | `CONFIRMATION_REQUIRED` | Confirm lock: registrationOpen=`<bool>`, pendingPayments=`<n>` / Regenerating replaces the current draft draw / Reset removes scheduled or started match data |
| 409 | `CONFLICT` | Draws are available only for open, closed, or ongoing tournaments / Draw is already locked / Generate a draw before locking / Locked draws cannot be moved / regenerated / seeded / No existing draw to regenerate / Seed already assigned / Both entries must already be in the current draw / Draw changed; reload and retry / Schedule changed; reload and retry |
| 422 | `VALIDATION_ERROR` | At least 2 active entries are required / Double elimination needs at least 3 active entries / Seed must be between 1 and `<n>` / Seeds must be unique numbers from 1 to active entry count / Choose two different active entries / The `<n>` active entries cannot form brackets of 4 to 5. ... |

#### Responses by status code

**200 OK**: `GET .../draw` and every draw POST action return `{ "data": <draw view> }`. Draw entries have this shape (from `services/draws.js`):
```json
{ "data": { "...": "...", "entries": [ { "_id": "665f...", "id": "665f...", "seed": 1, "playerIds": ["665f..."], "name": "Juan Dela Cruz", "team": "Team A", "hasGuests": false, "teamKey": "team-a", "city": "Quezon City", "groupKey": null } ] } }
```
**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["confirm"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This tournament is outside your account scope" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Category not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFIRMATION_REQUIRED", "message": "Regenerating replaces the current draft draw" } }
```
```json
{ "error": { "code": "CONFLICT", "message": "Draw is already locked" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "At least 2 active entries are required" } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.10 Scheduling

Endpoints:
- Schedule: `GET /tournaments/:id/schedule`, `GET /tournaments/:id/schedule/conflicts`, `POST .../schedule/generate`, `POST .../schedule/publish`
- Setup: `GET|POST .../schedule/fit`, `POST .../schedule/configuration`, `PATCH .../scoring-settings`
- Courts: `POST .../schedule/courts`, `POST .../schedule/courts/:courtId/cancel`
- Matches: `PATCH .../schedule/:matchId`, `POST .../schedule/swap`, `GET|POST .../schedule/:matchId/earliest`
- Player views: `GET .../schedule/player`, `GET /my/matches`, `GET /organizer/players`

Success: 201 for `POST /tournaments/:id/schedule/courts`. Everything else returns 200.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | You do not manage that tournament |
| 404 | `NOT_FOUND` | Tournament not found / Active tournament court not found / Booking court not found / Published schedule not found / Scheduled match not found |
| 409 | `SCHEDULE_CONFLICTS` | Change creates `<n>` schedule conflict(s) / Resolve `<n>` schedule conflict(s) before publishing / Swap creates schedule conflicts |
| 409 | `UNSCHEDULED` | `<n>` matches still need a time |
| 409 | `NO_SLOT_AVAILABLE` | No free slot fits this match without breaking another placed match. |
| 409 | `BOOKING_BLOCK_CONFLICT` | Existing booking overlaps tournament match `<id>` |
| 409 | `CONFLICT` | Lock at least one category draw before generating a schedule / Schedule is already published / Published schedule settings cannot be changed / Locked matches stay where they are / Tournament is not schedulable in its current status / Schedule changed; reload and retry / ... (full list in the appendix) |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | `PATCH .../schedule/:matchId` |
| 422 | `VALIDATION_ERROR` | Choose a tournament date or its next day / Court availability windows cannot overlap / Court window end must follow its start |

#### Responses by status code

**200 OK**: `GET /tournaments/:id/schedule` returns `{ "data": <schedule view> }`. `GET .../schedule/player` returns the service object directly (`{ data, meta }`).

**201 Created**: `POST /tournaments/:id/schedule/courts`
```json
{ "data": { "_id": "665f...", "tournamentId": "665f...", "name": "Court 1", "dayPlanned": true, "courtListingId": "665f...", "status": "active",
  "windows": [ { "startAt": "2026-12-12T00:00:00.000Z", "endAt": "2026-12-12T10:00:00.000Z" } ], "createdAt": "...", "updatedAt": "..." } }
```
**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["windows", 0, "startAt"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "You do not manage that tournament" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Scheduled match not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "SCHEDULE_CONFLICTS", "message": "Resolve 2 schedule conflict(s) before publishing" } }
```
```json
{ "error": { "code": "CONFLICT", "message": "Lock at least one category draw before generating a schedule" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Court availability windows cannot overlap" } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.11 Umpires and Scoring

Endpoints:
- Organizer: `/tournaments/:id/umpire-{players|eligibility|assignments}` (plus regenerate, revoke, assign, DELETE), `/organizer/matches`, `PATCH .../matches/:matchId/correction`, `POST .../matches/:matchId/umpire`, `POST .../matches/:matchId/default-override`
- Umpire: `/umpire/assignments` (accept, decline), `POST /umpire/unlock`, `GET /umpire/dashboard`
- Umpire match actions: `POST /umpire/matches/:matchId/{start|coin-toss|point|undo|prompt|retire|default-timer|default-arrived|default-finalize|complete|withdraw}`
- Live: `GET /tournaments/:id/live`, `GET /matches/:matchId/live`, `GET /matches/:matchId/point-log`, `GET /live/stream` (SSE)

Success: 201 for `POST /tournaments/:id/umpire-assignments`. Everything else returns 200. `GET /live/stream` returns 200 `text/event-stream`.

| Status | code | message |
|---|---|---|
| 401 | `INVALID_UMPIRE_CODE` | Court code is incorrect |
| 403 | `FORBIDDEN` | Another umpire owns this match / The organizer must assign you to this match / This court has no active umpire assignment for your account / Unlock this court with its code first |
| 404 | `NOT_FOUND` | Match not found / Published match not found / Published tournament live scores not found / Umpire assignment not found / Umpire invitation not found / Tournament court not found / Match is not assigned to you for this Manila day / ... |
| 409 | `CONFLICT` | about 45 state messages (Record the coin toss before scoring / No point is available to undo / Match cannot be started in its current status / ...); see the appendix |
| 409 | `OUT_OF_ORDER` | Score changed on the server. Reload the score and retry. / Match changed. Reload before starting. / ... |
| 409 | `CONFIRMATION_REQUIRED` | Played results stand. Confirm that remaining matches become walkovers for the opponents. |
| 409 | `ELIMINATION_CONFIRMATION_REQUIRED` | Confirm the player is eliminated before assigning / reassigning them |
| 409 | `DEFAULT_TIMER_RUNNING` | Wait for the `<n>`-minute defaulting time |
| 409 | `MATCH_NOT_DUE` / `MATCH_START_TOO_EARLY` | Default timer starts at scheduled match time / Match can start at `<ISO>` |
| 409 | `PLAYER_MATCH_IN_PROGRESS` / `PLAYER_MATCH_OVERLAP` | You cannot officiate while one of your matches is in progress / You have another match scheduled at this time |
| 409 | `UMPIRE_INELIGIBLE` | Player still has unplayed matches / Player is not eligible for this court day / ... |
| 409 | `UMPIRE_NOT_ASSIGNED` | This umpire is not assigned to a court yet |
| 409 | `UMPIRE_CODE_EXPIRED` | Court day is past tournament end |
| 409 | `RESULTS_LOCKED` | Tournament results are locked |
| 409 | `LIVE_SCORING_DISABLED` | Pickleball matches are not scored live. Enter the final result after the match. |
| **410** | `UMPIRE_CODE_EXPIRED` | Umpire code expired / Umpire code expired for this Manila court day |
| 422 | `VALIDATION_ERROR` | Retirement needs a reason / Correction needs a reason / Disqualification needs a reason / Choose the winner side for this outcome / Choose absent side A, B, or both / The match needs a court and a time first / ... |
| **423** | `UMPIRE_CODE_LOCKED` | Umpire code is locked during its cool-down |
| 429 | `RATE_LIMITED` | `/umpire/unlock`: 20 per 15 minutes |

#### Responses by status code

**200 OK**: `GET /umpire/assignments` returns `{ "data": [...] }`. `GET /tournaments/:id/live` returns the service object directly. `GET /live/stream` returns `text/event-stream`, not JSON.

**201 Created**: `POST /tournaments/:id/umpire-assignments`
```json
{ "data": { "_id": "665f...", "tournamentId": "665f...", "tournamentCourtId": "665f...", "day": "2026-12-12", "playerId": "665f...", "invitedBy": "665f...", "status": "invited", "...": "..." } }
```
The hashed code (`codeHash`, `codeSalt`) must never appear in a response. Assert that it is absent.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["code"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "INVALID_UMPIRE_CODE", "message": "Court code is incorrect" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "Unlock this court with its code first" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Match not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "Record the coin toss before scoring" } }
```
```json
{ "error": { "code": "OUT_OF_ORDER", "message": "Score changed on the server. Reload the score and retry." } }
```
**410 Gone** (not in the planned table)
```json
{ "error": { "code": "UMPIRE_CODE_EXPIRED", "message": "Umpire code expired" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Retirement needs a reason" } }
```
**423 Locked** (not in the planned table)
```json
{ "error": { "code": "UMPIRE_CODE_LOCKED", "message": "Umpire code is locked during its cool-down" } }
```
**429 Too Many Requests**: `/umpire/unlock`, 20 per 15 minutes
```json
{ "error": { "code": "RATE_LIMITED", "message": "Too many requests; try again later" } }
```
**500**: see the global body in section 1.3.

### 2.12 Results and Standings

Endpoints:
- Match results: `POST|PATCH /tournaments/:id/matches/:matchId/result` (pickleball)
- Public: `GET /public/tournaments`, `GET /public/tournaments/:id/results`, `GET /public/tournaments/:id/categories/:catId/results` (no auth)
- Manager views: `GET /tournaments/:id/results`, `GET /tournaments/:id/categories/:catId/results`, `GET /tournaments/:id/champions`
- Actions: `POST /tournaments/:id/complete`, `POST .../entries/:entryId/disqualify`

Success: 201 for `POST /tournaments/:id/matches/:matchId/result`. Everything else returns 200.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | Only the assigned umpire records a disqualification at the court. |
| 404 | `NOT_FOUND` | Tournament not found / Match not found / Locked draw not found / Active entry not found in this category |
| 409 | `CONFIRMATION_REQUIRED` | `<n>` categories are not finished. Confirm to complete anyway. / Disqualifying keeps played results. ... |
| 409 | `RESULTS_LOCKED` | Results are locked because the tournament is completed / Tournament results are locked |
| 409 | `RESULT_EXISTS` | This match already has a result. Edit it instead. |
| 409 | `DOWNSTREAM_STARTED` | This correction changes later knockout matches that have already started ... |
| 409 | `OUT_OF_ORDER` | This match changed since you opened it. Reload and try again. |
| 409 | `CONFLICT` | Tournament is already completed / Only closed or ongoing tournaments can be completed / A match is still live. ... / `<Sport>` results are recorded by the court umpire / A `<status>` match cannot take a result / Both sides must be known ... / Only a completed match can be edited / Entry changed; reload and retry |
| 422 | `VALIDATION_ERROR` | Best of `<n>` has at most `<n>` games |

#### Responses by status code

**200 OK**: `GET /public/tournaments/:id/results` returns `{ "data": <results view> }`.

**201 Created**: `POST /tournaments/:id/matches/:matchId/result` (pickleball) returns `{ "data": <match> }`. The match has `status: "completed"`, `score.sets`, `winnerRegistrationId` and `resultEntry` (fields from `matches` in `shapes.js`).

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["games"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "Only the assigned umpire records a disqualification at the court." } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Match not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "RESULT_EXISTS", "message": "This match already has a result. Edit it instead." } }
```
```json
{ "error": { "code": "RESULTS_LOCKED", "message": "Results are locked because the tournament is completed" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Best of 3 has at most 3 games" } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.13 Withdrawals and Refunds

Endpoints:
- Player: `GET /entries/:id/withdrawal`, `POST /entries/:id/withdraw`
- Organizer withdrawals: `GET /organizer/withdrawals`, `PATCH /organizer/withdrawals/:id/request`, `POST /organizer/withdrawals/:id/walkovers`
- Organizer registrations: `POST /organizer/registrations/:id/{late-entry|cancel}`
- Tournament actions: `POST /tournaments/:id/{postpone|cancel|reopen-registration}`
- Refunds: `GET /organizer/refunds`, `GET|PATCH /organizer/refunds/:refundId`, `GET .../proof/{url|content}`

Success: every endpoint returns 200. There is no 201.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | Walkovers are recorded automatically when an entry withdraws. No manual confirmation is needed. / This proof link is invalid or expired / This tournament is outside your account scope |
| 404 | `NOT_FOUND` | Entry not found / Category not found / Refund not found / Refund proof not found |
| 409 | `CONFIRMATION_REQUIRED` | Cancelling ends every entry. `<n>` paid entries move to the refund queue. ... |
| 409 | `CANCELLATION_CLOSED` | Entries can only be cancelled before the tournament day |
| 409 | `DRAW_HAS_SCORES` | The draw cannot be reset: `<n>` matches have a score or result. |
| 409 | `DRAW_LOCKED` | A category draw is locked, so new entries cannot be placed in it. |
| 409 | `SCHEDULE_PUBLISHED` | The schedule is published, so new entries cannot be added. Postpone the tournament first. |
| 409 | `CONFLICT` | A withdrawal request is already waiting for the organizer / This withdrawal request was already decided / The schedule is published; entries can no longer be withdrawn / Registration is already open / Another manager already decided this refund / This refund was already decided and is read-only / ... |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | see section 1.5 |
| 413 | `PAYLOAD_TOO_LARGE` | The selected file is too large |
| 422 | `UNSUPPORTED_FILE` | Upload an image or PDF file |
| 422 | `VALIDATION_ERROR` | The refund cannot exceed the entry fee (`<amount>`) / Choose a closing time in the future / Registration must close before play starts / Set the new start and end dates / The new end date must be after the start date / State the reason for cancelling this category |

#### Responses by status code

**200 OK**: every handler is wrapped as `{ "data": <service result> }`, for example `POST /entries/:id/withdraw`. `GET /organizer/withdrawals` and `GET /organizer/refunds` return the service object directly (`{ data, meta }`). A refund row has the fields from `refunds` in `shapes.js`:
```json
{ "data": { "_id": "665f...", "type": "tournament", "registrationId": "665f...", "amount": 500, "refundedAmount": null, "currency": "PHP", "source": "withdrawal", "reason": "", "status": "pending", "...": "..." } }
```
**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["reason"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "Walkovers are recorded automatically when an entry withdraws. No manual confirmation is needed." } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Refund not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "A withdrawal request is already waiting for the organizer" } }
```
```json
{ "error": { "code": "CONFIRMATION_REQUIRED", "message": "Cancelling ends every entry. 2 paid entries move to the refund queue. Court blocks are released and the schedule is unpublished." } }
```
**413 Payload Too Large**
```json
{ "error": { "code": "PAYLOAD_TOO_LARGE", "message": "The selected file is too large" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "The new end date must be after the start date" } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.14 History, Reports and Audit

Endpoints:
- History: `GET /history/tournaments`, `GET /history/tournaments/:id`, `GET /history/tournaments/:id/categories/:catId/matches`
- Player records: `GET /players/me/record`, `GET /players/:id/record`
- Organizer: `GET /organizer/dashboard`
- Tournament: `GET /tournaments/:id/report`, `GET /tournaments/:id/exports/:kind` (CSV), `GET /tournaments/:id/audit`
- Editions: `PATCH /tournaments/:id/edition`

Success: every endpoint returns 200. Exports return `text/csv`.

| Status | code | message |
|---|---|---|
| 404 | `NOT_FOUND` | Completed tournament not found / Player not found |
| 409 | `CONFLICT` | Link a completed tournament as the previous edition / The previous edition cannot change after a draw is locked / This link would create a loop between editions |
| 422 | `VALIDATION_ERROR` | A tournament cannot be its own previous edition |

#### Responses by status code

**200 OK**: every handler is wrapped as `res.json(await handler(req))`, so the service returns `{ data, meta? }` itself. `GET /tournaments/:id/exports/:kind` returns CSV:
```
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename="<file>.csv"
```
**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["kind"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This tournament is outside your account scope" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Completed tournament not found" } }
```
**409 Conflict** (`PATCH /tournaments/:id/edition`; not in the planned table)
```json
{ "error": { "code": "CONFLICT", "message": "This link would create a loop between editions" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "A tournament cannot be its own previous edition" } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.15 Edit Locks

Endpoints: `POST /locks/:resource/:id`, `DELETE /locks/:resource/:id`

- **Lockable resources:** `court`, `booking`, `tournament`, `category`, `registration`, `payment`, `refund`, `tournament_refund`, `issue`, `staff`, `user`, `match`.
- **Success:**
  - `POST` returns 200 `{ "data": { "expiresAt", "serverNow", "ttlSeconds", "updatedAt" } }`. It takes the lock or renews it.
  - `DELETE` returns 204.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | This account cannot perform that action (the resource's authorize check fails) |
| 404 | `NOT_FOUND` | Resource not found |
| 409 | `RECORD_LOCKED` | `<Name>` is editing this record, with `details` (section 1.3) |

#### Responses by status code

**200 OK**: `POST /locks/:resource/:id`
```json
{ "data": { "expiresAt": "2026-11-28T10:05:00.000Z", "serverNow": "2026-11-28T10:00:00.000Z", "ttlSeconds": 300, "updatedAt": "2026-11-28T09:58:12.000Z" } }
```
**204 No Content**: `DELETE /locks/:resource/:id`. The body is empty.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["resource"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This account cannot perform that action" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Resource not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "RECORD_LOCKED", "message": "Ana Reyes is editing this record",
  "details": { "lockedBy": { "id": "665f...", "name": "Ana Reyes" }, "expiresAt": "2026-11-28T10:05:00.000Z", "serverNow": "2026-11-28T10:01:00.000Z", "remainingSeconds": 240 } } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.16 Resources (reviews, notifications, booking payments, refunds, issues, staff)

Endpoints:
- Reviews: `GET /reviews`, `/reviews/mine`, `/reviews/bookings`, `POST /reviews`, `PATCH /reviews/:id`
- Notifications: `GET /notifications`, `/notifications/unread-count`, `PATCH /notifications/:id`
- Payments: `GET|POST /payments`, `PATCH /payments/:id`, `POST /bookings/:id/payment/confirm`
- Refunds: `GET /refunds`, `PATCH /refunds/:id`
- Reports and issues: `GET /reports`, `GET|POST /issues`
- Staff: `PATCH /facility-staff/:id`, `GET|POST /staff`

Success: 201 for `POST /reviews`, `POST /payments`, `POST /bookings/:id/payment/confirm`, `POST /issues` and `POST /staff`. Everything else returns 200.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | You can only review your own booking |
| 404 | `NOT_FOUND` | Notification not found / Review not found / Resource not found / Refund request not found |
| 409 | `USE_ENTRY_PAYMENT` | Tournament entry payments are sent by players and confirmed on the Payments page |
| 409 | `CONFLICT` | Complete the booking before reviewing it / User is already staff / An administrator must provision the staff account first / Only active or inactive staff can be changed here / This booking cannot accept payment / This payment target already has an active payment / Refund exceeds the payment balance / Only pending refunds can be reviewed / ... (about 20 payment-ledger messages in `services/payments.js`) |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | see section 1.5 |

#### Responses by status code

**200 OK**: `GET /notifications/unread-count`
```json
{ "data": { "count": 3 } }
```
`GET /notifications` returns a paginated list of notification documents:
```json
{ "data": [ { "_id": "665f...", "userId": "665f...", "type": "booking", "channel": "in_app", "title": "Booking confirmed", "message": "...", "related": { "bookingId": "665f...", "registrationId": null, "tournamentId": null, "matchId": null, "umpireAssignmentId": null }, "actionUrl": "/player/bookings", "readAt": null, "createdAt": "..." } ], "meta": { "page": 1, "limit": 20, "total": 1 } }
```
**201 Created**
- `POST /reviews`:
```json
{ "data": { "_id": "665f...", "courtId": "665f...", "playerId": "665f...", "bookingId": "665f...", "rating": 5, "categoryRatings": { "court": 5, "lighting": 4, "facilities": 5 }, "comment": "Great", "helpfulVotes": 0, "createdAt": "..." } }
```
- `POST /issues`:
```json
{ "data": { "_id": "665f...", "courtId": null, "reportedBy": "665f...", "assignedTo": null, "title": "Net torn", "description": "...", "priority": "medium", "category": "facility", "status": "open", "createdAt": "...", "resolvedAt": null } }
```
- `POST /staff`:
```json
{ "data": { "_id": "665f...", "userId": "665f...", "status": "active", "createdAt": "...", "user": { "_id": "665f...", "email": "staff@example.com", "status": "active", "profile": { "firstName": "Ana", "lastName": "Reyes", "suffix": "" } } } }
```
- `POST /payments` and `POST /bookings/:id/payment/confirm` return `{ "data": <payment> }` (fields from `payments` in `shapes.js`).

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["rating"], "message": "Too big: expected number to be <=5" } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "You can only review your own booking" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Notification not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "Complete the booking before reviewing it" } }
```
```json
{ "error": { "code": "USE_ENTRY_PAYMENT", "message": "Tournament entry payments are sent by players and confirmed on the Payments page" } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.17 Staff Invitations

Endpoints: `GET /staff-invitations`, `POST /staff-invitations`, `PATCH /staff-invitations/:id`

Success: 201 for `POST`. Everything else returns 200.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | Only invitee can respond / Superadmin accounts must be provisioned separately |
| 404 | `NOT_FOUND` | Invitation not found / Resource not found |
| 409 | `CONFLICT` | Cannot invite yourself / Invitation already pending / Invitation expired / Invitation is no longer pending / User is already staff / Invitee account must be active / ... |
| 503 | `DELIVERY_FAILED` | Invitation email could not be sent. |
| 503 | `INTEGRATION_UNAVAILABLE` | Email delivery is not configured or is under maintenance. |

#### Responses by status code

**200 OK**: `GET /staff-invitations` returns a paginated list of invitation views.

**201 Created**: `POST /staff-invitations`
```json
{ "data": { "_id": "665f...", "inviteeId": "665f...", "invitedBy": "665f...", "status": "pending", "expiresAt": "2026-12-05T10:00:00.000Z", "respondedAt": null, "createdAt": "2026-11-28T10:00:00.000Z" } }
```
**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["inviteeId"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "Only invitee can respond" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Invitation not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "Invitation already pending" } }
```
**429** / **500**: see the global bodies in section 1.3.

**503 Service Unavailable** (not in the planned table)
```json
{ "error": { "code": "INTEGRATION_UNAVAILABLE", "message": "Email delivery is not configured or is under maintenance." } }
```

### 2.18 Google Drive

Endpoints: `GET /drive/status`, `GET /drive/connect`, `GET /drive/callback`, `DELETE /drive`, `POST /drive/reports`

Success:
- `GET /drive/status` returns 200.
- `GET /drive/connect` returns 302 to Google.
- `GET /drive/callback` returns 302 to `<frontend>/<workspace>/profile?drive=<status>`, or to `/auth/login` when there is no workspace.
- `DELETE /drive` returns 204.
- `POST /drive/reports` returns 201 `{ "data": { "folderUrl", "fileUrl" } }`.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | Origin and cross-site checks only (section 1.3) |
| 409 | `DRIVE_NOT_CONNECTED` | Connect Google Drive to save reports / Google Drive access expired. Connect Google Drive again. |
| 409 | `NOT_CONFIGURED` | Google OAuth is not configured |
| 413 | `PAYLOAD_TOO_LARGE` | Raw PDF over 10 MB. Body-parser `entity.too.large` returns the message `JSON body exceeds 100kb` even though the body is a PDF; see section 3 |
| 422 | `VALIDATION_ERROR` | Upload a PDF file |
| **502** | `DRIVE_UNAVAILABLE` | Google Drive rejected the request / Google did not return Drive access |
| 503 | `DRIVE_DISABLED` | Google Drive saving is disabled. |
| 503 | `PDF_REPORTS_DISABLED` | PDF reports are disabled. |

#### Responses by status code

**200 OK**: `GET /drive/status`
```json
{ "data": { "configured": true, "connected": false, "folderUrl": null } }
```
**201 Created**: `POST /drive/reports`
```json
{ "data": { "folderUrl": "https://drive.google.com/drive/folders/...", "fileUrl": "https://drive.google.com/file/d/.../view" } }
```
**204 No Content**: `DELETE /drive`. The body is empty.

**302 Found**: `GET /drive/connect` sends `Location` to Google OAuth. `GET /drive/callback` sends `Location` to `<frontend>/<workspace>/profile?drive=<status>`.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["filename"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**409 Conflict**
```json
{ "error": { "code": "DRIVE_NOT_CONNECTED", "message": "Connect Google Drive to save reports" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Upload a PDF file" } }
```
**429 Too Many Requests** / **500**: see the global bodies in section 1.3.

**502 Bad Gateway** (not in the planned table)
```json
{ "error": { "code": "DRIVE_UNAVAILABLE", "message": "Google Drive rejected the request" } }
```
**503 Service Unavailable**
```json
{ "error": { "code": "DRIVE_DISABLED", "message": "Google Drive saving is disabled." } }
```
```json
{ "error": { "code": "PDF_REPORTS_DISABLED", "message": "PDF reports are disabled." } }
```

### 2.19 Problems

Endpoints: `GET /problems`, `PATCH /problems/:kind/:id` (`kind` = `refund` or `issue`)

Success: every endpoint returns 200.

| Status | code | message |
|---|---|---|
| 404 | `NOT_FOUND` | Resource not found |
| 409 | `CONFLICT` | Problem cannot be changed from its current status |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | see section 1.3 |

#### Responses by status code

**200 OK**: `GET /problems` returns `{ "data": [...] }` with refund and issue rows. `PATCH /problems/:kind/:id` returns `{ "data": <updated refund or issue> }`.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["status"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This account cannot perform that action" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Resource not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "Problem cannot be changed from its current status" } }
```
**429** / **500**: see the global bodies in section 1.3.

### 2.20 Staff Reports

Endpoint: `GET /staff/reports/:type`

Success: 200. The body is CSV (`text/csv`, file `staff-<type>-report.csv`) or JSON depending on the request. Reports stop at 1000 rows and say so.

| Status | code | message |
|---|---|---|
| 422 | `INVALID_RANGE` | Start date must be before end date / Staff can report collections for the last `<n>` days only |
| 503 | `PDF_REPORTS_DISABLED` | Report exports are disabled. |

#### Responses by status code

**200 OK**: `GET /staff/reports/:type` returns either `{ "data": <report> }` or CSV:
```
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename="staff-<type>-report.csv"
```
**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["from"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This account cannot perform that action" } }
```
**404 Not Found**: only for an unknown path.
```json
{ "error": { "code": "NOT_FOUND", "message": "Endpoint not found" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "INVALID_RANGE", "message": "Start date must be before end date" } }
```
**429** / **500**: see the global bodies in section 1.3.

**503 Service Unavailable**
```json
{ "error": { "code": "PDF_REPORTS_DISABLED", "message": "Report exports are disabled." } }
```

### 2.21 Staff Verifications (`/api/staff`)

Endpoints:
- `GET /staff/verifications`, `POST /staff/verifications/:id/decision`
- `GET /staff/verifications/:id/documents`, `GET .../documents/:kind/url`, `GET .../documents/:docId/content`
- `GET /staff/change-requests`, `POST /staff/change-requests/:id/decision`

Success: every endpoint returns 200, including the decision POSTs.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | This document link is invalid or expired |
| 404 | `NOT_FOUND` | Verification request not found / Change request not found / Player not found / Document not found for this request / Document not uploaded yet |
| 409 | `CONFLICT` | Only pending verification requests can be decided / Only pending change requests can be decided / Only verified Tournament Players can have change requests decided / This request was already decided; refresh and retry / Could not issue a unique Tournament Player ID; try again |
| 409 | `DUPLICATE_IDENTITY` | Another verified player already has this name and birthdate. Reject this request as a possible duplicate. |
| 422 | `VALIDATION_ERROR` | Choose a valid rejection reason / This request has no usable name and birthdate |

> No module-specific 503 was found. It only comes from mail delivery failures in shared services.

#### Responses by status code

**200 OK**: `GET /staff/verifications` returns a list of verification requests. `POST /staff/verifications/:id/decision` returns 200 `{ "data": ... }`. `GET .../documents/:kind/url` returns `{ "data": { "url": "...", "expiresAt": "..." } }`.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["decision"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "This account cannot perform that action" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Verification request not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "DUPLICATE_IDENTITY", "message": "Another verified player already has this name and birthdate. Reject this request as a possible duplicate." } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Choose a valid rejection reason" } }
```
**429** / **500**: see the global bodies in section 1.3.

**503 Service Unavailable**: no route in this module throws 503 itself.

### 2.22 Administration (`/api/admin`, superadmin)

Endpoints:
- Users: `GET /admin/users`, `GET /admin/users/stats`, `PATCH|DELETE /admin/users/:id`
- Audit: `GET /admin/audit`
- Staff: `GET /admin/staff`, `POST /admin/staff/invite`, `PATCH /admin/staff/:id/status`
- Owners: `GET /admin/owners`, `POST /admin/owners/invite`, `PATCH /admin/owners/:id/status`
- Overview and reports: `GET /admin/tournaments`, `GET /admin/overview`, `GET /admin/reports`
- Recovery: `GET /admin/recovery-requests`, `POST /admin/recovery-requests/:id/decision`, `GET .../id/{url|content}`, `GET .../old-documents/...`

Success:
- 201 for `POST /admin/staff/invite` and `POST /admin/owners/invite`. Both return `{ data: { ...row, awaitingSetup: true } }`.
- 204 for `DELETE /admin/users/:id`.
- `GET /admin/reports` export returns CSV `platform-payments.csv`.
- Everything else returns 200.

| Status | code | message |
|---|---|---|
| 403 | `FORBIDDEN` | You cannot change your own account / You cannot delete your own account / Superadmin accounts must be provisioned separately / This document link is invalid or expired / This objection link is invalid or expired |
| 404 | `NOT_FOUND` | Resource not found / Recovery request not found / Old account not found / Recovery request or old account not found / Document not found / Document not uploaded yet |
| 409 | `CONFLICT` | Only pending requests can be decided / This request is no longer awaiting transfer / An account with this email already exists; change its roles instead / This account is already `<status>` / ... |
| 409 | `RECORD_LOCKED` / `STALE_RECORD` | user, staff and owner PATCH and DELETE |
| 422 | `INVALID_RANGE` | Start date must be before end date |
| 422 | `VALIDATION_ERROR` | Choose a valid decline reason / No verified account matches this name and birthdate; decline with a reason instead |
| 503 | `PDF_REPORTS_DISABLED` | Report exports are disabled. |
| 503 | `DELIVERY_FAILED` / `INTEGRATION_UNAVAILABLE` | invite email failures (`services/staff.js`) |

#### Responses by status code

**200 OK**: `GET /admin/users/stats`
```json
{ "data": { "total": 120, "owners": 1, "players": 100, "staff": 5, "organizers": 8 } }
```
`GET /admin/reports` export returns CSV (`platform-payments.csv`).

**201 Created**: `POST /admin/staff/invite`
```json
{ "data": { "_id": "665f...", "userId": "665f...", "status": "invited", "createdAt": "...", "user": { "_id": "665f...", "email": "staff@example.com", "status": "active", "profile": { "firstName": "Ana", "lastName": "Reyes", "suffix": "" }, "roles": ["staff"] }, "awaitingSetup": true } }
```
`POST /admin/owners/invite` returns `{ "data": { ...ownerRow, "awaitingSetup": true } }`.

**204 No Content**: `DELETE /admin/users/:id`. The body is empty.

**400 Bad Request**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [ { "path": ["roles"], "message": "..." } ] } }
```
**401 Unauthorized**
```json
{ "error": { "code": "UNAUTHENTICATED", "message": "Sign in to continue" } }
```
**403 Forbidden**
```json
{ "error": { "code": "FORBIDDEN", "message": "You cannot delete your own account" } }
```
**404 Not Found**
```json
{ "error": { "code": "NOT_FOUND", "message": "Resource not found" } }
```
**409 Conflict**
```json
{ "error": { "code": "CONFLICT", "message": "Only pending requests can be decided" } }
```
**422 Unprocessable Entity**
```json
{ "error": { "code": "INVALID_RANGE", "message": "Start date must be before end date" } }
```
**429** / **500**: see the global bodies in section 1.3.

**503 Service Unavailable**
```json
{ "error": { "code": "PDF_REPORTS_DISABLED", "message": "Report exports are disabled." } }
```

---

## 3. Where the code differs from the planned status tables

Postman tests should assert the **real** behavior below.

1. **Status codes the plan does not mention:**
   - 410 `UMPIRE_CODE_EXPIRED` (umpires)
   - 423 `UMPIRE_CODE_LOCKED` (umpires)
   - 502 `DRIVE_UNAVAILABLE` (drive)
   - 415 `UNSUPPORTED_MEDIA_TYPE` (any write)
   - 404 `Unknown integration.` (auth)
   - 422 in auth (signup role, integration credentials)
   - 503 in auth (Google, reCAPTCHA, mail, encryption key)
   - 302 in auth (Google OAuth)
2. **400 vs 422.** Schema and shape errors return 400 `VALIDATION_ERROR` with message `Invalid request` and a `details` array. Business-rule failures return 422, usually also coded `VALIDATION_ERROR` but with a specific message and no `details`. Bookings and courts business checks return 400, not 422.
3. **The health 503 body is `{ data: { status: "unavailable" } }`**, not the error envelope.
4. **201 vs 200.** Draws, withdrawals, staff verifications, problems and history never return 201, even on POST. The decision POSTs return 200.
5. **204 is planned for Profile but no profile route sends it.** The real 204 routes are:
   - `POST /auth/logout`
   - `DELETE /locks/:resource/:id`
   - `DELETE /tournaments/:id`, `DELETE /tournaments/:id/categories/:catId`
   - `DELETE /drive`
   - `DELETE /admin/users/:id`
6. **501 comes from one endpoint only:** `POST /tournaments/:id/registrations`.
7. **429 has three different codes:** `RATE_LIMITED` (limiter), `TOO_MANY_REQUESTS` (recovery, 3 per day), and `TOO_SOON` / `OTP_ATTEMPTS_EXCEEDED` / `ADMIN_PIN_LOCKED` (auth services).
8. **401 has two codes:** `UNAUTHENTICATED` (session or bad login) and `INVALID_UMPIRE_CODE` (umpire unlock).
9. **`AMOUNT_MISMATCH`** returns 409 on organizer review and 422 on player submit.
10. **A raw PDF over 10 MB on `/drive/reports`** gets 413 with the message `JSON body exceeds 100kb`. That message comes from the shared `entity.too.large` handler and is misleading.

---

## 4. Suggested Postman assertions

```js
// Any success
pm.test('status', () => pm.expect(pm.response.code).to.be.oneOf([200, 201]));
pm.test('data envelope', () => pm.expect(pm.response.json()).to.have.property('data'));

// Paginated list
pm.test('meta', () => {
  const { meta } = pm.response.json();
  pm.expect(meta).to.include.keys('page', 'limit', 'total');
});

// Specific error
pm.test('409 RECORD_LOCKED', () => {
  pm.response.to.have.status(409);
  const { error } = pm.response.json();
  pm.expect(error.code).to.eql('RECORD_LOCKED');
  pm.expect(error.details).to.include.keys('lockedBy', 'expiresAt', 'serverNow', 'remainingSeconds');
});

// Zod failure
pm.test('400 details', () => {
  pm.response.to.have.status(400);
  const { error } = pm.response.json();
  pm.expect(error.code).to.eql('VALIDATION_ERROR');
  pm.expect(error.details).to.be.an('array');
});
```

---

## Appendix A: Every `fail()` / `ApiError` in the server, by source file

Format: `STATUS CODE | message`. `${...}` marks a value filled in at runtime. Generated by a regex scan of `server/src`. Errors thrown with a non-literal code, and Zod messages, are not included.

```text
## app.js
  404 NOT_FOUND | Endpoint not found
## controllers/admin-recovery.js
  403 FORBIDDEN | This document link is invalid or expired
  403 FORBIDDEN | This objection link is invalid or expired
  404 NOT_FOUND | Document not found
  404 NOT_FOUND | Document not uploaded yet
  404 NOT_FOUND | Old account not found
  404 NOT_FOUND | Recovery request not found
  404 NOT_FOUND | Recovery request or old account not found
  409 CONFLICT | Only pending requests can be decided
  409 CONFLICT | This request is no longer awaiting transfer
  422 VALIDATION_ERROR | Choose a valid decline reason
  422 VALIDATION_ERROR | No verified account matches this name and birthdate; decline with a reason instead
## controllers/admin-verifications.js
  403 FORBIDDEN | This document link is invalid or expired
  404 NOT_FOUND | Change request not found
  404 NOT_FOUND | Document not found for this request
  404 NOT_FOUND | Document not uploaded yet
  404 NOT_FOUND | Player not found
  404 NOT_FOUND | Verification request not found
  409 CONFLICT | Could not issue a unique Tournament Player ID; try again
  409 CONFLICT | Only pending change requests can be decided
  409 CONFLICT | Only pending verification requests can be decided
  409 CONFLICT | Only verified Tournament Players can have change requests decided
  409 CONFLICT | This request was already decided; refresh and retry
  409 DUPLICATE_IDENTITY | Another verified player already has this name and birthdate. Reject this request as a possible duplicate.
  422 VALIDATION_ERROR | Choose a valid rejection reason
  422 VALIDATION_ERROR | This request has no usable name and birthdate
## controllers/auth.js
  400 CODE_REQUIRED | Enter the 6-digit code we emailed you.
  400 GOOGLE_EXPIRED | Google sign-up expired. Continue with Google again.
  401 UNAUTHENTICATED | Invalid credentials
  409 ACCOUNT_EXISTS | This account already exists. Sign in instead.
  409 CONFLICT | An account with this email already exists.
  409 PASSWORD_SET | Your account already has a password. Enter it to change it.
  503 GOOGLE_DISABLED | Google sign-in is unavailable.
## controllers/bookings.js
  403 FORBIDDEN | Only the booking player or arena staff may cancel
  404 NOT_FOUND | Court not found
  409 CONFLICT | Booking must be ${from} before ${action}
## controllers/courts.js
  400 VALIDATION_ERROR | Taking a court offline requires a reason
  400 VALIDATION_ERROR | Taking a court offline requires a statusNote
  404 NOT_FOUND | Court not found
  409 CONFLICT | This court has bookings or history. Set it offline instead of removing it.
## controllers/entries.js
  403 FORBIDDEN | Only player accounts can enter tournaments
  403 FORBIDDEN | Only the submitter can upload guest documents
  403 FORBIDDEN | This invite link is invalid, expired, or already used. Answer from My entries instead.
  404 NOT_FOUND | Category not found
  404 NOT_FOUND | Entry invite not found
  404 NOT_FOUND | Entry not found
  404 NOT_FOUND | Guest not found on this entry
  404 NOT_FOUND | Partner invite not found
  404 NOT_FOUND | Partner player account not found
  404 NOT_FOUND | Registrant player account not found
  404 NOT_FOUND | Tournament not found
  409 CATEGORY_FULL | This category is already full
  409 CHANGE_REQUEST_PENDING | You have a pending name/sex change request. New entries are blocked until it is decided.
  409 CONFLICT | Guest details are frozen once the entry is approved
  409 CONFLICT | Only cancelled or withdrawn entries can be removed
  409 CONFLICT | The entry changed; reload and try again
  409 CONFLICT | The invite changed; reload and try again
  409 CONFLICT | This category was cancelled and is no longer accepting entries
  409 CONFLICT | This entry can no longer be cancelled
  409 CONFLICT | This entry changed; reload and try again
  409 ENTRY_BLOCKED | You cannot be your own partner
  409 GUEST_ALREADY_ENTERED | This guest is already entered in this tournament. Ask them to use their account, or pick another player.
  409 GUEST_MATCHES_ACCOUNT | A player with this name and birthdate already has an account. Ask them to enter or accept the invite instead of registering as a guest.
  409 INVITE_DECIDED | This invite was already answered or expired
  409 INVITE_EXPIRED | This invite has expired
  409 INVITE_EXPIRED | This partner invite has expired
  409 PARTNER_CHANGE_PENDING | Your partner has a pending name/sex change request. Entries are blocked until it is decided.
  409 PARTNER_NOT_VERIFIED | Your partner must be a verified Tournament Player before you can invite them.
  409 REFUND_PENDING | This entry has a pending refund. Remove it after the refund is recorded.
  409 REGISTRANT_CHANGE_PENDING | The player you want to register has a pending name/sex change request. Entries are blocked until it is decided.
  409 REGISTRANT_NOT_VERIFIED | The player you want to register must be a verified Tournament Player.
  409 REGISTRATION_CLOSED | Registration has closed
  409 REGISTRATION_CLOSED | This category is no longer accepting entries
  422 VALIDATION_ERROR | Choose a file to upload
  422 VALIDATION_ERROR | Choose your relationship to the minor guest
  422 VALIDATION_ERROR | Enter the guest name and birthdate
  422 VALIDATION_ERROR | Enter the name and birthdate
  422 VALIDATION_ERROR | Guest players can only be registered for singles
  422 VALIDATION_ERROR | Registering another player is for singles only
  422 VALIDATION_ERROR | Select a partner account for doubles
  422 VALIDATION_ERROR | Singles entries do not take a partner
  422 VALIDATION_ERROR | Type at least 3 characters to search by name
## controllers/guest-documents.js
  404 NOT_FOUND | Entry not found
  404 NOT_FOUND | Guest document not found
## controllers/profile.js
  403 FORBIDDEN | This document belongs to another account
  403 FORBIDDEN | This document link is invalid or expired
  404 NOT_FOUND | Document not found
  404 NOT_FOUND | Document not uploaded yet
  409 BIRTHDATE_LOCKED | Birthdate cannot be changed. It is locked after verification review.
  409 DOCUMENT_LOCKED | Identity documents are locked after verification. Upload change-request proof instead.
  409 FIELD_LOCKED | Name, sex and birthdate are locked after verification. Use Request a change for name or sex corrections.
  422 VALIDATION_ERROR | Choose a file to upload
## controllers/recovery.js
  403 FORBIDDEN | This document link is invalid or expired
  404 NOT_FOUND | Recovery request not found
  422 VALIDATION_ERROR | Attach a photo of your valid ID
  422 VALIDATION_ERROR | Enter your name and birthdate
  429 TOO_MANY_REQUESTS | You can submit up to 3 recovery requests per email per day
## controllers/resources.js
  403 FORBIDDEN | You can only review your own booking
  404 NOT_FOUND | Notification not found
  404 NOT_FOUND | Resource not found
  404 NOT_FOUND | Review not found
  409 CONFLICT | An administrator must provision the staff account first
  409 CONFLICT | Complete the booking before reviewing it
  409 CONFLICT | Only active or inactive staff can be changed here
  409 CONFLICT | User is already staff
  409 USE_ENTRY_PAYMENT | Tournament entry payments are sent by players and confirmed on the Payments page
## controllers/results.js
  403 FORBIDDEN | Only the assigned umpire records a disqualification at the court.
## controllers/scheduling.js
  403 FORBIDDEN | You do not manage that tournament
## controllers/tournament-payments.js
  403 FORBIDDEN | Only the entry submitter can send the payment proof
  403 FORBIDDEN | This proof link is invalid or expired
  403 FORBIDDEN | You do not manage that tournament
  404 NOT_FOUND | Entry not found
  404 NOT_FOUND | Payment not found
  404 NOT_FOUND | Payment proof not found
  404 NOT_FOUND | Tournament not found
  422 VALIDATION_ERROR | Jersey sizes are not valid
## controllers/tournaments.js
  403 FORBIDDEN | This document link is invalid or expired
  403 FORBIDDEN | You do not manage that tournament
  403 FORBIDDEN | Your organizer account is for ${sport} tournaments
  404 NOT_FOUND | Active player account not found
  404 NOT_FOUND | Category not found
  404 NOT_FOUND | Document not found for this entry
  404 NOT_FOUND | Guest not found on this entry
  404 NOT_FOUND | No GCash QR uploaded for this tournament
  404 NOT_FOUND | No poster uploaded for this tournament
  404 NOT_FOUND | Registration not found
  404 NOT_FOUND | Tournament matches not found
  404 NOT_FOUND | Tournament not found
  409 CATEGORY_FULL | This category is already full
  409 CATEGORY_HAS_ENTRIES | Type, gender, age group and the birth-certificate rule cannot change after players have entered (${entered} ${entered === 1 ? 'entry' : 'entries'}).
  409 CONFLICT | A request is already pending
  409 CONFLICT | Active co-organizer assignment not found
  409 CONFLICT | Cannot remove yourself
  409 CONFLICT | Cannot transition from '${tournament.status}' to '${nextStatus}'
  409 CONFLICT | Categories can only be added to draft tournaments
  409 CONFLICT | Categories can only be edited before the tournament starts
  409 CONFLICT | Code is invalid, expired, or already redeemed
  409 CONFLICT | Could not issue a unique entry code; try again
  409 CONFLICT | Entry code collision; try again
  409 CONFLICT | Invitation missing or no longer active
  409 CONFLICT | Locked draw categories cannot be deleted
  409 CONFLICT | Locked draw categories cannot be edited
  409 CONFLICT | Only cancelled entries can be removed from this list
  409 CONFLICT | Only cancelled or completed tournaments can be archived
  409 CONFLICT | Only draft tournament categories can be deleted
  409 CONFLICT | Only draft tournaments can be deleted
  409 CONFLICT | Only draft tournaments can have their details edited
  409 CONFLICT | Only entries under review can be approved or rejected
  409 CONFLICT | Request is missing or already resolved
  409 CONFLICT | The category changed; reload and try again
  409 CONFLICT | The doubles partner has not accepted the invite yet
  409 CONFLICT | The slot limit cannot be below the ${held} entries already holding a slot.
  409 CONFLICT | This entry changed; reload and try again
  409 CONFLICT | This entry was already decided or changed; refresh and retry
  409 CONFLICT | Tournament changed; reload and retry
  409 CONFLICT | Tournament is already archived
  409 CONFLICT | Tournament is not archived
  409 CONFLICT | You already organize this tournament
  409 CONFLICT | You are already the main organizer
  409 CONFLICT | Your organizer sport is already set. Ask staff to change it
  409 GUEST_FROZEN | Guest details freeze once the entry is approved
  409 SCORING_LOCKED | The schedule is published.
  422 DOCUMENT_VERIFIED | These players are verified Tournament Players. Use an eligibility reason (age group, level, limit or partner) instead of an ID or birth-certificate reason.
  422 VALIDATION_ERROR | Add at least one category before publishing
  422 VALIDATION_ERROR | Choose a GCash QR image to upload
  422 VALIDATION_ERROR | Choose a poster image to upload
  422 VALIDATION_ERROR | Choose a valid rejection reason
  422 VALIDATION_ERROR | Choose which guest needs to fix their document
  422 VALIDATION_ERROR | Choose which player needs to fix their document
  422 VALIDATION_ERROR | Fields required before publishing: ${missing.join(', ')}
  422 VALIDATION_ERROR | This registration has no category to approve
## controllers/umpires.js
  404 NOT_FOUND | Published tournament live scores not found
## controllers/verification.js
  409 ALREADY_VERIFIED | This account is already a verified Tournament Player
  409 BIRTHDATE_LOCKED | Birthdate cannot be changed. It is locked after verification review.
  409 CONFLICT | Your verification changed; reload and try again
  409 IDENTITY_TAKEN | An account with this name and birthdate already exists. Log in to that account, reset its password, or open Settings > Recover account from a new signed-in account.
  409 NOT_VERIFIED | Only verified Tournament Players can request a name or sex change
  409 REQUEST_LIMIT | You can make up to ${MAX_CHANGE_REQUESTS_PER_MONTH} change requests per month
  409 REQUEST_PENDING | You already have a pending change request. New entries are blocked until it is decided.
  409 VERIFICATION_PENDING | Your verification is pending review. New entries are blocked until it is decided.
  422 MISSING_DOCUMENT | Upload ${missing.join(', ')} on Profile > Documents before submitting this change request.
  422 MISSING_DOCUMENT | Upload ${missing.join(', ')} on Profile > Documents before submitting verification.
  422 VALIDATION_ERROR | Change at least your name or sex
  422 VALIDATION_ERROR | Enter a reachable contact number
  422 VALIDATION_ERROR | Enter the new first and last name
  422 VALIDATION_ERROR | Enter your first and last name as shown on your ID
  422 VALIDATION_ERROR | Enter your name and birthdate
  422 VALIDATION_ERROR | Select a valid birthdate
## controllers/withdrawals.js
  403 FORBIDDEN | Walkovers are recorded automatically when an entry withdraws. No manual confirmation is needed.
## data/rows.js
  409 CONFLICT | ${model.modelName} ${id} does not exist
## middleware/auth.js
  401 UNAUTHENTICATED | Sign in to continue
## middleware/authorization.js
  403 FORBIDDEN | This arena is outside your account scope
  403 FORBIDDEN | This tournament is outside your account scope
## middleware/edit-lock.js
  409 STALE_RECORD | This record changed since you opened it. Reload it and try again.
## middleware/recaptcha.js
  400 RECAPTCHA_REQUIRED | Complete the reCAPTCHA check to continue.
  403 RECAPTCHA_FAILED | reCAPTCHA verification failed. Please try again.
  503 RECAPTCHA_UNAVAILABLE | reCAPTCHA verification is unavailable. Please try again.
## middleware/require-role.js
  403 FORBIDDEN | This account cannot perform that action
## middleware/security.js
  403 FORBIDDEN | Cross-site writes are not allowed
  403 FORBIDDEN | Request origin is not allowed
  415 UNSUPPORTED_MEDIA_TYPE | Use Content-Type: application/json
## routes/admin.js
  403 FORBIDDEN | Superadmin accounts must be provisioned separately
  403 FORBIDDEN | You cannot change your own account
  403 FORBIDDEN | You cannot delete your own account
  404 NOT_FOUND | Resource not found
  422 INVALID_RANGE | Start date must be before end date
  503 PDF_REPORTS_DISABLED | Report exports are disabled.
## routes/auth.js
  400 VALIDATION_ERROR | This integration has no credentials to configure.
  404 NOT_FOUND | Unknown integration.
  409 ACCESS_AT_RISK | Google-only users must set passwords through verified email recovery before disabling Google.
  409 NOT_CONFIGURED | Configure ${key} before enabling it.
  409 NOT_CONFIGURED | Configure Google OAuth before enabling it.
  422 INCOMPLETE_CREDENTIALS | Enter every credential for this integration, or reset it to the server defaults.
  422 VALIDATION_ERROR | Only players and court owners may sign up
## routes/drive.js
  422 VALIDATION_ERROR | Upload a PDF file
  503 DRIVE_DISABLED | Google Drive saving is disabled.
  503 PDF_REPORTS_DISABLED | PDF reports are disabled.
## routes/entries.js
  422 UNSUPPORTED_FILE | Upload an image or PDF file
## routes/profile-pictures.js
  403 FORBIDDEN | This picture link is invalid or expired
## routes/profile.js
  422 UNSUPPORTED_FILE | Upload an image or PDF file
## routes/staff-reports.js
  503 PDF_REPORTS_DISABLED | Report exports are disabled.
## routes/tournament-payments.js
  422 UNSUPPORTED_FILE | Upload an image or PDF file
## routes/tournaments.js
  422 INVALID_IMAGE | Choose a JPG, PNG or WebP image
## routes/withdrawals.js
  422 UNSUPPORTED_FILE | Upload an image or PDF file
## security/integration-secrets.js
  503 INTEGRATION_SECRET_ENCRYPTION_UNAVAILABLE | Set CONFIG_ENCRYPTION_KEY_HEX on the server before saving custom integration secrets.
## services/auth.js
  400 INVALID_PASSWORD | Your current password is incorrect.
  400 SAME_PASSWORD | Choose a password you are not using now.
## services/bookings.js
  400 VALIDATION_ERROR | Book a future slot of 30–480 whole minutes
  400 VALIDATION_ERROR | Choose a future slot of 30–480 whole minutes
  403 FORBIDDEN | Online bookings cannot be moved by staff. Ask the player to cancel and rebook.
  404 NOT_FOUND | No active member with that email
  409 CONFLICT | Court is closed for that time
  409 CONFLICT | Court is unavailable
  409 CONFLICT | Court pricing is not configured
  409 CONFLICT | Only pending or confirmed bookings may be cancelled
  409 CONFLICT | Only pending or confirmed bookings may be rescheduled
  409 CONFLICT | This change alters the price of a booking with a recorded payment. Cancel and rebook it instead.
  409 CONFLICT | This court is already booked during that time
  409 TOURNAMENT_BLOCKED | No courts available - tournament ongoing
## services/draws.js
  404 NOT_FOUND | Active entry not found
  404 NOT_FOUND | Category not found
  404 NOT_FOUND | Locked draw not found
  404 NOT_FOUND | Tournament not found
  409 CONFIRMATION_REQUIRED | Confirm lock: registrationOpen=${registrationOpen}, pendingPayments=${paymentWarnings}
  409 CONFIRMATION_REQUIRED | Regenerating replaces the current draft draw
  409 CONFIRMATION_REQUIRED | Reset removes scheduled or started match data
  409 CONFLICT | Both entries must already be in the current draw
  409 CONFLICT | Draw changed; reload and retry
  409 CONFLICT | Draw is already locked
  409 CONFLICT | Draws are available only for open, closed, or ongoing tournaments
  409 CONFLICT | Generate a draw before locking
  409 CONFLICT | Locked draws cannot be moved
  409 CONFLICT | Locked draws cannot be regenerated
  409 CONFLICT | Locked draws cannot be seeded
  409 CONFLICT | No existing draw to regenerate
  409 CONFLICT | Schedule changed; reload and retry
  409 CONFLICT | Seed already assigned
  422 VALIDATION_ERROR | At least 2 active entries are required
  422 VALIDATION_ERROR | Choose two different active entries
  422 VALIDATION_ERROR | Double elimination needs at least 3 active entries
  422 VALIDATION_ERROR | Seed must be between 1 and ${activeCount}
  422 VALIDATION_ERROR | Seeds must be unique numbers from 1 to active entry count
  422 VALIDATION_ERROR | The ${entries.length} active entries cannot form brackets of 4 to 5. Change the entry count or choose an elimination format.
## services/drive.js
  409 DRIVE_NOT_CONNECTED | Connect Google Drive to save reports
  409 DRIVE_NOT_CONNECTED | Google Drive access expired. Connect Google Drive again.
  409 NOT_CONFIGURED | Google OAuth is not configured
  502 DRIVE_UNAVAILABLE | Google Drive rejected the request
  502 DRIVE_UNAVAILABLE | Google did not return Drive access
## services/edit-locks.js
  403 FORBIDDEN | This account cannot perform that action
  404 NOT_FOUND | Resource not found
  409 RECORD_LOCKED | ${name} is editing this record
## services/editions.js
  409 CONFLICT | Link a completed tournament as the previous edition
  409 CONFLICT | The previous edition cannot change after a draw is locked
  409 CONFLICT | This link would create a loop between editions
  422 VALIDATION_ERROR | A tournament cannot be its own previous edition
## services/guest-documents.js
  403 FORBIDDEN | This document link is invalid or expired
  404 NOT_FOUND | Entry not found
  404 NOT_FOUND | Guest document not found
## services/history.js
  404 NOT_FOUND | Completed tournament not found
  404 NOT_FOUND | Player not found
## services/integration-confirmation.js
  400 INVALID_OTP | The confirmation code is invalid or expired.
  400 INVALID_PASSWORD | Your account password is incorrect.
  400 SAME_PIN | Choose a PIN you are not using now.
  403 CONFIRMATION_REQUIRED | Confirm this change with the email code and admin PIN first.
  403 CONFIRMATION_REQUIRED | Enter the email code first.
  403 CONFIRMATION_REQUIRED | Resetting to defaults needs a new email code and the admin PIN.
  403 CONFIRMATION_REQUIRED | Verify the code sent to your email first.
  403 INVALID_PIN | The admin PIN is incorrect.
  409 ADMIN_PIN_NOT_SET | Create your admin PIN first.
  429 ADMIN_PIN_LOCKED | Too many incorrect PINs. Try again after ${pin.lockedUntil.toLocaleTimeString('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' })}.
  429 ADMIN_PIN_LOCKED | Too many incorrect PINs. Your PIN is locked for 15 minutes; then verify with a new email code.
  429 OTP_ATTEMPTS_EXCEEDED | Too many incorrect codes. Request a new one.
  503 CONFIRMATION_UNAVAILABLE | Configure the Brevo API key and sender before changing integrations.
  503 DELIVERY_FAILED | Could not send the confirmation code.
## services/integration-verification.js
  503 VERIFICATION_UNAVAILABLE | Brevo could not check these credentials. Try again.
  503 VERIFICATION_UNAVAILABLE | Could not reach ${provider} to check these credentials. Try again.
## services/password-recovery.js
  400 INVALID_RESET | This reset code is invalid or expired.
  503 DELIVERY_FAILED | Password recovery is temporarily unavailable.
  503 INTEGRATION_UNAVAILABLE | Password recovery is currently unavailable or under maintenance.
## services/payments.js
  404 NOT_FOUND | Refund request not found
  409 CONFLICT | A cancelled booking cannot be paid
  409 CONFLICT | A paid booking must have a paid ledger entry before cancellation
  409 CONFLICT | A withdrawn registration cannot be paid
  409 CONFLICT | No pending payment remains to confirm
  409 CONFLICT | Only approved linked refunds can be processed
  409 CONFLICT | Only pending payments can be confirmed or failed
  409 CONFLICT | Only pending refunds can be reviewed
  409 CONFLICT | Payment changed; retry the refund
  409 CONFLICT | Refund exceeds the payment balance
  409 CONFLICT | Refund is not linked to a payment
  409 CONFLICT | The booking has no amount snapshot
  409 CONFLICT | The payment booking no longer exists
  409 CONFLICT | The payment is not refundable
  409 CONFLICT | The payment registration no longer exists
  409 CONFLICT | The payment target has no amount snapshot
  409 CONFLICT | This booking cannot accept payment
  409 CONFLICT | This booking payment cannot be changed
  409 CONFLICT | This booking payment has already changed
  409 CONFLICT | This payment has no refundable balance
  409 CONFLICT | This payment target already has an active payment
  409 CONFLICT | This registration cannot accept payment
## services/pickleball/results.js
  404 NOT_FOUND | Match not found
  409 CONFLICT | ${sportOf(tournament)} results are recorded by the court umpire
  409 CONFLICT | A ${match.status} match cannot take a result
  409 CONFLICT | Both sides must be known before recording a result
  409 CONFLICT | Only a completed match can be edited
  409 OUT_OF_ORDER | This match changed since you opened it. Reload and try again.
  409 RESULTS_LOCKED | Tournament results are locked
  409 RESULT_EXISTS | This match already has a result. Edit it instead.
  422 VALIDATION_ERROR | Best of ${format.gamesPerMatch} has at most ${format.gamesPerMatch} games
## services/problems.js
  404 NOT_FOUND | Resource not found
  409 CONFLICT | Problem cannot be changed from its current status
## services/profile-pictures.js
  403 FORBIDDEN | This profile picture is outside your account scope
  403 FORBIDDEN | You cannot change this profile picture
  404 NOT_FOUND | Player not found
  413 PAYLOAD_TOO_LARGE | Choose an image of 5 MB or less
  422 INVALID_PICTURE | Choose a JPG, PNG or WebP image
  422 INVALID_PICTURE | Choose a readable JPG, PNG or WebP image
## services/psgc.js
  422 INVALID_ADDRESS | Select a valid barangay for the city or municipality
  422 INVALID_ADDRESS | Select a valid city or municipality for the province
  422 INVALID_ADDRESS | Select a valid province for the region
  422 INVALID_ADDRESS | Select a valid region
## services/refunds.js
  403 FORBIDDEN | This proof link is invalid or expired
  404 NOT_FOUND | Refund not found
  404 NOT_FOUND | Refund proof not found
  409 CONFLICT | Another manager already decided this refund
  409 CONFLICT | This refund was already decided and is read-only
  422 VALIDATION_ERROR | The refund cannot exceed the entry fee (${formatMoney(refund.amount, refund.currency)})
## services/results.js
  404 NOT_FOUND | Active entry not found in this category
  404 NOT_FOUND | Locked draw not found
  404 NOT_FOUND | Tournament not found
  409 CONFIRMATION_REQUIRED | ${unfinished.length} categor${unfinished.length === 1 ? 'y is' : 'ies are'} not finished. Confirm to complete anyway.
  409 CONFIRMATION_REQUIRED | Disqualifying keeps played results. Unplayed matches become walkovers for the opponents, including later knockout matches once their slots resolve.
  409 CONFLICT | A match is still live. Finish or record it before completing the tournament.
  409 CONFLICT | Entry changed; reload and retry
  409 CONFLICT | Finish or record the live match of this entry first
  409 CONFLICT | Only closed or ongoing tournaments can be completed
  409 CONFLICT | Tournament changed; reload and retry
  409 CONFLICT | Tournament is already completed
  409 DOWNSTREAM_STARTED | This correction changes later knockout matches that have already started or have scores. Confirm "reset downstream matches" to clear them.
  409 RESULTS_LOCKED | Results are locked because the tournament is completed
## services/scheduling.js
  404 NOT_FOUND | Active tournament court not found
  404 NOT_FOUND | Booking court not found
  404 NOT_FOUND | Published schedule not found
  404 NOT_FOUND | Scheduled match not found
  404 NOT_FOUND | Tournament not found
  409 BOOKING_BLOCK_CONFLICT | Existing booking overlaps tournament match ${matchId}
  409 CONFLICT | Both matches need a schedule
  409 CONFLICT | Choose an unlocked scheduled match
  409 CONFLICT | Choose two unlocked scheduled matches
  409 CONFLICT | Lock at least one category draw before generating a schedule
  409 CONFLICT | Locked matches stay where they are
  409 CONFLICT | Match is outside this court’s availability window
  409 CONFLICT | No played matches are ready to publish
  409 CONFLICT | Only matches from locked draws can be scheduled
  409 CONFLICT | Place at least one match before publishing
  409 CONFLICT | Published schedule settings cannot be changed
  409 CONFLICT | Schedule changed; reload and retry
  409 CONFLICT | Schedule is already published
  409 CONFLICT | Schedule settings changed; reload and retry
  409 CONFLICT | Set the booking link before scheduling this court
  409 CONFLICT | This change would displace a locked or published match
  409 CONFLICT | This option no longer improves the fit
  409 CONFLICT | Tournament court slot is already blocked
  409 CONFLICT | Tournament is not schedulable in its current status
  409 CONFLICT | Use Schedule remaining for a published schedule
  409 NO_SLOT_AVAILABLE | No free slot fits this match without breaking another placed match.
  409 SCHEDULE_CONFLICTS | Change creates ${conflicts.length} schedule conflict(s)
  409 SCHEDULE_CONFLICTS | Resolve ${conflicts.length} schedule conflict(s) before publishing
  409 SCHEDULE_CONFLICTS | Swap creates schedule conflicts
  409 UNSCHEDULED | ${unscheduled.length} matches still need a time
  422 VALIDATION_ERROR | Choose a tournament date or its next day
  422 VALIDATION_ERROR | Court availability windows cannot overlap
  422 VALIDATION_ERROR | Court window end must follow its start
## services/signup-verification.js
  400 CODE_REQUIRED | Enter the 6-digit code we emailed you.
  400 INVALID_CODE | This code is invalid or expired.
  409 CONFLICT | An account with this email already exists.
  429 TOO_SOON | Wait a minute before requesting another code.
  503 DELIVERY_FAILED | We could not send the code. Please try again later.
## services/sports.js
  409 LIVE_SCORING_DISABLED | Pickleball matches are not scored live. Enter the final result after the match.
  422 VALIDATION_ERROR | Best of 5 is available for pickleball tournaments
  422 VALIDATION_ERROR | Double elimination is available for pickleball tournaments
  422 VALIDATION_ERROR | Pickleball games are played to 11, 15 or 21 points
## services/staff-reports.js
  422 INVALID_RANGE | Staff can report collections for the last ${REVENUE_DAYS} days only
  422 INVALID_RANGE | Start date must be before end date
## services/staff.js
  403 FORBIDDEN | Only invitee can respond
  403 FORBIDDEN | Superadmin accounts must be provisioned separately
  404 NOT_FOUND | Invitation not found
  404 NOT_FOUND | Resource not found
  409 CONFLICT | An account with this email already exists; change its roles instead
  409 CONFLICT | Cannot invite yourself
  409 CONFLICT | Invitation already pending
  409 CONFLICT | Invitation expired
  409 CONFLICT | Invitation is no longer pending
  409 CONFLICT | Invitee account is not active
  409 CONFLICT | Invitee account must be active
  409 CONFLICT | Only active or inactive accounts can be changed here
  409 CONFLICT | This account is already ${status}
  409 CONFLICT | This account is inactive; activate it before resending the invite
  409 CONFLICT | User is already staff
  503 DELIVERY_FAILED | Invitation email could not be sent.
  503 INTEGRATION_UNAVAILABLE | Email delivery is not configured or is under maintenance.
## services/tournament-payments.js
  404 NOT_FOUND | Tournament not found
  409 ALREADY_DECIDED | This entry was already decided
  409 ALREADY_DECIDED | This payment proof was already decided
  409 ALREADY_DECIDED | This payment proof was already decided or is no longer waiting
  409 AMOUNT_MISMATCH | The amount on this proof is not exact; reject it with a reason instead
  409 CONFLICT | This entry changed or its deadline passed; reload and try again
  409 CONFLICT | This entry changed or its payment deadline passed
  409 CONFLICT | This entry is not awaiting an unpaid payment
  409 DUPLICATE_REFERENCE | This reference number was already recorded
  409 DUPLICATE_REFERENCE | This reference number was already submitted
  409 PAYMENT_PENDING | A payment proof for this entry is already waiting for review
  422 AMOUNT_MISMATCH | The amount must match the entry amount exactly: PHP ${Number(entry.amount).toLocaleString('en-PH')}
  422 JERSEY_NOT_OFFERED | This tournament does not offer jerseys
  422 PROOF_REQUIRED | Upload a screenshot or receipt of the payment
  422 VALIDATION_ERROR | Choose one jersey size for each player in this entry
## services/umpires.js
  401 INVALID_UMPIRE_CODE | Court code is incorrect
  403 FORBIDDEN | Another umpire owns this match
  403 FORBIDDEN | The organizer must assign you to this match
  403 FORBIDDEN | This court has no active umpire assignment for your account
  403 FORBIDDEN | Unlock this court with its code first
  404 NOT_FOUND | Active tournament court not found
  404 NOT_FOUND | Active umpire assignment not found
  404 NOT_FOUND | Match is not assigned to you for this Manila day
  404 NOT_FOUND | Match not found
  404 NOT_FOUND | Published match not found
  404 NOT_FOUND | Published tournament live scores not found
  404 NOT_FOUND | Registered player not found
  404 NOT_FOUND | Tournament court not found
  404 NOT_FOUND | Umpire assignment not found
  404 NOT_FOUND | Umpire invitation not found
  409 CONFIRMATION_REQUIRED | Played results stand. Confirm that remaining matches become walkovers for the opponents.
  409 CONFLICT | Assign a court before generating a code
  409 CONFLICT | Both entries must be known before recording a result
  409 CONFLICT | Both match entries must be resolved before starting
  409 CONFLICT | Choose a pending or live match with both sides known
  409 CONFLICT | Code attempts changed; retry
  409 CONFLICT | Code changed or expired; reload your umpire assignments
  409 CONFLICT | Coin toss is already recorded
  409 CONFLICT | Court umpire assignment changed; reload
  409 CONFLICT | Default timer cannot start for this match
  409 CONFLICT | Default timer is already running
  409 CONFLICT | Invitation is expired or no longer available
  409 CONFLICT | Invitation is no longer available
  409 CONFLICT | Match cannot be started in its current status
  409 CONFLICT | Match changed; reload before assigning its umpire
  409 CONFLICT | Match changed; reload before clearing its umpire
  409 CONFLICT | Match umpire changed; reload before sending the code
  409 CONFLICT | No active umpire assignment to revoke
  409 CONFLICT | No default timer is running for this match
  409 CONFLICT | No point is available to undo
  409 CONFLICT | Only a match that has not started can be unassigned
  409 CONFLICT | Only a partially absent doubles side can play on with an organizer override
  409 CONFLICT | Only a scheduled match can resume after the timer
  409 CONFLICT | Only a scheduled or live match can take an umpire
  409 CONFLICT | Only completed matches can be corrected
  409 CONFLICT | Only the active umpire may score this live match
  409 CONFLICT | Past-day umpire codes cannot be regenerated
  409 CONFLICT | Record the coin toss before scoring
  409 CONFLICT | Resolve both match entries before the coin toss
  409 CONFLICT | Resolve the default timer before changing the umpire
  409 CONFLICT | Revoke the assignment before removing it
  409 CONFLICT | Score state is not initialized
  409 CONFLICT | Start and coin toss must happen before retirement
  409 CONFLICT | The default timer has already ended
  409 CONFLICT | The match changed; reload and try again
  409 CONFLICT | The scoring rules have not determined a match winner
  409 CONFLICT | The umpire must accept the invitation first
  409 CONFLICT | This court already has an umpire assigned for that day
  409 CONFLICT | This player is already invited as an umpire
  409 CONFLICT | This umpire has a live match and cannot be removed
  409 CONFLICT | This umpire has scores on record and cannot be removed
  409 CONFLICT | Tournament is no longer accepting umpire assignments
  409 CONFLICT | Umpire assignment changed; reload
  409 CONFLICT | Umpire assignment changed; reload and retry
  409 CONFLICT | Umpire assignment is no longer active
  409 CONFLICT | Umpire invitation changed; reload
  409 CONFLICT | Use result correction for a completed match
  409 DEFAULT_TIMER_RUNNING | Wait for the ${minutes}-minute defaulting time
  409 ELIMINATION_CONFIRMATION_REQUIRED | Confirm the player is eliminated before assigning them
  409 ELIMINATION_CONFIRMATION_REQUIRED | Confirm the player is eliminated before reassigning them
  409 MATCH_NOT_DUE | Default timer starts at scheduled match time
  409 MATCH_START_TOO_EARLY | Match can start at ${earliestStart.toISOString()}
  409 OUT_OF_ORDER | Match changed. Reload before correcting the result.
  409 OUT_OF_ORDER | Match changed. Reload before starting.
  409 OUT_OF_ORDER | Score changed on the server. Reload the score and retry.
  409 PLAYER_MATCH_IN_PROGRESS | You cannot officiate while one of your matches is in progress
  409 PLAYER_MATCH_OVERLAP | You have another match scheduled at this time
  409 RESULTS_LOCKED | Tournament results are locked
  409 UMPIRE_CODE_EXPIRED | Court day is past tournament end
  409 UMPIRE_INELIGIBLE | Player has a match in progress or an overlapping match
  409 UMPIRE_INELIGIBLE | Player is not eligible for this court day
  409 UMPIRE_INELIGIBLE | Player still has unplayed matches
  409 UMPIRE_INELIGIBLE | Players with entries may officiate from the day after their last match
  409 UMPIRE_NOT_ASSIGNED | This umpire is not assigned to a court yet
  410 UMPIRE_CODE_EXPIRED | Umpire code expired
  410 UMPIRE_CODE_EXPIRED | Umpire code expired for this Manila court day
  422 VALIDATION_ERROR | Absent players must match the selected side
  422 VALIDATION_ERROR | An absent player is not in this match
  422 VALIDATION_ERROR | Choose a side with a known entry for the absent player
  422 VALIDATION_ERROR | Choose absent side A, B, or both
  422 VALIDATION_ERROR | Choose both a court and a day, or neither for a pool invite
  422 VALIDATION_ERROR | Choose the winner side for this outcome
  422 VALIDATION_ERROR | Correction needs a reason
  422 VALIDATION_ERROR | Court is not available on this Manila day
  422 VALIDATION_ERROR | Disqualification needs a reason
  422 VALIDATION_ERROR | Retirement needs a reason
  422 VALIDATION_ERROR | Select the assigned umpire to send their code
  422 VALIDATION_ERROR | The absent player is not on that side
  422 VALIDATION_ERROR | The match needs a court and a time first
  422 VALIDATION_ERROR | The match needs a time first
  422 VALIDATION_ERROR | The umpire is assigned to a different Manila day
  422 VALIDATION_ERROR | Use one format for absent players
  423 UMPIRE_CODE_LOCKED | Umpire code is locked during its cool-down
## services/withdrawals.js
  403 FORBIDDEN | This tournament is outside your account scope
  403 FORBIDDEN | Walkovers are recorded automatically when an entry withdraws. No manual confirmation is needed.
  404 NOT_FOUND | Category not found
  404 NOT_FOUND | Entry not found
  409 CANCELLATION_CLOSED | Entries can only be cancelled before the tournament day
  409 CONFIRMATION_REQUIRED | Cancelling ends every entry in this category. ${paidEntries.length} paid entr${paidEntries.length === 1 ? 'y moves' : 'ies move'} to the refund queue.
  409 CONFIRMATION_REQUIRED | Cancelling ends every entry. ${paidEntries.length} paid entr${paidEntries.length === 1 ? 'y moves' : 'ies move'} to the refund queue. Court blocks are released and the schedule is unpublished.
  409 CONFLICT | A match is live. Finish or record it first.
  409 CONFLICT | A withdrawal request is already waiting for the organizer
  409 CONFLICT | An entry changed during cancellation; retry
  409 CONFLICT | Cannot change a ${tournament.status} tournament to ${nextStatus}
  409 CONFLICT | Categories can only be cancelled while the tournament is live
  409 CONFLICT | Locked draw categories cannot be cancelled
  409 CONFLICT | Only active entries of a locked draw can be handled as late entries
  409 CONFLICT | Only active or payment-submitted entries can be withdrawn here
  409 CONFLICT | Only approved, payment-submitted or active entries can be cancelled here
  409 CONFLICT | Registration cannot reopen on a ${tournament.status} tournament
  409 CONFLICT | Registration is already open
  409 CONFLICT | The category changed; reload and try again
  409 CONFLICT | The entry changed; reload and try again
  409 CONFLICT | The schedule is published; entries can no longer be withdrawn
  409 CONFLICT | This category already has scheduled matches
  409 CONFLICT | This category is already cancelled
  409 CONFLICT | This entry has a match in progress
  409 CONFLICT | This entry has a match in progress. Withdraw after the match ends.
  409 CONFLICT | This entry is already in the draw
  409 CONFLICT | This tournament no longer accepts entry changes
  409 CONFLICT | This tournament no longer accepts withdrawals
  409 CONFLICT | This withdrawal request was already decided
  409 CONFLICT | Tournament changed; reload and retry
  409 DRAW_HAS_SCORES | The draw cannot be reset: ${scored.length} match${scored.length === 1 ? ' has' : 'es have'} a score or result.
  409 DRAW_LOCKED | A category draw is locked, so new entries cannot be placed in it.
  409 SCHEDULE_PUBLISHED | The schedule is published, so new entries cannot be added. Postpone the tournament first.
  422 VALIDATION_ERROR | Choose a closing time in the future
  422 VALIDATION_ERROR | Registration must close before play starts
  422 VALIDATION_ERROR | Set the new start and end dates
  422 VALIDATION_ERROR | State the reason for cancelling this category
  422 VALIDATION_ERROR | The new end date must be after the start date
## utils/http.js
  404 NOT_FOUND | Resource not found
```
