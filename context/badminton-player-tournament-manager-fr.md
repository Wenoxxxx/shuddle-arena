# ShuddleArena - Badminton Tournament Module (Player and Tournament Manager)

Functional requirements and domain guide for AI coding agents and developers.

## 0. How to use this document

**Scope (build this):**
- The **Player** and **Tournament Manager** features for **badminton** tournaments.
- The Player-side "Tournament" tab and the Tournament Manager-side "Tournament Organizing" tab, which are currently blank.

**Out of scope (do not build, do not change):**
- Pickleball tournaments (later phase).
- Court Owner, Staff and Super Admin features, except where this document names a small touchpoint (role assignment, booking calendar blocking).
- Spectator / guest mode. It is deliberately removed for now. See section 12.
- A Referee role. It is removed. Only Umpires exist.
- Online payment gateways. Payment is manual (GCash QR or bank details plus proof upload).
- Double elimination brackets (not in v1).

**Context:**
- The booking management part of ShuddleArena already exists. Reuse its auth, user accounts, notifications, and court/calendar data. Do not create a parallel auth or notification system.
- The team that wrote this includes badminton athletes. The lead developer may not know how badminton tournaments work, so section 1 explains the domain. Follow it literally.
- Items tagged **[DEFAULT]** are suggested behaviors the team has not objected to. Implement them, but keep them easy to change.
- Items tagged **[OPEN]** are undecided. Do not invent an answer. Build the surrounding feature so the decision can be plugged in later, and list what you assumed.
- Prefer configuration over hard-coding. Most tournament rules are set per tournament by the Tournament Manager.

---

## 1. Badminton tournament primer

### 1.1 Events and entries
- **Singles**: one player per side. **Doubles**: two players per side (a pair).
- Doubles kinds: **Men's**, **Women's**, **Mixed**. Singles are Men's or Women's.
- An **entry** is what registers for a category. A singles entry has 1 player. A doubles entry has 2 players. The number of players and the number of entries are different numbers (for example 166 players can make 115 entries). Slots, brackets, fees and standings all count **entries**, not players.
- A **category** is what the Tournament Manager defines per tournament, for example "Men's Doubles", "Women's Singles", "Mixed Doubles 35+". A category may have an optional **level label** (for example Beginner, Intermediate, Advanced) and/or an **age group**. Level labels are free text set by the manager, not a fixed system list.

### 1.2 Scoring
- **Rally point**: every rally scores a point for the winner of the rally.
- Typical game: first to **21**, must **win by 2**, with a **cap** (typically 30: at 29-29 the next point wins). Some local events use a single game to 31 or other targets.
- Typical match: **best of 3 games** (first to win 2 games).
- All of these are **configurable per tournament, and per round**: points per game, win-by margin, point cap, number of games per match (1 or 3). Group stages are often one game; finals are often best of 3.
- Store scores **per game**, for example `[21-18, 19-21, 21-15]`. Never store only a combined number.
- Games to win a match = `ceil(gamesPerMatch / 2)`.
- A game is won when a side reaches the target with at least the win-by margin, or reaches the cap.
- In a deciding game (game 3 of 3 for 21-point games), sides change ends when the leading side first reaches 11. In other games the interval at 11 is a short rest. Sides also change ends between games.

