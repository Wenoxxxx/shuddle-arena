import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';

let replica, connection, models, app, hash;
const config = {
  SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000,
  CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 4,
  GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback',
  SU_PIN: '246810', SU_EMAIL: 'security@example.com', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4),
};
const DAY = 86400000;

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_point_log'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  hash = await bcrypt.hash('test-password-123', 4);
}, { timeout: 180000 });
beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  app = await createApp({ connection, models, config });
});
after(async () => {
  await connection?.close();
  await replica?.stop();
});

async function account() {
  const user = await models.users.create({
    email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName: 'Log', lastName: 'Viewer' }, roles: ['player'], status: 'active',
  });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}

async function logFixture({ published = true } = {}) {
  const now = new Date();
  const viewer = await account();
  const mkPlayer = (firstName, lastName) => models.users.create({
    email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName, lastName }, roles: ['player'], status: 'active',
  });
  const [pa, pb] = await Promise.all([mkPlayer('Juan', 'Santos'), mkPlayer('Ana', 'Reyes')]);
  const tournament = await models.tournaments.create({
    organizerId: viewer.user._id, name: `Log Cup ${new mongoose.Types.ObjectId()}`,
    status: 'open',
    ...(published ? { schedulePublishedAt: new Date(now.getTime() - 60000) } : {}),
    startsAt: new Date(now.getTime() - 3600000), endsAt: new Date(now.getTime() + DAY),
  });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0,
    slotLimit: 8, format: 'single_elimination',
  });
  const entryA = await models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [pa._id],
    registeredBy: pa._id, status: 'active', paymentStatus: 'paid', entryCode: `ENT-LA${Date.now() % 100000}`,
  });
  const entryB = await models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [pb._id],
    registeredBy: pb._id, status: 'active', paymentStatus: 'paid', entryCode: `ENT-LB${Date.now() % 100000}`,
  });
  const match = await models.matches.create({
    tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1,
    round: 'Final', matchNumber: 'F', entryA: entryA._id, entryB: entryB._id,
    status: 'live', scheduledAt: new Date(now.getTime() - 3600000),
  });
  const after = (a, b, serverId) => JSON.stringify({
    scoreState: { currentGame: 1, games: [{ a, b }], serverSide: 'A', serverPlayerId: String(serverId), courtSides: {} },
    score: { sets: [{ a, b }] }, status: 'live',
  });
  await models.score_events.create([
    {
      matchId: match._id, sequence: 1, actorId: viewer.user._id, action: 'point', side: 'A',
      before: '{}', after: after(1, 0, pa._id), createdAt: new Date(now.getTime() - 1000),
    },
    {
      matchId: match._id, sequence: 2, actorId: viewer.user._id, action: 'point', side: 'B',
      before: '{}', after: after(1, 1, pb._id), createdAt: now,
    },
  ]);
  return { viewer, tournament, match, pa, pb };
}

describe('point log', () => {
  it('shows who scored, who served, the score and order', async () => {
    const f = await logFixture();
    const res = await f.viewer.agent.get(`/api/matches/${f.match._id}/point-log`).expect(200);
    assert.equal(res.body.data.points.length, 2);
    const [first, second] = res.body.data.points;
    assert.equal(first.sequence, 1);
    assert.deepEqual(first.scorer, ['Juan Santos']);
    assert.equal(first.server, 'Juan Santos');
    assert.deepEqual(first.score, { a: 1, b: 0 });
    assert.equal(first.game, 1);
    assert.ok(first.at);
    assert.deepEqual(second.scorer, ['Ana Reyes']);
    assert.equal(second.server, 'Ana Reyes');
    assert.deepEqual(second.score, { a: 1, b: 1 });
  });

  it('hides the log until the schedule is published', async () => {
    const f = await logFixture({ published: false });
    await f.viewer.agent.get(`/api/matches/${f.match._id}/point-log`).expect(404);
    await f.viewer.agent.get(`/api/matches/${new mongoose.Types.ObjectId()}/point-log`).expect(404);
  });
});
