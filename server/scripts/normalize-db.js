import { pathToFileURL } from 'node:url';
import { setupDatabase } from '../src/models/index.js';
import { cleanProfileFields } from '../src/services/profile.js';
import { normalizeAddress } from '../src/services/psgc.js';

// context/DB_NORMALIZATION_PLAN.md: staff moves onto users.staff, integration_audit into admin_audit,
// and these collections are dropped once their data has moved.
export const RETIRED_COLLECTIONS = ['facility_staff', 'staff_invitations', 'integration_audit', 'player_rankings'];
const ORPHAN_CHECKS = [
  ['bookings', 'courtId', 'courts'], ['bookings', 'playerId', 'users'], ['payments', 'userId', 'users'], ['payments', 'bookingId', 'bookings'],
  ['payments', 'registrationId', 'tournament_registrations'], ['tournament_registrations', 'tournamentId', 'tournaments'],
  ['tournament_registrations', 'categoryId', 'tournament_categories'], ['matches', 'tournamentId', 'tournaments'],
  ['tournament_organizers', 'userId', 'users'], ['notifications', 'userId', 'users'], ['player_documents', 'userId', 'users'],
];
// An integration_audit row and the admin_audit row the same change already wrote land within this window.
const TWIN_WINDOW_MS = 60000;

const squash = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const sameValue = (left, right) => JSON.stringify(left) === JSON.stringify(right);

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

function profileChanges(user, duplicateKeys, report) {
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
  const flag = duplicateKeys.has(duplicateKey(profile));
  if (profile.duplicateFlag !== flag) set['profile.duplicateFlag'] = flag;
  return { set, unset };
}

function duplicateKey(profile) {
  const day = profile?.birthdate instanceof Date && !Number.isNaN(profile.birthdate.getTime()) ? profile.birthdate.toISOString().slice(0, 10) : null;
  if (!day || !profile.firstName || !profile.lastName) return null;
  return `${squash(profile.firstName).toLowerCase()}|${squash(profile.lastName).toLowerCase()}|${day}`;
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

  const keyCounts = new Map();
  for (const user of users) {
    const key = duplicateKey(user.profile);
    if (key) keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }
  const duplicateKeys = new Set([...keyCounts].filter(([, count]) => count > 1).map(([key]) => key));

  const userWrites = [];
  for (const user of users) {
    const { set, unset } = profileChanges(user, duplicateKeys, report);
    const staff = user.staff ?? staffFor(user, assignmentByUser.get(String(user._id)), latestInvite.get(String(user._id)), now, report);
    if (staff && !user.staff) { set.staff = staff; report.staff += 1; }
    const roles = rolesWith(user.roles, staff);
    if (!sameValue(roles, user.roles)) set.roles = roles;
    if (Object.keys(set).length || Object.keys(unset).length) {
      userWrites.push({ updateOne: { filter: { _id: user._id }, update: { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) } } });
    }
  }
  report.users = userWrites.length;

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
  if (!apply) return report;

  // New validators first, so users.staff is a known field before any user is written.
  await setupDatabase(connection);
  if (userWrites.length) await inTransaction(connection, session => db.collection('users').bulkWrite(userWrites, { session }));
  if (auditMoves.length) await inTransaction(connection, session => db.collection('admin_audit').bulkWrite(auditMoves, { session }));
  if (auditInserts.length) await inTransaction(connection, session => db.collection('admin_audit').insertMany(auditInserts, { session }));
  for (const name of report.dropped) await db.collection(name).drop();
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