### 1.3 Serve rules (needed by the umpire scoring screen)
- The umpire assigns, after the coin toss, who serves, who receives, and which end each side takes (the winner of the toss chooses one of these, the other side chooses from the rest).
- **Singles**: the server serves from the right service court when the server's own score is even, and from the left when it is odd. The winner of each rally serves next.
- **Doubles**: the serving side keeps serving while it wins rallies; the same server serves again from the alternate service court after each point won. When the receiving side wins a rally it becomes the serving side, and the player in the correct service court (by the side's score parity: even right, odd left) serves.
- The system should show current server, receiver, and service court. Players on the scoring screen are assigned to "boxes" (court sides) once at the start of each game.

### 1.4 Formats
- **Round robin (group)**: every entry in a group plays every other entry in that group once. Used to rank entries.
- **Single elimination (knockout)**: lose once and you are out. Bracket size is a power of 2 (8, 16, 32...). If there are not enough entries, empty places are **byes** (the opposing entry advances without playing). Byes go to the top seeds.
- **Typical local tournament (the default format)**: round robin groups, then the **top 1 or top 2** of each group advance to a **single elimination** stage that starts at the **round of 16 or quarterfinals**.
- Per category the manager chooses one of:
  1. Round robin groups, then single elimination
  2. Pure round robin (one group)
  3. Pure single elimination

### 1.5 Seeding and separation
- **Seeds** are strong entries placed so they do not meet early. Seeding is optional and chosen manually by the manager.
- **Separation (club separation)**: entries with the same team/club should not be in the same group or the same early part of a bracket. It is a **soft rule**, because it cannot always be satisfied. Priority order: seeds first, then team separation, then (optionally) city separation, then random.

### 1.6 Match outcomes
- `NORMAL`: played to a normal result.
- `WALKOVER` (default): a side did not show up, and the other wins.
- `RETIRED`: a side stopped mid-match (injury). Scores so far are kept and the other side wins.
- `DISQUALIFIED`: a side is removed by the manager or umpire.
- `DOUBLE_DEFAULT`: both sides did not show up.

---

## 2. Roles and access

| Role | What it is | How it is obtained |
|---|---|---|
| Player | Every user starts here. Has a profile, ID, history. | Self-registration |
| Tournament Manager | Creates and runs tournaments. | A user must be a signed-in **player first**. The player **requests the organizer role** from the Organizer page, **staff approves the request**, and the player redeems the **invite code** that approval issues. **[OPEN] team to decide: Super Admin vs Staff approval** (the old requirements had the Super Admin assign the role directly). |
| Umpire | A player who records scores for one court on one day. | Not a separate account. A Tournament Manager invites a registered player and issues a court code for a given day (section 9). |

Rules:
- **Several Tournament Managers can share one tournament.** All of them have equal rights on that tournament. All their actions are audit-logged with who did it.
- A user can hold Player plus Tournament Manager. A manager who also wants to compete: **[OPEN]** whether a manager may enter their own tournament. Suggested: block it.
- **There is no Referee.** Remove any Referee dashboard/role from the feature set. Score disputes are resolved by the Tournament Manager (correct or override scores). Super Admin handles escalations only.
- **Everything in this module requires sign-in.** There is no public or guest view for now.

---

## 3. Player account and identity

### 3.1 Registration / profile fields
| Field | Notes |
|---|---|
| First name, last name, middle initial (optional) | Must match the ID. |
| Birthdate | **Date picker only**, never free text. Age is computed from it. Age drives age-group eligibility and the under-18 rule. |
| Sex | Needed for Men's / Women's / Mixed eligibility. |
| Address | **Cascading dropdowns** from the official Philippine geographic list: region, province, city/municipality, barangay. No free text, so places are valid and consistent. |
| Contact number, email | Email is used for letters and notices. |
| Team / club | **Separate field** from address. Free text with **autocomplete suggestions from existing teams**, so spellings stay consistent. A new team can be added. Optional for players with no team. |
| Valid ID photo | Required. School ID or government ID. |
| Guardian ID photo | Required if the player is under 18: the ID of a parent, coach or guardian. |
| Birth certificate (PSA/NSO) | Required only to enter **age-group categories**. |

### 3.2 Verification and storage
- **The Tournament Manager verifies IDs.** Verification is stored **once per account** (`idStatus: unverified | verified | rejected`, with who verified and when), so the player is not asked to re-upload for every entry. As built, approving an entry through registration review sets the player's `idStatus` to `verified`, and rejecting a document sets it to `rejected`. **[DEFAULT]** Birth certificate and guardian ID follow the same once-per-account approach.
- If a document is rejected, the player re-uploads, and verification starts again.
- Rules: the name on the account must match the ID. One person = one verified identity, so detect duplicate accounts (same name + birthdate, same ID).
- **Privacy**: ID photos, guardian IDs and birth certificates are sensitive personal data (Philippine Data Privacy Act). Store them in private storage (no public URLs; use short-lived signed URLs). Only **Tournament Managers (of tournaments the player entered)** and the **Super Admin** can view them. Never show them on any list, profile, or page visible to other players. Log every view. **[OPEN]** Retention period for these files.
- Team/club and place are used for bracket separation, so they are stored as separate, filterable fields.

---

## 4. Tournament setup (Tournament Manager)

### 4.1 Tournament fields
- Name, **poster** (image), description, rules and regulations (text), venue.
- Start and end **date**; start and end **time** (the end time is approximate, because tournaments run late).
- Registration period (opens, closes). Optional waitlist behavior **[OPEN]**.
- **Courts**: the number of courts, each with its available dates and times. A court can be cancelled later, which triggers rescheduling (section 8).
- **Max players/entries** for the whole tournament and per category. A slot is one **entry**.
- **Per-player category limit** (max entries one player may hold in this tournament). Shown on the poster/details page.
- **Entry fee** per category. For doubles it is **per pair**.
- **Payment details**: GCash QR image and/or bank details, **payment deadline**, **refund policy text** (shown before payment), and withdrawal cutoff.
- **Jersey option**: yes/no. If yes, the payment form asks for jersey sizes (a size per player). If no, the field is not shown at all (most tournaments give a free jersey and the form should not ask).
- **Scoring rules**: default points per game, win-by margin, cap, games per match, with per-round overrides (section 1.2).
- **Schedule settings**: estimate match duration by scoring format; set coin toss/briefing, warm-up, interval and change-of-ends gaps; configure minimum player rest and the "you're next" reminder lead.
- **Tie-break order** (round robin). **[DEFAULT]** see section 10, configurable.
- Contact person (name, number, email) shown in letters.
- Co-managers: add or remove other Tournament Managers.

### 4.2 Categories
Per tournament, the manager defines the categories players can choose from:
- Singles or doubles; men's, women's or mixed.
- Optional age group and optional level label.
- Entry fee, slot limit.
- **Format** (section 1.4) with: number of groups or group size, how many qualify per group (top 1 or top 2), and where the knockout starts (round of 16 or quarterfinals). Different categories in the same tournament can use different formats.
- Whether the category requires the birth certificate (age categories).
- **Players never declare their own skill level.** The level label on a category is only informational. The manager screens each entry and can reject it as "level too high".

### 4.3 Tournament status
`draft -> open -> closed -> ongoing -> completed`, plus `postponed` and `cancelled`.
- Players only see tournaments that are not in `draft`.
- `postponed` / `cancelled`: notify all entered players. A refund process starts for paid entries according to the refund policy. Court blocks in the booking calendar are released.
- Categories and format settings are **locked once brackets are generated**. The manager can **reset** the draw to unlock (this clears bracket and schedule, with a confirmation).
- Resetting a draw after schedule publication unpublishes the tournament schedule, releases its booking blocks and notifies entered players. Generate and publish the replacement schedule again.

---

## 5. Player: browsing and entering a tournament

### 5.1 Browse
- Tournament list: filter by date, location, category type and status (open, closed, ongoing, completed).
- Tournament page: poster, venue, dates, categories with fees and slots left, per-player limit, rules, registration deadline, payment details (visible when paying), contact person.
- Also: the **official players list** (section 11), schedule, standings, live scores, history. All require sign-in.

### 5.2 One entry per form
- **One entry at a time.** Never put several entries in one form. The player submits a separate form per category.
- A player can have several entries up to the per-player limit. The system **warns the manager** during review when a player exceeds the limit (the manager then sends a notice before confirming, as in section 6.2).

### 5.3 Entry form
- The form is **pre-filled from the player profile** (name, address, team, contact). The player only chooses the category, confirms details, and provides what the category needs.
- **Singles**: the player's profile, ID (already verified once), plus birth certificate if the category is age-based.
- **Doubles**: the person submitting the entry first **invites a partner** by searching **verified players** (selection only, a typed-only name is rejected; names must be linked to real accounts). **The partner must accept the invite before the entry goes to the manager.** If the partner declines or does not reply before a set time, the entry is cancelled. Optional: submit with "needs partner" and let the system hold the entry as `PENDING_PARTNER` until someone accepts.
- **One team/club per entry.** For a pair, default to the submitter's team and allow changing it. Separation uses this one value.
- Automatic checks (block with an error message, do not wait for the manager): registration closed (after deadline or status not `open`), category full, ineligible sex or age group for the category, duplicate entry, same partner paired twice in a category, partner is the same account as the submitter.

### 5.4 Entry codes
Every entry gets a unique **entry code** (for example `ENT-XXXXXX`) when it is approved. It is the reference for payments, emails and later lookups.

---

## 6. Tournament Manager: registration review, payment and masterlist

### 6.1 Entry lifecycle (state machine)

```
Singles:  SUBMITTED -> UNDER_REVIEW
Doubles:  PENDING_PARTNER -> (partner accepts) -> UNDER_REVIEW
                          -> (partner declines/expires) -> CANCELLED

UNDER_REVIEW -> REJECTED (reason, final unless player resubmits)
UNDER_REVIEW -> APPROVED  (slot is held; entry code issued; payment deadline starts)

APPROVED -> PAYMENT_SUBMITTED (player uploaded proof)
APPROVED -> EXPIRED (payment deadline passed; slot released)
PAYMENT_SUBMITTED -> ACTIVE (manager confirms payment; entry is in masterlist and draw)
PAYMENT_SUBMITTED -> APPROVED (proof rejected; player can resubmit before the deadline)

ACTIVE -> WITHDRAWN (before the withdrawal cutoff) | CANCELLED (by manager) | DISQUALIFIED
```

Rules:
- **An approved entry holds its slot until the payment deadline.** Slot count = `ACTIVE + APPROVED + PAYMENT_SUBMITTED`.
- **An entry is only added to the system's masterlist, brackets and standings once it is paid and confirmed (`ACTIVE`).**
- Late payment **[DEFAULT]**: after `EXPIRED` the player must resubmit, and only if slots remain. The manager may manually reinstate an entry.
- Withdrawals and cancellations: allowed until the cutoff set by the manager. Refunds follow the tournament's refund policy. After the draw is generated, a withdrawal triggers a manual bracket fix by the manager (a walkover for the next opponent).

### 6.2 Screening and letters
- The manager reviews each entry: player data, ID (and guardian ID, birth certificate), partner status, player history (flag if the same pair has won previously at the same level).
- The manager presses **Approve** or **Reject**, and the system sends a **confirmation letter** or **rejection letter** (in-app notification and email) with details already attached.
- **For rejection, the manager must first choose a reason** from presets, and may add a note:
  - ID unclear or does not match the name
  - Guardian ID missing (under 18)
  - Birth certificate missing or invalid (age categories)
  - Exceeds the per-player category limit
  - Level too high
  - Previous winner with the same partner at the same level
  - Category full or registration closed (the system blocks these automatically; keep the reason only for edge cases such as a waitlist)
  - Partner not confirmed
  - Incomplete information, or duplicate entry
  - Other (with a note)
- The letter includes: entry code, player names, category, team/club, status (approved or rejected), remarks (if rejected), payment rules and details (if approved), next required actions, and contact person.
- **Exceeds-limit flow**: when a player goes over the per-player limit, the system warns the manager and the manager sends a notice to the player before confirming the entry.

### 6.3 Payment (manual, no payment gateway)
- After approval, the player sees the entry in a **Payments** page with: amount (the total for the pair in doubles), GCash QR and/or bank details, the payment deadline, and the refund policy.
- Either partner can pay for a pair.
- The player fills a **payment form**: entry code (auto-linked), a **screenshot/receipt** that shows the exact amount, reference number, jersey sizes **only if the tournament offers jerseys**, and a final "confirm details" step.
- The manager sees a **payment confirmation page**: who has paid, who has not, proofs, and **total amount collected**. The manager confirms or rejects each proof (with a reason). Confirmation can send an automated "ready to compete" email.
- Keep payment records (who confirmed, when) for the revenue reports.

### 6.4 Masterlist and reports
- Masterlist: edit entries, replace a partner, process withdrawals, export (CSV/PDF), detect duplicates.
- Reports: registration count per category, revenue per category, paid vs unpaid, exports.

---

## 7. Bracket and draw generation (Tournament Manager)

Inputs: all `ACTIVE` entries of a category, the chosen format, seeds (optional), and group/knockout settings.

### 7.1 Group draw (round robin)
- Number of groups (or group size) comes from the category settings. Distribute entries **evenly**: group sizes differ by at most 1.
- Place **seeds** first, one per group (snake order).
- **Team separation (soft rule)**: spread entries of the same team across different groups. The rule may only be broken when entries from one team **exceed the number of groups**; then spread as evenly as possible.
- **City separation** is an optional manager setting, applied after team separation.
- Fill the rest randomly.
- The manager can manually move entries before **locking** the draw.

### 7.2 Knockout bracket (single elimination)
- Size is the next power of 2 above the number of qualifying or registered entries. Add **byes** automatically, given to the top seeds.
- From groups: the top 1 or top 2 per group qualify. **Two qualifiers from the same group must not meet in the first knockout round.** Use the standard crossing pattern (for example A1 vs B2, B1 vs A2).
- Seeds (or group winners) go into separate halves and quarters. Apply team separation (soft) after that. Fill the rest randomly.
- Pure single elimination: same rules, with manual seeds first.
- Winners advance **automatically** when a result is entered. If a score is corrected after the next round was filled, show a warning before changing it.

### 7.3 Controls
- Preview the draw, adjust manually, then **lock**. Locked draws freeze category settings (section 4.3). **Reset** to redo.
- Log every manual change in the audit log.

### 7.4 Current implementation boundary
- The current badminton draw slice supports group → knockout, pure round robin, and pure single elimination. Only `ACTIVE` category entries enter the draw; slots count entries, and blank team values display as `None`.
- Group sizes differ by at most 1. Seeds use snake placement. Team separation is best-effort; optional city separation applies to group placement. `None` is not treated as a shared team.
- Group knockout slots show qualifier positions (for example, `Group A #1`), not predicted players. Same-group first-round pairings are repaired where possible.
- Single-elimination brackets use standard seed positions. Byes advance their slot into the next round at generation.
- Draft draws support entry swaps and seed edits. Seed changes to an existing draw require regeneration. Lock freezes the draw; reset removes matches and unlocks it. Reset requires extra confirmation when match data is scheduled or started.
- Managers see warnings for an open registration window, entries awaiting payment activation, and active entries omitted from a locked draw. Late active entries are never added automatically.
- Player draw view appears only after lock. It shows names, team, group, or bracket position; it never returns player or entry IDs or contact/payment data.
- Draw generation, regeneration, moves, seed changes, lock, and reset are audited with actor and before/after details.
- Scheduling, scoring, standings, winner advancement, withdrawal repair, reports, and other formats remain outside this slice.

---

## 8. Scheduling and court blocking

- After the draw is locked, the manager generates a schedule: each match gets **entry vs entry, team name under each, court, date, time**.
- Tournament courts have a name or number, one or more date/time windows, active/cancelled status and an optional booking-court link. Schedule dates and times use **Asia/Manila**; timestamps are stored in UTC.
- Schedule generation assigns group rounds before knockout rounds. Placeholder knockout slots stay provisional; bye matches are skipped. Manual moves, swaps and locked times are supported. Concurrent manager edits use a schedule revision and return 409 when stale.
- Match duration is derived from the scoring format. Add time gaps between consecutive matches for the **coin toss and briefing, warm-up, play time, and intervals/change of ends**. The gaps are configurable.
- **Conflict detection**: the same player or entry in two matches at once; not enough rest between a player's matches (also across categories, including a player in two categories; default 30 minutes); court double-booked; match outside its court window. Resolve severe conflicts before publishing. Recheck provisional matches when their slots resolve.
- Reschedule a match, or handle a cancelled court (move its matches), and **notify affected players**.
- Publish schedule before players can see it. Later changes keep the previous time and notify affected players. **My matches** has upcoming and past matches, pagination, court, opponent/team and a next-match highlight.
- "You're next" reminders run as idempotent jobs: when the match is next on its court or within the configured reminder lead; send at most once per match.
- **Booking system integration**: courts used by a tournament (at its date and times) are **blocked in the existing booking calendar**. A player trying to book a blocked slot sees **"No courts available - tournament ongoing"** with a link to the tournament page, suggesting that they join the tournament. Blocks are released if a court is cancelled or the tournament is cancelled or postponed.
- **[OPEN]** Are tournament courts always court listings of the booking system, and does the Court Owner need to approve the block? Do not decide whether Court Owner approval is required. Default behavior: no approval step; only free slots can be blocked. Pending, confirmed and checked-in bookings block publishing until the manager resolves the conflict. Courts at venues outside the system are not blocked in the calendar. Booking and block creation serialize against the same court revision to prevent races.

---

## 9. Officiating (umpires) and live scoring

### 9.1 Becoming an umpire
- The manager **invites a registered player** to umpire a court on a given day.
- **One code per court per day.** The system generates the code and the manager sends it to the invited player (in-app notification, optionally email). A code can be **revoked or regenerated**.
- **Only 1 umpire per court per day.** Others cannot open the officiating tab for that court.
- To unlock the umpire dashboard the player enters their **name (for validation)** and the **court code**. The dashboard lists only that court's matches for that day.
- Codes expire at the end of that day or when the tournament ends, or when revoked. Lock a code after repeated wrong attempts **[DEFAULT]** (5 attempts, with a cool-down).
- The manager can track active umpires and reassign a court's umpire.

### 9.2 Eligibility
- **A player cannot officiate and play at the same time.**
- **Players who are eliminated (all their entries are out) may officiate on a later day** (from the next day onward, never the same day). Players with no entry at all may officiate any day.
- **[DEFAULT]** Warn the manager if the umpire's team is in the match they would score.

### 9.3 Live scoring (umpire's own device)
1. The umpire starts the match at its scheduled time.
2. After the coin toss, the umpire records who serves, who receives, and which end each side takes, and assigns players to their court sides ("boxes"). In doubles this includes the first server and first receiver.
3. The umpire **adds or deducts a point** (undo). The system keeps the score per game, current server and service court (section 1.3), applies the end-of-game and change-of-ends rules, and **detects the winner automatically** from the scoring rules (target, win-by, cap, games to win).
4. Spectators and players see the score as `number-number` per game.
5. **Retire a player/pair**: the opponent wins, scores so far are kept (`RETIRED`).
6. **Default timer**: if a player/pair is absent at the scheduled time, the umpire can start a **5-minute defaulting time**. If it runs out, the umpire records a `WALKOVER`. If **both** sides are absent, record `DOUBLE_DEFAULT`.
7. The umpire manually "declares a winner" **only** for retirement, default or disqualification. Normal results come from the score.
8. The match is marked completed, and winners advance automatically.

### 9.4 Corrections and audit
- The manager can correct a score, or record a walkover, retirement or disqualification, and can complete a match manually.
- **Every score event is logged** (who, when, device/user, previous value) so it can be reviewed. Score corrections after completion must recalculate standings and the bracket.

### 9.5 Outcomes and standings rules
- `WALKOVER` **[OPEN]**: how it counts for point difference. **[DEFAULT]** the winner is credited the minimum winning score per game (for example 21-0), set in the tournament config so it can change.
- `DOUBLE_DEFAULT`: both lose, no points for either. In a knockout the manager decides how the bracket continues.
- `RETIRED`: the opponent wins, the real scores stand.

---

## 10. Standings and tie-breaks (round robin stages)

- Standings exist only for round robin or group stages. A pure knockout bracket just shows who advanced.
- Columns: Played, Won, Lost, **Points For, Points Against, Point Difference**. Optionally Games Won / Lost.
- **Default ranking order** (configurable per tournament): 1) match wins; 2) head-to-head, only when exactly two entries are tied; 3) **point difference** (points for minus points against, over all group matches); 4) points scored. Anything still tied: manager decides (or a coin flip) **[OPEN]**.
- Standings and the next round **recalculate automatically** whenever a score is entered or corrected.
- The top 1 or top 2 per group (as configured) proceed to the knockout stage automatically.

