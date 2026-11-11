## Description

Adds integration confirmation, secure runtime integration-secret handling, and calendar-aware booking workflows.

Superadmins can configure and verify Google OAuth, Brevo, reCAPTCHA, and Cal.com integrations, while encrypted secrets, environment fallbacks, audit entries, and confirmation flows protect changes. Booking creation, rescheduling, and cancellation now synchronize with Cal.com. Staff and court owners receive schedule views with court hours, booking status, calendar events, and booking dialogs; two-factor confirmation is available for sensitive actions.

The change also updates the integration API, database schema, environment configuration, facility and booking validation, and automated backend coverage. A security guide documents the dynamic environment configuration model and operational safeguards.

## Actual Changes

<!-- CI updates the generated block below with commits and changed files. -->
<!-- ci-summary:start -->
### Commits

- feat: integration confirmation and calendar function

### Changed files

| File | Status | Additions | Deletions |
| --- | --- | ---: | ---: |
| `api.md` | modified | +13 | -0 |
| `app/package-lock.json` | modified | +83 | -0 |
| `app/package.json` | modified | +1 | -0 |
| `app/src/components/shared/BookingDialog.jsx` | added | +127 | -0 |
| `app/src/components/shared/CalendarEvents.jsx` | modified | +32 | -24 |
| `app/src/components/shared/CourtHoursDialog.jsx` | added | +89 | -0 |
| `app/src/components/shared/SecondFactorDialog.jsx` | added | +143 | -0 |
| `app/src/components/shared/court-calendar.css` | added | +59 | -0 |
| `app/src/lib/api.js` | modified | +16 | -0 |
| `app/src/lib/court-status.js` | added | +13 | -0 |
| `app/src/pages/court-owner/Schedule.jsx` | modified | +2 | -2 |
| `app/src/pages/staff/Schedule.jsx` | modified | +175 | -80 |
| `app/src/pages/superadmin/Settings.jsx` | modified | +75 | -81 |
| `app/src/pages/superadmin/Users.jsx` | modified | +14 | -5 |
| `app/src/pages/superadmin/superadmin.css` | modified | +1 | -0 |
| `context/1dynamic-env-configuration-security-guide.md` | added | +875 | -0 |
| `db/dbschema.sql` | modified | +108 | -10 |
| `db/schema.js` | modified | +8 | -3 |
| `server/.env.example` | modified | +7 | -0 |
| `server/package.json` | modified | +1 | -0 |
| `server/scripts/encrypt-integration-secrets.js` | added | +33 | -0 |
| `server/src/config/env.js` | modified | +6 | -0 |
| `server/src/controllers/bookings.js` | modified | +27 | -3 |
| `server/src/controllers/facilities.js` | modified | +35 | -0 |
| `server/src/index.js` | modified | +3 | -0 |
| `server/src/routes/admin.js` | modified | +3 | -1 |
| `server/src/routes/auth.js` | modified | +15 | -4 |
| `server/src/routes/bookings.js` | modified | +3 | -1 |
| `server/src/routes/facilities.js` | modified | +5 | -1 |
| `server/src/security/integration-secrets.js` | added | +54 | -0 |
| `server/src/services/bookings.js` | modified | +22 | -6 |
| `server/src/services/brevo.js` | added | +14 | -0 |
| `server/src/services/integration-confirmation.js` | added | +111 | -0 |
| `server/src/services/integrations.js` | modified | +47 | -10 |
| `server/src/services/password-recovery.js` | modified | +5 | -12 |
| `server/src/validators/bookings.js` | modified | +6 | -2 |
| `server/src/validators/facilities.js` | modified | +3 | -1 |
| `server/tests/api.test.js` | modified | +188 | -37 |
| `server/tests/integration-secrets.test.js` | added | +23 | -0 |
| **Total (39 files)** |  | **+2445** | **-283** |

### CI verification

- [ ] Backend: `cd server && npm test && npm run lint`
- [ ] Frontend: `cd app && npm test && npm run lint && npm run build`
- [x] PR description, change type, and code-standards checklist
<!-- ci-summary:end -->

## How to Test

```bash
# Backend
cd server
npm ci
npm test
npm run lint

# Frontend
cd ../app
npm ci
npm test
npm run lint
npm run build
```

Manual verification:

1. Sign in as a superadmin and open **Settings**. Configure, confirm, enable, disable, and restore Google OAuth, Brevo, reCAPTCHA, and Cal.com. Verify masked secrets, environment fallback behavior, and audit entries.
2. Configure Cal.com, create a booking, then reschedule and cancel it. Verify the external event and synchronization status for each operation.
3. Open staff and court-owner schedules. Verify court hours, court status, calendar events, booking dialogs, filters, and empty/error states.
4. Exercise password recovery and any action requiring second-factor confirmation. Verify valid, invalid, expired, and cancelled confirmation paths.
5. Run the backend integration-secret tests and API tests, then inspect the generated schema/API changes.

