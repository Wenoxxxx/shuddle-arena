import { pathToFileURL } from 'node:url';
import { shapes } from '../src/data/shapes.js';
import { cleanProfileFields, duplicateKey, isPlayerOnly } from '../src/services/profile.js';
import { normalizeTeamKey } from '../src/services/teams.js';
import { normalizeAddress } from '../src/services/psgc.js';
import { derivePaymentStatus } from '../src/services/payments.js';

// context/DB_NORMALIZATION_PLAN.md: staff moves onto users.staff, integration_audit into admin_audit,
// and these collections are dropped once their data has moved.
export const RETIRED_COLLECTIONS = ['facility_staff', 'staff_invitations', 'integration_audit', 'player_rankings'];
const ORPHAN_CHECKS = [
  ['bookings', 'courtId', 'courts'], ['bookings', 'playerId', 'users'], ['payments', 'userId', 'users'], ['payments', 'bookingId', 'bookings'],
  ['payments', 'registrationId', 'tournament_registrations'], ['tournament_registrations', 'tournamentId', 'tournaments'],
  ['tournament_registrations', 'categoryId', 'tournament_categories'], ['matches', 'tournamentId', 'tournaments'],
  ['tournament_organizers', 'userId', 'users'], ['notifications', 'userId', 'users'], ['player_documents', 'userId', 'users'],
  ['refund_requests', 'bookingId', 'bookings'], ['tournament_refunds', 'registrationId', 'tournament_registrations'],
  ['refunds', 'bookingId', 'bookings'], ['refunds', 'registrationId', 'tournament_registrations'],
];
// context/DB_NORMALIZATION_PHASE2_PLAN.md #3: both refund kinds move into `refunds` with their original _ids.
export const MERGED_REFUND_COLLECTIONS = ['refund_requests', 'tournament_refunds'];
// Rows pointing at a missing user that grant or show nothing; bookings and payments are money history and stay.
const ORPHAN_DELETES = [['notifications', 'userId'], ['tournament_organizers', 'userId']];
// An integration_audit row and the admin_audit row the same change already wrote land within this window.
const TWIN_WINDOW_MS = 60000;

const sameValue = (left, right) => JSON.stringify(left) === JSON.stringify(right);

// Legacy script for the pre-normalization database: it validates against the document shapes
// (src/data/shapes.js), not the normalized schema. Retire it after the cut-over (NORMALIZATION brief, 5.1).
export async function applyShapeValidators(connection) {
  const existing = new Set((await connection.db.listCollections().toArray()).map(item => item.name));
  for (const [name, definition] of Object.entries(shapes)) {
    const options = { validator: { $jsonSchema: { bsonType: 'object', ...definition } }, validationLevel: 'strict', validationAction: 'error' };
    if (existing.has(name)) await connection.db.command({ collMod: name, ...options });
    else await connection.db.createCollection(name, options);
  }
}

async function inTransaction(connection, work) {
  const session = connection.getClient().startSession();
  try {
    await session.withTransaction(() => work(session));
  } finally {
    await session.endSession();
  }
}

async function scan(db, names) {
  const counts = {};
  for (const name of [...names].sort()) counts[name] = await db.collection(name).countDocuments();
  const orphans = {};
  for (const [from, field, to] of ORPHAN_CHECKS) {
    if (!names.has(from)) continue;
    const [row] = await db.collection(from).aggregate([
      { $match: { [field]: { $ne: null } } },
      { $lookup: { from: to, localField: field, foreignField: '_id', as: 'match' } },
      { $match: { match: { $size: 0 } } },
      { $count: 'n' },
    ]).toArray();
    if (row?.n) orphans[`${from}.${field}`] = row.n;
  }
  return { counts, orphans };
}

function duplicateEmails(users) {
  const byEmail = new Map();
  for (const user of users) {
    const email = String(user.email).trim().toLowerCase();
    byEmail.set(email, [...(byEmail.get(email) ?? []), String(user._id)]);
  }
  return [...byEmail].filter(([, ids]) => ids.length > 1).map(([email, ids]) => ({ email, ids }));
}

