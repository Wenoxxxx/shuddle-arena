# II. Endpoints

The following are the detailed endpoints of the Shuddle Arena API, including the HTTP method of each call, its parameters, configuration, request and response. All paths are relative to the base URL `http://localhost:4000/api`.

## 2.1 AUTHENTICATION AND GENERAL MODULE API

### 2.1.1 Module Description

The Shuddle Arena system provides endpoints for user authentication, session control and secure account operations. These include endpoints for account sign-up with email verification codes, email and password login, Google sign-in and sign-up, retrieving the signed-in user's identity, changing and resetting passwords, Superadmin one-time code (OTP) and admin PIN confirmation, and session termination. Each endpoint keeps access secure through server-side session cookies, checks every input against a strict Zod schema, and protects sign-in and recovery with rate limits and Google reCAPTCHA. The module also includes public endpoints that tell the frontend which integrations are enabled (Google sign-in, reCAPTCHA, Leaflet maps). The API returns clear response codes: 200 (OK) for successful operations, 201 (Created) for new accounts, 204 (No Content) for logout, 400 (Bad Request) for invalid input, 401 (Unauthorized) for a missing or expired session or wrong credentials, 403 (Forbidden) for insufficient permissions, a failed reCAPTCHA or a missing confirmation, 409 (Conflict) for an email that is already registered, 429 (Too Many Requests) when a rate limit is reached, and 500 (Internal Server Error) for unexpected server problems.

The API has the following endpoints:

```
GET    http://localhost:4000/api/health
GET    http://localhost:4000/api/auth/google/status
GET    http://localhost:4000/api/auth/recaptcha
GET    http://localhost:4000/api/auth/leaflet
GET    http://localhost:4000/api/auth/integrations/status
POST   http://localhost:4000/api/auth/email-available
POST   http://localhost:4000/api/auth/signup/request-code
POST   http://localhost:4000/api/auth/signup
POST   http://localhost:4000/api/auth/login
GET    http://localhost:4000/api/auth/me
POST   http://localhost:4000/api/auth/logout
GET    http://localhost:4000/api/auth/google
GET    http://localhost:4000/api/auth/google/callback
GET    http://localhost:4000/api/auth/google/pending
POST   http://localhost:4000/api/auth/google/request-code
POST   http://localhost:4000/api/auth/google/verify-code
POST   http://localhost:4000/api/auth/google/complete
POST   http://localhost:4000/api/auth/change-password/request-code
POST   http://localhost:4000/api/auth/change-password
POST   http://localhost:4000/api/auth/forgot-password
POST   http://localhost:4000/api/auth/reset-password
GET    http://localhost:4000/api/auth/recovery/objection/:id
POST   http://localhost:4000/api/auth/integrations/request-otp
POST   http://localhost:4000/api/auth/integrations/verify-otp
POST   http://localhost:4000/api/auth/integrations/verify-pin
GET    http://localhost:4000/api/auth/admin-pin
PUT    http://localhost:4000/api/auth/admin-pin
```

#### Response codes of this API

