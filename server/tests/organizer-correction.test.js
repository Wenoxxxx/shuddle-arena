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
  connection = await mongoose.createConnection(replica.getUri('shuddle_org_correct'), { autoIndex: false }).asPromise();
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

async function account(roles = ['player']) {
  const user = await models.users.create({
    email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName: 'Test', lastName: 'User' }, roles, status: 'active',
  });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}

async function completedMatch() {
  const now = new Date();
  const manager = await account(['player', 'tournament_organizer']);
  const outsider = await account(['player']);
  const tournament = await models.tournaments.create({
    organizerId: manager.user._id, name: `Correct Cup ${new mongoose.Types.ObjectId()}`,
    status: 'open', schedulePublishedAt: new Date(now.getTime() - 60000),
    startsAt: new Date(now.getTime() - 3600000), endsAt: new Date(now.getTime() + DAY),
    scoringSettings: { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, roundOverrides: [] },
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager.user._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0,
    slotLimit: 8, format: 'single_elimination',
  });
  const mkPlayer = () => models.users.create({
    email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName: 'P', lastName: 'Layer' }, roles: ['player'], status: 'active',
  });
  const [pa, pb] = await Promise.all([mkPlayer(), mkPlayer()]);
  const entryA = await models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [pa._id],
    registeredBy: pa._id, status: 'active', paymentStatus: 'paid', entryCode: `ENT-CA${Date.now() % 100000}`,
  });
  const entryB = await models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [pb._id],
    registeredBy: pb._id, status: 'active', paymentStatus: 'paid', entryCode: `ENT-CB${Date.now() % 100000}`,
  });
  const match = await models.matches.create({
    tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1,
    round: 'Final', matchNumber: 'F', entryA: entryA._id, entryB: entryB._id,
    status: 'completed', outcomeType: 'NORMAL',
    winnerRegistrationId: entryA._id, loserRegistrationId: entryB._id,
    score: { sets: [{ a: 21, b: 10 }, { a: 21, b: 12 }], walkover: false },
    resultStats: {
      sideA: { gamesFor: 2, gamesAgainst: 0, pointsFor: 42, pointsAgainst: 22 },
      sideB: { gamesFor: 0, gamesAgainst: 2, pointsFor: 22, pointsAgainst: 42 },
    },
    scoreSequence: 1, completedAt: new Date(now.getTime() - 60000),
    scheduledAt: new Date(now.getTime() - 3600000),
  });
  return { manager, outsider, tournament, category, entryA, entryB, match };
}

const correct = (agent, tournament, match, body) => agent
  .patch(`/api/tournaments/${tournament._id}/matches/${match._id}/correction`).send(body);

describe('organizer-only corrections', () => {
  it('corrects a completed match and logs the reason', async () => {
    const f = await completedMatch();
    const res = await correct(f.manager.agent, f.tournament, f.match, {
      expectedSequence: 1, outcomeType: 'NORMAL',
      games: [{ a: 10, b: 21 }, { a: 12, b: 21 }], reason: 'Scores were swapped',
    }).expect(200);
    assert.equal(res.body.data.match.corrected, true);
    assert.equal(String(res.body.data.match.winnerRegistrationId), String(f.entryB._id));
    const done = await models.matches.findById(f.match._id).lean();
    assert.deepEqual(done.score.sets, [{ a: 10, b: 21 }, { a: 12, b: 21 }]);
    const audit = await models.admin_audit.findOne({ targetId: f.match._id, action: 'match_result_corrected' }).lean();
    assert.ok(audit);
    assert.equal(audit.reason, 'Scores were swapped');
    assert.ok(await models.score_events.exists({ matchId: f.match._id, action: 'correction' }));
  });

  it('rejects a correction without a reason', async () => {
    const f = await completedMatch();
    const res = await correct(f.manager.agent, f.tournament, f.match, {
      expectedSequence: 1, outcomeType: 'NORMAL',
      games: [{ a: 10, b: 21 }, { a: 12, b: 21 }], reason: '  ',
    });
    assert.equal(res.status, 400);
  });

  it('rejects non-organizers and wrong-tournament scope', async () => {
    const f = await completedMatch();
    const body = {
      expectedSequence: 1, outcomeType: 'NORMAL',
      games: [{ a: 10, b: 21 }, { a: 12, b: 21 }], reason: 'Fix',
    };
    assert.equal((await correct(f.outsider.agent, f.tournament, f.match, body)).status, 403);
    assert.equal((await correct(f.manager.agent, { _id: new mongoose.Types.ObjectId() }, f.match, body)).status, 404);
  });

  it('rejects corrections on matches that are not completed', async () => {
    const f = await completedMatch();
    await models.matches.updateOne({ _id: f.match._id }, { $set: { status: 'scheduled' } });
    const res = await correct(f.manager.agent, f.tournament, f.match, {
      expectedSequence: 1, outcomeType: 'NORMAL',
      games: [{ a: 21, b: 10 }, { a: 21, b: 12 }], reason: 'Fix',
    });
    assert.equal(res.status, 409);
  });

  it('removes umpire manual entry and umpire correction endpoints', async () => {
    const f = await completedMatch();
    const umpire = await account(['player']);
    const manual = await umpire.agent.post(`/api/umpire/matches/${f.match._id}/result`).send({
      assignmentId: String(new mongoose.Types.ObjectId()), expectedSequence: 1,
      outcomeType: 'NORMAL', games: [{ a: 21, b: 10 }],
    });
    assert.equal(manual.status, 404);
    const correction = await umpire.agent.patch(`/api/umpire/matches/${f.match._id}/correction`).send({
      assignmentId: String(new mongoose.Types.ObjectId()), expectedSequence: 1,
      outcomeType: 'NORMAL', games: [{ a: 21, b: 10 }],
    });
    assert.equal(correction.status, 404);
  });
});