---

## 11. What players can view

All of the following require sign-in.
- Tournament details, poster, rules, categories.
- **Current draw slice:** players can view group and knockout positions only after a manager locks the draw.
- **Official players page**: a list of **all entries** (approved), and a **separate list of paid entries**. Each row: player/pair names, category, team name, with search by player, team, or category. As built, the page stays hidden until the organizer sets the tournament's `officialPlayersFrom` time; organizers of that tournament always see it.
- Schedule, standings, group/bracket view (win/loss, point difference), and **live scores**.
- **Tournament history**: previous tournaments with scores and winners.
- Player profile and **match history** (win/loss, scores, tournaments joined).
- Never visible: IDs, birth certificates, payment proofs, contact details of other players.
- Organizer Players page shows only active, paid entries in tournaments they manage: names, category, team, entry code and locked-draw group. It is read-only; no ranking, win/loss, documents, payment or contact data.

---

## 12. Spectator mode

Removed from scope for now. The team will decide separately. Design the read-only views so a future "public" visibility flag can be added without rewriting them, but do not build guest access now.

---

## 13. Notifications and emails

Use the existing notification system, plus email where noted.
- Registration confirmation or rejection letter (email and in-app).
- Partner invite, accept, decline.
- Payment request/deadline reminder, payment confirmed or rejected, "ready to compete".
- Entry exceeds per-player limit.
- Draw published, schedule published, schedule change or reschedule, "you're next".
- Officiating code and umpire assignment.
- Tournament postponed or cancelled, refund status.
- Results and final standings.