All errors use the same format:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Readable explanation", "details": [{ "path": "email", "message": "Invalid email" }] } }
```

| Code | Message | Description |
|---|---|---|
| 503 | Service Unavailable | A required service is not configured or failed: email delivery, reCAPTCHA, Google sign-in, or the database. |
| 500 | Internal Server Error | The server encountered an unexpected condition that prevented it from fulfilling the request. Internal details are not returned. |
| 429 | Too Many Requests | The client sent too many requests within a certain period. Clients should honor the `Retry-After` header. |
| 422 | Unprocessable Entity | The request was well-formed but not allowed, such as signing up with a role other than player or court owner. |
| 415 | Unsupported Media Type | The write request was not sent as `application/json`. |
| 413 | Payload Too Large | The JSON body was larger than 100 KB. |
| 409 | Conflict | The resource already exists or is in the wrong state, such as an email that is already registered. |
| 404 | Not Found | The requested resource or endpoint could not be found. |
| 403 | Forbidden | The user lacks permission, the reCAPTCHA check failed, the cross-site request was blocked, or a Superadmin confirmation is missing. |
| 401 | Unauthorized | The request lacks a valid session, or the email and password are wrong. |
| 400 | Bad Request | The request was invalid: a missing or malformed field, or a wrong or expired code. |
| 204 | No Content | The request succeeded and there is no response body. |
| 201 | Created | The request succeeded and a new account was created. |
| 200 | OK | The request succeeded, and the resource is in the response body (`{ "data": ... }`). |

#### Common configuration for every endpoint

Shuddle Arena does not use tokens in request headers. Signed-in requests are identified by the **session cookie** (`sid` locally, `__Host-sid` in production), which the browser sends automatically when the request is made with `credentials: 'include'`. Every write request (`POST`, `PUT`, `PATCH`, `DELETE`) must:

- send `Content-Type: application/json`, even when the body is empty (`{}`)
- come from the allowed frontend origin (`http://localhost:5173` by default), because writes from other websites are rejected using the `Origin` and `Sec-Fetch-Site` headers
- contain only the documented fields, because unknown fields are rejected with 400 `VALIDATION_ERROR`

Every IP address can make up to 120 API reads per minute and 300 writes per 15 minutes. The endpoints below add their own limits where noted.

---

#### 2.1.1.1 Check API Health

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint checks whether the Shuddle Arena API is running and connected to its MongoDB database. Monitoring tools and deployment checks use it to confirm that the server is ready to accept requests.

**Endpoint:** `http://localhost:4000/api/health`

**Method:** GET

**Configurations:** This endpoint is public. It needs no session, body or headers.

**Parameters:** None.

**Requests:**

Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "status": "ok" } }` when the database is connected. When the database is disconnected, the endpoint returns 503 Service Unavailable with `{ "data": { "status": "unavailable" } }`.

---

#### 2.1.1.2 Get Google Sign-In Status

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint tells the frontend whether Google sign-in is enabled, so the login and sign-up pages show the "Continue with Google" button only when it works.

**Endpoint:** `http://localhost:4000/api/auth/google/status`

**Method:** GET

**Configurations:** This endpoint is public. It needs no session or body.

**Parameters:** None.

**Requests:**

Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "enabled": true } }`, or `false` when the Superadmin has turned Google sign-in off or its credentials are missing.

---

#### 2.1.1.3 Get reCAPTCHA Configuration

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint returns whether Google reCAPTCHA is enabled, and gives the public site key the frontend needs to show the reCAPTCHA checkbox on the login, sign-up and password reset forms. The secret key is never returned.

**Endpoint:** `http://localhost:4000/api/auth/recaptcha`

**Method:** GET

**Configurations:** This endpoint is public. It needs no session or body.

**Parameters:** None.

**Requests:**

Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "enabled": true, "siteKey": "<public site key>" } }`. When reCAPTCHA is disabled, `enabled` is `false` and `siteKey` is an empty string.

---

#### 2.1.1.4 Get Map Location Settings

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint returns whether the Leaflet map is enabled and the default latitude and longitude the map centers on. The landing page uses it to show the arena location.

**Endpoint:** `http://localhost:4000/api/auth/leaflet`

**Method:** GET

**Configurations:** This endpoint is public. It needs no session or body.

**Parameters:** None.

**Requests:**

Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The endpoint returns 200 OK with the saved coordinates, for example `{ "data": { "enabled": true, "latitude": 8.15, "longitude": 125.12 } }`. Each unset coordinate falls back to its server environment value (`COURT_LAT` or `COURT_LNG`), or to `null` when that value is empty. Disabling the map returns `null` for both coordinates.

---

#### 2.1.1.5 Get Integration Status

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint lists the on/off state of every platform integration (Google sign-in, Leaflet maps, Brevo email, reCAPTCHA, Google Drive, PDF reports and the calendar view). The frontend uses it to hide features that are turned off.

**Endpoint:** `http://localhost:4000/api/auth/integrations/status`

**Method:** GET

