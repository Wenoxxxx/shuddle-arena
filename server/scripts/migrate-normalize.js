// Copy the pre-normalization database (the source) into the normalized schema (the target).
// context/NORMALIZATION_IMPLEMENTATION_BRIEF.md section 4. The source is only read; the target is written.
//
//   node --env-file-if-exists=.env scripts/migrate-normalize.js --source <uri> --target <uri> --dry-run
//   node --env-file-if-exists=.env scripts/migrate-normalize.js --source <uri> --target <uri> --apply [--report report.json]
//
// --dry-run reads everything and prints the plan, the expected counts and the mismatch log; it writes nothing.
// --apply writes the target (idempotent: a second run gives the same result) and prints the verification report.
// A target that is not on localhost needs --allow-remote-target (cut-over only, with the team's written go-ahead).
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import databaseSchema from '../../db/dbschema.js';
import { createModels, setupDatabase } from '../src/models/index.js';
import { specs } from '../src/data/specs/index.js';
import { inTransaction, idOf, same } from '../src/data/core.js';
import { placeChain } from '../src/services/psgc.js';
import { seedPlaces } from './seed-places.js';
import { SATELLITES } from '../src/data/satellites.js';
import { derivePaymentStatus } from '../src/services/payments.js';
import { bookingRefund, cashPayment, RETIRED_COLLECTIONS, tournamentRefund } from './normalize-db.js';
import { shapes } from '../src/data/shapes.js';

const INTEGRATION_KEYS = shapes.integration_settings.properties.key.enum;

// Records per transaction (brief: 500). A remote target needs fewer: every record costs several round trips,
// and a transaction must finish within MongoDB's 60-second limit. Override with --batch <n>.
const batchArgument = process.argv.indexOf('--batch');
const BATCH = batchArgument > 0 ? Math.max(1, Number(process.argv[batchArgument + 1]) || 500) : 500;
const BUCKETS = ['player_documents', 'guest_documents', 'recovery_ids', 'profile_pictures', 'tournament_media', 'payment_proofs', 'refund_proofs'];
// Parents before the records that point at them; payments after entries so jersey sizes reach entry players.
const ORDER = [
  'users', 'courts', 'bookings', 'tournaments', 'tournament_organizers', 'organizer_invites', 'organizer_requests', 'tournament_categories',
  'tournament_courts', 'court_blocks', 'tournament_registrations', 'guest_documents', 'payments', 'refunds', 'matches', 'umpire_assignments',
  'score_events', 'notifications', 'reports', 'admin_audit', 'verification_change_requests', 'account_recovery_requests', 'player_documents',
  'email_verifications', 'password_resets', 'integration_settings', 'drive_connections', 'locks', 'issue_reports', 'court_reviews',
];
const REFUND_STATUS = { pending: 'refund_pending', refunded: 'refunded', denied: 'refund_denied' };
const DOCUMENTED_DIFFERENCES = new Set([
  'currency', 'durationMinutes', 'registrationIds', 'labelA', 'labelB', 'resultStats', 'loserRegistrationId', 'managed', 'managedBy',
  'managedRelationship', 'managedConsent', 'lockedAt', 'lockedBy', 'lockExpiresAt', 'locking', 'jerseySizes', 'registrantId', 'teamName',
]);

const key = value => idOf(value) ?? '';
// Backfilled rows get ids derived from their target, so a second run finds and keeps them.
const derivedId = seed => new mongoose.Types.ObjectId(createHash('sha256').update(seed).digest('hex').slice(0, 24));
const groupBy = (rows, field) => {
  const map = new Map();
  for (const row of rows) if (row[field] != null) map.set(key(row[field]), [...(map.get(key(row[field])) ?? []), row]);
  return map;
};

