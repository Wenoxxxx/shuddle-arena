# Security Measures

The security measures implemented in Shuddle Arena, grouped for presentation. Each item is confirmed in the server code (`server/src`).

## 1. Authentication and passwords

- Passwords are hashed with **bcrypt** (12 rounds by default) and never stored in plain text.
- Login runs the same bcrypt check even when the email doesn't exist, so response time doesn't reveal which accounts are real.
- Suspended or inactive accounts can't sign in.
- **Google Sign-In** is available as an alternative login.
- **reCAPTCHA v2** on sign-up blocks bots.
- Password reset uses a 6-digit emailed code. Only a SHA-256 hash of the code is stored, it expires in 15 minutes, and it works once.

## 2. Session security

- Sessions are stored server-side in MongoDB. The browser only holds a random session ID.
- The cookie is `HttpOnly` (JavaScript can't read it), `Secure` (HTTPS only), `SameSite=Lax`, and uses the `__Host-` prefix in production.
- A new session ID is issued at login to prevent session fixation.
- Logout destroys the session on the server, and sessions expire after a set time.

## 3. Access control

- Every role (player, staff, court owner, tournament organizer, superadmin) is enforced on the server, not just hidden in the UI.
- Tournament organizers can only manage tournaments they're assigned to.
- Sensitive superadmin actions, like changing integration keys, need an **emailed one-time code plus an admin PIN**.

## 4. Protection against attacks

- **Rate limiting:** login is capped at 5 attempts per 15 minutes, plus general limits on reads and writes.
- **CSRF protection:** write requests from other websites are rejected using the `Origin` and `Sec-Fetch-Site` headers, and CORS is locked to the app's own domain.
- **Helmet** sets secure HTTP headers and the `X-Powered-By` header is turned off.
- **Input validation:** every request body is checked against a strict **Zod** schema, which also blocks NoSQL injection.
- Request bodies are capped at 100 KB, and only JSON or explicitly allowed upload types are accepted.

## 5. File upload safety

- Only JPEG, PNG, WebP, HEIC and PDF files are accepted, with size limits.
- Uploads are only allowed on specific approved routes.
- Profile images are re-processed with **sharp**, which removes hidden or malformed data.

## 6. Data protection

- Third-party keys (Google, Brevo email, Drive) are encrypted with **AES-256-GCM** in the database and shown masked in the UI.
- Passwords, hashes, tokens and codes are automatically redacted from audit logs and API responses.
- API responses are marked `no-store` so browsers don't cache private data.

## 7. Accountability and operations

- An activity log records sign-ups, sign-ins and password changes.
- Server settings are validated at startup, so a missing or weak secret stops the server from starting.
- Secrets stay in environment variables and are never committed to Git.
- Seed and setup scripts refuse to run against production databases.

## Summary

Secure login, locked-down sessions, server-side role checks, attack protection, safe uploads, encrypted secrets, and audit logs.