**Configurations:** This endpoint is public. It needs no session or body. It returns only on/off flags, never credentials.

**Parameters:** None.

**Requests:**

Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with an object that maps each integration name to `true` or `false`, for example `{ "data": { "google": true, "recaptcha": true, "resend": true, "drive": false } }`.

---

#### 2.1.1.6 Check Email Availability

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint checks whether an email address can still be used to create a new account. The sign-up form calls it so the user knows right away if the email is already registered.

**Endpoint:** `http://localhost:4000/api/auth/email-available`

**Method:** POST

**Configurations:** This endpoint is public. The request must use `Content-Type: application/json`. It is limited to 30 checks per 15 minutes per IP address.

**Parameters:**

- **email** – required. The email address to check. It is trimmed and converted to lowercase. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "available": true } }`, or `false` when an account already uses the email. A malformed email returns 400 Bad Request with `VALIDATION_ERROR`, and too many checks return 429 Too Many Requests.

---

#### 2.1.1.7 Request Sign-Up Verification Code

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint emails a 6-digit verification code to the address a new user is signing up with. The code proves that the user owns the email before the account is created. It is valid for 15 minutes and locks after 5 wrong tries.

**Endpoint:** `http://localhost:4000/api/auth/signup/request-code`

**Method:** POST

**Configurations:** This endpoint is public. The request must use `Content-Type: application/json` and pass the reCAPTCHA check when reCAPTCHA is enabled. It is limited to 10 requests per 15 minutes per IP address and email address, and to one code per minute for each email.

**Parameters:**

- **email** – required. The email address that will receive the code. It should be included in the request body.
- **recaptchaToken** – required when reCAPTCHA is enabled. The token returned by the reCAPTCHA checkbox. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "required": true } }`, which confirms that the code was sent. When email delivery (Brevo) is turned off, the response is `{ "required": false }` and sign-up continues without a code. An email that is already registered returns 409 Conflict (`CONFLICT`). A second request within 60 seconds returns 429 (`TOO_SOON`). A missing reCAPTCHA token returns 400 (`RECAPTCHA_REQUIRED`), and a failed check returns 403 Forbidden (`RECAPTCHA_FAILED`). If the email cannot be sent, the response is 503 (`DELIVERY_FAILED`).

---

#### 2.1.1.8 Register New Account

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint creates a new Shuddle Arena account for a player or a court owner. Staff, organizer and administrator accounts cannot be created here; the Superadmin assigns those roles. The account becomes active immediately, but the user must sign in separately.

**Endpoint:** `http://localhost:4000/api/auth/signup`

**Method:** POST

**Configurations:** This endpoint is public. The request must use `Content-Type: application/json`. When email delivery is on, the verification code from 2.1.1.7 is required and replaces the reCAPTCHA check. When email delivery is off, the reCAPTCHA check is required instead. Sign-up, login and password recovery share a limit of 5 requests per 15 minutes per IP address.

**Parameters:**

- **firstName** – required. The user's first name, up to 100 characters. It should be included in the request body.
- **lastName** – required. The user's last name, up to 100 characters. It should be included in the request body.
- **suffix** – optional. A name suffix that must match the user's ID: `Jr.`, `Sr.`, `II`, `III`, `IV` or `V`. It can be included in the request body.
- **email** – required. The user's email address, which becomes the login name. It should be included in the request body.
- **password** – required. At least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol, and no longer than 72 bytes. It should be included in the request body.
- **role** – required. Either `player` or `court_owner`. It should be included in the request body.
- **code** – required when email delivery is on. The 6-digit code from 2.1.1.7. It should be included in the request body.
- **termsVersion** – optional. The version of the Terms of Service the user accepted, stored with the acceptance time as proof of consent. It can be included in the request body.
- **recaptchaToken** – required when no `code` is sent and reCAPTCHA is enabled. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 201 Created status code with the new user's identity: `id`, `email`, `roles`, `profile`, `status` and `label`. The password hash is never included. A weak password or a missing field returns 400 Bad Request (`VALIDATION_ERROR`). A missing or wrong code returns 400 (`CODE_REQUIRED` or `INVALID_CODE`). A role other than player or court owner returns 422 (`VALIDATION_ERROR`). An email that is already registered returns 409 Conflict (`CONFLICT`).