/** Read the whole source once (the live database is small; batches apply to writes). */
async function readSource(db) {
  const names = new Set((await db.listCollections().toArray()).map(item => item.name));
  const read = async name => names.has(name) ? db.collection(name).find().sort({ _id: 1 }).toArray() : [];
  const data = {};
  for (const name of [...ORDER, 'refund_requests', 'tournament_refunds', 'sessions']) data[name] = await read(name);
  return { names, data };
}

/**
 * Turn source rows into the documents to write, and record every check from brief section 4 step 4-8
 * (stored value vs the value the normalized schema derives). Nothing is fixed silently: backfills and
 * skips are listed in the mismatch log.
 */
export function planMigration(data) {
  const mismatches = [];
  const note = (check, collection, id, stored, derived) => mismatches.push({ check, collection, id: idOf(id), stored, derived });
  const skipped = [];
  const docs = Object.fromEntries(ORDER.map(name => [name, [...(data[name] ?? [])]]));

  const payments = docs.payments;
  const paymentById = new Map(payments.map(payment => [key(payment._id), payment]));
  // paymentStatus is derived: a target marked paid with no ledger row gets the cash row db:normalize would add.
  for (const [collection, field, type] of [['bookings', 'bookingId', 'booking'], ['tournament_registrations', 'registrationId', 'tournament']]) {
    const paid = new Set(payments.map(payment => key(payment[field])).filter(Boolean));
    for (const target of docs[collection]) {
      if (paid.has(key(target._id)) || target.paymentStatus !== 'paid' || target.amount == null) continue;
      const cash = { _id: derivedId(`cash:${key(target._id)}`), ...cashPayment(target, type) };
      payments.push(cash);
      paymentById.set(key(cash._id), cash);
      note('paymentStatus.cashBackfill', collection, target._id, 'paid without a payment', 'cash payment added');
    }
  }

  // Step 7: legacy refunds join refunds with their own _ids.
  const existingRefunds = docs.refunds;
  const refundKey = row => `${key(row.paymentId)}|${Number(row.amount)}|${new Date(row.createdAt ?? 0).getTime()}`;
  const existingKeys = new Set(existingRefunds.map(refundKey));
  const existingIds = new Set(existingRefunds.map(row => key(row._id)));
  let legacyMerged = 0;
  for (const row of data.refund_requests ?? []) {
    const mapped = bookingRefund(row);
    if (!mapped.paymentId) {
      const paid = payments.filter(payment => key(payment.bookingId) === key(row.bookingId) && payment.status === 'paid')
        .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))[0];
      if (!paid) { skipped.push({ collection: 'refund_requests', id: idOf(row._id), reason: 'no paid payment for the booking' }); continue; }
      mapped.paymentId = paid._id;
    }
    if (existingIds.has(key(mapped._id)) || existingKeys.has(refundKey(mapped))) continue;
    existingRefunds.push(mapped);
    legacyMerged += 1;
  }
  for (const row of data.tournament_refunds ?? []) {
    const mapped = tournamentRefund(row);
    if (existingIds.has(key(mapped._id)) || existingKeys.has(refundKey(mapped))) continue;
    existingRefunds.push(mapped);
    legacyMerged += 1;
  }

  // Step 4: refunds and payments must agree on their target before the copies are dropped.
  for (const refund of existingRefunds) {
    const payment = paymentById.get(key(refund.paymentId));
    if (!payment) continue;
    const type = payment.bookingId ? 'booking' : 'tournament';
    if (refund.type && refund.type !== type) note('refund.type', 'refunds', refund._id, refund.type, type);
    if (refund.bookingId && key(refund.bookingId) !== key(payment.bookingId)) note('refund.bookingId', 'refunds', refund._id, refund.bookingId, payment.bookingId ?? null);
    if (refund.registrationId && key(refund.registrationId) !== key(payment.registrationId)) note('refund.registrationId', 'refunds', refund._id, refund.registrationId, payment.registrationId ?? null);
    if (refund.currency && payment.currency && refund.currency !== payment.currency) note('refund.currency', 'refunds', refund._id, refund.currency, payment.currency);
  }
  for (const payment of payments) {
    const type = payment.bookingId ? 'booking' : 'tournament';
    if (payment.type && payment.type !== type) note('payment.type', 'payments', payment._id, payment.type, type);
  }

  const refundsByTarget = field => {
    const map = new Map();
    for (const refund of existingRefunds) {
      const target = refund[field] ?? paymentById.get(key(refund.paymentId))?.[field];
      if (target) map.set(key(target), [...(map.get(key(target)) ?? []), refund]);
    }
    return map;
  };
  for (const [collection, field, type] of [['bookings', 'bookingId', 'booking'], ['tournament_registrations', 'registrationId', 'tournament']]) {
    const paymentsOf = groupBy(payments, field);
    const refundsOf = refundsByTarget(field);
    for (const target of docs[collection]) {
      const own = paymentsOf.get(key(target._id)) ?? [];
      const refunds = refundsOf.get(key(target._id)) ?? [];
      const derived = derivePaymentStatus(own, refunds.filter(refund => ['processed', 'refunded'].includes(refund.status)), { entry: type === 'tournament' });
      if (target.paymentStatus && derived !== target.paymentStatus) note('paymentStatus', collection, target._id, target.paymentStatus, derived);
      if (type === 'tournament') {
        const latest = [...refunds].sort((left, right) => new Date(left.createdAt ?? 0) - new Date(right.createdAt ?? 0)).at(-1);
        const refundStatus = REFUND_STATUS[latest?.status] ?? null;
        if ((target.refundStatus ?? null) !== refundStatus) note('refundStatus', collection, target._id, target.refundStatus ?? null, refundStatus);
      }
    }
  }

  // Step 4.3: reviews point at their booking only.
  const bookingById = new Map(docs.bookings.map(booking => [key(booking._id), booking]));
  for (const review of docs.court_reviews) {
    const booking = bookingById.get(key(review.bookingId));
    if (booking && key(review.courtId) !== key(booking.courtId)) note('review.courtId', 'court_reviews', review._id, review.courtId, booking.courtId);
    if (booking && key(review.playerId) !== key(booking.playerId)) note('review.playerId', 'court_reviews', review._id, review.playerId, booking.playerId);
  }

  // Settings of integrations the API no longer has (for example calcom) have nowhere to go: listed, not copied.
  docs.integration_settings = docs.integration_settings.filter(row => {
    if (INTEGRATION_KEYS.includes(row.key)) return true;
    skipped.push({ collection: 'integration_settings', id: idOf(row._id), reason: `retired integration "${row.key}"` });
    return false;
  });

  // Steps 6 and 8: entries and matches reach their tournament through the category.
  const categoryById = new Map(docs.tournament_categories.map(category => [key(category._id), category]));
  for (const collection of ['tournament_registrations', 'matches']) {
    docs[collection] = docs[collection].filter(row => {
      if (!row.categoryId || !categoryById.has(key(row.categoryId))) {
        skipped.push({ collection, id: idOf(row._id), reason: 'no category; its tournament cannot be reached' });
        return false;
      }
      const tournamentId = categoryById.get(key(row.categoryId)).tournamentId;
      if (row.tournamentId && key(row.tournamentId) !== key(tournamentId)) note(`${collection}.tournamentId`, collection, row._id, row.tournamentId, tournamentId);
      return true;
    });
  }
  for (const match of docs.matches) {
    const entries = [match.entryA, match.entryB].filter(Boolean).map(key).sort();
    const stored = (match.registrationIds ?? []).map(key).sort();
    if (match.registrationIds && !same(entries, stored)) note('match.registrationIds', 'matches', match._id, stored, entries);
    const sets = match.score?.sets ?? [];
    const live = match.scoreState?.games ?? [];
    if (sets.length && live.length && !same(sets, live)) note('match.games', 'matches', match._id, live, sets);
  }
  const courtById = new Map(docs.tournament_courts.map(court => [key(court._id), court]));
  for (const assignment of docs.umpire_assignments) {
    const court = courtById.get(key(assignment.tournamentCourtId));
    if (!court) continue;
    if (key(assignment.tournamentId) !== key(court.tournamentId)) note('umpire.tournamentId', 'umpire_assignments', assignment._id, assignment.tournamentId, court.tournamentId);
    if ((assignment.courtListingId ?? null) && key(assignment.courtListingId) !== key(court.courtListingId)) note('umpire.courtListingId', 'umpire_assignments', assignment._id, assignment.courtListingId, court.courtListingId ?? null);
  }

  // Jersey sizes: the latest paid payment of an entry wins, else its latest payment.
  docs.payments = payments.sort((left, right) => (left.status === 'paid') - (right.status === 'paid')
    || new Date(left.createdAt ?? 0) - new Date(right.createdAt ?? 0));
  docs.refunds = existingRefunds;
  return { docs, mismatches, skipped, legacyMerged };
}

