# Edit Locking Plan (Concurrency Control)

Status: **implemented** (phases 1 and 2). The build differs from this plan in three places:

- **One lock route, not one per family:** `POST|DELETE /locks/:resource/:id`, where `:resource` is a Zod enum allowlist. Each resource reuses its edit routes' scope check (`tournamentAccess` / `facilityAccess` / admin) in `server/src/services/edit-locks.js`.
- **No `expectedUpdatedAt` or `STALE_RECORD` on the server:** writes go through the `respectLock` middleware (`server/src/middleware/edit-lock.js`). It refuses a write only when someone else holds a live lock, so one-click actions without a form keep working. The client hook flags a record as `stale` when a lapsed lock comes back with a changed `updatedAt`.
- **`locking` is `bsonType: 'int', enum: [0, 1]`,** added through one shared `editLockFields` block in `db/schema.js`.

See `api.md` → "Edit locks" for the final contract.

## Goal

Stop two users from editing the same record at the same time. Today the last save wins, so one user's changes can silently overwrite the other's (a lost update). The plan adds:

1. A **lock** on each editable record: `locking: 1` means someone is editing it, `locking: 0` means it is open for editing.
2. A **lock duration** (expiry), so a lock left behind by a closed tab or a crash frees itself.
3. A **UI response** that shows who is editing the record and how long until it is free.

## What already exists

- Every editable collection has `createdAt` / `updatedAt` (`db/schema.js`, Mongoose `timestamps` in `server/src/models/index.js`).
- Some writes already use an optimistic guard: they filter on the expected state and return `409 CONFLICT` when the record changed. Examples: `findOneAndUpdate({ _id, status })` in `controllers/tournaments.js` and `controllers/entries.js`. `users.requestRevision` is another one.
- Errors already reach the client as `{ error: { code, message, details } }` (`middleware/error-handler.js`), and `apiRequest` exposes `error.status`, `error.code` and `error.details`.

Locks sit on top of these guards and do not replace them.

## Design

### 1. Schema fields (`db/schema.js` only)

Add these optional fields to each collection in scope:

```js
locking:       { enum: [0, 1], description: '1 = being edited, 0 = open. Held only while lockExpiresAt > now' },
lockedBy:      { bsonType: ['objectId', 'null'], description: 'User holding the edit lock' },
lockedAt:      { bsonType: ['date', 'null'] },
lockExpiresAt: { bsonType: ['date', 'null'], description: 'Lock frees itself after this time' },
```

- Leave them out of `required`. A record without the fields counts as open, so existing documents need no migration, and `npm run db:setup` (`collMod`) applies the validator.
- **Rule:** a record is locked only when `locking === 1` **and** `lockExpiresAt > now`. An expired lock counts as open even when `locking` still reads `1`. Without this rule a crashed browser would leave the record locked forever.
- `models/index.js` derives the Mongoose models automatically, so there is no second model copy. If plain-number enums don't map cleanly through `fieldSchema`, use `bsonType: 'int'` with `minimum: 0, maximum: 1` instead.
- Naming: `tournament_categories.drawStatus: 'locked'` already means "draw finalized". Keep the edit lock under its own `locking*` names and never reuse `drawStatus`.

### 2. Collections in scope

Lock only records that people edit through a form or dialog where two people could realistically collide.

| Phase | Collection | Edited from (route) |
|-------|-----------|---------------------|
| 1 | `tournaments` | `PATCH /tournaments/:id` |
| 1 | `tournament_categories` | `PATCH /tournaments/:id/categories/:catId` |
| 1 | `courts` | `PATCH /courts/:id`, `/status`, `/rate`, `/hours`, plus the `/admin/courts/...` variants |
| 1 | `bookings` | `PATCH /bookings/:id` (slot edit), `/color` |
| 1 | `matches` | `PATCH /tournaments/:id/schedule/:matchId`, `/organizer/matches/:matchId/correction` |
| 1 | `tournament_registrations` | `PATCH /organizer/registrations/:id` (review) |
| 2 | `payments` | `PATCH /payments/:id`, `/organizer/payments/:paymentId` |
| 2 | `refund_requests`, `tournament_refunds` | `PATCH /refunds/:id`, `/organizer/refunds/:refundId` |
| 2 | `users` (admin edit only) | `PATCH /admin/users/:id` |
| 2 | `facility_staff`, `issue_reports`, `organizer_requests`, `integration_settings` | their staff / superadmin PATCH routes |

**Out of scope:**

- Append-only or system-written collections: `admin_audit`, `integration_audit`, `score_events`, `notifications`, `password_resets`, `reports`, `player_rankings`.
- Self-only edits such as `PATCH /profile`, where there is only ever one editor.
- Live umpire scoring. It already serializes through `score_events.sequence` (unique index), and a lock would block the umpire.

### 3. Lock duration