---

#### 2.1.1.9 Authenticate User and Create Session

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint signs a registered user in to Shuddle Arena with their email and password. If the credentials are valid, the server creates a new session and sends the session cookie. Error responses are returned for invalid login attempts, including wrong credentials, suspended accounts, missing fields and a failed reCAPTCHA. Only active, registered users can access the system.

**Endpoint:** `http://localhost:4000/api/auth/login`

**Method:** POST

**Configurations:** This endpoint is public. The request must use `Content-Type: application/json` and pass the reCAPTCHA check when reCAPTCHA is enabled. Login shares a limit of 5 requests per 15 minutes per IP address with sign-up and password recovery. A fresh session ID is issued on every successful login to prevent session fixation.

**Parameters:**

- **email** – required. The user's registered email address. It should be included in the request body.
- **password** – required. The user's password. It should be included in the request body.
- **recaptchaToken** – required when reCAPTCHA is enabled. The token returned by the reCAPTCHA checkbox. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code, sets the session cookie, and returns the user's identity: `id`, `email`, `roles`, `profile`, `status`, `label`, `organizerTournaments` and `hasPassword`. Wrong credentials, or an account that is suspended or not active, return 401 Unauthorized with the generic message "Invalid credentials", so the response never reveals which emails are registered. A missing reCAPTCHA token returns 400 Bad Request (`RECAPTCHA_REQUIRED`), and a failed check returns 403 Forbidden with "reCAPTCHA verification failed. Please try again." (`RECAPTCHA_FAILED`). Too many attempts return 429 Too Many Requests.

---

#### 2.1.1.10 Get Current User

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint returns the identity of the user who is signed in. The frontend calls it when the app loads to decide which dashboard to show and what the user may do.

**Endpoint:** `http://localhost:4000/api/auth/me`

**Method:** GET

**Configurations:** The request must include a valid session cookie. On every request the server reloads the account's status and roles, so a suspension or role change takes effect immediately.

**Parameters:** None.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `id`, `email`, `roles`, `profile`, `status`, `label`, `organizerTournaments`, `organizerSport`, `organizerSportChosen` and `hasPassword`. For Superadmins it also includes `adminPinConfigured`. A missing or expired session, or a suspended account, returns 401 Unauthorized with "Sign in to continue" (`UNAUTHENTICATED`).

---

#### 2.1.1.11 Log Out and End Session

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint signs the user out. It destroys the session on the server and clears the session cookie in the browser, so the old cookie can't be reused.

**Endpoint:** `http://localhost:4000/api/auth/logout`

**Method:** POST

**Configurations:** The request must use `Content-Type: application/json` with an empty `{}` body. It works with or without an active session.

**Parameters:** None. The body is `{}`.

**Requests:**

Valid Request

> _Screenshot to follow._

**Response Format:** None (empty body)

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 204 No Content status code with no body, and the session cookie is cleared. A request without `Content-Type: application/json` returns 415 Unsupported Media Type.

---

#### 2.1.1.12 Start Google Sign-In

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint starts signing in or signing up with a Google account. It redirects the browser to Google's account chooser. A random `state` value is stored in the session to protect the flow against forged callbacks.

**Endpoint:** `http://localhost:4000/api/auth/google?role=player`

**Method:** GET

**Configurations:** This endpoint is public and is opened as a browser navigation, not a `fetch` call. Google sign-in must be configured and enabled by the Superadmin.

**Parameters:**

- **role** – optional. Sent in the query string when signing up: `player` or `court_owner`. Leave it out to sign in with an existing account.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** HTTP redirect

**Responses:**

Success Response

> _Screenshot to follow._

The success response is a 302 redirect to `accounts.google.com`. An invalid role redirects to the sign-up page with `?error=google_role`. When Google sign-in is disabled or not configured, the browser is redirected to the login or sign-up page with `?error=google_unavailable`.

