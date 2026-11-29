import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { withoutDeletedEntries } from '../src/services/deleted-users.js';
import { createApp } from '../src/app.js';

let replica, connection, models, app, hash;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, EDIT_LOCK_TTL_SECONDS: 300 };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_deleted_users'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  hash = await bcrypt.hash('test-password-123', 10);
}, { timeout: 180000 });
beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  app = await createApp({ connection, models, config });
});
after(async () => {
  await connection?.close();
  await replica?.stop();
});

async function account(roles, firstName = 'Test') {
  const user = await models.users.create({ email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash, profile: { firstName, lastName: 'User' }, roles, status: 'active' });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}
const booking = (courtId, playerId, status, days) => {
  const startAt = new Date(Date.now() + days * 86400000);
  return { courtId, playerId, status, startAt, endAt: new Date(startAt.getTime() + 3600000), paymentStatus: 'paid' };
};

const oid = () => new mongoose.Types.ObjectId();

describe('deleted accounts in other roles\' views', () => {
  it('leave the staff and court owner lists, even when their bookings remain', async () => {
    const staff = await account(['staff']);
    const owner = await account(['court_owner']);
    const gone = await account(['player'], 'Gone');
    const kept = await account(['player'], 'Kept');
    const court = await models.courts.create({ name: 'Court 1', courtNumber: '1', hourlyRate: 450, type: 'standard', status: 'available' });
    await models.bookings.insertMany([
      booking(court._id, gone.user._id, 'completed', -2), booking(court._id, kept.user._id, 'completed', -3),
    ]);
    await models.users.updateOne({ _id: gone.user._id }, { $set: { 'profile.verificationStatus': 'verified' } });
    await gone.agent.post('/api/organizer-requests').send({ message: 'I run a club ladder.' }).expect(201);
    const second = await account(['staff'], 'Second');
    await models.users.updateOne({ _id: second.user._id }, { $set: { staff: { status: 'active', joinedAt: new Date() }, status: 'deleted' } });
    await models.users.deleteOne({ _id: gone.user._id });

    const members = await staff.agent.get('/api/bookings/members').expect(200);
    assert.deepEqual(members.body.data.map(row => row.name), ['Kept User']);
    assert.equal(members.body.meta.total, 1);
    assert.equal(members.body.meta.active, 1);
    const requests = await staff.agent.get('/api/organizer-requests').expect(200);
    assert.equal(requests.body.data.length, 0);
    assert.equal(requests.body.meta.total, 0);
    assert.equal((await owner.agent.get('/api/staff').expect(200)).body.data.some(row => JSON.stringify(row).includes(second.user.email)), false);
    // The booking itself is a record and stays, under a neutral name.
    const bookings = await owner.agent.get('/api/bookings').expect(200);
    assert.deepEqual(bookings.body.data.map(row => row.playerName).sort(), ['Deleted player', 'Kept User']);
  });

  it('are filtered from entries only when no other player remains', async () => {
    const kept = await account(['player'], 'Kept');
    const tournamentId = oid();
    const gone = oid();
    // Entries belong to a category; their tournament is read through it.
    const category = await models.tournament_categories.create({ tournamentId, type: 'singles', gender: 'mens', entryFee: 0, slotLimit: 8, format: 'single_elimination' });
    const entry = (playerIds, extra = {}) => ({
      tournamentId, categoryId: category._id, playerIds, registeredBy: kept.user._id, status: 'active', paymentStatus: 'paid', createdAt: new Date(), ...extra,
    });
    await models.tournament_registrations.collection.insertMany([
      entry([gone], { entryCode: 'solo' }),
      entry([gone], { entryCode: 'ended', status: 'cancelled' }),
      entry([gone, kept.user._id], { entryCode: 'pair' }),
      entry([gone], { entryCode: 'guest', guests: [{ firstName: 'G', lastName: 'One' }] }),
      entry([], { entryCode: 'guests', guests: [{ firstName: 'G', lastName: 'Two' }] }),
      entry([kept.user._id], { entryCode: 'kept' }),
    ], { bypassDocumentValidation: true });
    const codes = async part => (await models.tournament_registrations.find({ tournamentId, ...part }).lean()).map(row => row.entryCode).sort();
    assert.deepEqual(await codes(await withoutDeletedEntries(models, { tournamentId })), ['guest', 'guests', 'kept', 'pair']);
    assert.deepEqual(await codes(await withoutDeletedEntries(models, { tournamentId }, { status: { $nin: ['active'] } })),
      ['guest', 'guests', 'kept', 'pair', 'solo']);
  });
});