- Default TTL: **5 minutes**. Add it to `config/env.js` validation and `.env.example` as `EDIT_LOCK_TTL_SECONDS` (default `300`, min `60`, max `1800`).
- While the edit dialog is open, the client sends a **heartbeat** every 60 s that renews `lockExpiresAt`. An active editor never loses the lock, and a dead tab loses it within one TTL.
- Saving or closing the dialog releases the lock right away.
- The server clock is the only source of truth. Lock responses return `expiresAt` and `serverNow`, and the client counts down from `expiresAt - serverNow` so a skewed client clock can't break the countdown.

### 4. Backend

Follow the existing flow: **route → middleware/validation → controller → service/model**.

**New service `server/src/services/edit-locks.js`**, a factory `createEditLocks({ models, ttlSeconds })` with:

- `acquire(modelName, id, user)`: one atomic `findOneAndUpdate`, so two simultaneous requests can't both win.
  ```js
  const now = new Date();
  const held = await models[modelName].findOneAndUpdate(
    { _id: id, $or: [
      { locking: { $ne: 1 } },
      { lockExpiresAt: { $lte: now } },
      { lockedBy: user._id },              // re-acquire / heartbeat by the same user
    ] },
    { $set: { locking: 1, lockedBy: user._id, lockedAt: now, lockExpiresAt: new Date(now.getTime() + ttlSeconds * 1000) } },
    { new: true, timestamps: false },      // a lock is not an edit; keep updatedAt untouched
  );
  ```
  When no document matches, read the current holder and throw:
  `fail(409, 'RECORD_LOCKED', '<Name> is editing this record', { lockedBy: { id, name }, expiresAt, serverNow, remainingSeconds })`.
  The holder's name comes from `profile.firstName` / `profile.lastName` only. Never send the email or other profile data.
- `renew(...)`: the same call as `acquire` (the third `$or` branch covers it).
- `release(modelName, id, user)`: `updateOne({ _id, lockedBy: user._id }, { $set: { locking: 0, lockedBy: null, lockedAt: null, lockExpiresAt: null } }, { timestamps: false })`. Only the holder can release. A non-holder call does nothing and still returns `204`.
- `holdFilter(user)`: returns `{ locking: 1, lockedBy: user._id, lockExpiresAt: { $gt: new Date() } }`, which existing save filters merge in.

**`timestamps: false` is required** on every lock write. Without it, acquiring a lock bumps `updatedAt`, and the stale-data check below would then reject the holder's own save.

**Routes.** Add lock routes per resource family, next to the existing PATCH routes, so each one reuses the same `auth`, `roles(...)`, `tournamentAccess` / `facilityAccess` gates:

```
POST   /courts/:id/lock            acquire or heartbeat → 200 { expiresAt, serverNow }
DELETE /courts/:id/lock            release              → 204
POST   /tournaments/:id/lock
POST   /tournaments/:id/categories/:catId/lock
POST   /bookings/:id/lock
POST   /tournaments/:id/schedule/:matchId/lock
POST   /organizer/registrations/:id/lock
...
```

- Bodies: `validate(z.object({}).strict())`. Params go through the shared `id` validator.
- Deliberately not a generic `/locks/:collection/:id`: it would need its own collection allowlist and a second authorization map. Per-family routes reuse the gates that already exist.
- `requestSecurity` and the rate limits stay as they are. The heartbeat is about 1 request per minute per open dialog, which is well under the limits.

**Saving under a lock.** Each PATCH controller in scope changes like this:

1. The client sends the `updatedAt` it loaded as `expectedUpdatedAt` (add it to that route's Zod schema as an optional ISO date).
2. The write filter becomes `{ _id, ...existingGuards, ...locks.holdFilter(req.user), ...(expectedUpdatedAt && { updatedAt: expectedUpdatedAt }) }`.
3. The same `$set` clears the lock (`locking: 0`, nulls), so a save also releases it.
4. When nothing matches, re-read the record to tell the caller why:
   - Someone else holds a live lock: `409 RECORD_LOCKED` with the holder details.
   - The caller's lock expired and someone else saved in between (`updatedAt` changed): `409 STALE_RECORD`, "This record changed while you were editing. Reload to see the latest version."
   - Otherwise: the existing `409 CONFLICT` message.

The lock is the **pessimistic** layer: it blocks the second editor up front. `expectedUpdatedAt` is the **optimistic** backstop for the case where a lock expired mid-edit. Together they prevent lost updates.

Status code: use `409`, matching every other conflict in the codebase. The client keys on `error.code`, not on the status number.

Transactions: saves that already run inside `connection.transaction(...)` (for example cancelling a tournament) add the same filter inside the transaction. Nothing else changes.

### 5. Frontend

**Hook `app/src/hooks/useEditLock.js`**: `useEditLock(lockPath, { enabled })`.

- On enable (dialog opens): `apiRequest(lockPath, { method: 'POST' })`.
- On success it heartbeats every 60 s. On disable or unmount it sends `DELETE`.
- It returns `{ status: 'acquiring' | 'held' | 'locked' | 'error', holder, expiresAt, remainingSeconds, retry }`.
- On `RECORD_LOCKED` it stores `holder` and the countdown from `error.details`. When the countdown reaches 0 it retries `acquire` once.
- It uses `apiRequest` only, never raw `fetch`.

**Component `app/src/components/shared/EditLockNotice.jsx`**, built on `components/ui` (`Card` / `Badge`, `Button`):

> 🔒 **Juan Dela Cruz is editing this court.**
> You can edit it in **3:42**. [Try again]

- The form fields and the Save button stay disabled while `status !== 'held'`.
- The countdown shows `m:ss` and ticks every second. When it reaches 0 the notice says "The lock is free, retrying…" and the hook retries.
- Add `role="status"` and `aria-live="polite"` for screen readers.
- The holder's own view shows a small "Editing, lock held for 4:59" hint that renews with each heartbeat.

**Save errors.** The existing dialog submit handlers map:

- `RECORD_LOCKED`: show the notice and keep the form open with the user's input intact.
- `STALE_RECORD`: show "This record changed while you were editing" with a **Reload** button. The button refetches through `useApiQuery` and keeps the user's unsaved input in local state so they can compare.

**Where to wire it (phase 1):** the edit dialogs in `pages/court-owner/Courts.jsx`, `pages/staff/Courts.jsx`, `pages/superadmin/Courts.jsx`, `components/shared/CourtHoursDialog`, `components/shared/BookingDialog` (edit mode), and in `pages/tournament-organizer/` `Tournaments.jsx` (edit details and categories), `Schedule.jsx`, `ResultsPanel.jsx` (correction) and `RegistrationReview.jsx`.

**Optional (phase 2):** list views show a "Being edited" `StatusPill` on rows where `locking === 1 && lockExpiresAt > now`. This needs the GET projections to include those two fields. They must never include anything else about the holder.

### 6. Shortcuts accepted

- No release on tab close. Releasing on close would need `fetch` with `keepalive` or `sendBeacon`, which bypasses `apiRequest` and the `requestSecurity` Content-Type check. The TTL frees the lock instead. Mark it in code: `// shortcut: lock not released on tab close, freed by TTL; add a keepalive option to apiRequest if 5 min waits become a complaint`.
- No superadmin "force unlock". The TTL is short enough. Add it later only if someone asks.
- Acquiring and releasing locks is not recorded in `admin_audit`, because it would be noise. Saves are still audited as they are today.

## Security checklist

- Lock routes use the same `auth` + `roles(...)` + `tournamentAccess` / `facilityAccess` as the matching PATCH route, so a user who can't edit a record can't lock it either. Otherwise anyone could block edits (denial of service by locking).
- Ids go through the shared `id` validator. Filters are built only from validated values and `req.user._id`.
- `RECORD_LOCKED` details return only the holder's id and display name, never an email, phone or session data.
- No change to `helmet`, `requestSecurity`, `limit` or the session config.

## Tests

Server (`server/tests/edit-locks.test.js`, node:test, isolated database through the factories):

- Two users call `acquire` in parallel (`Promise.all`): exactly one `200`, one `409 RECORD_LOCKED` with `remainingSeconds > 0`.
- The same user re-acquires (heartbeat): `200`, and `lockExpiresAt` moves forward.
- An expired lock (set `lockExpiresAt` in the past): another user acquires it.
- A PATCH without holding the lock: `409 RECORD_LOCKED`.
- A PATCH with an expired lock after another user saved: `409 STALE_RECORD`.
- A successful PATCH clears `locking`, `lockedBy` and `lockExpiresAt`.
- Acquiring a lock does **not** change `updatedAt`.
- Release by a non-holder leaves the lock in place.
- A user without access to the record gets `403` / `404` on the lock route.

Frontend (Vitest):

- `useEditLock`: acquire, heartbeat interval, release on unmount, retry when the countdown ends (fake timers).
- `EditLockNotice`: renders the holder name and the `m:ss` countdown, and the form stays disabled while locked.

## Docs to update in the same change

- `api.md`: every new `POST` / `DELETE .../lock` route (roles, payload `{}`, responses `200 { expiresAt, serverNow }` / `204`), the new `expectedUpdatedAt` field on each affected PATCH, and the error codes `RECORD_LOCKED` and `STALE_RECORD`.
- `.env.example`: `EDIT_LOCK_TTL_SECONDS`.
- `server/README.md`: one line about the `edit-locks` service.

## Rollout order

1. Schema fields, `db:setup`, and the `edit-locks` service with its tests.
2. Lock routes and save filters for `courts`, then the court dialogs plus the hook and notice (proves the whole flow end to end).
3. The remaining phase 1 collections.
4. Phase 2 collections and the list-view badges.