/** Staff record and roles for one user, keeping today's access exactly: the staff role decides "active". */
function staffFor(user, assignment, invitation, now, report) {
  const hasRole = user.roles.includes('staff');
  if (!assignment && !invitation && !hasRole) return null;
  const staff = {};
  if (invitation) {
    Object.assign(staff, {
      invitedBy: invitation.invitedBy ?? null, invitedAt: invitation.createdAt ?? null,
      inviteExpiresAt: invitation.expiresAt ?? null, respondedAt: invitation.respondedAt ?? invitation.revokedAt ?? null,
    });
  }
  if (assignment) staff.joinedAt = assignment.createdAt ?? null;
  if (hasRole) {
    staff.status = 'active';
    staff.joinedAt ??= user.createdAt ?? now;
  } else if (assignment) {
    staff.status = assignment.status === 'active' ? 'inactive' : assignment.status;
    // Migrating never grants access: an active assignment without the role stays without it.
    if (assignment.status === 'active') report.activeAssignmentWithoutRole.push(String(user._id));
  } else {
    const pending = invitation.status === 'pending';
    staff.status = pending ? (invitation.expiresAt > now ? 'invited' : 'expired') : { accepted: 'inactive' }[invitation.status] ?? invitation.status;
  }
  return staff;
}

function profileChanges(user, candidate, duplicateKeys, report) {
  const profile = user.profile ?? {};
  const set = {};
  const unset = {};
  const email = String(user.email).trim().toLowerCase();
  if (email !== user.email) set.email = email;

  const present = Object.fromEntries(['firstName', 'lastName', 'middleInitial', 'team', 'phone'].filter(key => key in profile).map(key => [key, profile[key]]));
  const cleaned = cleanProfileFields(present);
  for (const [key, value] of Object.entries(cleaned.set)) if (value !== profile[key]) set[`profile.${key}`] = value;
  for (const key of cleaned.unset) unset[`profile.${key}`] = '';

  const address = profile.address;
  if (address && ['regionCode', 'provinceCode', 'cityCode', 'barangayCode'].every(key => address[key])) {
    try {
      const canonical = normalizeAddress(address);
      if (!sameValue(canonical, { ...canonical, ...address })) set['profile.address'] = canonical;
    } catch {
      report.invalidAddresses.push(String(user._id));
    }
  }
  if (!profile.idStatus) set['profile.idStatus'] = 'unverified';
  if (!profile.verificationStatus) set['profile.verificationStatus'] = 'none';
  const teamKey = normalizeTeamKey(profile.team);
  if ((profile.teamKey ?? null) !== teamKey) set['profile.teamKey'] = teamKey;
  const flag = candidate && duplicateKeys.has(duplicateKey(profile));
  if (profile.duplicateFlag !== flag) set['profile.duplicateFlag'] = flag;
  return { set, unset };
}


const defined = row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));

/** Legacy refund_requests row as a refunds row (reused by migrate-normalize.js). */
export function bookingRefund(row) {
  return defined({
    _id: row._id, type: 'booking', bookingId: row.bookingId, registrationId: null,
    paymentId: row.paymentId ?? null, requestedBy: row.requestedBy ?? null, amount: row.amount,
    refundedAmount: row.status === 'processed' ? row.amount : null, currency: row.currency ?? 'PHP', source: 'booking_cancelled',
    reason: row.reason ?? '', status: row.status, reference: '', note: row.adminNote ?? '',
    decidedBy: row.reviewedBy ?? null, decidedAt: row.resolvedAt ?? null,
    createdAt: row.createdAt, updatedAt: row.resolvedAt ?? row.createdAt,
  });
}

/** Legacy tournament_refunds row as a refunds row (reused by migrate-normalize.js). */
export function tournamentRefund(row) {
  return defined({
    _id: row._id, type: 'tournament', bookingId: null, registrationId: row.registrationId,
    paymentId: row.paymentId ?? null, requestedBy: row.requestedBy ?? null, amount: row.amount,
    refundedAmount: row.refundedAmount ?? null, currency: row.currency ?? 'PHP', source: row.source,
    reason: row.reasonText ?? '', status: row.status, reference: row.reference ?? '', note: row.note ?? '',
    decidedBy: row.decidedBy ?? null, decidedAt: row.decidedAt ?? null, proofFileId: row.proofFileId ?? null,
    proofContentType: row.proofContentType, proofSize: row.proofSize, proofOriginalName: row.proofOriginalName,
    createdAt: row.createdAt, updatedAt: row.updatedAt ?? row.createdAt,
  });
}