---

## 14. Audit log

Log: entry decisions and rejection reasons, payment confirmations, ID verifications and document views, bracket edits and resets, schedule generation/edits/publish, court cancellation and blocks, court code generation/revocation, every score event and correction, role changes, withdrawals and refunds. Each log has who, when, before/after.

---

## 15. Changes to the existing functional requirements PDF

- Player "pay entry fees online" -> pay by GCash/bank transfer and submit proof.
- Super Admin "verify new Tournament Manager registrations" -> assign the role to an existing player account.
- Remove the **Referee Dashboard** and Referee mentions elsewhere (Player Officiating Access, Match Experience, Super Admin dispute resolution). Disputes go to the Tournament Manager.
- Officiating access: the 6-digit code is now **per court per day**, and the dashboard is the umpire's only.
- Add Tournament Manager rows: **Registration review (ID verification, approve/reject with letters)** and **Payment verification**.
- Tournament Manager setup: categories, formats, limits and fees are set **per tournament**.
- Player: add partner invites, entry codes, payment form, official players page, and tournament history.

---

## 16. Suggested data model (adjust to the existing schema)

- `User` (existing) + `PlayerProfile`: name, birthdate, sex, address fields (region, province, city, barangay), contact, email, team, `idStatus`, ID/guardian/birth-certificate file refs.
- `Team` (name).
- `Tournament`: details, status, dates, registration window, payment details, jersey option, per-player limit, scoring defaults, tie-break config.
- `TournamentManager` (tournamentId, userId).
- `TournamentCourt` (tournamentId, courtRef, date, start, end, status).
- `Category`: type (singles/doubles), gender, age group, level label, fee, slots, format config.
- `Entry`: category, submitter, team, status, entryCode, approvedAt, paymentDeadline.
- `EntryPlayer` (entry, player, role, partner invite status).
- `Payment`: entry, amount, proofFile, reference, jerseySizes, status, confirmedBy.
- `Group`, `GroupMember`, `Bracket`, `Match` (round, slot, entryA, entryB, court, startTime, status, outcome type), `GameScore` (match, gameNo, scoreA, scoreB), `ScoreEvent` (audit).
- `OfficialAssignment`: tournament, court, date, player, code hash, status, failed attempts.
- `AuditLog`, `Notification` (existing).

