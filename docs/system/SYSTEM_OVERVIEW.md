# Shuddle Arena: System Overview

Sections 1.3 to 1.7 of the API documentation. Everything here is taken from the project source (`server/src`, `app/src`, `db/dbschema.js`, `api.md`, `README.md`).

## 1.3 Description

Shuddle Arena is a web-based platform for managing badminton and pickleball courts and tournaments. It serves platform administrators, court owners, arena staff, tournament organizers and players. The system replaces manual court scheduling, paper registration forms and hand-tallied scoresheets with a single platform that records every booking, entry, payment and match result accurately and in real time. Players can browse available courts, book time slots, register for tournaments and follow live scores from any device. Organizers and staff can manage the whole event, from registration to final standings, through dashboards built for their role.

Distinct user roles, each with specific permissions, keep data accurate and secure. The **Superadmin** manages user accounts, roles and platform integrations, and reviews Tournament Player verifications and account recovery requests. **Court Owners** manage their courts, rates, operating hours, bookings and revenue summaries. **Staff** handle daily arena operations: booking check-ins, court availability, identity change requests and operational reports. **Tournament Organizers** run their assigned tournaments: categories, registrations, payment verification, refunds, draws, court scheduling, umpire assignment and reports. **Players** book courts, enter tournaments (singles or doubles), submit payment proof, and view their matches, results and history. Scores are entered only by the assigned **umpire** at the court through a one-time code. This keeps results trustworthy, because organizers can monitor matches live but cannot edit scores. The server enforces this role structure on every request, so each user can do their own tasks and nothing outside their scope.

Automated email notifications keep every participant informed. The system sends signup verification codes, partner invitations, payment decisions, umpire codes, schedule changes and verification outcomes, which cuts down manual follow-ups for organizers. Tournament scheduling is automated as well. The court planner fits matches across courts and days (Asia/Manila time), respects lunch and dinner breaks and rest periods between matches, and explains any conflicts in plain words. Draws, standings, bracket advancement and corrections are calculated by the system rather than by hand, which greatly reduces the chance of human error.

Shuddle Arena improves the efficiency of court and tournament operations. It is one solution for booking courts, verifying players' identities, collecting and checking tournament fees, generating brackets and schedules, and publishing results. Automating these tasks improves the accuracy of records, makes competition fairer, and lets organizers and arena staff spend their time serving players instead of managing paperwork.

## 1.4 Key Features

- **Secure Login:** Users sign in with email and password or with **Google Sign-In**. Passwords are hashed with bcrypt, and every login issues a fresh session.
- **Email Verification on Sign-Up:** New accounts confirm their email address with a 6-digit code (valid for 15 minutes, locked after 5 wrong tries) before the account is created.
- **Error Handling:** Every error is returned in one consistent format (`VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `CONFLICT`, `RATE_LIMITED`, and others). Login errors are generic so they don't reveal which accounts exist, and internal details are never shown to the user.
- **Role-Based Access:** Five roles (Superadmin, Court Owner, Staff, Tournament Organizer, Player) are enforced on the server. Organizers can manage only the tournaments they are assigned to.
- **Court Booking:** Players see a booking calendar of open, booked, closed and tournament slots per court, then book, view and cancel reservations. Overlapping bookings are blocked using database transactions.
- **Court and Facility Management:** Court Owners and Staff manage courts, hourly rates, operating hours and court status (available, booked, maintenance, inactive), and Staff check players in and out.
- **Tournament Management:** Organizers create tournaments and categories, review registrations, verify manual payments (GCash, bank), handle withdrawals and refunds, and postpone or cancel events.
- **Tournament Player Verification:** Players submit a valid ID, a birth certificate, and a guardian ID if they are under 18. The Superadmin approves them and assigns a unique Tournament Player ID (`TP-XXXXXXXX`). Verified identity fields are locked, and corrections go through a change request with proof.
- **Doubles Partner Invitations:** Players find partners by name, Tournament Player ID or email. Invitations are sent in the app and by email, with one-time Accept/Decline links that expire after 48 hours.
- **Draws and Scheduling:** The system generates brackets (including double elimination for pickleball) and schedules matches across courts and days, with break times, rest slots and conflict explanations.
- **Umpire Live Scoring:** Assigned umpires score matches point by point and record retirements, walkovers and disqualifications. Players and organizers follow live scores, and a short correction window lets the umpire fix a mistake.
- **Email Notifications (Brevo):** Automated emails for signup codes, invitations, payment decisions, umpire codes, schedule changes, verification results and password setup.
- **Google Drive:** Users can connect their Google Drive and save generated PDF reports into a dated `shuddle-arena reports` folder.
- **Reports and Exports:** Revenue, booking, tournament, organizer and player reports with CSV and PDF exports, plus an audit history of important actions.
- **Maps (Leaflet):** The landing page shows the arena location on an interactive map.
- **Calendar View:** Court Owners and Staff see bookings in a monthly schedule calendar.
- **Account Recovery:** A player who is locked out of an old account can claim it from a new account. A Superadmin reviews the ID, and a 48-hour hold with an objection link protects the original owner.
- **Account Management:** The Superadmin can invite staff, change roles, suspend or restore accounts, and permanently delete an account. Players can archive cancelled or withdrawn entries.
- **Superadmin Confirmation:** Sensitive admin actions (changing integration keys, granting admin roles, deleting accounts) require an emailed one-time code plus the admin's personal PIN.
- **Concurrency Control:** Edit locks stop two users from overwriting each other's changes to the same court, tournament or schedule.
- **Secure Logout:** Logout destroys the session on the server and clears the session cookie. Changing the password signs out every other session.

## 1.5 Version

1.0.0 (Beta)

## 1.6 Base URL

```
http://localhost:4000/api
```

The frontend development server runs at `http://localhost:5173`. The API port can be changed with the `PORT` environment variable.

## 1.7 Authentication

Shuddle Arena uses **server-side session authentication**, not JWT. When a user signs in, the server checks the credentials and creates a session stored in MongoDB. The browser receives only a random session ID in a cookie: `sid` locally, `__Host-sid` in production. The cookie is `HttpOnly`, so JavaScript can't read it. It is `SameSite=Lax`, and it is `Secure` (HTTPS only) in production. Sessions expire after 24 hours by default (`SESSION_MAX_AGE_MS`). A new session ID is issued at every login to prevent session fixation.

To block automated attacks, **Google reCAPTCHA v2** protects login, signup code requests, forgot-password and reset-password requests whenever the integration is enabled. When the reCAPTCHA check passes, the server compares the password against its bcrypt hash. If the password is valid, the server rotates the session and returns the user's identity. Users can also sign in with **Google**. A new Google user verifies an emailed code, chooses a role (player or court owner) and sets a password to finish creating the account.

Authenticated requests send the session cookie automatically (`credentials: 'include'`). On every request the server reloads the account's status and roles, so a suspension or role change takes effect immediately. Login attempts are limited to 5 per 15 minutes per IP address. Write requests from other websites are rejected using `Origin` and `Sec-Fetch-Site` checks.