## Follow-up — audit activity columns (2026-11-11)

Superadmin Audit page now shows four role columns (Superadmin, Court Owner,
Staff, Player) of activity cards styled like the dashboard recent-activity
rows, with player sub-role chips (`player[tournament_organizer]`, …).
A fire-and-forget `recordActivity` helper logs sign-ins/sign-ups, booking
lifecycle (create, walk-in, reschedule, confirm, check-in/out, cancel,
reopen, color tag), reviews, payments, refunds, issues, staff assignment,
tournaments, registrations, organizer requests/invites, and court changes —
never awaiting, never failing requests. Reads stay cheap via the
`{actorId:1,createdAt:-1}` index and per-column `limit: 25` queries with an
optional `?actorRole=` filter on `GET /admin/audit`.

### Changed files (follow-up)

| File | Status |
| --- | --- |
| `server/src/services/activity.js` | added |
| `server/src/controllers/auth.js` | modified |
| `server/src/controllers/bookings.js` | modified |
| `server/src/controllers/resources.js` | modified |
| `server/src/controllers/tournaments.js` | modified |
| `server/src/controllers/courts.js` | modified |
| `server/src/services/payments.js` | modified |
| `server/src/routes/staff-invitations.js` | modified |
| `server/src/routes/admin.js` | modified |
| `server/src/validators/bookings.js` | modified |
| `db/schema.js` | modified |
| `db/dbschema.sql` | modified |
| `db/seed.js` | modified |
| `db/seed-ui.js` | modified |
| `app/src/pages/superadmin/Audit.jsx` | modified |
| `app/src/lib/api.js` | modified |
| `server/tests/api.test.js` | modified |

### Follow-up verification

- [x] Backend: `cd server && npm test` — 65/65 pass (incl. activity capture + role filter test)
- [x] Backend: `cd server && npm run lint`
- [x] Frontend: `cd app && npx eslint src && npm run build`
- [x] Live DB: `npm run db:setup` validators re-applied (new target types, color field, actor index)
- [ ] Restart the deployed API so the new validation, color/reopen endpoints, and audit filter take effect
- [ ] Manual: sign in as each role, act, then check the matching Audit column

## Follow-up — integrations regroup + Cal.com removal (2026-11-12)

Cal.com removed end to end (service, routes, booking sync, env, UI feed, tests);
in-app react-calendar is now the only calendar. Settings groups integrations as
Google (sign-in, reCAPTCHA, Drive) and Libraries & services (Leaflet, Brevo,
PDF reports, in-app calendar), all toggleable. New toggles: Google Drive
(gates report saving), PDF reports (gates CSV export + Drive PDF saving),
in-app calendar (gates the staff schedule month view). Leaflet accepts custom
latitude/longitude; the landing map prefers court coords, then the override,
then env defaults. Public `GET /auth/leaflet` exposes enabled + coordinates.

### Changed files (follow-up 2)

| Area | Change |
| --- | --- |
| `server/src/services/integrations.js` | catalog regrouped, calcom removed, drive/pdf/calendar added |
| `server/src/services/calendar.js`, `server/src/routes/calendar.js` | deleted |
| `server/src/controllers/bookings.js`, `app.js`, `env.js`, `.env.example` | Cal.com sync, route, config removed |
| `server/src/routes/auth.js` | calcom removed, leaflet coords endpoint + validation |
| `server/src/routes/drive.js`, `admin.js` | gating for drive/pdf_reports |
| `db/schema.js`, `dbschema.sql` | leaflet lat/lng, integration key enums |
| `db/seed.js`, `db/seed-ui.js` | leaflet untouched (no seed rows needed) |
| `app/.../Settings.jsx`, `integrations.js`, `api.js` | groups, leaflet editor, removed calcom UI |
| `app/.../CourtMap.jsx`, staff `Schedule.jsx`, court-owner `Schedule.jsx` | leaflet override, month gating, Cal.com feed removed |
| `server/tests/api.test.js` | calcom tests replaced: grouping, gates, leaflet coords |

### Follow-up 2 verification

- [x] Backend: `cd server && npm test` — 66/66 pass
- [x] Backend: `cd server && npm run lint`
- [x] Frontend: `cd app && npx eslint src` (clean; 2 pre-existing test failures unrelated)
- [x] Frontend: `cd app && npm run build`
- [ ] Restart the deployed API (validation, routes, new integrations)

## Type

<!-- Select exactly one change type. -->
- [x] feat
- [ ] fix
- [ ] docs
- [ ] style
- [ ] refactor
- [ ] perf
- [ ] test
- [ ] chore
- [ ] ci
- [ ] build
- [ ] revert

## Checklist

- [x] Tests were added or updated, or this change does not need tests.
- [ ] Relevant tests passed locally. (Run the commands in **CI verification** before merging.)
- [ ] Relevant lint checks passed.
- [ ] Build passed when the changed surface has a build.
- [x] I reviewed `CODE_STANDARDS.md` and this change follows it.