---

## 17. Suggested build order

1. Profile fields, address dropdowns, document uploads, ID verification status.
2. Tournament and category setup (manager), tournament list and details (player).
3. Entry form, partner invite, manager review, letters.
4. Payment page, payment verification, masterlist, official players page.
5. Group draw and knockout generation with separation rules.
6. Scheduling, conflict detection, court blocking in the booking calendar.
7. Officiating codes, umpire dashboard, live scoring.
8. Standings, tie-breaks, automatic advancement.
9. History, profile match records, reports, audit log polish.

---

## 18. UI and layout rules

These rules apply to every page in this module, existing and future.

**No overflow.**
- No text may overflow its container or overlap another element. Long names, emails, team names, entry codes and file names wrap, or truncate with an ellipsis plus a full-text tooltip (`title` attribute).
- Tables: the page must never scroll sideways. Wide tables scroll inside their own container, with a sticky header where useful. Cells never overflow.
- A horizontal scrollbar on the page itself is a bug.

**Pagination.**
- Any list or table that would make the user scroll a long way is paginated: default 10 rows for cards, 20 for tables, with page controls, a total count (for example "Page 2 of 5 · 63 entries"), and filters and search that work across pages.
- Never render hundreds of rows at once.

**Spacing.**
- Use the project's existing spacing scale for padding, margins and gaps. Cards and buttons keep even padding. Buttons never wrap awkwardly or collide; they stack on narrow screens.

