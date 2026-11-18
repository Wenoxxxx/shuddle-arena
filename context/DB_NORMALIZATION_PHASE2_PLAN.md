# Database Normalization Plan, Phase 2

Status: **plan only, not implemented.** This guide is for implementing it later.

Phase 1 ([DB_NORMALIZATION_PLAN.md](DB_NORMALIZATION_PLAN.md)) is done and applied:

- Staff moved onto `users.staff`. A user has the `staff` role only while `staff.status` is `active`.
- `integration_audit` merged into `admin_audit`.
- `facility_staff`, `staff_invitations`, `integration_audit` and `player_rankings` were dropped (30 → 26 collections).
- Profiles are cleaned by `cleanProfileFields` (`server/src/services/profile.js`).
- `npm run db:normalize` (`server/scripts/normalize-db.js`) ran on the real database on 2026-11-18. The pre-migration backup is in `C:\Users\oweno\Documents\shuddle-backups\backup-2026-11-18-pre-normalize\` (EJSON, one file per collection).

## Goal

Full textbook normalization is not the target for MongoDB. The target is:

1. **Every fact that can change has exactly one home.** A copy that can drift from its source is a bug waiting to happen.
2. **Snapshots stay, on purpose.** A value copied to record "how it was at that moment" is correct and must not be "normalized" away. See [Keep as is](#keep-as-is).
3. **The same safe process as phase 1:** scan, dry run, backup, then an apply that can be repeated without harm.

## Order

| # | Item | Risk | Why this order |
|---|------|------|----------------|
| 1 | Orphan cleanup | Low | Small and safe; makes the later scans clean |
| 2 | Payment status, one source of truth | High (money) | Drift here shows wrong revenue and wrong "paid" badges |
| 3 | Merge refund collections | Medium | Same job in two shapes; easier after #2 |
| 4 | Remove derived fields | Low to medium, per field | Independent, one field at a time |

Each item ships as one change: a `db/schema.js` edit, a new step in `db:normalize`, the code change, a test, and `api.md` updates.

## Step 0: Scan

Run against a **local copy** first and save the output with the PR.

```js
// 1. Orphans (phase 1 found: bookings.playerId 7, payments.userId 10, tournament_organizers.userId 4, notifications.userId 3)
const orphan = (from, field, to) => db[from].aggregate([{ $match: { [field]: { $ne: null } } }, { $lookup: { from: to, localField: field, foreignField: '_id', as: 'x' } }, { $match: { x: { $size: 0 } } }, { $count: `${from}.${field}` }]).toArray();
[['bookings', 'playerId', 'users'], ['payments', 'userId', 'users'], ['tournament_organizers', 'userId', 'users'], ['notifications', 'userId', 'users'],
 ['refund_requests', 'bookingId', 'bookings'], ['tournament_refunds', 'registrationId', 'tournament_registrations']].forEach(args => printjson(orphan(...args)));

// 2. Booking payment status vs the payments ledger
db.bookings.aggregate([
  { $lookup: { from: 'payments', localField: '_id', foreignField: 'bookingId', as: 'p' } },
  { $project: { paymentStatus: 1, ledger: { $map: { input: '$p', in: '$$this.status' } } } },
  { $match: { $expr: { $and: [{ $eq: ['$paymentStatus', 'paid'] }, { $not: { $in: ['paid', '$ledger'] } }] } } },
  { $count: 'paidWithoutPaidPayment' },
]);
// Repeat for tournament_registrations.paymentStatus against payments.registrationId.

// 3. Refunds in both collections
db.refund_requests.countDocuments(); db.tournament_refunds.countDocuments();