/** Ledger row for a target marked paid before every payment had a row (counter and walk-in cash). */
export function cashPayment(target, type) {
  const at = target.updatedAt ?? target.createdAt;
  return {
    userId: (type === 'booking' ? target.playerId : target.registeredBy) ?? null, type,
    ...(type === 'booking' ? { bookingId: target._id } : { registrationId: target._id }),
    amount: target.amount, currency: target.currency ?? 'PHP', method: 'cash', provider: 'counter (backfilled by db:normalize)',
    status: 'paid', createdAt: at, paidAt: at,
  };
}

/** Phase 2 plan, steps 1 to 3. Works on in-memory copies so a dry run reports exactly what apply writes. */
async function planPhase2(db, names, read) {
  const userIds = new Set((await db.collection('users').find().project({ _id: 1 }).toArray()).map(user => String(user._id)));
  const orphanIds = {};
  for (const [name, field] of ORPHAN_DELETES) {
    orphanIds[name] = (await read(name)).filter(row => row[field] && !userIds.has(String(row[field]))).map(row => row._id);
  }

  const existingRefundIds = new Set((await read('refunds')).map(row => String(row._id)));
  const refundInserts = [
    ...(await read('refund_requests')).map(bookingRefund),
    ...(await read('tournament_refunds')).map(tournamentRefund),
  ].filter(row => !existingRefundIds.has(String(row._id)));
  const refunds = [...(await read('refunds')), ...refundInserts];

  const [bookings, entries] = await Promise.all([read('bookings'), read('tournament_registrations')]);
  const payments = await read('payments');
  const cashInserts = [];
  const missingAmount = [];
  const statusChanges = [];
  const unresolved = [];
  for (const [type, targets, field, model] of [['booking', bookings, 'bookingId', 'bookings'], ['tournament', entries, 'registrationId', 'tournament_registrations']]) {
    const paymentsOf = new Map();
    for (const payment of payments) if (payment[field]) paymentsOf.set(String(payment[field]), [...(paymentsOf.get(String(payment[field])) ?? []), payment]);
    const refundsOf = new Map();
    for (const refund of refunds) if (refund[field] && ['processed', 'refunded'].includes(refund.status)) refundsOf.set(String(refund[field]), [...(refundsOf.get(String(refund[field])) ?? []), refund]);
    for (const target of targets) {
      let own = paymentsOf.get(String(target._id)) ?? [];
      if (!own.length && target.paymentStatus === 'paid') {
        if (target.amount == null) { missingAmount.push(`${model}:${target._id}`); continue; }
        const cash = cashPayment(target, type);
        cashInserts.push(cash);
        own = [cash];
      }
      const derived = derivePaymentStatus(own, refundsOf.get(String(target._id)) ?? [], { entry: type === 'tournament' });
      if (derived === target.paymentStatus) continue;
      const change = { collection: model, id: target._id, from: target.paymentStatus, to: derived, amount: target.amount ?? null };
      // Never downgrade a refund the ledger cannot explain: that would show refunded money as revenue again.
      if (['refunded', 'partially_refunded'].includes(target.paymentStatus) && derived !== 'refunded') unresolved.push(change);
      else statusChanges.push(change);
    }
  }
  const merged = MERGED_REFUND_COLLECTIONS.filter(name => names.has(name));
  return { orphanIds, refundInserts, cashInserts, missingAmount, statusChanges, unresolved, merged };
}

function rolesWith(roles, staff) {
  const next = new Set(roles);
  if (staff?.status === 'active') next.add('staff');
  else next.delete('staff');
  if (!next.size) next.add('player');
  return [...next].sort();
}

/**
 * Normalize the database per context/DB_NORMALIZATION_PLAN.md. A dry run (default) only reports;
 * `apply` writes each step in its own transaction. Running it again changes nothing.
 */