---

#### 2.1.1.13 Complete Google Sign-In Callback

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint receives the user back from Google after they choose an account. It checks the `state` value, exchanges the code for the user's verified Google email, and then either signs in the existing user or starts a pending sign-up for a new user.

**Endpoint:** `http://localhost:4000/api/auth/google/callback`

**Method:** GET

**Configurations:** This endpoint is called only by Google's redirect. It needs the same browser session that started 2.1.1.12. The Google email must be verified.

**Parameters:**

- **code** – required. The authorization code from Google, sent in the query string.
- **state** – required. Must match the value stored in the session. Sent in the query string.
- **error** – optional. Set by Google when the user cancels.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** HTTP redirect

**Responses:**

Success Response

> _Screenshot to follow._

An existing active Google-linked user who starts from login gets a new session and goes to their role's dashboard. A new Google user, whether they start from sign-up or login, goes to `/auth/signup?google=complete` to verify their email with a code and create a password (2.1.1.14 to 2.1.1.17); from login they register as a player. Errors redirect back to the starting page.
- `google_failed`: a wrong state, a cancelled sign-in, an unverified Google email, or an inactive account
- `google_account_exists`: the email is already registered with a password
- `google_signup_exists`: the user tried to sign up, but the account already exists

---

#### 2.1.1.14 Get Pending Google Sign-Up

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint returns the details of a Google sign-up that has started but is not finished yet. The sign-up page uses it to show the Google email and to decide whether an email code is still needed.

**Endpoint:** `http://localhost:4000/api/auth/google/pending`

**Method:** GET

**Configurations:** The request must include the session cookie from the Google callback. A pending sign-up expires after 10 minutes.

**Parameters:** None.

**Requests:**

Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "email": "...", "role": "player", "codeRequired": true } }`. `codeRequired` is `true` until the emailed code has been verified while email delivery is on. When there is no pending sign-up, or it has expired, the response is `{ "data": null }`.

---

#### 2.1.1.15 Request Google Sign-Up Code

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint emails a 6-digit code to the Google email address of a pending sign-up. This confirms that the user controls the inbox before a password is set.

**Endpoint:** `http://localhost:4000/api/auth/google/request-code`

**Method:** POST

**Configurations:** The request must include the pending Google sign-up session cookie and use `Content-Type: application/json` with an empty `{}` body. It is limited to 10 requests per 15 minutes per IP address and email address, and to one code per minute.

**Parameters:** None. The body is `{}`.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "required": true } }`, or `{ "required": false }` while email delivery is off. A missing or expired pending sign-up returns 400 Bad Request (`GOOGLE_EXPIRED`). A second request within 60 seconds returns 429 (`TOO_SOON`), and a failed email returns 503 (`DELIVERY_FAILED`).

---

#### 2.1.1.16 Verify Google Sign-Up Code

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint checks the 6-digit code sent in 2.1.1.15. A correct code marks the pending Google sign-up as verified, which allows the user to finish creating the account.

**Endpoint:** `http://localhost:4000/api/auth/google/verify-code`

**Method:** POST

**Configurations:** The request must include the pending Google sign-up session cookie and use `Content-Type: application/json`. It is limited to 10 requests per 15 minutes per IP address and email address. A code locks after 5 wrong tries.

**Parameters:**

- **code** – required. The 6-digit code from the email. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "verified": true } }`. A wrong, expired or locked code returns 400 Bad Request (`INVALID_CODE`). A code that is not 6 digits returns 400 (`VALIDATION_ERROR`), and an expired pending sign-up returns 400 (`GOOGLE_EXPIRED`).

---

#### 2.1.1.17 Complete Google Sign-Up

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint creates the account for a pending Google sign-up. The user chooses a role and sets a password, so they can also sign in with email and password later. The user is signed in right away.

**Endpoint:** `http://localhost:4000/api/auth/google/complete`

**Method:** POST

