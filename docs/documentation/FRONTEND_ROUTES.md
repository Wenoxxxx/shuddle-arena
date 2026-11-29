# Frontend Routes

Every page route the React app (`app/`) serves on the `main` branch. The source of truth is `app/src/App.jsx`; update this file when a route is added, removed or renamed there.

API endpoints are documented separately in [`api.md`](../../api.md) and [`shuddle-arena-api-endpoints/`](shuddle-arena-api-endpoints/README.md).

## Access rules

| Guard | Where | Behavior |
|---|---|---|
| None | Landing and auth routes | Public. No sign-in needed. |
| `DashboardLayout` | All `/superadmin`, `/court-owner`, `/staff`, `/organizer`, `/player` routes | Signed-out users go to `/auth/login`. A signed-in user without the section's role goes to their own dashboard (`dashboardPath` in `app/src/lib/api.js`). Superadmins can open every section. |
| `ProtectedRoute require="organizer"` | All `/organizer` routes | Users without the `tournament_organizer` role see the "Organizer access locked" notice with a link to `/player/organizer`. |
| Catch-all `*` | Any unknown path | Redirects to `/`. |

Role required per section:

| Section | Role in `currentUser.roles` |
|---|---|
| `/superadmin/*` | `superadmin` |
| `/court-owner/*` | `court_owner` |
| `/staff/*` | `staff` |
| `/organizer/*` | `tournament_organizer` |
| `/player/*` | `player` |

After login, `dashboardPath` picks the first matching role in this order: superadmin, court owner, staff, organizer, player.

Client-side guards only control what the UI shows. The API enforces the real permissions (see `CLAUDE.md`, Security).

## Landing (public, with header and footer)

Layout: `LandingLayouts`.

| Path | Page component | Description |
|---|---|---|
| `/` | `pages/landing/Home` | Landing page. |
| `/tournaments/:sport` | `pages/landing/GuestTournaments` | Read-only list of a sport's tournaments for guests. |
| `/tournaments/:sport/:id` | `pages/landing/GuestTournaments` | Read-only view of one tournament's standings and brackets. Query `?tab=` selects the tab (default `standings`). |
| `/legal/:doc` | `pages/views/Legal` | Terms of Service or Privacy Policy, linked from the footer and the signup consent row. |

Parameters:

- `:sport`: `badminton` or `pickleball` (`pages/landing/watch-sports.js`). Any other value redirects to `/`.
- `:doc`: `terms` or `privacy` (`lib/legal-documents.js`). Any other value shows "This document does not exist."

## Auth (public, standalone, no header or footer)

| Path | Page component | Description |
|---|---|---|
| `/auth/login` | `pages/auth/Login` | Email/password and Google sign-in. Query `?error=` shows an OAuth error. Redirects to the user's dashboard on success. |
| `/auth/signup` | `pages/auth/SignUp` | Account creation with reCAPTCHA and terms consent. Query `?google=complete` resumes a Google signup; `?error=` shows an OAuth error. |
| `/auth/forgot-password` | `pages/auth/ForgotPassword` | Three-step reset in the page: enter email, enter the emailed code, set a new password. |
| `/auth/reset-password` | `pages/auth/ResetPassword` | Set a new password from an emailed link. Needs query `?token=`; without it the page shows "This reset link is invalid" and links back to `/auth/forgot-password`. |
| `/auth/recovery/objection/:id` | `pages/auth/RecoveryObjection` | One-time link sent to the old email of an account under recovery. Opening it with `?token=` cancels the email transfer and flags it for Super Admin review. |

## Superadmin (`/superadmin`)

Layout: `DashboardLayout role="superadmin"`.

| Path | Page component | Description |
|---|---|---|
| `/superadmin/dashboard` | `pages/superadmin/Dashboard` | Platform overview. |
| `/superadmin/users` | `pages/superadmin/Users` | All accounts, paged. |
| `/superadmin/staff` | `pages/superadmin/Staff` | Court owner and staff accounts. |
| `/superadmin/courts` | `pages/superadmin/Courts` | Courts management. |
| `/superadmin/problems` | `pages/views/Problems` | System problem reports. |
| `/superadmin/tournaments` | `pages/superadmin/Tournaments` | All tournaments. |
| `/superadmin/reports` | `pages/superadmin/Reports` | Platform reports and charts. |
| `/superadmin/audit` | `pages/superadmin/Audit` | Audit log. |
| `/superadmin/recovery` | `pages/superadmin/Recovery` | Account recovery requests. |
| `/superadmin/settings` | `pages/superadmin/Settings` | Integration credentials (shown masked). |
| `/superadmin/profile` | `pages/views/Profile` | Own profile. |

## Court owner (`/court-owner`)

Layout: `DashboardLayout role="courtOwner"`.

