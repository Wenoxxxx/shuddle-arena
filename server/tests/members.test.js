import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';

let replica, connection, models, app, hash;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, EDIT_LOCK_TTL_SECONDS: 300 };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_members'), { autoIndex: false }).asPromise();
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

describe('member directory', () => {
  it('counts visits per player, searches by name and hides the list from players', async () => {
    const staff = await account(['staff']);
    const ana = await account(['player'], 'Ana');
    const ben = await account(['player'], 'Ben');
    const court = await models.courts.create({ name: 'Court 1', courtNumber: '1', hourlyRate: 450, type: 'standard', status: 'available' });
    await models.bookings.insertMany([
      booking(court._id, ana.user._id, 'completed', -3),
      booking(court._id, ana.user._id, 'no_show', -2),
      booking(court._id, ana.user._id, 'confirmed', 2),
      booking(court._id, ana.user._id, 'cancelled', 3),
      booking(court._id, ben.user._id, 'completed', -60),
      { ...booking(court._id, undefined, 'completed', -1), guestName: 'Walk-in guest' },
    ]);
    const all = await staff.agent.get('/api/bookings/members').expect(200);
    assert.deepEqual(all.body.meta, { page: 1, limit: 20, total: 2, active: 1 });
    const [first, second] = all.body.data;
    assert.equal(first.name, 'Ana User');
    assert.deepEqual([first.bookings, first.visits, first.noShows], [3, 1, 1]);
    assert.ok(new Date(first.nextBookingAt) > new Date());
    assert.equal(second.name, 'Ben User');
    assert.equal(second.nextBookingAt, null);
    const found = await staff.agent.get('/api/bookings/members?q=ben%20us').expect(200);
    assert.deepEqual(found.body.data.map(row => row.name), ['Ben User']);
    // Regex characters are matched literally, not as a pattern.
    assert.equal((await staff.agent.get('/api/bookings/members?q=.*').expect(200)).body.meta.total, 0);
    await ana.agent.get('/api/bookings/members').expect(403);
  });

  it('names the player on organizer requests for reviewers', async () => {
    const staff = await account(['staff']);
    const ana = await account(['player'], 'Ana');
    await models.users.updateOne({ _id: ana.user._id }, { $set: { 'profile.verificationStatus': 'verified' } });
    await ana.agent.post('/api/organizer-requests').send({ message: 'I run a club ladder.' }).expect(201);
    const listed = await staff.agent.get('/api/organizer-requests').expect(200);
    assert.equal(listed.body.data[0].playerName, 'Ana User');
    assert.equal(listed.body.data[0].verificationStatus, 'verified');
    assert.equal((await ana.agent.get('/api/organizer-requests').expect(200)).body.data[0].playerName, undefined);
  });

  it('lets staff add a named court but not players', async () => {
    const staff = await account(['staff']);
    const player = await account(['player']);
    const body = { name: 'Court A', courtNumber: 'A', type: 'standard', hourlyRate: 500 };
    const created = await staff.agent.post('/api/courts').send(body).expect(201);
    assert.equal(created.body.data.status, 'available');
    await player.agent.post('/api/courts').send(body).expect(403);
  });
});
