# Security Tests

Automated server tests covering security, run on 2026-11-26 against a local test database (`node --test`, 10 test files).

**Result: 173 tests, 173 passed, 0 failed.**

These tests were not run against the live deployment, and they are not a penetration test.

| Security area | What the test checks | Test file | Result |
|---|---|---|---|
| Injection and request filtering | Rejects NoSQL injection, cross-origin writes, malformed JSON, unsupported content types and login bursts | `api.test.js` | Pass |
| Authentication | Protected routes reject signed-out users; roles come from the current database record | `api.test.js`, `history-reports.test.js` | Pass |
| Sign-up and sessions | Only public roles can sign up, password hashes stay hidden, the session ID changes at login, logout ends the session | `api.test.js` | Pass |
| Password change | Needs the current password and signs out other sessions | `account.test.js` | Pass |
| One-time codes | 6-digit code works only once; expired codes are rejected | `api.test.js`, `invites.test.js` | Pass |
| reCAPTCHA | Sign-up requires reCAPTCHA v2 when it is configured | `api.test.js` | Pass |
| Google login | No automatic account linking by email; an emailed code is needed before a password is set | `api.test.js` | Pass |
| Superadmin actions | Integration changes need an emailed code plus the admin PIN | `api.test.js` | Pass |
| Role and scope access | Organizers manage only their own tournaments; other roles are refused on staff reports | `api.test.js`, `staff-reports.test.js` | Pass |
| Rate limiting | Court-code attempts are capped per IP | `history-reports.test.js` | Pass |
| Umpire code lockout | Umpire codes lock after wrong guesses | `umpire-flow.test.js` | Not run |
| Private documents | Uploaded IDs and pictures are served only through signed, scoped links, and every view is logged | `api.test.js`, `guests.test.js`, `recovery.test.js` | Pass |
| Secret encryption | AES-256-GCM encrypts and decrypts correctly, and saving is refused when the encryption key is missing | `integration-secrets.test.js` | Pass |
| Log redaction | Secret-like fields are removed from audit logs | `history-reports.test.js` | Pass |
| Spreadsheet export | Formula injection in exported spreadsheets is escaped | `history-reports.test.js` | Pass |
| Account recovery | Requests are limited per email and old-account data stays hidden | `recovery.test.js` | Pass |
| Server config | Production refuses to start with a missing or placeholder secret, and the admin PIN must be exactly 6 digits | `env.test.js` | Pass |
| Concurrent edits | Only one editor can hold a lock; saves from outdated copies and locks outside the user's scope are refused | `edit-locks.test.js` | Pass |

`umpire-flow.test.js` was not part of this run. The deployment guide notes it can fail depending on the clock (`MATCH_START_TOO_EARLY`).

To rerun these tests from `server/` (needs a local MongoDB replica set):

```
node --test --test-concurrency=1 tests/api.test.js tests/account.test.js tests/env.test.js tests/integration-secrets.test.js tests/history-reports.test.js tests/recovery.test.js tests/edit-locks.test.js tests/staff-reports.test.js tests/guests.test.js tests/invites.test.js
```
