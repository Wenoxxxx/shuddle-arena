# Prompt: Umpire Scoring, Default Timer and Live Score Sync (Badminton)

Paste everything below into your AI builder (Lovable, Claude Code, Cursor, etc.). Attach the screenshots of the umpire scoreboard reference and the coin toss form.

---

## ROLE & GOAL

You are a senior full-stack engineer working inside my existing **badminton tournament management system** (organizers, staff, players, umpires, tournament schedules, payments). Use the stack, auth, database and design system already in the project. Do not introduce a new framework.

Build the **umpire workflow for live scoring**: check-in with a default timer, coin toss, a transparent scoreboard, and **real-time sync to each player's Live Score tab**. **Badminton only.**

Do not break existing features (registration, payments, schedules, brackets). Reuse existing tables where they fit, and add migrations for anything new.

## SCOPE

1. Match check-in with a **default (no-show) timer**
2. Absent-player display
3. Automatic walkover (no manual score entry)
4. Coin toss form
5. Umpire scoreboard with court view
6. Player Live Score tab with realtime updates
7. Umpire invitation, court assignment and access control

## 1. Match type is automatic (no Singles/Doubles toggle)

- Do **not** build a Singles/Doubles selector anywhere in the umpire flow.
- Derive the match type from the tournament event or category the match belongs to (e.g., "Men's Singles" vs "Men's Doubles"), or from the number of players registered per side (1 = singles, 2 = doubles).
- Singles: one player per side. Doubles: two players per side. Every screen below adapts automatically (coin toss steps, court boxes, serving rotation, player names).
- If a side's roster is invalid (e.g., 3 players), block the match from starting and show a clear error to the organizer.

## 2. Default timer (5 minutes) and absent players

- The default timer is **5 minutes** (300 s). Make it a constant or a tournament setting with 5 minutes as the default.
- **When it starts:** automatically **when the previous match on the same court ends**. The next match on that court enters "check-in" and its timer starts at that moment. For the **first match of a court**, start the timer at the scheduled start time (or when the umpire opens the court, whichever is later).
- Store the timer as an absolute server timestamp (`default_deadline_at`), not a client-side countdown, so every screen shows the same value and a refresh doesn't reset it.
- **Check-in screen (umpire):** match title, big countdown, and each player listed under their side with a **Present / Absent** chip and a **Player arrived** button (toggle back with **Mark absent**). Show who is absent.
- **Cancel the timer** when every player is marked present: the countdown shows "Cancelled" and **Continue to coin toss** unlocks. Do not unlock it while anyone is absent.
- **When the timer reaches 0:00 with an absent player:** the side with any absent player **forfeits automatically** (in doubles, one missing partner forfeits the pair unless the organizer overrides it). The present side wins by walkover (see section 3). If both sides have absent players, record no result and notify the organizer to decide.
- Run the expiry check **on the server** (scheduled job or delayed task), so it fires even if the umpire's device is closed or offline. Clients only display the countdown.
- Show the countdown, the absent players and "Waiting for players" on the **player's Live Score tab** too.

## 3. Automatic walkover, remove manual score entry

- **Remove "Enter score manually"** from every match flow. Scores come only from umpire point-by-point scoring or from an automatic walkover.
- Walkover result: **21–0 per game**, for a best-of-3 recorded as 21–0, 21–0 (2 games to 0).
- Mark the match `status = walkover`, store the absent player(s), and update standings and brackets automatically.
- Write an **audit log** entry: who or what triggered it (default timer or umpire), timestamp, absent players.
- Corrections to a result are **admin-only**, with a required reason, and are logged.
- Do not provide any text-to-speech or "announce score" feature. **Remove the talk/speaker button** from the umpire UI. The written status line remains.

## 4. Coin toss form (shown after check-in)

One screen, three short steps, large buttons, with the **last names** of each side as labels (not "Team A/B"), e.g. "Diayon / Reyes". The scoreboard and tabs use the same last-name labels.