/** Expected child rows (brief section 4 step 10.3 and 10.4), from the planned documents. */
function expectedCounts(docs) {
  const sum = (rows, fn) => rows.reduce((total, row) => total + fn(row), 0);
  const unique = values => new Set((values ?? []).map(key)).size;
  return {
    user_roles: sum(docs.users, user => new Set(user.roles ?? []).size),
    player_profiles: docs.users.filter(user => user.profile).length,
    admin_pins: docs.users.filter(user => user.adminPin?.hash).length,
    staff_memberships: docs.users.filter(user => user.staff?.status).length,
    registration_players: sum(docs.tournament_registrations, entry => unique(entry.playerIds)),
    registration_guests: sum(docs.tournament_registrations, entry => (entry.guests ?? []).length),
    registration_withdrawals: docs.tournament_registrations.filter(entry => entry.withdrawal).length,
    match_entries: docs.matches.length * 2,
    match_games: sum(docs.matches, match => (match.score?.sets?.length ? match.score.sets : match.scoreState?.games ?? []).length),
    match_live_state: docs.matches.filter(match => match.scoreState).length,
    court_windows: sum(docs.tournament_courts, court => (court.windows ?? []).length),
    stage_formats: sum(docs.tournament_categories, category => ['bracket', 'knockout'].filter(stage => category.stageFormats?.[stage]).length),
    tournament_payment_settings: docs.tournaments.filter(tournament => tournament.payment).length,
    tournament_scoring_settings: docs.tournaments.filter(tournament => tournament.scoringSettings).length,
  };
}

