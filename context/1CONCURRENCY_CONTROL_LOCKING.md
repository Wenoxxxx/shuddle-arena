# Database-backed edit locking

## Goal

Prevent two users from editing the same saved record at the same time. Apply this to every authenticated edit surface—full-page forms, dialogs, inline edits, and admin settings—without replacing existing validation, authorization, transactions, or revision checks.

Lock records in the database. A disabled button or browser-only lock is not concurrency control.

## Lock data

Add an `editLock` object to every persistently editable resource. Keep it separate from user-editable business fields:

```js
editLock: {
  locking: 0,          // 0 = available; 1 = held
  ownerId: null,       // user holding the lease
  leaseIdHash: null,   // hash of random per-acquisition lease token
  lockedAt: null,      // database timestamp
  expiresAt: null      // database timestamp; authoritative lease expiry
}
```

`locking` follows the requested `1`/`0` representation. A lock is active only when `locking === 1` and `expiresAt` is later than server time. Missing `editLock` fields during rollout mean unlocked. On release, set `locking` to `0` and clear owner, token hash, and timestamps.

Use a centrally configured lease duration (initial proposal: 120 seconds) and heartbeat interval (30 seconds). Persist `expiresAt = databaseNow + leaseDuration`; do not trust client clocks. Do not store a countdown as the source of truth. The UI may display remaining time calculated from `expiresAt`.

## Required behavior

1. **Acquire when editing starts.** The API atomically claims an unlocked or expired resource. Return the lock owner and expiry if another user holds it; return a conflict and do not allow edits.
2. **Renew while active.** The owning client heartbeats before expiry. Renewal succeeds only for the current lease. If renewal fails, disable save and tell the user their lock was lost; preserve their unsaved draft locally where practical.
3. **Save only with the current lease.** Every mutation includes the lease token. The server verifies owner, token, and unexpired lease in the same atomic database condition as the write. Keep existing revision/compare-and-swap checks as a second guard against stale data.
4. **Release on completion.** Release after successful save or cancel, and when the editor closes. Release only if the caller still owns that lease. Browser unload is best-effort; expiry is the fallback.
5. **Recover abandoned locks.** Expired leases are reclaimable during acquisition. A background cleanup job is optional; correctness must not depend on it or on database TTL cleanup timing.
6. **Keep authorization server-side.** A lock grants exclusivity, not permission. Recheck resource access and role permissions for acquire, renew, save, and release.
7. **Handle force unlock explicitly.** If admins need this operation, make it audited and invalidate the existing lease. Never silently overwrite another user’s active lock.

Use atomic single-document conditional updates for lock transitions. For writes spanning multiple documents, retain the existing transaction and validate the lease within that transaction. Treat database errors as failures; never proceed as though a lock was acquired.

## Coverage

Inventory edit operations by **resource and API mutation**, not only by page. Apply one lock to the saved resource being changed, including edits launched from dialogs or inline controls. Initial areas to review include:

- User profiles, staff assignments, courts, bookings, and administrative account/settings forms.
- Tournament setup, categories, registration decisions, payment decisions, schedules, draws, matches, and results.
- Any other authenticated create/update/delete form or feature that changes a persisted record.

Create forms for records that do not yet exist cannot acquire a record lock. Keep uniqueness checks and transactional conflict handling for creation. Do not use edit locks as a replacement for domain-specific concurrency controls such as booking-slot reservations, draw revisions, payment state checks, or idempotency.

Read-only pages, public submissions, ephemeral actions, and automated jobs should not acquire UI edit locks unless their workflow explicitly edits the same record through a form. Keep lock scope as narrow as the consistency boundary allows; avoid locking an entire tournament for a single category edit when the category can be locked independently.

## API and persistence contract

Provide authenticated acquire, renew, and release operations for a resource, or equivalent service methods. Resource identifiers and lock state must be validated server-side. Do not accept `locking`, `ownerId`, or `expiresAt` from ordinary edit payloads; clients may receive lock metadata but cannot set it directly.

Update the MongoDB collection definitions and validators in `db/schema.js` and the API model/schema definitions. Backfill existing editable records as unlocked, or treat absent fields as unlocked until migration completes. Preserve strict-schema behavior. Do not expose the raw lease token in logs or store it unhashed in the database.

Conflict responses should identify that the record is currently being edited and, where permitted, show the editor and expiry. Expired leases should be reclaimable without a manual database change.

## UI behavior

- Acquire before enabling a saved record’s form; show a clear loading state while acquiring.
- If locked by someone else, show read-only state, editor identity when allowed, and expiry; offer a retry after expiry.
- Keep lock state out of ordinary form fields and submitted business data.
- Start heartbeat while the editor is active; stop it on save, cancel, route change, or unmount.
- Warn before leaving with unsaved changes. On lock loss, prevent save and offer copy/reload options rather than silently discarding input.
- Make the status understandable to keyboard and screen-reader users; do not rely on color alone.

## Rollout

1. Inventory every write endpoint and its UI callers; define the lockable resource and scope for each.
2. Add the database field, validators, atomic lock service, and API contract; test acquire/release/expiry before wiring forms.
3. Add lock enforcement to backend mutations first so clients cannot bypass it.
4. Integrate every edit UI, including dialogs and inline edits, with acquire/heartbeat/release and conflict states.
5. Backfill or safely default existing records to unlocked; deploy API and clients in a compatible order.
6. Monitor lock conflicts, expirations, failed renewals, and failed releases. Avoid logging lease tokens.

## Acceptance tests

- Two users acquire the same resource concurrently: exactly one succeeds.
- A second user cannot save, renew, or release another user’s lease.
- Owner can renew; an expired lease can be acquired by another authorized user.
- A stale lease or stale revision cannot save after expiry or reacquisition.
- Save/cancel releases only the caller’s current lease; a late release cannot clear a newer lease.
- Database failure prevents mutation instead of bypassing lock checks.
- UI handles locked, expired, lost-lock, network-error, cancel, and successful-save states.
- Every inventoried editable form and mutation endpoint enforces the same lock contract; read-only actions remain unaffected.