**Responsive.**
- Usable on mobile (about 360px wide) and on desktop. Multi-column layouts stack on small screens.

**States.**
- Every list handles empty, loading (with a message, never a blank page) and error (with a retry) states without breaking the layout.

**Sub-tabs.**
- When one page or tab holds too many functions, sections or lists, split it into sub-tabs inside that tab instead of stacking one long page.
- One clear purpose per sub-tab, with short labels that never wrap or overflow. On small screens the tab bar scrolls horizontally inside its own container, or collapses into a dropdown.
- The active sub-tab is kept in the URL (for example `?tab=paid`), so refreshing or sharing the link keeps the same view.
- Counts may show on a tab label (for example "To verify (12)"), but they must not break the layout.
- Each sub-tab handles its own pagination, filters, search, and empty, loading and error states.
- Keep at most 2 levels of tabs (a page tab, then sub-tabs). Never put tabs inside sub-tabs.
- Only add sub-tabs where they help. Do not split a small page just to have tabs.

**Sub-tabs in the built pages.**
- Registrations: Pending review · Approved · Waitlisted · Rejected · Cancelled, with counts. Every entry status appears in exactly one tab.
- Payments: All · To verify · Unpaid · Paid · Expired.
- Organizer tournament detail: Details · Categories · Entries · Co-managers · Payment settings.