async function copyBuckets(source, target, apply) {
  const counts = {};
  for (const bucket of BUCKETS) {
    for (const part of ['files', 'chunks']) {
      const name = `${bucket}.${part}`;
      const rows = await source.collection(name).find().toArray();
      counts[name] = rows.length;
      if (!apply || !rows.length) continue;
      for (let index = 0; index < rows.length; index += BATCH) {
        const writes = rows.slice(index, index + BATCH).map(row => ({ replaceOne: { filter: { _id: row._id }, replacement: row, upsert: true } }));
        await target.collection(name).bulkWrite(writes, { ordered: false });
      }
    }
  }
  return counts;
}

async function writeDocuments(connection, models, name, docs) {
  const virtual = models[name].collection;
  const spec = specs[name];
  for (let index = 0; index < docs.length; index += BATCH) {
    const batch = docs.slice(index, index + BATCH);
    await inTransaction(connection.getClient(), null, async session => {
      const ctx = virtual.context(session);
      for (const doc of batch) {
        const exists = await ctx.table(spec.root).findOne({ _id: doc._id }, { session, projection: { _id: 1 } });
        const previous = exists ? (await virtual.compose({ _id: doc._id }, { session }))[0] ?? null : null;
        if (!previous || !same(previous, doc)) await virtual.store(ctx, doc, previous);
      }
    });
  }
}