**Configurations:** The request must include the pending Google sign-up session cookie and use `Content-Type: application/json`. While email delivery is on, the code from 2.1.1.16 must be verified first. Google sign-in must still be enabled. It is limited to 10 requests per 15 minutes per IP address and email address.

**Parameters:**

- **role** – required. Either `player` or `court_owner`. It should be included in the request body.
- **password** – required. It follows the same password rules as sign-up. It should be included in the request body.
- **suffix** – optional. A name suffix: `Jr.`, `Sr.`, `II`, `III`, `IV` or `V`. It can be included in the request body.
- **termsVersion** – optional. The accepted Terms of Service version. It can be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 201 Created status code, sets a new session cookie, and returns the user's identity. The email is marked as verified. An unverified code returns 400 Bad Request (`CODE_REQUIRED`), and an expired pending sign-up returns 400 (`GOOGLE_EXPIRED`). An existing account returns 409 Conflict with "This account already exists. Sign in instead." (`ACCOUNT_EXISTS`). If Google sign-in was turned off in the meantime, the response is 503 (`GOOGLE_DISABLED`).

---

#### 2.1.1.18 Request Password Setup Code

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint emails a 6-digit code to a signed-in user whose account has no password yet, which can happen with older Google sign-ups. The code takes the place of the current password when the user sets their first one.

**Endpoint:** `http://localhost:4000/api/auth/change-password/request-code`

**Method:** POST

**Configurations:** The request must include a valid session cookie and use `Content-Type: application/json` with an empty `{}` body. It is limited to 10 requests per 15 minutes per IP address.

**Parameters:** None. The body is `{}`.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "required": true } }`, or `{ "required": false }` while email delivery is off. An account that already has a password returns 409 Conflict (`PASSWORD_SET`). A second request within 60 seconds returns 429 (`TOO_SOON`), and a missing session returns 401 Unauthorized.

---

#### 2.1.1.19 Change Password

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint changes the signed-in user's password. The user must confirm with their current password, or with the emailed code from 2.1.1.18 if the account has no password yet. For security, every other session of the account is signed out, and the current device gets a fresh session.

**Endpoint:** `http://localhost:4000/api/auth/change-password`

**Method:** POST

**Configurations:** The request must include a valid session cookie and use `Content-Type: application/json`. It is limited to 10 requests per 15 minutes per IP address, separate from the login limit.

**Parameters:**

- **currentPassword** – required when the account has a password. It should be included in the request body.
- **password** – required. The new password, which follows the sign-up password rules and must differ from the current one. It should be included in the request body.
- **code** – required when the account has no password and email delivery is on. The 6-digit code from 2.1.1.18. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "updated": true } }`. A wrong current password returns 400 Bad Request with "Your current password is incorrect." (`INVALID_PASSWORD`). An unchanged password returns 400 (`SAME_PASSWORD`), and a missing or wrong code returns 400 (`CODE_REQUIRED` or `INVALID_CODE`). A weak new password returns 400 (`VALIDATION_ERROR`), and a missing session returns 401 Unauthorized.

---

#### 2.1.1.20 Request Password Reset (Forgot Password)

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint starts a password reset for a user who forgot their password. If the email belongs to an active account, a 6-digit reset code valid for 15 minutes is emailed to it. The response is the same whether or not the email is registered, so the endpoint can't be used to find out which accounts exist.

**Endpoint:** `http://localhost:4000/api/auth/forgot-password`

**Method:** POST

**Configurations:** This endpoint is public. The request must use `Content-Type: application/json` and pass the reCAPTCHA check when reCAPTCHA is enabled. Brevo email delivery must be configured and enabled. It shares the limit of 5 requests per 15 minutes per IP address, and only one code is sent per account per minute.

**Parameters:**