1. **Who serves first?** Two large buttons with each side's last names and full player names. The other side receives (shown as a note).
2. **Which players start?** **Doubles only** (skipped in singles): pick the server from the serving side and the receiver from the other side.
3. **Which side does the first-listed side start on?** Left / Right buttons with a small court diagram highlighting the chosen side.

Then show a one-line summary ("X serves to Y from the right service court. Diayon / Reyes starts on the left.") and a large **Start match** button that stays disabled and names what is missing.

- Defaults: first side serves, left side. In doubles, server and receiver must be chosen.
- **Withdraw** lives in a `⋯` menu with a confirmation dialog that explains the other side wins 21–0 per game. It must not sit next to the main controls.
- Saving the toss stores: first serving side, first server, first receiver (doubles), start side. Allow **Edit toss** only until the first point is scored.

## 5. Umpire scoreboard (landscape, dark, large tap targets)

Match the attached reference layout:

- **Header:** orange "Game N" (left), both sides' last names in the center with a dot beside the serving side, a small grid of game scores and games won with a `⋮` menu (right).
- **Large score numbers** above each half of the court, teal, with the side's last names under each.
- **Court view:** two halves with a net gap, each half split into two service boxes. Player names inside the boxes. The **server's box is highlighted in red**, the **receiver's box has a teal outline**, with small "Serving" / "Receiving" labels.
  - Singles: only the active player's box is occupied on each half.
  - Facing the net, the left-hand side's right service court is the lower box, and the right-hand side's right court is the upper box.
- **Large +1 buttons** on the far left and right edges award the point to that side. The court itself is **not tappable**, to prevent accidental points.
- **Status line** (bottom left): the written umpire call, e.g. "Love all, play", "Service over, 12 all", "13–12", with "Game point" or "Match point" and the side when relevant.
- **Undo** (bottom right): steps back one point at a time, including across a game or interval screen.
- Menu `⋮`: **Point log** and **Edit coin toss** (only before the first point).
- Works in landscape on phones and tablets, with tap targets of at least 48 px. Show a "rotate your phone" hint in portrait.

### Badminton rules to enforce

- Rally scoring to **21**, win by 2, capped at **30** (30–29 wins), **best of 3** games.
- **Serving:** the server stands in the right service court when their side's score is even and the left court when odd. When the serving side wins a rally, the server swaps courts (doubles) and serves again. When the receiving side wins, they become the serving side, no one swaps, and the server is the player in the court matching their new score.
- **Interval at 11 points** in each game (60 s countdown, with Continue). In **game 3**, also **change ends** at 11.
- **Between games:** a 2-minute break screen, change ends, and the **winner of the previous game serves first**. Offer **Undo last point** on this screen in case of a mistake.
- **Match end** screen with the winner and the game scores.
- Every point is stored as an event (see data model) and drives the status line, the Live Score tab and the point log.

### Transparency: Point log

A table of every point, newest first: point number, game, score (A–B), side that scored, server, time. Visible to the organizer, the assigned umpire and (read-only) staff. Players see the live score but cannot edit.

## 6. Player's Live Score tab (realtime)

The tab for a match shows, with no refresh:

- Match title and both sides' last names.
- **Status:** Waiting for players, Default timer (with countdown), Coin toss in progress, Game N in progress, Interval, Break between games, Match finished, Won by default.
- **Absent players** (with the countdown) while checking in.
- Score table: side, players, games won, points; a highlight and "Serving: name" on the serving side.
- The written call (e.g., "Service over, 1–5"), game scores so far (G1 21–18), and the last 5 points.

**Realtime:** use the project's existing realtime layer (websockets, SSE or subscriptions); if there is none, add one with minimal dependencies. Each point write by the umpire publishes a match-state update. Target **under 1 second** from tap to player's screen. Handle reconnects by refetching the full current state, and never rely on polling alone.

Also reflect the same live state on the schedule and the organizer's match dashboard, and fix any "schedule keeps loading and flickering" behavior by subscribing to updates instead of reloading the page.

## 7. Umpires: invitation, court assignment, access