/** Foreign keys of every collection, read from the `references x._id` descriptions in db/dbschema.js. */
function foreignKeys() {
  const keys = [];
  for (const [collection, definition] of Object.entries(databaseSchema.collections)) {
    for (const [field, property] of Object.entries(definition.properties)) {
      const match = /references ([a-z_]+)\._id/.exec(property.description ?? '');
      if (match) keys.push({ collection, field, target: match[1] });
    }
  }
  return keys;
}

async function verify(source, target, models, plan) {
  const report = { parents: {}, children: {}, orphans: {}, invalid: {}, samples: {} };
  for (const name of ORDER) {
    const root = specs[name].root;
    const expected = plan.docs[name].length;
    const actual = await target.collection(root).countDocuments();
    report.parents[name] = { source: (await source.collection(name).countDocuments().catch(() => 0)), expected, target: actual, ok: expected === actual };
  }
  // Rows that exist for every parent (split addenda): one per parent.
  for (const [parent, config] of Object.entries(SATELLITES)) {
    const parents = await target.collection(parent).countDocuments();
    for (const group of config.groups.filter(item => item.always)) {
      const actual = await target.collection(group.table).countDocuments();
      report.children[group.table] = { expected: parents, target: actual, ok: parents === actual };
    }
  }
  for (const [collection, expected] of Object.entries(expectedCounts(plan.docs))) {
    const actual = await target.collection(collection).countDocuments();
    report.children[collection] = { expected, target: actual, ok: expected === actual };
  }
  const users = new Map((await target.collection('users').find({}, { projection: { status: 1 } }).toArray()).map(user => [key(user._id), user.status]));
  for (const { collection, field, target: referenced } of foreignKeys()) {
    const [result] = await target.collection(collection).aggregate([
      { $match: { [field]: { $ne: null } } },
      { $lookup: { from: referenced, localField: field, foreignField: '_id', as: '__ref' } },
      { $match: { __ref: { $size: 0 } } },
      { $group: { _id: null, count: { $sum: 1 }, ids: { $push: `$${field}` } } },
    ]).toArray();
    if (result?.count) report.orphans[`${collection}.${field}`] = { count: result.count, missing: [...new Set(result.ids.map(key))].slice(0, 20) };
  }
  // Removed accounts referenced by history rows are listed, not counted as errors.
  report.deletedUsersReferenced = [...users.entries()].filter(([, status]) => status === 'deleted').length;
  for (const [collection, definition] of Object.entries(databaseSchema.collections)) {
    const schema = { bsonType: 'object', ...definition };
    const invalid = await target.collection(collection).countDocuments({ $nor: [{ $jsonSchema: schema }] });
    const validated = await target.command({ validate: collection }).catch(error => ({ valid: false, error: error.message }));
    if (invalid || !validated.valid) report.invalid[collection] = { invalid, validate: validated.valid, ...(validated.error ? { error: validated.error } : {}) };
  }
  for (const name of ['users', 'tournament_registrations', 'matches', 'payments', 'tournaments']) {
    const ids = plan.docs[name].map(doc => doc._id).sort(() => Math.random() - 0.5).slice(0, 20);
    const differences = [];
    for (const id of ids) {
      const before = plan.docs[name].find(doc => key(doc._id) === key(id));
      const after = await models[name].findById(id).select(name === 'users' ? '+passwordHash +adminPin +profilePicture' : '').lean();
      const empty = value => value == null || (Array.isArray(value) && !value.length);
      const fields = Object.keys(before).filter(field => !DOCUMENTED_DIFFERENCES.has(field)
        && !(empty(before[field]) && empty(after?.[field])) && !same(before[field], after?.[field]));
      if (fields.length) differences.push({ id: key(id), fields });
    }
    report.samples[name] = { compared: ids.length, differences };
  }
  return report;
}

