# Database Normalization Plan

Status: **plan only, not implemented.** This guide is for implementing it later.

## Goal

1. **One home for every account.** Fold staff data (`facility_staff`, `staff_invitations`) into `users`, so `users` holds every person in the system and their roles: player, staff, court owner, tournament organizer and superadmin.
2. **Profile as the source of truth.** Clean and complete `users.profile` (names, address names, team, ID status). Remove copies of profile data that drift, and keep only the snapshots that exist on purpose.
3. **Drop collections the system does not use,** and merge collections that duplicate each other's job.
4. **Do it safely:** scan first, then run a dry run, a backup, and an apply that can be repeated without harm.

## Step 0: Scan the current database

Run these in `mongosh` against a **local copy** before changing anything, and save the output with the PR. Each item feeds a migration step below.

```js
// Size of every collection
db.getCollectionNames().sort().forEach(c => print(c.padEnd(28), db[c].countDocuments()));

// Staff: assignments with no account, accounts with the role but no assignment, and the reverse
db.facility_staff.find({ userId: null }).count();
db.users.aggregate([{ $match: { roles: 'staff' } }, { $lookup: { from: 'facility_staff', localField: '_id', foreignField: 'userId', as: 's' } }, { $match: { s: { $size: 0 } } }, { $count: 'staffRoleNoAssignment' }]);
db.facility_staff.aggregate([{ $match: { status: 'active' } }, { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u' } }, { $match: { 'u.roles': { $ne: 'staff' } } }, { $count: 'activeAssignmentNoRole' }]);
db.facility_staff.aggregate([{ $group: { _id: '$userId', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]);   // must be empty (unique index)
db.staff_invitations.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);

// Users: duplicate emails that differ only by case or spaces, untrimmed names, missing address names
db.users.aggregate([{ $group: { _id: { $toLower: { $trim: { input: '$email' } } }, n: { $sum: 1 }, ids: { $push: '$_id' } } }, { $match: { n: { $gt: 1 } } }]);
db.users.countDocuments({ $or: [{ 'profile.firstName': /^\s|\s$/ }, { 'profile.lastName': /^\s|\s$/ }] });
db.users.countDocuments({ 'profile.address.cityCode': { $exists: true }, 'profile.address.cityName': { $exists: false } });
db.users.countDocuments({ 'profile.idStatus': { $exists: false } });
db.users.aggregate([{ $project: { n: { $size: '$roles' }, u: { $size: { $setUnion: ['$roles', []] } } } }, { $match: { $expr: { $ne: ['$n', '$u'] } } }, { $count: 'duplicateRoles' }]);

// Orphans: references to records that no longer exist
const orphan = (from, field, to) => db[from].aggregate([{ $match: { [field]: { $ne: null } } }, { $lookup: { from: to, localField: field, foreignField: '_id', as: 'x' } }, { $match: { x: { $size: 0 } } }, { $count: `${from}.${field}` }]).toArray();
[['bookings', 'courtId', 'courts'], ['bookings', 'playerId', 'users'], ['payments', 'userId', 'users'], ['payments', 'bookingId', 'bookings'],
 ['payments', 'registrationId', 'tournament_registrations'], ['tournament_registrations', 'tournamentId', 'tournaments'],
 ['tournament_registrations', 'categoryId', 'tournament_categories'], ['matches', 'tournamentId', 'tournaments'],
 ['tournament_organizers', 'userId', 'users'], ['notifications', 'userId', 'users'], ['player_documents', 'userId', 'users']]
  .forEach(args => printjson(orphan(...args)));

// Unused collections: confirm they are empty or stale before dropping
['player_rankings', 'reports', 'court_reviews', 'integration_audit'].forEach(c => print(c, db[c].countDocuments(), JSON.stringify(db[c].find().sort({ _id: -1 }).limit(1).toArray())));
```

## Current collections and decisions

The scan of `db/schema.js` and the server code (reference counts are `models.<name>` uses in `server/src` + `server/scripts`) gives:

| Collection | Used by | Decision |
|---|---|---|
| `users` | everywhere (92 refs) | **Keep.** It becomes the single account table and absorbs staff. |
| `facility_staff` | resources, admin, staff-invitations, seed (11) | **Merge into `users.staff`.** Drop afterwards. |
| `staff_invitations` | staff-invitations routes only (7). The frontend never calls `/staff-invitations` | **Merge into `users.staff`** (one pending invite per user is already enforced). Drop afterwards. |
| `integration_audit` | integrations service (3) | **Merge into `admin_audit`**, which already has `targetType: 'integration'`. Drop afterwards. |
| `player_rankings` | only `GET /rankings` (1). Never written, and no frontend calls it. The schema header says ratings are derived, never stored | **Remove** with its route. |
| `court_reviews` | `GET/POST /reviews` and the court-delete check (3). The player Reviews page shows hard-coded data and never calls the API | **Decide:** wire the page to the API, or remove both. Check `context/FUNCTIONAL_REQUIREMENTS.md` first. |
| `reports` | written once per Drive save (`routes/drive.js`). `GET /reports` has no frontend caller | **Decide:** keep it as the Drive export log, or remove it and rely on `admin_audit`. Default: keep. |
| `refund_requests` + `tournament_refunds` | booking refunds and entry refunds | **Optional phase 2:** merge into one `refunds` with `type: 'booking' \| 'tournament'`, the way `payments` already works. |
| `player_documents`, `admin_audit`, `password_resets`, `integration_settings`, `notifications`, `courts`, `bookings`, `payments`, `tournaments`, `tournament_categories`, `tournament_registrations`, `tournament_courts`, `court_blocks`, `umpire_assignments`, `score_events`, `organizer_requests`, `organizer_invites`, `tournament_organizers`, `matches`, `issue_reports`, `drive_connections` | in active use | **Keep.** These are separate entities, not user data. `tournament_organizers` stays separate because organizer access is per tournament, not a global user attribute. |

The result is 30 collections down to **26** (or 24 after both "Decide" items and phase 2).

## Step 1: Merge staff into `users`

### New shape (`db/schema.js`, inside `users.properties`)

```js
staff: {
  bsonType: 'object',
  description: 'Staff assignment; present only for accounts that are or were invited as staff',
  properties: {
    status: { enum: ['invited', 'active', 'inactive', 'declined', 'revoked', 'expired'] },
    permissions: { bsonType: 'array', items: { enum: ['bookings', 'check_ins', 'reports', 'issues', 'refunds'] } },
    invitedBy: { bsonType: ['objectId', 'null'] },
    invitedAt: { bsonType: ['date', 'null'] },
    inviteExpiresAt: { bsonType: ['date', 'null'] },
    respondedAt: { bsonType: ['date', 'null'] },
    joinedAt: { bsonType: ['date', 'null'], description: 'UI Joined column (was facility_staff.createdAt)' }
  }
}
```

Add the index `{ 'staff.status': 1 }` for the staff lists. Then remove `facility_staff` and `staff_invitations` from `collections` and `indexes`.

**Invariant:** `roles` includes `'staff'` **if and only if** `staff.status === 'active'`. Enforce it in one service helper (`services/staff.js`, `setStaffStatus(user, status, session)`) that every staff write path calls. Never edit `roles` or `staff` separately.

### Field mapping

| From | To |
|---|---|
| `facility_staff.userId` | the `users` document itself |
| `facility_staff.permissions` | `users.staff.permissions` |
| `facility_staff.status` | `users.staff.status` |
| `facility_staff.createdAt` | `users.staff.joinedAt` |
| `facility_staff.inviteEmail` (no `userId`) | **no account to attach to.** Report these rows in the dry run, and the owner re-invites after that person signs up. They are not migrated. |
| latest `staff_invitations` per `inviteeId` | `users.staff.{invitedBy, invitedAt, inviteExpiresAt, respondedAt}`. Its status applies only when the user has no `facility_staff` row. A pending invite becomes `invited`. |
| older `staff_invitations` rows | dropped. Their history is already in `admin_audit` (`staff_*` actions). |

### Code that changes

- `server/src/controllers/resources.js`: `getStaff`, `postStaff` and `patchFacilityStaffById` read and write `users.staff`. Keep the URL `PATCH /facility-staff/:id`, where `:id` becomes the **user id**, or rename it to `PATCH /staff/:userId` and update `api.md`.
- `server/src/routes/staff-invitations.js`: the same endpoints, backed by `users.staff`. The pending, expiry and accept transitions move into `services/staff.js`.
- `server/src/routes/admin.js`: `PATCH /users/:id` (the staff grant), `GET /staff`, `POST /staff/:id/oversight`, and the audit list's `staff → userId` lookup (now direct, with no extra query).
- `server/src/services/edit-locks.js`: `staff: { model: 'users', authorize: facility }`.
- `server/scripts/seed-local.js`: seed staff through `users.staff`.
- Frontend: `adminApi.staff` / `oversight` (`app/src/lib/api.js`), plus `pages/superadmin/Staff.jsx` and `pages/court-owner/Staff.jsx`. They read `user.staff.*` instead of `assignment.*` / `assignment.user.*`.
- `admin_audit` rows with `targetType: 'staff'`: the migration rewrites `targetId` from the `facility_staff._id` to the matching `userId`.

## Step 2: Normalize user profiles

`users.profile` is the source of truth for a person. The migration and the profile service apply the same rules, so new data stays clean:

