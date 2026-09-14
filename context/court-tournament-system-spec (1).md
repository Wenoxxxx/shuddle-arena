# Court Booking & Tournament Management System
### System Specification — Problem Statement, User Roles, User Stories & Flow

---

## 1. Problem Statement

Sports facility operators, tournament organizers, and players currently rely on fragmented,
manual processes — phone calls, spreadsheets, cash payments, and paper brackets — to manage
court bookings and tournaments. This creates:

- Double-bookings and unclear court availability
- No centralized visibility for owners into revenue or usage
- Manual, error-prone tournament bracket creation and match scheduling
- No unified way for players to book courts, register for tournaments, track rankings,
  or leave reviews
- Delayed or missed communication about schedule changes, cancellations, and refunds

**Goal:** Build a single web/mobile platform that lets court owners, their staff, tournament
organizers, and players manage bookings, tournaments, payments, and communication through
role-specific dashboards, with a Super Admin overseeing the entire system.

---

## 2. User Roles Overview

| Role | Role Summary |
|---|---|
| **Super Admin** | Owns and governs the entire platform. Full CRUD access to all data and all dashboards. |
| **Court Owner** | Owns/manages one or more courts/venues. Manages listings, staff, revenue, and reports. |
| **Staff** | Employed/assigned by a Court Owner to run day-to-day, on-site court operations. |
| **Tournament Organizer** | A Player who has been invited/promoted to create and run tournaments. |
| **Player** | End user who books courts, joins tournaments, pays online, and builds a profile/ranking. |

**Role hierarchy / relationship notes:**
- Every **Tournament Organizer must first exist as a registered Player**. Organizer capability
  is an *upgrade* to a player account, not a separate signup path.
- There are **two ways to become a Tournament Organizer**:
  1. **Main Organizer (Staff-assigned):** A Player coordinates with **Staff** (requests to run
     a tournament) → Staff reviews/approves the request → Staff assigns/promotes that Player
     to **Main Tournament Organizer**, unlocking the Organizer dashboard on their account.
  2. **Co-Organizer (Peer-invited):** Once a Main Organizer exists, they can invite additional
     Players as co-organizers by generating a **6-digit invite code**, which the invited Player
     redeems to unlock Organizer access for that specific tournament.
- **Staff** accounts are created and managed by a **Court Owner** (not self-registered).
- **Super Admin** can view/act on behalf of any dashboard (Court Owner, Staff, Organizer, Player).

---

## 3. Functional Requirements — Common to All Users

| Feature | User Story |
|---|---|
| User Sign-Up | As a new user, I want to create an account with my personal information so that I can access the system. |
| User Sign-In | As a user, I want to securely log in so that I land on my role-specific dashboard. |
| Forgot Password | As a user, I want to reset my password via an emailed verification link so that I can recover access to my account. |
| Dashboard | As a user, I want to see real-time updates on tournaments and court bookings relevant to me so that I stay informed. |
| Notifications & Reminders | As a user, I want automated email/push alerts for upcoming bookings, match times, schedule changes, and important events so that I don't miss anything. |

---

## 4. Role-Based Functional Requirements & User Stories

### 4.1 Super Admin — *Admin Dashboard*
Controls the total behavior of the system.

| Feature | User Story |
|---|---|
| Full System CRUD | As a Super Admin, I want full create/read/update/delete access across all data so that I can manage the platform end-to-end. |
| Cross-Dashboard Access | As a Super Admin, I want access equivalent to any other user's dashboard so that I can support, audit, or intervene when needed. |

---

### 4.2 Court Owner — *Court Owner Dashboard*

| Feature | User Story |
|---|---|
| Court Listing Management | As a Court Owner, I want to input court details (number of courts, court name, location) so that players can find and book them. |
| Report Summaries | As a Court Owner, I want to view summarized reports so that I can understand facility performance at a glance. |
| Staff Account Management | As a Court Owner, I want to create and manage staff accounts so that I can delegate daily operations. |
| Revenue & Analytics Dashboard | As a Court Owner, I want to view revenue and usage analytics so that I can make informed business decisions. |
| Generate Reports | As a Court Owner, I want to generate detailed reports so that I can review or export operational/financial data. |

---

### 4.3 Staff — *Staff Dashboard*
Created and assigned by a Court Owner.

