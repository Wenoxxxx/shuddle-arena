import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { applyShapeValidators, MERGED_REFUND_COLLECTIONS, normalizeDatabase, RETIRED_COLLECTIONS } from '../scripts/normalize-db.js';
import { derivePaymentStatus } from '../src/services/payments.js';

// db:normalize runs on the pre-normalization database, so these tests use the document shapes as stored then.
let replica, connection, db;
const now = new Date('2030-01-15T00:00:00Z');
const day = 86400000;

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_normalize'), { autoIndex: false }).asPromise();
  db = connection.db;
}, { timeout: 180000 });
beforeEach(async () => {
  await db.dropDatabase();
  await applyShapeValidators(connection);
});
after(async () => {
  await connection?.close();
  await replica?.stop();
});

// Raw inserts: legacy rows predate the current validators and models.
async function user(email, roles, profile = {}) {
  const { insertedId } = await db.collection('users').insertOne({
    email, passwordHash: 'x', roles, status: 'active', profile: { firstName: 'Test', lastName: 'User', ...profile },
    createdAt: new Date(now.getTime() - 30 * day), updatedAt: now,
  });
  return insertedId;
}

describe('db:normalize', () => {
  it('merges staff, cleans profiles, moves integration audit and drops retired collections', async () => {
    const owner = await user('owner@example.com', ['court_owner']);
    const active = await user(' Active@Example.com ', ['staff', 'player', 'staff'], { firstName: '  Ana   Maria ', middleInitial: 'b.', phone: '+63 917 123 4567', team: '  ' });
    const benched = await user('benched@example.com', ['player'], { birthdate: new Date('2000-01-02'), lastName: 'Twin', middleInitial: 'B' });
    const twin = await user('twin@example.com', ['player'], { birthdate: new Date('2000-01-02'), lastName: ' twin', middleInitial: 'b.', duplicateFlag: false });
    const junior = await user('junior@example.com', ['player'], { birthdate: new Date('2000-01-02'), lastName: 'Twin', middleInitial: 'B', suffix: 'Jr.', duplicateFlag: true });
    const survivor = await user('survivor@example.com', ['player'], { birthdate: new Date('2001-03-04'), firstName: 'Solo', duplicateFlag: true });
    const removed = await user('removed@example.com', ['player'], { birthdate: new Date('2001-03-04'), firstName: 'Solo' });
    await db.collection('users').updateOne({ _id: removed }, { $set: { status: 'deleted' } });
    const adminTwin = await user('admintwin@example.com', ['superadmin'], { birthdate: new Date('2001-03-04'), firstName: 'Solo', duplicateFlag: true });
    const staffTwin = await user('stafftwin@example.com', ['player', 'staff'], { birthdate: new Date('2001-03-04'), firstName: 'Solo', duplicateFlag: true });
    const pending = await user('pending@example.com', ['player']);
    const declined = await user('declined@example.com', ['player']);
    const roleOnly = await user('roleonly@example.com', ['staff']);
    const sneaky = await user('sneaky@example.com', ['player']);

    const staffRows = await db.collection('facility_staff').insertMany([
      { userId: active, status: 'active', createdAt: new Date('2029-06-01') },
      { userId: benched, status: 'inactive', createdAt: new Date('2029-07-01') },
      { userId: sneaky, status: 'active', createdAt: new Date('2029-08-01') },
      { userId: null, inviteEmail: 'later@example.com', status: 'invited', createdAt: new Date('2029-09-01') },
    ]);
    await db.collection('staff_invitations').insertMany([
      { inviteeId: pending, invitedBy: owner, status: 'declined', expiresAt: new Date(now.getTime() - 20 * day), createdAt: new Date(now.getTime() - 27 * day), updatedAt: now },
      { inviteeId: pending, invitedBy: owner, status: 'pending', expiresAt: new Date(now.getTime() + 3 * day), createdAt: new Date(now.getTime() - 4 * day), updatedAt: now },
      { inviteeId: declined, invitedBy: owner, status: 'declined', expiresAt: now, respondedAt: new Date(now.getTime() - day), createdAt: new Date(now.getTime() - 3 * day), updatedAt: now },
    ]);
    const staffAudit = await db.collection('admin_audit').insertOne({ actorId: owner, targetId: staffRows.insertedIds[0], targetType: 'staff', action: 'staff_updated', reason: 'x', before: '', after: '', createdAt: now });

    const leaflet = await db.collection('integration_settings').insertOne({ key: 'leaflet', enabled: false, updatedAt: now, updatedBy: owner });
    const changedAt = new Date('2029-12-01T00:00:00Z');
    await db.collection('admin_audit').insertOne({ actorId: owner, targetId: leaflet.insertedId, targetType: 'integration', action: 'leaflet_disabled', reason: 'leaflet disabled', before: '', after: '', createdAt: new Date(changedAt.getTime() + 20) });
    await db.collection('integration_audit').insertMany([
      { key: 'leaflet', previousEnabled: true, enabled: false, changedAt, changedBy: owner, changedByName: 'O', changedByEmail: 'o@x', action: 'enabled_changed', changedFields: [] },
      { key: 'leaflet', previousEnabled: false, enabled: false, changedAt: new Date('2029-12-02'), changedBy: owner, changedByName: 'O', changedByEmail: 'o@x', action: 'credentials_updated', changedFields: ['latitude'] },
      { key: 'resend', previousEnabled: true, enabled: true, changedAt, changedBy: owner, changedByName: 'O', changedByEmail: 'o@x', action: 'credentials_updated', changedFields: ['apiKey'] },
    ]);
    await db.collection('player_rankings').insertOne({ playerId: active, category: 'Open', rating: 1, rank: 1, updatedAt: now });

    const dry = await normalizeDatabase(connection, { now });
    assert.equal(dry.mode, 'dry-run');
    assert.deepEqual(dry.inviteOnlyStaff, [{ id: String(staffRows.insertedIds[3]), inviteEmail: 'later@example.com' }]);
    assert.deepEqual(dry.activeAssignmentWithoutRole, [String(sneaky)]);
    assert.equal(dry.integrationAudit, 1);
    assert.equal(await db.collection('users').countDocuments({ staff: { $exists: true } }), 0, 'a dry run writes nothing');

    await normalizeDatabase(connection, { apply: true, now });
    const byId = async userId => db.collection('users').findOne({ _id: userId });

    const activeUser = await byId(active);
    assert.equal(activeUser.email, 'active@example.com');
    assert.deepEqual(activeUser.roles, ['player', 'staff']);
    assert.equal(activeUser.staff.status, 'active');
    assert.deepEqual(activeUser.staff.joinedAt, new Date('2029-06-01'));
    assert.equal(activeUser.profile.firstName, 'Ana Maria');
    assert.equal(activeUser.profile.middleInitial, 'B');
    assert.equal(activeUser.profile.phone, '639171234567');
    assert.equal(activeUser.profile.team, undefined);
    assert.equal(activeUser.profile.idStatus, 'unverified');

    assert.equal((await byId(benched)).staff.status, 'inactive');
    assert.equal((await byId(benched)).profile.duplicateFlag, true);
    assert.equal((await byId(twin)).profile.duplicateFlag, true, 'case, spacing and a legacy "b." initial still match');
    assert.equal((await byId(junior)).profile.duplicateFlag, false, 'a different suffix is a different person');
    assert.equal((await byId(survivor)).profile.duplicateFlag, false, 'deleted, admin and player+staff accounts are not duplicates');
    assert.equal((await byId(adminTwin)).profile.duplicateFlag, false, 'non-player accounts are never flagged');
    assert.equal((await byId(staffTwin)).profile.duplicateFlag, false, 'only player-only accounts are flagged');
    const sneakyUser = await byId(sneaky);
    assert.equal(sneakyUser.staff.status, 'inactive', 'migration never grants the staff role');
    assert.deepEqual(sneakyUser.roles, ['player']);
    const pendingUser = await byId(pending);
    assert.equal(pendingUser.staff.status, 'invited');
    assert.deepEqual(pendingUser.staff.invitedAt, new Date(now.getTime() - 4 * day));
    assert.equal((await byId(declined)).staff.status, 'declined');
    assert.equal((await byId(roleOnly)).staff.status, 'active');
    assert.equal((await byId(owner)).staff, undefined);

    assert.equal(String((await db.collection('admin_audit').findOne({ _id: staffAudit.insertedId })).targetId), String(active));
    const integrationRows = await db.collection('admin_audit').find({ targetType: 'integration' }).sort({ createdAt: 1 }).toArray();
    assert.deepEqual(integrationRows.map(row => row.action), ['leaflet_disabled', 'leaflet_credentials_updated']);
    assert.equal(integrationRows[1].reason, 'latitude');

    const remaining = (await db.listCollections().toArray()).map(item => item.name);
    for (const name of RETIRED_COLLECTIONS) assert.ok(!remaining.includes(name), `${name} dropped`);

    const before = await db.collection('users').find().sort({ _id: 1 }).toArray();
    const again = await normalizeDatabase(connection, { apply: true, now });
    assert.equal(again.users, 0);
    assert.equal(again.integrationAudit, 0);
    assert.deepEqual(await db.collection('users').find().sort({ _id: 1 }).toArray(), before, 'a second run changes nothing');
    assert.ok(await db.collection('users').findOne({ _id: active }), 'migrated users are kept');
  });

  it('derives paymentStatus from the payments ledger and refunds', () => {
    const paid = [{ amount: 450, status: 'paid' }];
    assert.equal(derivePaymentStatus([], []), 'unpaid');
    assert.equal(derivePaymentStatus([{ amount: 450, status: 'failed' }], []), 'unpaid');
    assert.equal(derivePaymentStatus([{ amount: 450, status: 'pending' }], []), 'pending');
    assert.equal(derivePaymentStatus(paid, []), 'paid');
    assert.equal(derivePaymentStatus(paid, [{ status: 'processed', amount: 200 }]), 'partially_refunded');
    assert.equal(derivePaymentStatus(paid, [{ status: 'processed', amount: 450 }]), 'refunded');
    assert.equal(derivePaymentStatus(paid, [{ status: 'refunded', refundedAmount: 100 }], { entry: true }), 'refunded', 'entries have no partial state');
  });

  it('phase 2: deletes access orphans, backfills cash rows, merges refunds and recomputes paymentStatus', async () => {
    const player = await user('player@example.com', ['player']);
    const ghost = new mongoose.Types.ObjectId();
    const court = (await db.collection('courts').insertOne({ name: 'Court 1', courtNumber: '1', status: 'available', createdAt: now, updatedAt: now })).insertedId;
    const booking = (fields) => db.collection('bookings').insertOne({ courtId: court, startAt: now, endAt: new Date(now.getTime() + 3600000), status: 'completed', amount: 450, createdAt: now, updatedAt: now, ...fields }).then(result => result.insertedId);
    const walkIn = await booking({ guestName: 'Walk In', paymentStatus: 'paid' });
    const stale = await booking({ playerId: player, paymentStatus: 'paid' });
    const refundedBooking = await booking({ playerId: player, paymentStatus: 'paid' });
    const orphanBooking = await booking({ playerId: ghost, paymentStatus: 'unpaid' });
    await db.collection('payments').insertMany([
      { userId: player, type: 'booking', bookingId: stale, amount: 450, currency: 'PHP', method: 'gcash', status: 'failed', createdAt: now },
      { userId: player, type: 'booking', bookingId: refundedBooking, amount: 450, currency: 'PHP', method: 'gcash', status: 'refunded', createdAt: now },
    ]);
    const bookingRefund = await db.collection('refund_requests').insertOne({ bookingId: refundedBooking, paymentId: null, requestedBy: player, reviewedBy: player, amount: 450, reason: 'Duplicate', adminNote: 'ok', status: 'processed', createdAt: now, resolvedAt: now });
    const entry = (await db.collection('tournament_registrations').insertOne({ tournamentId: new mongoose.Types.ObjectId(), playerIds: [player], registeredBy: player, status: 'withdrawn', paymentStatus: 'paid', amount: 800, currency: 'PHP', entryCode: 'ENT-1', createdAt: now })).insertedId;
    const entryRefund = await db.collection('tournament_refunds').insertOne({ tournamentId: new mongoose.Types.ObjectId(), registrationId: entry, playerIds: [player], entryCode: 'ENT-1', amount: 800, currency: 'PHP', source: 'withdrawal', reasonText: 'Injury', status: 'pending', createdAt: now, updatedAt: now });
    await db.collection('admin_audit').insertOne({ actorId: player, targetId: bookingRefund.insertedId, targetType: 'refund', action: 'refund_processed', reason: 'x', before: '', after: '', createdAt: now });
    await db.collection('notifications').insertMany([{ userId: ghost, type: 'system', title: 'x', message: 'x', createdAt: now }, { userId: player, type: 'system', title: 'y', message: 'y', createdAt: now }]);
    await db.collection('tournament_organizers').insertOne({ tournamentId: new mongoose.Types.ObjectId(), userId: ghost, role: 'co', status: 'active', createdAt: now });

    const dry = await normalizeDatabase(connection, { now });
    assert.deepEqual(dry.orphansDeleted, { notifications: 1, tournament_organizers: 1 });
    assert.equal(dry.orphans['bookings.playerId'], 1, 'booking orphans are reported');
    assert.equal(dry.refundsMerged, 2);
    assert.equal(dry.cashPayments, 2, 'the walk-in and the cash entry get ledger rows');
    assert.deepEqual(dry.paymentStatusChanges.map(change => [String(change.id), change.from, change.to]).sort(), [
      [String(refundedBooking), 'paid', 'refunded'], [String(stale), 'paid', 'unpaid'],
    ].sort());
    assert.equal(await db.collection('refund_requests').countDocuments(), 1, 'a dry run writes nothing');

    await normalizeDatabase(connection, { apply: true, now });
    assert.equal(await db.collection('notifications').countDocuments(), 1);
    assert.equal(await db.collection('tournament_organizers').countDocuments(), 0);
    assert.ok(await db.collection('bookings').findOne({ _id: orphanBooking }), 'bookings are never deleted');
    const cash = await db.collection('payments').findOne({ bookingId: walkIn });
    assert.equal(cash.method, 'cash');
    assert.equal(cash.userId, null);
    assert.equal((await db.collection('bookings').findOne({ _id: walkIn })).paymentStatus, 'paid');
    assert.equal((await db.collection('bookings').findOne({ _id: stale })).paymentStatus, 'unpaid');
    assert.equal((await db.collection('bookings').findOne({ _id: refundedBooking })).paymentStatus, 'refunded');

    const merged = await db.collection('refunds').findOne({ _id: bookingRefund.insertedId });
    assert.equal(merged.type, 'booking');
    assert.equal(String(merged.decidedBy), String(player));
    assert.equal(merged.note, 'ok');
    const mergedEntry = await db.collection('refunds').findOne({ _id: entryRefund.insertedId });
    assert.equal(mergedEntry.reason, 'Injury');
    assert.equal(mergedEntry.tournamentId, undefined, 'entry facts are read through registrationId');
    const audit = await db.collection('admin_audit').findOne({ targetType: 'refund' });
    assert.ok(await db.collection('refunds').findOne({ _id: audit.targetId }), 'audit rows still resolve');
    const remaining = (await db.listCollections().toArray()).map(item => item.name);
    for (const name of MERGED_REFUND_COLLECTIONS) assert.ok(!remaining.includes(name), `${name} dropped`);

    const again = await normalizeDatabase(connection, { apply: true, now });
    assert.equal(again.refundsMerged, 0);
    assert.equal(again.cashPayments, 0);
    assert.deepEqual(again.paymentStatusChanges, []);
    assert.deepEqual(again.orphansDeleted, { notifications: 0, tournament_organizers: 0 });
  });

  it('stops before writing when emails collide after trimming and lower-casing', async () => {
    const first = await user('Same@Example.com', ['player'], { firstName: ' Spaced ' });
    const second = await user('same@example.com ', ['player']);
    const report = await normalizeDatabase(connection, { apply: true, now });
    assert.match(report.stopped, /duplicate emails/);
    assert.deepEqual(report.duplicateEmails, [{ email: 'same@example.com', ids: [String(first), String(second)] }]);
    assert.equal((await db.collection('users').findOne({ _id: first })).profile.firstName, ' Spaced ');
  });
});