export async function normalizeDatabase(connection, { apply = false, now = new Date() } = {}) {
  const db = connection.db;
  const names = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(item => item.name).filter(name => !name.startsWith('system.')));
  const read = name => (names.has(name) ? db.collection(name).find().toArray() : Promise.resolve([]));
  const report = {
    mode: apply ? 'apply' : 'dry-run', ...(await scan(db, names)),
    duplicateEmails: [], invalidAddresses: [], inviteOnlyStaff: [], activeAssignmentWithoutRole: [],
    users: 0, staff: 0, auditTargets: 0, integrationAudit: 0, dropped: [],
    orphansDeleted: {}, refundsMerged: 0, cashPayments: 0, paymentStatusChanges: [], paymentStatusUnresolved: [], paymentAmountMissing: [],
  };

  const users = await db.collection('users').find().toArray();
  report.duplicateEmails = duplicateEmails(users);
  // Merging accounts needs a human decision, so nothing is written until these are resolved.
  if (report.duplicateEmails.length) return { ...report, stopped: 'Resolve the duplicate emails first' };

  // Step 1 and 2: profile cleanup, staff merge and the roles invariant, one update per user.
  const [assignments, invitations] = await Promise.all([read('facility_staff'), read('staff_invitations')]);
  const assignmentByUser = new Map(assignments.filter(item => item.userId).map(item => [String(item.userId), item]));
  const latestInvite = new Map();
  for (const invitation of invitations.sort((left, right) => left.createdAt - right.createdAt)) latestInvite.set(String(invitation.inviteeId), invitation);
  report.inviteOnlyStaff = assignments.filter(item => !item.userId).map(item => ({ id: String(item._id), inviteEmail: item.inviteEmail ?? '' }));

  // Roles are settled first because the duplicate flag depends on the roles each account ends up with;
  // judging by the old roles would flip the flag on a second run.
  const plans = users.map(user => {
    const staff = user.staff ?? staffFor(user, assignmentByUser.get(String(user._id)), latestInvite.get(String(user._id)), now, report);
    const roles = rolesWith(user.roles, staff);
    // Same rule as findDuplicateProfiles: deleted accounts (e.g. one removed by an account recovery) and
    // accounts holding any role besides player are not player identities.
    return { user, staff, roles, candidate: user.status !== 'deleted' && isPlayerOnly(roles) };
  });

  const keyCounts = new Map();
  for (const { user, candidate } of plans) {
    if (!candidate) continue;
    const key = duplicateKey(user.profile);
    if (key) keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }
  const duplicateKeys = new Set([...keyCounts].filter(([, count]) => count > 1).map(([key]) => key));

  const userWrites = [];
  for (const { user, staff, roles, candidate } of plans) {
    const { set, unset } = profileChanges(user, candidate, duplicateKeys, report);
    if (staff && !user.staff) { set.staff = staff; report.staff += 1; }
    if (!sameValue(roles, user.roles)) set.roles = roles;
    if (Object.keys(set).length || Object.keys(unset).length) {
      userWrites.push({ updateOne: { filter: { _id: user._id }, update: { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) } } });
    }
  }
  report.users = userWrites.length;

  // Team keys on entries (profiles are handled in profileChanges above).
  const entryWrites = [];
  for (const entry of await read('tournament_registrations')) {
    const teamKey = normalizeTeamKey(entry.teamName);
    if ((entry.teamKey ?? null) !== teamKey) {
      entryWrites.push({ updateOne: { filter: { _id: entry._id }, update: { $set: { teamKey } } } });
    }
  }
  report.teamKeys = entryWrites.length;

  // Step 3: staff audit rows pointed at facility_staff ids; point them at the user instead.
  const auditMoves = assignments.filter(item => item.userId).map(item => ({ updateMany: { filter: { targetType: 'staff', targetId: item._id }, update: { $set: { targetId: item.userId } } } }));
  if (auditMoves.length) report.auditTargets = await db.collection('admin_audit').countDocuments({ targetType: 'staff', targetId: { $in: assignments.filter(item => item.userId).map(item => item._id) } });

  // Step 4: integration_audit rows become admin_audit rows, unless the same change is already there.
  const settings = new Map((await read('integration_settings')).map(item => [item.key, item._id]));
  const auditInserts = [];
  for (const row of await read('integration_audit')) {
    const targetId = settings.get(row.key);
    if (!targetId) continue;
    const credentials = row.action === 'credentials_updated';
    const action = credentials ? `${row.key}_credentials_updated` : `${row.key}_${row.enabled ? 'enabled' : 'disabled'}`;
    const twin = await db.collection('admin_audit').findOne({
      targetType: 'integration', targetId, actorId: row.changedBy, action,
      createdAt: { $gte: new Date(row.changedAt.getTime() - TWIN_WINDOW_MS), $lte: new Date(row.changedAt.getTime() + TWIN_WINDOW_MS) },
    });
    if (twin) continue;
    auditInserts.push({
      actorId: row.changedBy, targetId, targetType: 'integration', action,
      reason: (row.changedFields ?? []).join(', ') || `${row.key} ${credentials ? 'credentials updated' : row.enabled ? 'enabled' : 'disabled'}`,
      before: String(row.previousEnabled), after: String(row.enabled), createdAt: row.changedAt,
    });
  }
  report.integrationAudit = auditInserts.length;
  report.dropped = RETIRED_COLLECTIONS.filter(name => names.has(name));

  // Phase 2: orphan cleanup, cash ledger backfill, refunds merge, then paymentStatus derived from the ledger.
  const phase2 = await planPhase2(db, names, read);
  report.orphansDeleted = Object.fromEntries(Object.entries(phase2.orphanIds).map(([name, ids]) => [name, ids.length]));
  report.refundsMerged = phase2.refundInserts.length;
  report.cashPayments = phase2.cashInserts.length;
  // Every change moves revenue numbers, so each one is listed, not counted.
  report.paymentStatusChanges = phase2.statusChanges;
  report.paymentStatusUnresolved = phase2.unresolved;
  report.paymentAmountMissing = phase2.missingAmount;
  report.dropped.push(...phase2.merged);
  if (!apply) return report;

  // New validators first, so users.staff is a known field before any user is written.
  await applyShapeValidators(connection);
  if (userWrites.length) await inTransaction(connection, session => db.collection('users').bulkWrite(userWrites, { session }));
  if (entryWrites.length) await inTransaction(connection, session => db.collection('tournament_registrations').bulkWrite(entryWrites, { session }));
  if (auditMoves.length) await inTransaction(connection, session => db.collection('admin_audit').bulkWrite(auditMoves, { session }));
  if (auditInserts.length) await inTransaction(connection, session => db.collection('admin_audit').insertMany(auditInserts, { session }));
  for (const name of RETIRED_COLLECTIONS.filter(name => names.has(name))) await db.collection(name).drop();

  await inTransaction(connection, async session => {
    for (const [name, ids] of Object.entries(phase2.orphanIds)) if (ids.length) await db.collection(name).deleteMany({ _id: { $in: ids } }, { session });
  });
  if (phase2.cashInserts.length) await inTransaction(connection, session => db.collection('payments').insertMany(phase2.cashInserts, { session }));
  if (phase2.refundInserts.length) await inTransaction(connection, session => db.collection('refunds').insertMany(phase2.refundInserts, { session }));
  if (phase2.statusChanges.length) {
    await inTransaction(connection, async session => {
      for (const collection of ['bookings', 'tournament_registrations']) {
        const writes = phase2.statusChanges.filter(change => change.collection === collection)
          .map(change => ({ updateOne: { filter: { _id: change.id }, update: { $set: { paymentStatus: change.to } } } }));
        if (writes.length) await db.collection(collection).bulkWrite(writes, { session });
      }
    });
  }
  // Old refund collections go only once every source _id is present in `refunds`.
  for (const name of phase2.merged) {
    const ids = await db.collection(name).distinct('_id');
    const copied = await db.collection('refunds').countDocuments({ _id: { $in: ids } });
    if (copied !== ids.length) throw new Error(`${name}: ${ids.length - copied} rows missing from refunds; not dropped`);
    await db.collection(name).drop();
  }
  return report;
}

async function main() {
  const [{ readConfig }, { connectDatabase, isLocalMongoUri }] = await Promise.all([import('../src/config/env.js'), import('../src/config/db.js')]);
  const config = readConfig();
  const apply = process.argv.includes('--apply');
  if (process.env.NODE_ENV === 'production') throw new Error('db:normalize refuses to run in production');
  if (!isLocalMongoUri(config.MONGODB_URI) && !process.argv.includes('--i-have-a-backup')) {
    throw new Error('db:normalize only accepts a localhost MongoDB URI; pass --i-have-a-backup for another target after taking a mongodump');
  }
  const connection = await connectDatabase(config.MONGODB_URI);
  try {
    const report = await normalizeDatabase(connection, { apply });
    console.log(JSON.stringify(report, null, 2));
    if (report.stopped) process.exitCode = 1;
    else if (!apply) console.log('\nDry run only. Take a backup (mongodump), then run with --apply.');
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