- **email** – required. The email address of the account. It should be included in the request body.
- **recaptchaToken** – required when reCAPTCHA is enabled. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "sent": true } }`. When email delivery is not configured or is turned off, the response is 503 Service Unavailable with "Password recovery is currently unavailable or under maintenance." (`INTEGRATION_UNAVAILABLE`). A failed email returns 503 (`DELIVERY_FAILED`). A failed reCAPTCHA returns 403 (`RECAPTCHA_FAILED`), and a missing token returns 400 (`RECAPTCHA_REQUIRED`).

---

#### 2.1.1.21 Reset Password

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint sets a new password using the 6-digit reset code from 2.1.1.20, or a 64-character link token from a staff invitation or account recovery email. Each code or token works only once.

**Endpoint:** `http://localhost:4000/api/auth/reset-password`

**Method:** POST

**Configurations:** This endpoint is public. The request must use `Content-Type: application/json` and pass the reCAPTCHA check when reCAPTCHA is enabled. It shares the limit of 5 requests per 15 minutes per IP address.

**Parameters:**

- **token** – required. The 6-digit reset code or the 64-character hexadecimal link token. It should be included in the request body.
- **password** – required. The new password, which follows the sign-up password rules. It should be included in the request body.
- **recaptchaToken** – required when reCAPTCHA is enabled. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "updated": true } }`. A code or token that is wrong, expired or already used returns 400 Bad Request with "This reset code is invalid or expired." (`INVALID_RESET`). A malformed token or a weak password returns 400 (`VALIDATION_ERROR`).

---

#### 2.1.1.22 Object to Account Recovery

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint is opened from a one-time link emailed to the old address of an account that someone is trying to recover. If the real owner opens it during the 48-hour hold, the transfer is cancelled and the request is flagged for the Superadmin to review. This protects users from having their account taken over.

**Endpoint:** `http://localhost:4000/api/auth/recovery/objection/:id?token=`

**Method:** GET

**Configurations:** This endpoint is public and works while logged out. The single-use token expires when the hold ends.

**Parameters:**

- **id** – required. The recovery request ID, sent in the URL path.
- **token** – required. The one-time objection token from the email, sent in the query string.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "id": "...", "status": "objected", "flagged": true } }`. A wrong or expired token returns 403 Forbidden with "This objection link is invalid or expired". An unknown request returns 404 Not Found, and a request that has already been decided returns 409 Conflict.

---

#### 2.1.1.23 Request Superadmin Confirmation Code (OTP)

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint emails a one-time 6-digit confirmation code to the signed-in Superadmin's own email address. The code is the first step before a sensitive action: changing or resetting integration settings, deleting an account, granting Superadmin or staff access, or setting an admin PIN. The code expires in 10 minutes.

**Endpoint:** `http://localhost:4000/api/auth/integrations/request-otp`

**Method:** POST

**Configurations:** The request must include a valid session cookie of a Superadmin and use `Content-Type: application/json`. Brevo email delivery must be configured. It is limited to 30 requests per 15 minutes per IP address.

**Parameters:**

- **purpose** – optional. Selects the email wording: `integration` (default), `integration_reset`, `account_deletion`, `grant_superadmin`, `grant_staff` or `admin_pin`. It can be included in the request body.
- **force** – optional. `true` asks for a new code even when the session is already unlocked. A reset to the default settings needs it. It can be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "sent": true, "email": "a***@example.com" } }`, where the email address is masked. If the session is already unlocked and no new code is needed, the response is `{ "data": { "unlocked": true } }`. An unknown purpose returns 400 Bad Request. A non-Superadmin returns 403 Forbidden, and a missing session returns 401. When email delivery is not configured, the response is 503 (`CONFIRMATION_UNAVAILABLE`), and a failed email returns 503 (`DELIVERY_FAILED`).

---

#### 2.1.1.24 Verify Superadmin Confirmation Code (OTP)

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint checks the confirmation code from 2.1.1.23. A correct code unlocks the Superadmin's session for 30 minutes. Each protected change still needs the admin PIN (2.1.1.25).

**Endpoint:** `http://localhost:4000/api/auth/integrations/verify-otp`

**Method:** POST

**Configurations:** The request must include a valid session cookie of a Superadmin and use `Content-Type: application/json`. It is limited to 30 requests per 15 minutes per IP address.