- **One game, one umpire.** A match has exactly one umpire at a time. Umpires can rotate between matches or courts.
- The organizer creates a **one-time invite code or link** (single-use, can be regenerated or revoked). Users who accept appear in the organizer's **umpire list** (pending and declined are shown separately).
- The organizer **assigns an umpire to a court** (and optionally to specific matches).
- **Only the assigned umpire** can open and edit that court's match dashboard and scoring screen. Everyone else sees the live score read-only.
- Reassigning an umpire removes the previous umpire's access immediately and writes an audit log entry.
- Enforce all of this **on the server** (authorization on every score, toss and check-in write), not only in the UI.

## Data model (adapt to existing tables)

- `matches`: add `match_type` (derived: singles/doubles), `status` (scheduled, checkin, toss, live, interval, between_games, finished, walkover, no_result), `court_id`, `umpire_id`, `default_started_at`, `default_deadline_at`, `first_serving_side`, `first_server_id`, `first_receiver_id`, `side_a_start` (left/right), `winner_side`.
- `match_checkins`: `match_id`, `player_id`, `present` (bool), `arrived_at`, `marked_by`.
- `match_games`: `match_id`, `game_no`, `score_a`, `score_b`, `winner_side`.
- `match_points` (append-only event log): `match_id`, `game_no`, `seq`, `scored_by_side`, `server_player_id`, `score_a_after`, `score_b_after`, `created_at`, `undone` (bool or delete on undo with an audit row).
- `umpire_invites`: `code_hash`, `tournament_id`, `used_by`, `used_at`, `revoked_at`.
- `court_assignments`: `court_id`, `umpire_id`, optional `match_id`, `assigned_at`, `assigned_by`.
- `audit_log`: actor, action, match_id, details, timestamp.

Derive current score, server and positions from the point log with a pure function (unit-testable), so undo and recovery after a crash are reliable.

## Constraints and quality bar

- Server is the source of truth: timers, scoring rules, walkovers and permissions are validated server-side. Make score writes idempotent (sequence numbers) so double-taps and retries don't double-score.
- Scoreboard stays dark with high contrast; the rest follows the existing design system. Use `tabular-nums` for scores and timers.
- Responsive and accessible: focus rings, `aria-live` on the status line, `prefers-reduced-motion`.
- No heavy new dependencies. Don't touch payments or registration code.
- Write unit tests for: badminton scoring and serving rotation (including 29–29, 30–29, interval, game 3 end change), default timer expiry and walkover, doubles one-absent forfeit, permission checks.

## ACCEPTANCE CRITERIA

- [ ] No Singles/Doubles toggle exists; the match type is derived automatically and every screen adapts.
- [ ] A match's 5-minute default timer starts when the previous match on that court ends, and is the same on every device.
- [ ] Marking all players present cancels the timer and unlocks the coin toss.
- [ ] An expired timer with an absent player produces an automatic 21–0, 21–0 walkover, updates standings and the bracket, and writes an audit entry, even if the umpire's device is closed.
- [ ] "Enter score manually" and the talk/speaker button are removed.
- [ ] The coin toss form uses last-name labels, skips the player step in singles, and locks after the first point.
- [ ] The scoreboard shows the court view, red server box, teal receiver outline, large +1 buttons, status line and Undo, and enforces all badminton rules above.
- [ ] Every point appears on the player's Live Score tab within about a second, with no refresh, including the timer and absent players.
- [ ] The point log lists every point and is visible to the organizer and assigned umpire.
- [ ] Invite codes are single-use; only accepted umpires can be assigned; only the assigned umpire can score a match; reassignment is immediate and logged.

## DELIVERABLES

1. Migrations and models for the data model above.
2. Server logic: scoring engine (pure functions + tests), timer scheduler, walkover handling, authorization, realtime publisher.
3. UI: check-in screen, coin toss form, umpire scoreboard, point log, player Live Score tab, organizer umpire list and court assignment.
4. A short changelog and a list of environment or config changes (e.g., realtime service, scheduled job).

Start with the data model and the scoring engine with tests, then the check-in and timer, then the umpire screens, then realtime to the player tab. Show me progress after each stage.
