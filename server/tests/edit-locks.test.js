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
  connection = await mongoose.createConnection(replica.getUri('shuddle_locks'), { autoIndex: false }).asPromise();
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
const courtLock = court => models.locks.findOne({ key: `courts:${court._id}` }).lean();
const newCourt = () => models.courts.create({ name: 'Court 1', courtNumber: '1', hourlyRate: 450, type: 'standard', status: 'available' });

describe('edit locks', () => {
  it('lets exactly one of two simultaneous editors take the lock', async () => {
    const [a, b] = await Promise.all([account(['court_owner'], 'Ana'), account(['staff'], 'Ben')]);
    const court = await newCourt();
    const results = await Promise.all([a, b].map(({ agent }) => agent.post(`/api/locks/court/${court._id}`).send({})));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    const loser = results.find(result => result.status === 409);
    assert.equal(loser.body.error.code, 'RECORD_LOCKED');
    assert.ok(loser.body.error.details.remainingSeconds > 0);
    assert.equal(loser.body.error.details.lockedBy.email, undefined);
    assert.match(loser.body.error.details.lockedBy.name, /^(Ana|Ben) User$/);
  });

  it('renews for the holder without touching updatedAt, and frees an expired lock', async () => {
    const [a, b] = await Promise.all([account(['court_owner']), account(['staff'])]);
    const court = await newCourt();
    const first = await a.agent.post(`/api/locks/court/${court._id}`).send({}).expect(200);
    const renewed = await a.agent.post(`/api/locks/court/${court._id}`).send({}).expect(200);
    assert.ok(new Date(renewed.body.data.expiresAt) >= new Date(first.body.data.expiresAt));
    const stored = await models.courts.findById(court._id).lean();
    assert.equal((await courtLock(court)).owner, String(a.user._id));
    assert.equal(stored.updatedAt.getTime(), court.updatedAt.getTime());
    // Expired but not yet swept by the TTL monitor: still counts as open.
    await models.locks.updateOne({ key: `courts:${court._id}` }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await b.agent.post(`/api/locks/court/${court._id}`).send({}).expect(200);
    assert.equal((await courtLock(court)).owner, String(b.user._id));
  });

  it('blocks saves by others, lets the holder save, then releases the lock', async () => {
    const [a, b] = await Promise.all([account(['court_owner']), account(['staff'])]);
    const court = await newCourt();
    await a.agent.post(`/api/locks/court/${court._id}`).send({}).expect(200);
    const blocked = await b.agent.patch(`/api/courts/${court._id}/rate`).send({ hourlyRate: 500 }).expect(409);
    assert.equal(blocked.body.error.code, 'RECORD_LOCKED');
    await a.agent.patch(`/api/courts/${court._id}/rate`).send({ hourlyRate: 600 }).expect(200);
    // Release runs after the response finishes.
    await new Promise(resolve => setTimeout(resolve, 100));
    const stored = await models.courts.findById(court._id).lean();
    assert.equal(stored.hourlyRate, 600);
    assert.equal(await courtLock(court), null);
    await b.agent.patch(`/api/courts/${court._id}/rate`).send({ hourlyRate: 650 }).expect(200);
  });

  it('ignores release by a non-holder and allows release by the holder', async () => {
    const [a, b] = await Promise.all([account(['court_owner']), account(['staff'])]);
    const court = await newCourt();
    await a.agent.post(`/api/locks/court/${court._id}`).send({}).expect(200);
    await b.agent.delete(`/api/locks/court/${court._id}`).send({}).expect(204);
    assert.ok(await courtLock(court));
    await a.agent.delete(`/api/locks/court/${court._id}`).send({}).expect(204);
    assert.equal(await courtLock(court), null);
  });

  it('shares one lock between resource names on the same record', async () => {
    const admin = await account(['superadmin']);
    const owner = await account(['court_owner']);
    const staffer = await models.users.create({ email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash, profile: { firstName: 'Sam', lastName: 'Staff' }, roles: ['staff'], status: 'active', staff: { status: 'active' } });
    await admin.agent.post(`/api/locks/user/${staffer._id}`).send({}).expect(200);
    const blocked = await owner.agent.post(`/api/locks/staff/${staffer._id}`).send({}).expect(409);
    assert.equal(blocked.body.error.code, 'RECORD_LOCKED');
  });

  it('refuses a save made from an outdated copy', async () => {
    const [a, b] = await Promise.all([account(['court_owner']), account(['staff'])]);
    const court = await newCourt();
    const rate = (agent, version, hourlyRate) => agent.patch(`/api/courts/${court._id}/rate`).set('X-Record-Version', version).send({ hourlyRate });
    const loaded = court.updatedAt.toISOString();
    await rate(b.agent, loaded, 500).expect(200);
    const stale = await rate(a.agent, loaded, 600).expect(409);
    assert.equal(stale.body.error.code, 'STALE_RECORD');
    assert.equal((await models.courts.findById(court._id).lean()).hourlyRate, 500);
    await rate(a.agent, 'nope', 600).expect(400);
  });

  it('refuses locks outside the caller scope and unknown resources', async () => {
    const owner = await account(['court_owner']);
    const target = await account(['player']);
    await owner.agent.post(`/api/locks/user/${target.user._id}`).send({}).expect(403);
    await owner.agent.post(`/api/locks/secrets/${target.user._id}`).send({}).expect(400);
    await owner.agent.post(`/api/locks/court/${new mongoose.Types.ObjectId()}`).send({}).expect(404);
  });
});