**Parameters:**

- **code** – required. The 6-digit code from the email. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "verified": true } }`. A wrong or expired code returns 400 Bad Request with "The confirmation code is invalid or expired." (`INVALID_OTP`). Too many wrong codes return 429 Too Many Requests (`OTP_ATTEMPTS_EXCEEDED`), after which a new code must be requested. A non-Superadmin returns 403 Forbidden.

---

#### 2.1.1.25 Verify Admin PIN

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint approves one protected Superadmin change with the admin's own 6-digit PIN. Every Superadmin has a personal PIN, and no one can see or clear another admin's PIN. Together with the email code, it makes sure that a stolen session alone cannot change the platform's sensitive settings.

**Endpoint:** `http://localhost:4000/api/auth/integrations/verify-pin`

**Method:** POST

**Configurations:** The request must include a valid session cookie of a Superadmin whose session was unlocked by 2.1.1.24, and use `Content-Type: application/json`. It is limited to 30 requests per 15 minutes per IP address. Five wrong PINs lock the PIN for 15 minutes. The lock is stored on the account, so signing in again does not remove it.

**Parameters:**

- **pin** – required. The admin's 6-digit PIN. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "confirmed": true } }`, which approves the next protected change. A session that has not been unlocked returns 403 Forbidden with "Enter the email code first." (`CONFIRMATION_REQUIRED`). A wrong PIN returns 403 (`INVALID_PIN`). An admin with no PIN yet gets 409 Conflict (`ADMIN_PIN_NOT_SET`). The fifth wrong PIN, or any try during the lock, returns 429 Too Many Requests (`ADMIN_PIN_LOCKED`).

---

#### 2.1.1.26 Get Admin PIN Status

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint tells the signed-in Superadmin whether they have set their personal admin PIN, and when. The dashboard uses it to ask for a PIN before anything else when none is set. The PIN itself and its hash are never returned.

**Endpoint:** `http://localhost:4000/api/auth/admin-pin`

**Method:** GET

**Configurations:** The request must include a valid session cookie of a Superadmin.

**Parameters:** None.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "configured": true, "setAt": "2026-11-20T03:15:00.000Z" } }`. When no PIN is set, `configured` is `false` and `setAt` is `null`. A missing session returns 401 Unauthorized, and a non-Superadmin returns 403 Forbidden.

---

#### 2.1.1.27 Create or Change Admin PIN

**Version:** 1.0
**Date:** November 27, 2026

**Description:** This API endpoint creates the signed-in Superadmin's personal 6-digit admin PIN, or replaces it. Weak PINs are rejected, such as repeated digits (`111111`), straight sequences (`123456`) and common patterns. Creating and resetting a PIN are recorded in the admin audit log.

**Endpoint:** `http://localhost:4000/api/auth/admin-pin`

**Method:** PUT

**Configurations:** The request must include a valid session cookie of a Superadmin and use `Content-Type: application/json`. A code requested with `purpose: "admin_pin"` (2.1.1.23) must be verified first (2.1.1.24). Each code allows one PIN change and is valid for 10 minutes. It is limited to 30 requests per 15 minutes per IP address.

**Parameters:**

- **pin** – required. The new 6-digit PIN. It should be included in the request body.
- **password** – required when replacing an existing PIN. The Superadmin's account password. It should be included in the request body.

**Requests:**

Valid Request

> _Screenshot to follow._

Not Valid Request

> _Screenshot to follow._

**Response Format:** JSON

**Responses:**

Success Response

> _Screenshot to follow._

The success response returns a 200 OK status code with `{ "data": { "configured": true } }`. A PIN that is not 6 digits, or is too easy to guess, returns 400 Bad Request (`VALIDATION_ERROR`). A wrong account password returns 400 (`INVALID_PASSWORD`), and reusing the current PIN returns 400 (`SAME_PIN`). Without a verified `admin_pin` code, the response is 403 Forbidden with "Verify the code sent to your email first." (`CONFIRMATION_REQUIRED`).
