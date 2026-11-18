# `test-tournament` branch: testing only, do not merge

**Status:** open as a **draft pull request** into `main`. It is for testing and review. **Do not merge it** and do not mark it "Ready for review" until the lead developer decides.

The branch was cut from `althea` at `24fc294`. `althea` and `main` are unchanged by it. Nothing here deploys: CI only runs tests, lint and build on pull requests, so an open, unmerged PR cannot reach the real server or the real database.

## What is on the branch

| Commit | What it does |
| --- | --- |
| `chore(dev): add scripts to run the isolated tournament test app` | `npm run test:tournament-app` (server) and `npm run dev:test-tournament` (app). Vite's `test-tournament` mode serves the frontend on port 5174 and proxies `/api` to the in-memory test API on 4010. The normal `npm run dev` setup (5173 → 4000) is unchanged. |
| `feat(registrations): let organizers cancel approved entries and players remove ended ones` | The feature below, with tests in `server/tests/organizer-cancel.test.js` and docs in `api.md`. |

## Feature rules

**Organizer cancels an approved entry**: `POST /organizer/registrations/:id/cancel`, using the **Cancel entry** card on the registration review page.

- Allowed for `approved`, `payment_submitted` and `active` entries, in `open`, `closed` or `postponed` tournaments, until midnight (Manila) of the tournament's first day.
- A first call without `confirm` returns `CONFIRMATION_REQUIRED` with the outcome. The UI shows it in a confirm dialog.
- **Draw not locked:** a paid entry goes to the refund queue (source `organizer_cancelled`).
- **Draw locked** (brackets final, after the payment deadline): **no refund**. The entry's unplayed matches become walkovers immediately, so it leaves the bracket.
- **Draft draw that lists the entry:** it is *not* regenerated automatically, because that would reshuffle every other entry. The organizer regenerates it.
- Players get an in-app notice and an email, and an audit row is written.

**Player removes an ended entry**: `PATCH /entries/:id/archive`, using the **Remove** button on My entries.

- Allowed for `cancelled` and `withdrawn` entries.
- It hides the entry for that player only. The partner and the organizers still see it, and the record is kept (`playerHiddenBy` on the registration).
- Blocked while a refund is pending, so the player can follow the refund to the end.

## Open decisions for the lead developer

1. **When refunds stop:** the cut-off is the draw lock (`drawStatus: 'locked'`), not the payment deadline itself. Switching to the deadline is a one-line change in `organizerCancel` (`server/src/services/withdrawals.js`).
2. **Which statuses players can remove:** only `cancelled` and `withdrawn`. `rejected` and `expired` could be added to `ARCHIVABLE_STATUSES` in `server/src/controllers/entries.js`.

## Before this goes anywhere near a real database

The MongoDB validator must be refreshed, because `db/schema.js` gained `playerHiddenBy`, `withdrawal.byOrganizer` and the refund source `organizer_cancelled`:

```powershell
npm.cmd --prefix server run db:setup
```

Without it, the old validator on a real database rejects organizer-cancel refunds. The in-memory test app builds a fresh database each run and does not need this.

## How to run the test app

Use two terminals, from the repo root, on this branch:

```powershell
git checkout test-tournament
npm.cmd --prefix server run test:tournament-app   # wait for "ready"; in-memory API on :4010
npm.cmd --prefix app run dev:test-tournament      # http://localhost:5174
```

The password for every account is `TEST-DATA-password-123`. The accounts are `organizer@shuddle.local`, `player@shuddle.local` and `player2@shuddle.local`. The seed has one open tournament with 24 Under Review entries. All data disappears on Ctrl+C. The first run downloads a MongoDB binary of about 780 MB.

## Manual test script

1. **Refund case:** as the organizer, approve the Player / Player Two Women's Doubles entry, record a cash payment for it (Payments), then click **Cancel entry** on its review page. The confirm message should say the fee goes to the refund queue.
2. **No-refund case:** approve and cash-pay at least two more Women's Doubles entries, then generate and lock that draw. Cancel one of them. The confirm message should say there is no refund, and its matches should show as walkovers.
3. **Player Remove:** sign in as `player@shuddle.local`. The step 1 entry shows "Refund pending" and has no Remove button. Once the refund is recorded, or for an unpaid cancelled entry, **Remove** appears and hides the entry for that player only.

Automated checks on the branch: server 199/199 tests, app 77/77 tests, lint clean in both packages, app build succeeds.

## If the feature is accepted

Bring only the feature commit into the working branch, for example `git cherry-pick <feat commit>` onto `althea`. Leave out the `chore(dev)` test-app commit unless the test scripts are wanted too. Then open a normal PR and run `db:setup` on each environment.
