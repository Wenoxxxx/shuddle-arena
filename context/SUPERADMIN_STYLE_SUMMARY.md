# Super-admin UI styling summary

**Date:** 2026-10-21  
**Scope:** Super-admin dashboard visual consistency only. This document describes this styling pass; the worktree already contained ongoing admin API, schema, routing, and page edits before this pass. Those existing changes were preserved. Google login, Leaflet, and Resend integration logic was not modified.

## Changes

**Dashboard follow-up:** `app/src/pages/superadmin/Dashboard.jsx` now has a report action in the header, evenly sized responsive metric cards, an activity timeline with separate dates and an Audit history link, and a compact Manage platform panel linking to Users, Courts, Disputes and Reports. `superadmin.css` scopes shortcut, focus, metric, and dark-theme presentation to this dashboard. No metric calculations or endpoints were changed.

**Integration dashboard follow-up:** Dashboard now reads existing `integrationApi.list()` and `integrationApi.history()` endpoints to show Google sign-in, Leaflet map and Resend recovery availability plus three latest configuration changes. Includes link to Settings and separate unavailable states. No integration control, API endpoint, or credentials changed. Lint passes with existing `Courts.jsx` warning; build passes. Full tests not rerun for this follow-up.

**Integration visual polish:** Added icon-led service rows with status pills, a dated three-entry history timeline with actor names, distinct loading/empty states, responsive two-column composition, and dark-mode accents. Files: `app/src/pages/superadmin/Dashboard.jsx`, `app/src/pages/superadmin/superadmin.css`. Lint passes with existing `Courts.jsx` warning; build passes. Full tests not rerun for this polish.

- Added `app/src/pages/superadmin/superadmin.css` and scoped it through `app/src/layouts/DashboardLayout.jsx` only when `role === 'superadmin'`. Constrained content width, standardized vertical rhythm, page-title size, card borders/radii/shadows, form controls and focus rings, alerts, and small-screen spacing. Other role dashboards retain their existing styling.
- `Staff.jsx` and `Disputes.jsx`: aligned card headers, status pills, metadata, bottom actions, and empty-state cards. Long account identifiers wrap on narrow screens.
- `Audit.jsx`: clearer action/date hierarchy and separate before/after area with wrapping identifiers.
- `Courts.jsx`: improved address/owner-ID wrapping and consistent review-action placement.
- `Reports.jsx`: consistent filter spacing and track-backed daily activity bars for both light and dark themes.
- `Users.jsx`: balanced, responsive pagination footer with count and page context.
- `Dashboard.jsx`, `Tournaments.jsx`, and `Settings.jsx` receive the shared scoped styling without changing their existing behavior. Integration controls and confirmation flow remain unchanged.

## Verification and limitations

- `cd app && npm.cmd run lint`: **passed**.
- `cd app && npm.cmd run build`: **passed** (Vite reports existing large-chunk warning).
- Dashboard follow-up: frontend lint **passed with one existing `Courts.jsx` useEffect dependency warning**; production build **passed**. Full tests not rerun for dashboard-only follow-up; earlier test limitation below remains.
- `cd app && npm.cmd test -- --maxWorkers=1`: **63 passed, 1 failed**. Existing `LandingHeader.test.jsx` fails because `FloatingScrollbar.jsx` calls `window.matchMedia` when jsdom does not provide it. This failure is outside super-admin styles and was not changed in this pass. Default concurrent `npm.cmd test` also encountered local worker-start timeouts; serial run provides specific failing assertion.
- No visual browser/screenshot review performed. Recheck layouts at mobile and desktop widths, in light/dark themes, after the active admin changes are finalized. The tournament page still uses sample listings and a create button without a verified data workflow; this styling pass does not claim functional completeness.

## Follow-up

Fix or mock missing `matchMedia` in the landing test environment, rerun full frontend suite, then visually verify all nine super-admin routes (Dashboard, Users, Courts, Tournaments, Staff, Disputes, Reports, Audit, Settings). Consult `context/SUPERADMIN_REQUIREMENTS_STATUS.md` separately for functional status; styling does not close requirement gaps.