| Feature | User Story |
|---|---|
| Booking Management | As Staff, I want to manage bookings so that court schedules stay accurate and conflict-free. |
| Check-In / Check-Out | As Staff, I want to check players in and out of their booked slots so that court usage is tracked accurately. |
| Court Availability & Status Updates | As Staff, I want to update court availability/status (e.g., maintenance, closed) so that players see accurate real-time info. |
| Cancellation & Refund Handling | As Staff, I want to process cancellations and refunds so that customer issues are resolved on-site. |
| On-Site Issue Reporting | As Staff, I want to report on-site issues (e.g., damaged equipment) so that the Court Owner is informed. |
| Daily Schedule View | As Staff, I want to see the day's schedule so that I can plan and manage operations efficiently. |
| Generate Reports | As Staff, I want to generate operational reports so that the Court Owner has visibility into daily activity. |
| Assign Main Tournament Organizer | As Staff, I want to review a Player's request to run a tournament and assign them as the Main Tournament Organizer so that a verified point-person owns the event. |

---

### 4.4 Tournament Organizer — *Organizer Dashboard*
Must first be a registered **Player**. Two ways in:
- **Main Organizer** — requests Staff to assign them as the tournament's point-person.
- **Co-Organizer** — redeems a 6-digit invite code from the Main Organizer.

| Feature | User Story |
|---|---|
| Tournament Creation | As an Organizer, I want to create tournaments (rules, dates, venue, categories) so that players can register. |
| Tournament Registration Oversight | As an Organizer, I want to review and manage player registrations so that the tournament roster is accurate. |
| Bracket Generation | As an Organizer, I want brackets generated automatically (or manually adjusted) so that matches are fairly structured. |
| Match Scheduling | As an Organizer, I want to schedule match times/courts so that the event runs smoothly. |
| Player Masterlist | As an Organizer, I want a consolidated list of all registered players so that I can manage the roster efficiently. |
| Revenue & Analytics Dashboard | As an Organizer, I want to view revenue/analytics from tournament registrations so that I can evaluate event performance. |
| Tournament History | As an Organizer, I want to view past tournaments so that I can reference historical data. |
| Generate Reports | As an Organizer, I want to generate tournament reports so that I can share results/summaries with stakeholders. |
| Invite Co-Organizers | As a Main Organizer, I want to invite other players as co-organizers via a 6-digit code so that I can delegate tournament management. |

---

### 4.5 Player — *Player Dashboard*

| Feature | User Story |
|---|---|
| Court Booking | As a Player, I want to book courts so that I can reserve a time to play. |
| Tournament Registration | As a Player, I want to register for tournaments so that I can compete. |
| Online Payment Processing | As a Player, I want to pay online (bookings/registrations) so that I don't need cash on-site. |
| Cancellation Requests | As a Player, I want to request cancellations so that I can get refunds or free my slot when plans change. |
| Live Scoring | As a Player, I want to view live scores during matches so that I can follow tournament progress in real time. |
| Player Profile & Match History | As a Player, I want to view my profile and match history so that I can track my performance over time. |
| Court Ratings & Reviews | As a Player, I want to rate and review courts so that I can share feedback with other players. |
| Player Ranking & Seeding | As a Player, I want to see my ranking/seeding so that I understand my competitive standing. |
| Request Main Organizer Status | As a Player, I want to coordinate with Staff to request becoming the Main Tournament Organizer so that I can create and run my own tournament. |
| Become a Co-Organizer | As a Player, I want to accept an organizer invite (6-digit code) from a Main Organizer so that I can unlock organizer features for a tournament. |
| Locked Organizer Pages | As a Player without organizer status, I should see organizer-only pages as locked/inaccessible so that role boundaries are enforced. |

---

## 5. System Flow

### 5.1 High-Level Account & Role Flow

```
                          ┌────────────────────┐
                          │   New User Signs Up │
                          └──────────┬──────────┘
                                     │
                                     ▼
                          ┌────────────────────┐
                          │  Email Verification │
                          └──────────┬──────────┘
                                     │
                                     ▼
                          ┌────────────────────┐
                          │   Login (Sign In)   │
                          └──────────┬──────────┘
                                     │
              ┌──────────────┬──────┴───────┬───────────────┐
              ▼              ▼              ▼               ▼
        ┌───────────┐  ┌───────────┐  ┌───────────┐   ┌───────────┐
        │ Super     │  │ Court     │  │  Staff    │   │  Player   │
        │ Admin     │  │ Owner     │  │ (created  │   │ Dashboard │
        │ Dashboard │  │ Dashboard │  │ by Owner) │   │           │
        └───────────┘  └───────────┘  └─────┬─────┘   └─────┬─────┘
                                             │                │
                                             │◄───────────────┘
                                             │   Player coordinates with Staff,
                                             │   requests to run a tournament
                                             ▼
                              Staff reviews request & assigns Player
                                    as MAIN Tournament Organizer
                                             │
                                             ▼
                              ┌───────────────────────────────┐
                              │   Main Organizer Dashboard     │
                              │ (unlocked on top of the        │
                              │  Player account)               │
                              └───────────────┬─────────────────┘
                                              │
                                Main Organizer generates a
                                6-digit invite code
                                              │
                                              ▼
                              ┌───────────────────────────────┐
                              │   Co-Organizer Dashboard       │
                              │ (unlocked on the invited        │
                              │  Player's account)              │
                              └───────────────────────────────┘
```

