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
- Match start window, wrong-code attempt limit and cool-down are configurable per tournament. Match start may warn if previous match on court remains in progress; warning does not block start.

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
- An organizer works in **one current tournament at a time**. The only selector is Dashboard → Settings; every other organizer page reads the stored current tournament. A `?tournament=<id>` deep link switches it when the organizer manages that tournament.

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

### 3.3 Managed player profiles
- A signed-in player aged 18 or older may act as a **representative** and manage other people, for example a child, a ward, or a player without their own account.
- Managed players have **no login** and cannot umpire. They are stored as player records with `managed: true` and `managedBy` set to the representative.
- Fields: name, birthdate (date picker), sex, PSGC address, team, optional contact (falls back to the representative), and relationship (`parent`, `guardian`, `coach`, `relative`, `other`).
- Documents: a valid ID normally; under 18 accepts a school ID or birth certificate instead. The representative's own ID covers the guardian-ID requirement for parent, guardian and coach. A birth certificate is still required for age-group categories.
- The representative ticks a consent statement before creating the profile; the acceptance and timestamp are stored.
- Profiles are created and maintained in Profile → My players. The representative is the submitter for every entry and the only person who pays.
- Duplicate detection uses name plus birthdate across accounts and managed profiles and returns a clear message. The number of managed players per representative is configurable; the default is 10.
- A managed player with an active entry cannot be removed. Only the submitter can cancel or withdraw an entry.
- Managed players appear in draws, results, history and exports like any other player (names and team only). Linking a managed player to a real account later is **[OPEN]**.
- Notifications, letters and reminders go to the representative and name the player. Manager review shows "Registered by <name> (relationship)" and the representative contact.

---

## 4. Tournament setup (Tournament Manager)

### 4.1 Tournament fields
- Name, **poster** (image), description, rules and regulations (text), venue.
- Start and end **date**; start and end **time** (the end time is approximate, because tournaments run late).
- Registration period (opens, closes). Optional waitlist behavior **[OPEN]**.
- **Courts:** plan the court count, opening and closing times and optional break for each Manila day. Active courts form a shared pool. Linked booking courts follow the published windows. Cancellation remains available.
- **Max players/entries** for the whole tournament and per category. A slot is one **entry**.
- **Per-player category limit** (max entries one player may hold in this tournament). Shown on the poster/details page.
- **Entry fee** per category. For doubles it is **per pair**.
- **Payment details**: GCash QR image and/or bank details, **payment deadline**, **refund policy text** (shown before payment), and withdrawal cutoff.
- **Jersey option**: yes/no. If yes, the payment form asks for jersey sizes (a size per player). If no, the field is not shown at all (most tournaments give a free jersey and the form should not ask).
- **Schedule settings:** one full preceding match slot of player rest by default. Keep reminder lead, umpire code and early-start controls. Preview court-minutes and confirm configuration changes when matches do not fit.
- **Ranking** is fixed and not configurable (section 10). There is no tie-break settings card.
- Contact person (name, number, email) shown in letters.
- Co-managers: add or remove other Tournament Managers.

### 4.2 Categories
- Set bracket and knockout scoring separately. One game to 31 uses a 20-minute total slot. Best of three to 21, cap 30, uses 30 minutes. Custom sets points, win-by (default 2), cap, games and total slot minutes. Each slot includes all pre-match time and intervals. A started category match or a published schedule locks scoring and slot lengths.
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
- `postponed`: the manager sets new start/end dates (Asia/Manila). Entries stay. The schedule is unpublished, court blocks are released and every entered player is notified (in-app and email). A postponed tournament can be resumed (to `closed`, or `open` when publish-ready) or cancelled; generate and publish a new schedule after resuming.
- `cancelled` (with confirmation showing the paid count and amount): every live entry ends, paid entries (`ACTIVE`, and `PAYMENT_SUBMITTED` whose proof may hold money) move to the refund queue, court blocks are released, the schedule is unpublished and every entered player is notified. Matches and results are kept as history.
- Both actions use dedicated manager actions (Postpone / Cancel tournament); a plain status change to `postponed` or `cancelled` is rejected.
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
- **Register as**: "me" or one of the representative's managed players. The representative is always the submitter and pays.
- **Singles**: the player's profile, ID (already verified once), plus birth certificate if the category is age-based.
- **Doubles**: the person submitting the entry first **invites a partner** by searching **verified players** (selection only, a typed-only name is rejected; names must be linked to real accounts). **The partner must accept the invite before the entry goes to the manager.** If the partner declines or does not reply before a set time, the entry is cancelled. Optional: submit with "needs partner" and let the system hold the entry as `PENDING_PARTNER` until someone accepts.
  - The same representative's managed player can be the partner: no invite, just confirm and continue.
  - Another account's managed player can be the partner: the invite goes to the owner. Search shows first name, last initial and age group only.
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