**UX freedom.**
- Card placements and information in this document and earlier pages are suggestions, not fixed designs. Rearrange, merge, split or remove cards, columns and fields when irrelevant, duplicated or useless to that user. Prioritize task needs first (for example, an umpire needs score controls, not a long details list).
- Keep clean spacing, no overflow, pagination and sub-tabs as above. Never loosen permissions, privacy or data rules for layout.

Player rankings and the platform-wide player masterlist are admin features. **[OPEN]** Team to decide which admin role (Super Admin or Staff) and when to build it. The per-tournament masterlist export is deferred to the reports batch.

---

## 19. Open items (do not invent answers)

1. Court Owner approval for blocking tournament courts, and handling of existing bookings (section 8).
2. Whether a Tournament Manager can enter their own tournament (section 2).
3. Retention period for ID, guardian ID and birth certificate files (section 3.2).
4. Walkover point-difference credit (section 9.5) and tie-breaks that remain unresolved (section 10).
5. Waitlist behavior when a category is full (section 4.1).
6. Whether max players counts entries (default) or individual players (section 4.1).
7. Spectator/public access (team to decide).
8. Withdrawals and refunds after the draw is locked (TODO, later batch). Do not delete locked matches automatically.

---

## 20. Glossary

- **Entry**: a registration for one category (1 player in singles, a pair in doubles).
- **Category**: event type plus optional age group and level label, defined by the manager.
- **Seed**: an entry placed to avoid meeting other strong entries early.
- **Bye**: a free pass to the next round.
- **Walkover / default**: win because the opponent did not show up.
- **Retired**: opponent stopped playing mid-match.
- **Point difference**: points scored minus points conceded.
- **Separation**: keeping the same team/club (or city) apart in the draw.
- **Umpire**: the person who scores a match on the court.