| Path | Page component | Description |
|---|---|---|
| `/court-owner/dashboard` | `pages/court-owner/Dashboard` | Arena overview. |
| `/court-owner/courts` | `pages/court-owner/Courts` | Courts, hours and rates. |
| `/court-owner/bookings` | `pages/court-owner/Bookings` | Court bookings. |
| `/court-owner/schedule` | `pages/court-owner/Schedule` | Court schedule. |
| `/court-owner/earnings` | `pages/court-owner/Earnings` | Earnings by month. |
| `/court-owner/staff` | `pages/court-owner/Staff` | Arena staff. |
| `/court-owner/settings` | `pages/views/Settings` | Account settings. |
| `/court-owner/profile` | `pages/views/Profile` | Own profile. |

## Staff (`/staff`)

Layout: `DashboardLayout role="staff"`.

| Path | Page component | Description |
|---|---|---|
| `/staff/dashboard` | `pages/staff/Dashboard` | Daily overview. |
| `/staff/schedule` | `pages/staff/Schedule` | Daily booking schedule, check-in and check-out. |
| `/staff/courts` | `pages/staff/Courts` | Court status. |
| `/staff/members` | `pages/staff/Members` | Arena players and the organizer-access review queue. |
| `/staff/verifications` | `pages/staff/Verifications` | Player verification documents review. |
| `/staff/problems` | `pages/views/Problems` | Facility reports and booking refunds. |
| `/staff/reports` | `pages/staff/Reports` | Reports, with the Google Drive reports folder. |
| `/staff/settings` | `pages/views/Settings` | Account settings. |
| `/staff/profile` | `pages/views/Profile` | Own profile. |

## Tournament organizer (`/organizer`)

Layout: `ProtectedRoute require="organizer"` wrapping `DashboardLayout role="organizer"`. Every organizer page works on the current tournament chosen on the dashboard.

| Path | Page component | Description |
|---|---|---|
| `/organizer/dashboard` | `pages/tournament-organizer/Dashboard` | Overview and current-tournament switcher. |
| `/organizer/tournaments` | `pages/tournament-organizer/Tournaments` | Create and manage tournaments, open or close registration. |
| `/organizer/registrations` | `pages/tournament-organizer/Registrations` | Entry list. |
| `/organizer/registrations/:id` | `pages/tournament-organizer/RegistrationReview` | Review one registration. |
| `/organizer/payments` | `pages/tournament-organizer/Payments` | Entry payments. |
| `/organizer/payments/:paymentId` | `pages/tournament-organizer/PaymentReview` | Review one payment proof. |
| `/organizer/brackets` | `pages/tournament-organizer/Brackets` | Draws and brackets. |
| `/organizer/matches` | `pages/tournament-organizer/Matches` | Matches and umpire assignment. |
| `/organizer/schedule` | `pages/tournament-organizer/Schedule` | Match schedule. |
| `/organizer/players` | `pages/tournament-organizer/Players` | Player masterlist. |
| `/organizer/reports` | `pages/tournament-organizer/Reports` | Tournament totals and PDF report. |
| `/organizer/earnings` | Redirect | Old link, redirects to `/organizer/reports`. |
| `/organizer/settings` | `pages/views/Settings` | Account settings. |
| `/organizer/profile` | `pages/views/Profile` | Own profile. |

## Player (`/player`)

Layout: `DashboardLayout role="player"`.

| Path | Page component | Description |
|---|---|---|
| `/player/dashboard` | `pages/player/Dashboard` | Next match, entries needing action, own record. |
| `/player/book` | `pages/player/BookCourts` | Book a court. |
| `/player/bookings` | `pages/player/MyBookings` | Own bookings. |
| `/player/tournaments` | `pages/player/Tournaments` | Open tournaments. |
| `/player/tournaments/:id` | `PlayerTournamentDetail` in `pages/player/Tournaments` | One tournament's details and registration. |
| `/player/tournaments/:id/players` | `pages/player/OfficialPlayers` | Official player list of a tournament. |
| `/player/tournaments/:id/draw` | `pages/player/TournamentDraw` | Tournament draw. |
| `/player/tournaments/:id/schedule` | `pages/player/ScheduleRedirect` | Old link; the schedule now lives in Matches. |
| `/player/entries` | `pages/player/Entries` | Own tournament entries. |
| `/player/entries/:id/payment` | `pages/player/Payment` | Pay for an entry and upload proof. |
| `/player/invite/:entryId` | `pages/player/Invite` | Accept or decline a partner invite from an email link. |
| `/player/matches` | `pages/player/MyMatches` | Own matches and schedule. |
| `/player/organizer` | `pages/player/Organizer` | Request organizer access or redeem a co-organizer invite code. |
| `/player/live` | `pages/player/LiveScores` | Live matches from joined tournaments. |
| `/player/umpire` | `pages/player/Umpire` | Umpire console for assigned matches. |
| `/player/pickleball-rules` | `pages/player/PickleballRules` | Plain-language pickleball rules. |
| `/player/history` | `pages/player/History` | Completed tournaments. |
| `/player/history/:id` | `pages/player/HistoryDetail` | One completed tournament's results. |
| `/player/players/:id` | `pages/player/PlayerProfile` | Another player's public tournament record. |
| `/player/reviews` | `pages/player/Reviews` | Court ratings and reviews. |
| `/player/settings` | `pages/player/Settings` | Account settings. |
| `/player/profile` | `pages/views/Profile` | Own profile. |