| Field | Rule |
|---|---|
| `email` | trim and lower-case. On case-insensitive duplicates **stop the migration** and list them, because merging accounts needs a human decision. |
| `profile.firstName`, `lastName` | trim and collapse inner spaces. Keep the user's capitalization; don't auto title-case names like "de la Cruz". |
| `profile.middleInitial` | one upper-case letter, or remove it. |
| `profile.address.*Name` | fill from the codes through `services/psgc.js` when a name is missing or doesn't match its code. |
| `profile.team` | trim. Empty string becomes unset. |
| `profile.phone` | digits only, or unset when invalid. |
| `profile.idStatus` | default `'unverified'` when missing. |
| `profile.duplicateFlag` | recompute from normalized name + birthdate. |
| `roles` | deduplicate, sort, and apply the staff invariant above. Must stay `minItems: 1`. |

**Copies of profile data. What to keep and why:**

| Field | Decision |
|---|---|
| `integration_audit.changedByName`, `changedByEmail` | moves into `admin_audit` as `actorId` only. The audit list already joins `users` for names (`routes/admin.js`). |
| `tournament_categories.results.championName/runnerUpName/thirdNames/...Team` | **keep.** This is a historical snapshot ("who won in 2026"), and it must not change if a player renames their profile later. |
| `tournament_registrations.teamName` | **keep.** It is the team at entry time (snapshot by design). |
| `tournaments.contactPerson` | **keep.** The contact may not be a system user. |
| `bookings.guestName` | **keep.** Walk-ins have no account. |

## Step 3: Merge `integration_audit` into `admin_audit`

Map each row to `{ actorId: changedBy, targetType: 'integration', targetId: integration_settings._id (looked up by key), action, before: String(previousEnabled), after: String(enabled), reason: changedFields.join(', ') || action, createdAt: changedAt }`.

Then point `services/integrations.js` writes and the `routes/auth.js` reader at `admin_audit` with `targetType: 'integration'`.

## Step 4: Remove unused collections

1. Delete their entries from `collections` and `indexes` in `db/schema.js`. The models disappear automatically.
2. Delete their routes, controller handlers and `api.md` rows (`GET /rankings`, plus `/reviews` and `/reports` if those decisions go that way).
3. In the migration: `db.<name>.drop()`, **only after** the backup and only if the scan confirmed the data isn't needed.

`setupDatabase` never deletes, so dropping stays an explicit migration step on purpose.

## Migration script

`server/scripts/normalize-db.js`, run as `npm run db:normalize` (add it to `server/package.json`):

- **Refuses non-localhost or production targets**, exactly like `db:seed`. On a real deployment it needs an explicit `--i-have-a-backup` flag plus `NODE_ENV !== 'production'`, or it is run by hand with a reviewed copy.
- **Dry run by default:** prints the scan numbers, the planned changes per step, unmigratable rows (invite-only staff, duplicate emails) and orphans. `--apply` performs the changes.
- **Backup first:** `mongodump --uri "$MONGODB_URI" --out backup-<date>` (documented, not automated).
- **Each step runs in its own transaction** (the project already requires a replica set). Steps are **idempotent**: it skips users that already have `staff`, and rows already moved to `admin_audit` (keyed by the source `_id` stored in `reason`, or a temporary `sourceId` that is removed at the end).
- **Order:** profile and email cleanup, staff merge, audit `targetId` rewrite, integration audit merge, schema `setupDatabase` (new validators), then drop collections.
- Takes its dependencies through `createModels(connection)` so tests can run it against `MongoMemoryReplSet`.

## Tests

`server/tests/normalize-db.test.js`:

- Seeds `facility_staff` (active, inactive, invite-only), `staff_invitations` (pending, declined, older history) and users with messy profiles.
- Asserts after `--apply`: `users.staff` mapped correctly, the roles invariant holds, invite-only rows are reported and not migrated, `admin_audit` staff targets point at user ids, and integration audit rows were moved.
- Running the script twice changes nothing the second time.
- Duplicate case-insensitive emails stop the migration with a clear report.
- The existing API tests for staff endpoints keep passing against the new storage.

## Docs to update in the same change

- `api.md`: staff endpoints (id meaning or path change), removed endpoints, and the audit fields for integrations.
- `server/README.md`: the `db:normalize` command, plus backup and rollback steps.
- `context/USERS.md` / `TEST_ACCOUNTS.md` if seeded staff accounts change. Only edit `context/` when asked.

## Rollback

Restore the backup: `mongorestore --drop --uri "$MONGODB_URI" backup-<date>`. Then deploy the previous app version. The code and the data change together, so roll both back.

## Open questions for the team

1. **Reviews:** wire the player Reviews page to `court_reviews`, or remove both?
2. **Reports log:** keep `reports` as the Drive export history?
3. **Phase 2:** merge `refund_requests` + `tournament_refunds` into `refunds`?
4. **Invite-only staff** (`facility_staff` rows without an account): drop them, or keep a small `pending staff invites by email` list?