/** Run the migration; `apply: false` plans and reports without writing. */
export async function migrateNormalize(sourceConnection, targetConnection, { apply = false } = {}) {
  const source = sourceConnection.db;
  const { names, data } = await readSource(source);
  const retired = RETIRED_COLLECTIONS.filter(name => names.has(name));
  if (retired.length) {
    return { stopped: `Run db:normalize --apply on the restored copy first; legacy collections remain: ${retired.join(', ')}` };
  }
  const sourceCounts = Object.fromEntries(Object.entries(data).map(([name, rows]) => [name, rows.length]));
  const plan = planMigration(data);
  const addresses = data.users.map(user => user.profile?.address?.barangayCode).filter(Boolean);
  const unknownPlaces = [...new Set(addresses.filter(code => !placeChain(code)))];
  const summary = {
    mode: apply ? 'apply' : 'dry-run', sourceCounts, expectedChildren: expectedCounts(plan.docs),
    legacyRefundsMerged: plan.legacyMerged, skipped: plan.skipped, unknownPlaces,
    mismatchTotals: plan.mismatches.reduce((totals, item) => ({ ...totals, [item.check]: (totals[item.check] ?? 0) + 1 }), {}),
    mismatches: plan.mismatches,
  };
  if (!apply) {
    summary.gridFs = await copyBuckets(source, null, false);
    return summary;
  }
  const target = targetConnection.db;
  await setupDatabase(targetConnection);
  summary.places = await seedPlaces(target);
  summary.gridFs = await copyBuckets(source, target, true);
  const models = createModels(targetConnection);
  for (const name of ORDER) await writeDocuments(targetConnection, models, name, plan.docs[name]);
  // Every GridFS file gets its stored_files row, even files no record points at.
  const ctx = models.users.collection.context(undefined);
  const { ensureStoredFile } = await import('../src/data/rows.js');
  for (const bucket of BUCKETS) {
    for (const file of await target.collection(`${bucket}.files`).find({}, { projection: { _id: 1 } }).toArray()) {
      if (!await target.collection('stored_files').findOne({ _id: file._id }, { projection: { _id: 1 } })) await ensureStoredFile(ctx, bucket, file._id);
    }
  }
  if (data.sessions.length && !process.argv.includes('--skip-sessions')) {
    await target.collection('sessions').bulkWrite(data.sessions.map(row => ({ replaceOne: { filter: { _id: row._id }, replacement: row, upsert: true } })), { ordered: false });
  }
  summary.verification = await verify(source, target, models, plan);
  return summary;
}

function argument(name) {
  const index = process.argv.indexOf(name);
  return index > 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const [{ connectDatabase, isLocalMongoUri }] = await Promise.all([import('../src/config/db.js')]);
  const sourceUri = argument('--source');
  const targetUri = argument('--target');
  const apply = process.argv.includes('--apply');
  if (!sourceUri || !targetUri || apply === process.argv.includes('--dry-run')) {
    throw new Error('Usage: migrate-normalize --source <uri> --target <uri> (--dry-run | --apply) [--report file.json] [--skip-sessions] [--batch n]');
  }
  if (sourceUri === targetUri) throw new Error('The target must be a different database: the source is the rollback');
  if (apply && !isLocalMongoUri(targetUri) && !process.argv.includes('--allow-remote-target')) {
    throw new Error('Writing a non-local target needs --allow-remote-target (cut-over only, after a fresh mongodump and the team\'s go-ahead)');
  }
  const source = await connectDatabase(sourceUri);
  const target = apply ? await connectDatabase(targetUri) : null;
  if (target && source.db.databaseName === target.db.databaseName && source.host === target.host) {
    throw new Error('The target must be a different database: the source is the rollback');
  }
  try {
    const result = await migrateNormalize(source, target, { apply });
    const reportPath = argument('--report');
    if (reportPath) await writeFile(reportPath, JSON.stringify(result, null, 2));
    const { mismatches, ...printed } = result;
    console.log(JSON.stringify({ ...printed, mismatches: mismatches ? `${mismatches.length} (full list in --report)` : undefined }, null, 2));
    if (result.stopped) process.exitCode = 1;
  } finally {
    await source.close();
    await target?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