ACTIVE | PAYMENT_SUBMITTED -> WITHDRAWN (player, before the withdrawal cutoff;
                               after it only through a request the manager approves)
ACTIVE -> CANCELLED (manager leaves a late entry out of a locked draw, or the tournament is cancelled)
ACTIVE -> DISQUALIFIED

Refund state (paid entries only, separate field): REFUND_PENDING -> REFUNDED | REFUND_DENIED
```

Rules:
- **An approved entry holds its slot until the payment deadline.** Slot count = `ACTIVE + APPROVED + PAYMENT_SUBMITTED`.
- **An entry is only added to the system's masterlist, brackets and standings once it is paid and confirmed (`ACTIVE`).**
- Late payment **[DEFAULT]**: after `EXPIRED` the player must resubmit, and only if slots remain. The manager may manually reinstate an entry.
- Withdrawals: either player of the entry can withdraw until the tournament's withdrawal cutoff (if no cutoff is set, until the tournament start). A preset reason is required (schedule conflict, injury or illness, partner withdrew, cannot attend, other with a note). In doubles a withdrawal ends the whole entry and the partner is notified. After the cutoff the player can only send a request; the manager approves or denies it.
- Before the draw is locked the slot is released at once (a draft draw shows a "regenerate" notice). After the lock the entry is marked withdrawn and stays in its matches until the manager confirms the list of unplayed matches; they then become walkovers for the opponents, later knockout matches too once their slots resolve. Played results stay; standings and advancement update through the normal recalculation. Entries and history are never deleted.
- Late entries (paid after the lock) are never added automatically. The Draw page lists them with two actions: leave the entry out and refund it (entry cancelled, refund queued), or reset the draw, allowed only when no match has a score (the existing reset guard then applies).
- Refunds are manual. A paid entry that is withdrawn, left out or cancelled gets one refund record (`tournament_refunds`, unique per entry) and the entry's `refundStatus` becomes `refund_pending`. The manager records the refund (amount up to the entry fee, transfer reference, optional private proof, note) or denies it with a reason, following the refund policy text. Exactly one decision is accepted; the record is read-only afterwards. Players are notified in-app and by email.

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
- After approval, the submitter sees the entry in a **Payments** page with: amount (the total for the pair in doubles), GCash QR and/or bank details, the payment deadline, and the refund policy.
- **Only the entry submitter can pay.** A doubles partner who did not submit the entry sees a read-only notice with the amount, deadline and entry code, and "Payment is handled by <name>". Server-side checks enforce this.
- The submitter fills a **payment form**: entry code (auto-linked), a **screenshot/receipt** that shows the exact amount, reference number, jersey sizes **only if the tournament offers jerseys**, and a final "confirm details" step.
- The manager sees a **payment confirmation page**: who has paid, who has not, proofs, and **total amount collected**. The manager confirms or rejects each proof (with a reason). Confirmation can send an automated "ready to compete" email.
- For cash received over the counter, the manager can record the full entry fee manually without a proof upload. This activates the entry, notifies players, and records the actor in the audit log.
- Keep payment records (who confirmed, when) for the revenue reports.

### 6.4 Masterlist and reports
- As built, the organizer Players page is read-only and lists active, paid entries for managed tournaments. Per-tournament CSV exports cover the active masterlist, payments and results; exports are audit-logged and formula-safe. PDF export, entry editing, partner replacement and duplicate detection are not built.
- Cancelled entries can be hidden from the organizer's Entries list; their registration and history remain stored.
- Withdrawals are handled in Registrations → Withdrawals (requests after the cutoff, walkover confirmation). Refunds are in Payments → Refunds (queue, filters, totals to refund and refunded, private proofs with signed links and view logging).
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
- Group knockout slots show qualifier positions (for example, `Bracket A - Top 1`), not predicted players. Same-bracket first-round pairings are repaired where possible.
- Single-elimination brackets use standard seed positions. Byes advance their slot into the next round at generation; a bye keeps its slot but receives no game number.
- Draft draws support entry swaps and seed edits. Seed changes to an existing draw require regeneration. Lock freezes the draw; reset removes matches and unlocks it. Reset requires extra confirmation when match data is scheduled or started.
- Managers see warnings for an open registration window, entries awaiting payment activation, and active entries omitted from a locked draw. Late active entries are never added automatically.
- Player draw view appears only after lock. It shows names, team, bracket or bracket position, standings, scores and final placements; it never returns player or entry IDs or contact/payment data.
- Draw generation, regeneration, moves, seed changes, lock, and reset are audited with actor and before/after details.
- Scheduling, scoring, standings, automatic advancement, corrections, final placements, history, reports, CSV exports, read-only audit and edition linking are implemented. Withdrawals with walkover confirmation, late-entry actions and refunds are implemented. Spectator mode and other formats remain outside this slice.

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
- Codes expire at the end of that day or when the tournament ends, or when revoked. Lock a code after repeated wrong attempts **[DEFAULT]** (5 attempts; configurable cool-down).
- Code days and expiry use Asia/Manila. Store only a salted hash; show six-digit code to manager only at generation or regeneration. Expiry job is idempotent, and code use checks expiry directly.
- The manager can track active umpires and reassign a court's umpire.

### 9.2 Eligibility
- **A player cannot officiate and play at the same time.**
- **Players who are eliminated (all their entries are out) may officiate on a later day** (from the next day onward, never the same day). Players with no entry at all may officiate any day.
- Elimination is automatic. An entry is out when it loses a knockout match (both entries for a double default), does not qualify after its bracket is complete, is disqualified, or its category is finished (pure round robin complete, or the final played). A player is not eliminated by withdrawal. When every entry of the player is out, no manual confirmation is needed; otherwise the manager can still confirm elimination manually as a fallback, and the actor is audited.
- **[DEFAULT]** Warn the manager if the umpire's team is in the match they would score.

### 9.3 Live scoring (umpire's own device)
1. The umpire starts the match within the configured early-start window or later.
2. After the coin toss, the umpire records who serves, who receives, and which end each side takes, and assigns players to their court sides ("boxes"). In doubles this includes the first server and first receiver.
3. The umpire **adds or deducts a point** (undo). The system keeps the score per game, current server and service court (section 1.3), applies the end-of-game and change-of-ends rules, and **detects the winner automatically** from the scoring rules (target, win-by, cap, games to win).
4. Signed-in players see the score as `number-number` per game. Live views poll every 3 seconds.
5. **Retire a player/pair**: the opponent wins, scores so far are kept (`RETIRED`).
6. **Default timer**: if a player/pair is absent at the scheduled time, the umpire can start a **5-minute defaulting time**. If it runs out, the umpire records a `WALKOVER`. If **both** sides are absent, record `DOUBLE_DEFAULT`.
7. The umpire manually "declares a winner" **only** for retirement, default or disqualification. Normal results come from the score.
8. The umpire confirms completion after the server detects the result. The winner advances to the next slot and standings recalculate in the same transaction; a locked or completed tournament rejects further results.

### 9.4 Corrections and audit
- The manager can correct a score, or record a walkover, retirement or disqualification, and can complete a match manually.
- **Every score event is logged** (who, when, device/user, previous value) so it can be reviewed. A correction recalculates standings and advancement. If a later match has already started or has scores, the correction is blocked with a list of affected matches; the manager must confirm "reset downstream matches", which clears those results and audits every cleared match.

### 9.5 Outcomes and standings rules
- `NORMAL`, `RETIRED`: the real per-game scores stand (a retirement keeps the unfinished game's points; only completed games count as games won).
- `WALKOVER`: the winner gets the games needed to win and the configured point credit for each of them; the loser gets the loser credit. Default 21-0 per game needed (a best-of-3 walkover counts 2-0 in games and 42-0 in points). The credit is set in Courts & scoring (`scoringSettings.walkoverPointCredit`); an unset credit uses the default. Standings always read the current setting.
- `DOUBLE_DEFAULT`: both sides lose. Neither side gets games or points. In a knockout nobody advances from that match; the next match becomes a bye when only one side is left.
- `DISQUALIFIED` **[OPEN]**, implemented default: played results stand. Unplayed matches of the entry (including later knockout matches once their slots resolve) become walkovers for the opponents, after the manager confirms a list of affected matches. The entry status becomes `disqualified`. A single match recorded as `DISQUALIFIED` keeps its real scores.

---

## 10. Standings and ranking (round robin stages)

- Standings exist only for round robin or group stages. A pure knockout bracket just shows who advanced. The UI calls every group "Bracket A", "Bracket B", and so on; stored field names stay the same.
- Columns: Rank, entry/team, **Matches Played, Won, Lost, Points Earned (Points For), Points Lost (Points Against), Point Difference**. Player standings use compact MP/W/L/PE/PL/PD headers with full labels available on narrow screens. Games Won / Lost and Game Difference are ranking data.
- Standings are always recomputed from the stored matches, never incremented. They stay **provisional** until every match in the bracket has a result (or is cancelled).
- **Ranking order** (automatic; no manual tie resolution and no randomness):
  1. Match wins.
  2. Head-to-head, **only when exactly two entries are tied on wins**.
  3. Game difference.
  4. Point difference (points for minus points against over all bracket matches).
  5. Total points scored.
  6. Defending-champion seed, then earlier registration. When this final fallback decides a place, the table shows the note **"ranked by registration order"**.
- After any step, a group of exactly two still level goes to head-to-head; three or more continue with the next step. If head-to-head has no winner (for example a double default between them), the next step applies.
- The ranking steps are fixed. There is no per-tournament switch, no configurable order, and no organizer decision. The standings page shows a read-only "How ranking works" note. The defending-champion fallback treats a seeded entry as the defending champion (seeds are only for defending champions).
- Standings and the next round **recalculate automatically** whenever a score is entered or corrected. Every result write and the recalculation share one transaction; concurrent results in the same category are serialized through `tournament_categories.resultsRevision`.
- The top 1 or top 2 per bracket (as configured) proceed to the knockout stage automatically. Knockout slots show "Bracket A - Top 1" (and "Top 2" only when two qualify) until that bracket is complete; provisional names appear only in the standings table, never in the bracket diagram.

### 10.1 Advancement, corrections and final results
- Knockout winners move into the next slot (`nextMatchId` + `nextSlot`). Draw-time byes advance at generation and show as `BYE`. Playable knockout matches are numbered G1, G2…; unresolved slots read "Winner of G3".
- When slots resolve: players of both entries get a "Your next match" notification (with court and Manila time when the schedule is published), the "you're next" reminder waits until both sides are known, and schedule conflicts are re-checked. Managers are notified of new conflicts.
- A correction that changes a later knockout match that has started or has scores returns `DOWNSTREAM_STARTED` with the list of affected matches. Confirming "reset downstream matches" clears those results (score events and audit rows record each cleared match) and recalculates.
- When a category final completes, placements are stored on the category: champion, runner-up, and joint third place for both beaten semifinalists. A pure round robin uses the standing order. The champion's player IDs, name and team are stored in `tournament_categories.results` and listed by `GET /api/tournaments/:id/champions` for the next edition. A third-place match is not built.
- **Complete tournament** (Results tab) requires no live match; when categories are unfinished the manager confirms a list first. It sets status `completed`, locks results (no more results, corrections or disqualifications), and notifies entered players.
- Views: Draw page Standings and Knockout sub-tabs, tournament Results tab (manager), player Standings · Bracket · Results tabs per category. Views refresh every 3 seconds; the bracket is an SVG that scrolls in its own container, zooms, highlights the signed-in player's entry, and downloads as PNG.

---

## 11. What players can view

A published schedule shows unplaced matches as **Time to be announced**. Scheduling remaining matches preserves existing times and courts.

All of the following require sign-in.
- Tournament details, poster, rules, categories.
- **Current draw slice:** players can view group and knockout positions only after a manager locks the draw.
- **Official players page**: a list of **all entries** (approved), and a **separate list of paid entries**. Each row: player/pair names, category, team name, with search by player, team, or category. As built, the page stays hidden until the organizer sets the tournament's `officialPlayersFrom` time; organizers of that tournament always see it.
- Schedule, standings, group/bracket view (win/loss, point difference), and **live scores**.
- **Tournament history**: completed tournaments with series/edition grouping, placements, standings, brackets and per-game results.
- Player profile and **tournament record** (entries, placements, partners, win/loss and scores); other players see completed results only.
- Never visible: IDs, birth certificates, payment proofs, contact details of other players.
- Organizer Players page shows only active, paid entries in tournaments they manage: names, category, team, entry code and locked-draw bracket. It is read-only; no ranking, win/loss, documents, payment or contact data.
- The umpire scoring view is phone-first with large score buttons. It shows only assigned court/day matches. A point is never applied twice; failed or stale requests show saved status and a retry.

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
- Tournament postponed (with new dates) or cancelled, refund status.
- Withdrawal (all players of the entry; the doubles partner is told the whole entry ended), withdrawal request sent, approved or denied, late entry left out of the draw, refund recorded or denied (in-app and email). Managers get an in-app notice for every withdrawal and request.
- Results and final standings.

---

## 14. Audit log

Log: entry decisions and rejection reasons, payment confirmations, ID verifications and document views, bracket edits and resets, schedule generation/edits/publish, court cancellation and blocks, umpire invites and code issue/revoke/regenerate/failed attempts/lockouts, every score event and correction, role changes, withdrawals and refunds (withdrawal, request and decision, walkover confirmation, late-entry action, tournament postponed/cancelled, refund queued/recorded/denied, refund proof views). Each log has who, when, before/after.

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

- `User` (existing) + `PlayerProfile`: name, birthdate, sex, address fields (region, province, city, barangay), contact, email, team, `idStatus`, ID/guardian/birth-certificate file refs. Managed players add `managed`, `managedBy`, `managedRelationship` and the consent record. The account also stores `currentTournamentId` for organizers.
- `Team` (name).
- `Tournament`: details, status, dates, registration window, payment details, jersey option, per-player limit, scoring defaults. Ranking is fixed, not stored.
- `TournamentManager` (tournamentId, userId).
- `TournamentCourt` (tournamentId, courtRef, date, start, end, status).
- `Category`: type (singles/doubles), gender, age group, level label, fee, slots, format config.
- `Entry`: category, submitter (`submittedBy`), team, status, entryCode, approvedAt, paymentDeadline.
- `EntryPlayer` (entry, player, role, partner invite status).
- `Payment`: entry, submitter, amount, proofFile, reference, jerseySizes, status, confirmedBy.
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
8. Standings, fixed ranking, automatic advancement.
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
- Organizer tournament detail: Details · Categories · Entries · Co-managers · Payment settings · Courts & scoring · Results · Audit.

**UX freedom.**
- Card placements and information in this document and earlier pages are suggestions, not fixed designs. Rearrange, merge, split or remove cards, columns and fields when irrelevant, duplicated or useless to that user. Prioritize task needs first (for example, an umpire needs score controls, not a long details list).
- Keep clean spacing, no overflow, pagination and sub-tabs as above. Never loosen permissions, privacy or data rules for layout.

Player rankings and the platform-wide player masterlist are admin features. **[OPEN]** Team to decide which admin role (Super Admin or Staff) and when to build them. Per-tournament masterlist CSV is implemented.

---

## 19. Open items (do not invent answers)

1. Court Owner approval for blocking tournament courts, and handling of existing bookings (section 8).
2. Whether a Tournament Manager can enter their own tournament (section 2).
3. Retention period for ID, guardian ID and birth certificate files (section 3.2).
4. Disqualification (section 9.5): the implemented default (played results stand, unplayed matches become walkovers after confirmation) still needs team sign-off, including whether a disqualified entry that would qualify from its bracket should give its knockout place to the next-ranked entry (today it keeps the place and its knockout match becomes a walkover). Walkover credit defaults to 21-0 per game needed and is configurable. Ranking is fully automatic (section 10); no tie decision remains open.
5. Waitlist behavior when a category is full (section 4.1).
6. Whether max players counts entries (default) or individual players (section 4.1).
7. Spectator/public access (team to decide).
8. Withdrawals and refunds: implemented as described in section 6.1. Still open: whether the refund amount should be calculated from the policy (today the manager enters it, capped at the entry fee), whether unverified `PAYMENT_SUBMITTED` entries belong in the refund queue on cancellation (today they do), and whether a missing withdrawal cutoff should mean "until the tournament starts" (today it does).
9. Whether any signed-in player may view another player's completed record (current API exposes names, teams, placements and scores only).
10. Seed scope: the standings rule says defending champions only, but manager seed-edit controls still allow manual seeds.
11. Which role approves organizer applications: Staff or Super Admin.
12. Which admin role owns player rankings and the platform-wide masterlist, and when those features should be built.
13. How a managed player is linked to a real account later (section 3.3).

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
