import { after, before, beforeEach, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { cancelBooking, rescheduleBooking, reserveCourt } from '../src/services/bookings.js';
import { createManualPayment, transitionPayment } from '../src/services/payments.js';

let replica, connection, models, court;
const oid = () => new mongoose.Types.ObjectId();
const staff = { _id: oid(), roles: ['staff'] };
const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
const slot = (start, end) => ({ courtId: String(court._id), startAt: new Date(`${day}T${start}:00:00+08:00`), endAt: new Date(`${day}T${end}:00:00+08:00`) });
const walkIn = () => reserveCourt(models, connection, staff, { ...slot('10', '11'), guestName: 'Guest' }, true);
const pay = booking => createManualPayment(models, connection, { type: 'booking', bookingId: String(booking._id), method: 'cash', provider: 'Cash' });

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_booking_changes'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
}, { timeout: 180000 });
beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  court = await models.courts.create({ name: 'Court 1', courtNumber: '1', hourlyRate: 300, type: 'standard', status: 'available' });
});
after(async () => {
  await connection?.close();
  await replica?.stop();
});

it('refuses to reschedule onto a tournament block', async () => {
  const booking = await walkIn();
  const { startAt, endAt } = slot('14', '16');
  await models.court_blocks.create({ tournamentId: oid(), matchId: oid(), courtId: court._id, startAt, endAt, status: 'active', publishedAt: new Date() });
  await assert.rejects(rescheduleBooking(models, connection, booking, slot('15', '17')), { code: 'TOURNAMENT_BLOCKED' });
});

it('reprices a new length but keeps the agreed price of a plain move', async () => {
  const booking = await walkIn();
  await models.courts.updateOne({ _id: court._id }, { $set: { hourlyRate: 400 } });
  assert.equal((await rescheduleBooking(models, connection, booking, slot('12', '13'))).amount, 300);
  assert.equal((await rescheduleBooking(models, connection, booking, slot('12', '15'))).amount, 1200);
});

it('refuses a price change once a payment is recorded', async () => {
  const booking = await walkIn();
  await pay(booking);
  await assert.rejects(rescheduleBooking(models, connection, booking, slot('12', '15')), { code: 'CONFLICT' });
  assert.equal((await rescheduleBooking(models, connection, booking, slot('12', '13'))).amount, 300);
});

it('lets a pending payment of a cancelled booking fail but not be paid', async () => {
  const booking = await walkIn();
  const payment = await pay(booking);
  await cancelBooking(models, connection, staff, booking, 'Changed plans');
  await assert.rejects(transitionPayment(models, connection, payment._id, 'paid'), { code: 'CONFLICT' });
  assert.equal((await transitionPayment(models, connection, payment._id, 'failed')).status, 'failed');
  assert.equal((await models.bookings.findById(booking._id)).paymentStatus, 'unpaid');
});

it('does not count a reservation as an edit of the court', async () => {
  await walkIn();
  assert.equal((await models.courts.findById(court._id)).updatedAt.getTime(), court.updatedAt.getTime());
});

it('keeps identity keys and player IDs unique, but allows accounts without them', async () => {
  const player = profile => models.users.create({ email: `${oid()}@example.com`, roles: ['player'], status: 'active', profile: { firstName: 'A', lastName: 'B', ...profile } });
  const verified = { verificationStatus: 'verified' };
  await Promise.all([player({}), player({}), player(verified), player(verified)]);
  await player({ ...verified, identityKey: 'b|a|2000-01-01', tournamentPlayerId: 'TP-AAAAAAAA' });
  await player({ identityKey: 'b|a|2000-01-01' });
  await assert.rejects(player({ ...verified, identityKey: 'b|a|2000-01-01' }), { code: 11000 });
  await assert.rejects(player({ tournamentPlayerId: 'TP-AAAAAAAA' }), { code: 11000 });
});