**Notes:**
- Super Admin is provisioned separately (not via public sign-up).
- Staff accounts are created *by* the Court Owner from within the Court Owner Dashboard —
  Staff do not self-register.
- Every Organizer account (Main or Co-) is a Player account with an additional unlocked
  role/permission set.
- **Main Organizer** status is granted through **Staff approval** (Player requests it directly
  from Staff).
- **Co-Organizer** status is granted peer-to-peer via a 6-digit invite code issued by the
  Main Organizer.

---

### 5.2 Authentication Flow

1. User submits sign-up form (personal info) → account created (pending/unverified).
2. Verification email sent → user confirms → account activated.
3. User logs in with credentials → system authenticates → routes to role-specific dashboard.
4. **Forgot Password:** user requests reset → verification link emailed → user sets new
   password → redirected to login.

---

### 5.3 Court Booking Flow (Player)

```
Player Dashboard
      │
      ▼
Browse Courts (location, availability, ratings)
      │
      ▼
Select Court + Time Slot
      │
      ▼
Online Payment
      │
      ▼
Booking Confirmed → Notification sent (email/push)
      │
      ▼
Staff sees booking on Daily Schedule
      │
      ▼
Day of Booking: Staff Check-In → Play → Staff Check-Out
      │
      ▼
(Optional) Player leaves Court Rating/Review
```

**Cancellation branch:** Player submits Cancellation Request → Staff/Owner reviews →
Refund processed → Notification sent to Player.

---

### 5.4 Tournament Flow (Organizer + Player)

```
Player coordinates with Staff to request running a tournament
      │
      ▼
Staff reviews & assigns Player as MAIN Tournament Organizer
      │
      ▼
(Optional) Main Organizer invites Co-Organizers via 6-digit code
      │
      ▼
Organizer creates Tournament (rules, dates, venue, fees)
      │
      ▼
Players register for Tournament + pay online
      │
      ▼
Organizer reviews Registration Oversight / Player Masterlist
      │
      ▼
Organizer generates Bracket
      │
      ▼
Organizer sets Match Schedule
      │
      ▼
Notifications sent to Players (match times/schedule changes)
      │
      ▼
Matches Played → Live Scoring updated in real time
      │
      ▼
Results feed into Player Ranking/Seeding + Match History
      │
      ▼
Tournament closes → moves to Tournament History
      │
      ▼
Organizer generates Reports (revenue, participation, results)
```

---

### 5.5 Reporting & Oversight Flow

```
Staff (daily ops) ──► generates operational reports ─┐
                                                       ▼
Court Owner ◄── views summarized reports & revenue/analytics dashboard
                                                       │
                                                       ▼
                                            Super Admin (full visibility,
                                            can access any dashboard/report)

Organizer (tournament ops) ──► generates tournament reports ──► visible to
                                                                  Super Admin
```

---

## 6. Role Permission Matrix (Summary)

| Capability | Super Admin | Court Owner | Staff | Organizer | Player |
|---|:---:|:---:|:---:|:---:|:---:|
| Full CRUD / all dashboards | ✅ | ❌ | ❌ | ❌ | ❌ |
| Manage court listings | ✅ | ✅ | ❌ | ❌ | ❌ |
| Manage staff accounts | ✅ | ✅ | ❌ | ❌ | ❌ |
| Booking mgmt / check-in-out | ✅ | View | ✅ | ❌ | Self-booking only |
| Create tournaments | ✅ | ❌ | ❌ | ✅ | ❌ (until invited) |
| Register for tournaments | ✅ | ❌ | ❌ | ✅ (as player) | ✅ |
| Book courts | ✅ | ❌ | ❌ | ✅ (as player) | ✅ |
| Revenue & analytics dashboard | ✅ | ✅ (own venues) | ❌ | ✅ (own tournaments) | ❌ |
| Generate reports | ✅ | ✅ | ✅ | ✅ | ❌ |
| Invite organizers | ✅ | ❌ | ❌ | ✅ | ❌ |

---

## 7. Open Questions for Refinement
- What happens if a Player is removed/demoted from the Organizer role — does history persist?
- Can a Staff member work across multiple Court Owners, or is it one-to-one?
- Does the 6-digit invite code expire or have a usage limit?
- What payment gateway(s) are supported, and who receives payouts (Owner vs. platform)?
- Are refunds automatic (policy-based) or always require Staff/Owner manual approval?