// 4. Derived fields that disagree with their source
db.courts.countDocuments({ status: 'booked' });
db.matches.countDocuments({ $expr: { $ne: [{ $size: { $ifNull: ['$registrationIds', []] } }, { $size: { $filter: { input: ['$entryA', '$entryB'], cond: { $ne: ['$$this', null] } } } }] } });
```

## 1. Orphan cleanup

**Problem:** records point at users that no longer exist (leftover demo seed data).

| Collection | Action | Why |
|---|---|---|
| `notifications` | Delete orphans | Nobody can read them |
| `tournament_organizers` | Delete orphans | Access rows for a missing account grant nothing |
| `bookings`, `payments` | **Keep** | Money and court history; never delete |

- The UI shows "Deleted user" where the player lookup fails. `getBookings` already falls back to `'Player'`. Check the payment lists, Earnings and the superadmin reports for the same fallback.
- **Prevent new orphans:** never hard-delete a user. Use `users.status: 'deleted'`, which the schema already has. Grep for `users.deleteOne` / `deleteMany` / `findByIdAndDelete` in `server/src` and replace any hit.
- Migration step: delete the two orphan sets in one transaction. Report the kept booking and payment orphan counts.

## 2. Payment status: one source of truth

**Problem:** whether something is paid is stored twice:

- `bookings.paymentStatus` and `payments.status` (`payments.bookingId`)
- `tournament_registrations.paymentStatus` and `payments.status` (`payments.registrationId`)

A refund or a failed second write updates one and not the other. The court owner Earnings page (`GET /bookings/revenue`) reads `bookings.paymentStatus`.

**Decision:** `payments` (plus refunds) is the record of truth. `paymentStatus` stays as a **read shortcut**, because lists filter and sort on it, but it is written in one place only.

- Add `syncPaymentStatus(models, { bookingId | registrationId }, session)` in `server/src/services/payments.js`. It reads the payments and refunds for that record and writes the derived `paymentStatus` in the same transaction.
  - Paid if any payment is `paid` and nothing is refunded.
  - `refunded` / `partially_refunded` from the refund totals.
  - `pending` if a payment awaits review.
  - Otherwise `unpaid`.
- Every write path calls it instead of setting `paymentStatus` directly. Current writers to check (grep `paymentStatus` in `server/src`):
  - `services/payments.js`, `services/refunds.js`, `services/bookings.js`
  - `services/tournament-payments.js`, `services/withdrawals.js`
  - `controllers/entries.js`, `controllers/tournament-payments.js`, `controllers/tournaments.js`, `controllers/scheduling.js`
- **Invariant check:** `db/verify.js` and the `db:normalize` dry run report any record whose `paymentStatus` differs from what `syncPaymentStatus` would compute.
- Migration step: recompute `paymentStatus` for every booking and registration. Report every changed record **before** applying, because each change alters revenue numbers.
- Tests:
  - A booking paid, then refunded, ends `refunded` in both places.
  - A failed payment write leaves `paymentStatus` unchanged (transaction).
  - `GET /bookings/revenue` totals match the payments ledger.

**Open question:** walk-ins paid at the counter may have `paymentStatus: 'paid'` with no `payments` row. Decide whether the migration creates the missing cash `payments` rows (preferred: the ledger becomes complete) or `syncPaymentStatus` leaves bookings without payments alone.

## 3. Merge `refund_requests` and `tournament_refunds` into `refunds`

**Problem:** booking refunds and tournament entry refunds are the same concept in two collections with different field names.

### New shape (`db/schema.js`)

```js
refunds: {
  required: ['type', 'paymentId', 'amount', 'status', 'createdAt', 'updatedAt'],
  properties: {
    ...editLockFields,
    type: { enum: ['booking', 'tournament'] },
    bookingId: { bsonType: ['objectId', 'null'] },        // type booking
    registrationId: { bsonType: ['objectId', 'null'] },   // type tournament; one refund per entry
    paymentId: { bsonType: 'objectId' },
    requestedBy: { bsonType: ['objectId', 'null'] },
    amount: { bsonType: ['double', 'int', 'decimal'] },   // eligible amount snapshot (PHP)
    refundedAmount: { bsonType: ['double', 'int', 'decimal', 'null'] },
    currency: { bsonType: 'string' },
    source: { bsonType: 'string' },
    reason: { bsonType: 'string' },
    status: { enum: [/* union of both current enums, mapped */] },
    reference: { bsonType: 'string' },
    note: { bsonType: 'string' },
    decidedBy: { bsonType: ['objectId', 'null'] },
    decidedAt: { bsonType: ['date', 'null'] },
    proofFileId: { bsonType: ['objectId', 'null'] }, proofContentType: { bsonType: 'string' }, proofSize: { bsonType: 'int' }, proofOriginalName: { bsonType: 'string' },
    createdAt: { bsonType: 'date' }, updatedAt: { bsonType: 'date' }
  }
}
```

Indexes:

- `{ type: 1, status: 1, createdAt: -1 }`
- `{ bookingId: 1 }` (sparse)
- `{ registrationId: 1 }` (unique, partial on `type: 'tournament'`)
- `{ paymentId: 1 }`

### Field mapping

| From | To |
|---|---|
| `refund_requests.reviewedBy` / `resolvedAt` / `adminNote` | `decidedBy` / `decidedAt` / `note` |
| `refund_requests.reason` | `reason` |
| `tournament_refunds.reasonText` | `reason` |
| `tournament_refunds.tournamentId`, `categoryId`, `playerIds`, `entryCode` | **dropped**; read through `registrationId` (the entry already holds them) |
| status values | Map both enums to one list. Write the table in the PR, because the player UI shows "Requested/Refunded" and staff see the full set |

### Code that changes

- **Services:** `services/refunds.js`, `services/payments.js`, `services/withdrawals.js`, `services/reports.js`.
- **Controllers:** `controllers/resources.js` (`GET/PATCH /refunds`).
- **Admin routes:** `routes/admin.js`, both the disputes list and `PATCH /admin/disputes/refund/:id`.
- **Organizer refund routes:** `PATCH /organizer/refunds/:refundId`.
- **Edit locks:** `services/edit-locks.js` merges `refund` and `tournament_refund` into one model `refunds`. Keep both resource names, or merge them and update `api.md` and the frontend `useEditLock` calls.
- **Proof files:** GridFS bucket `refund_proofs` stays. Only the owning collection changes.
- **Frontend:** `RefundsPanel.jsx`, the superadmin Disputes page and the player refund views. Keep the API response shapes so the pages need no change, as phase 1 did for staff.
- **Audit:** `admin_audit` rows with `targetType: 'refund'` keep working if ids are preserved. **Migrate with the original `_id`s.**

### Migration step

- Insert each source row into `refunds` with the same `_id`.
- Skip ids already present, so the step is idempotent.
- Drop both old collections only after the counts match.

## 4. Remove derived fields

Do these one field at a time. Grep every reader first: several names (`round`, `score`) are common words.

| Field | Problem | Fix | Where to look |
|---|---|---|---|
| `courts.status: 'booked'` | Depends on bookings and goes stale when a booking ends. No server code writes it; only seed data and readers that treat it like `available` | Remove `booked` from the enum. Migrate `booked` → `available`. Work out "booked now" from bookings where the UI needs it | `controllers/courts.js`, `controllers/bookings.js`, `services/bookings.js`, `services/scheduling.js`, court pages |
| `matches.round`, `matches.matchNumber` | Duplicate `roundNo` / `position` | Build labels like "SF1" in one shared helper (`app/src/lib/bracket.js` already builds bracket labels) | `services/draws.js`, `scheduling.js`, `history.js`, `reports.js`, `SpiderBracket.jsx`, schedule pages |
| `matches.registrationIds` | Same as `entryA` / `entryB` | Keep `entryA` / `entryB`. Note that `registrationIds` is probably indexed and queried ("matches for this entry"), so replace those queries with `$or: [{ entryA }, { entryB }]` and add indexes on both | `services/standings.js`, `results.js`, `withdrawals.js`, `umpires.js` |
| `matches.score` vs `scoreState` / `resultStats` | Overlapping final score storage | Pick one final shape, probably `resultStats` plus `scoreState` while live, and make `score` a computed response field | `services/scoring.js`, `results.js`, LiveScores, HistoryDetail |
| `umpire_assignments.courtListingId` | Copy of `tournament_courts.courtListingId` | Read through `tournamentCourtId` | `services/umpires.js`, `services/scheduling.js` |
| `tournament_registrations.partnerId` | Partner is also in `playerIds` | **Check first:** if the partner invite (pending, expiry) needs the partner before they join `playerIds`, keep it. Otherwise drop it | `controllers/entries.js`, `validators/entries.js`, `controllers/tournaments.js` |
| `bookings.durationMinutes` | Worked out from `endAt - startAt` | **Optional.** Harmless and used by the queue display; keep it unless it causes a bug | — |

## Keep as is

These look like duplicates but are correct:

- **Snapshots that must not change later:**
  - `tournament_categories.results.*Name` / `*Team` (who won)
  - `tournament_registrations.teamName`, `amount`, `currency`, `paymentDeadline`
  - `bookings.amount` (the price when booked)
  - `refunds.amount` (the eligible amount when requested)
- **Not users:** `tournaments.contactPerson` (may not be a user) and `bookings.guestName` (walk-ins have no account).
- **Separate concerns:**
  - `tournament_organizers` vs `users.roles`: organizer access is per tournament.
  - `court_reviews`: required by C-O FR-05 and P FR-10. Wiring the player Reviews page to the API is a separate feature.
  - `reports`: used by the court owner Earnings page.
- **Counters and settings that are fine as they are:**
  - `integration_settings`: one field per credential is fine at this size.
  - `court_reviews.helpfulVotes`: fine until vote-once is needed; then add a `review_votes` collection.
- **Not in `db/schema.js`:** `sessions` (express-session store) and `locks`. Leave them.

## Migration script

Extend `server/scripts/normalize-db.js` instead of writing a new one:

- Add one step per item above, in this order: orphan cleanup, payment status sync, refunds merge, derived fields.
- Each step keeps the phase 1 rules:
  - Dry run by default; `--apply` writes.
  - One transaction per step.
  - Idempotent, so a second run changes nothing.
  - Refuses production.
  - A non-localhost URI needs `--i-have-a-backup`.
- Steps that change money (`paymentStatus` recompute) print every changed record in the dry run.
- **Backup:** `mongodump` is not installed on the dev machine. Phase 1 used a Node EJSON export (`find().toArray()` → `EJSON.stringify(..., { relaxed: false })`). Either install MongoDB Database Tools, or add that export as `npm run db:backup` plus a matching `db:restore` script before running phase 2 on real data.

## Tests

Extend `server/tests/normalize-db.test.js`:

- **Orphans:** notification and organizer orphans are deleted; booking and payment orphans are kept and reported.
- **Payment status:** a mismatched `paymentStatus` is fixed and reported; a matching one is untouched.
- **Refunds:** both kinds land in `refunds` with their original `_id`s, admin audit rows still resolve, and the old collections are dropped.
- **Courts:** `booked` becomes `available`.
- **Idempotence:** a second run changes nothing.
- **Existing tests:** API tests for payments, refunds, withdrawals, disputes and scheduling keep passing against the new storage.

## Docs to update in the same change

- `api.md`: refund endpoints (response shapes, lock resource names) and the court status enum.
- `server/README.md`: the new `db:normalize` steps, plus `db:backup` / `db:restore` if added.
- `db/compass-paste.js`, `db/dbschema.sql`, `db/seed*.js`, `db/verify.js`: mirror the schema changes. `compass-paste.js` was already behind `schema.js` before phase 1, so consider regenerating it from `schema.js` instead of hand-editing.

## Rollback

Restore the backup, then deploy the previous app version. The code and the data change together, so roll both back.

## Open questions

1. **Counter payments:** should the migration create the missing cash `payments` rows for counter or walk-in bookings marked paid?
2. **Refund statuses:** what is the single status list, and how does it map to the player and staff labels?
3. **Lock names:** keep `refund` and `tournament_refund` as separate lock resource names, or merge them?
4. **`partnerId`:** is it needed for partner invites before acceptance?
