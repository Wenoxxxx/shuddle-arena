import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { runDefaultTimerExpiryJob } from '../src/services/umpires.js';
import { manilaDayKey } from '../src/services/manila-time.js';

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
  connection = await mongoose.createConnection(replica.getUri('shuddle_default_timer'), { autoIndex: false }).asPromise();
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

async function account(roles = ['player'], firstName = 'Test') {
  const user = await models.users.create({
    email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName, lastName: 'User' }, roles, status: 'active',
  });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}

async function doublesSetup({ minutes = 5 } = {}) {
  const now = new Date();
  const manager = await account(['player', 'tournament_organizer'], 'Manager');
  const umpire = await account(['player'], 'Umpire');
  const tournament = await models.tournaments.create({
    organizerId: manager.user._id, name: `Default Cup ${new mongoose.Types.ObjectId()}`,
    status: 'open', schedulePublishedAt: new Date(now.getTime() - 60000),
    startsAt: new Date(now.getTime() - 3600000), endsAt: new Date(now.getTime() + DAY),
    scoringSettings: {
      pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, roundOverrides: [],
      umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, startEarlyMinutes: 30, defaultTimerMinutes: minutes },
      walkoverPointCredit: null,
    },
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager.user._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'doubles', gender: 'mixed', entryFee: 0,
    slotLimit: 8, format: 'single_elimination',
  });
  const mkPair = tag => Promise.all([0, 1].map(index => models.users.create({
    email: `${tag}${index}-${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName: `${tag}${index}`, lastName: 'Player' }, roles: ['player'], status: 'active',
  })));
  const [a1, a2] = await mkPair('Alpha');
  const [b1, b2] = await mkPair('Beta');
  const entryA = await models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [a1._id, a2._id],
    registeredBy: a1._id, status: 'active', paymentStatus: 'paid', entryCode: `ENT-D1${Date.now() % 100000}`,
  });
  const entryB = await models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [b1._id, b2._id],
    registeredBy: b1._id, status: 'active', paymentStatus: 'paid', entryCode: `ENT-D2${Date.now() % 100000}`,
  });
  const court = await models.tournament_courts.create({
    tournamentId: tournament._id, name: 'Court 1', status: 'active',
    windows: [{ startAt: new Date(now.getTime() - 3600000), endAt: new Date(now.getTime() + 3600000) }],
  });
  const assignment = await models.umpire_assignments.create({
    tournamentId: tournament._id, tournamentCourtId: court._id, day: manilaDayKey(now),
    playerId: umpire.user._id, invitedBy: manager.user._id, status: 'active', unlockedAt: now,
    scoreRevision: 0, codeHash: 't', codeSalt: 't', wrongAttempts: 0, codeExpiresAt: new Date(now.getTime() + DAY),
  });
  const match = await models.matches.create({
    tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1,
    round: 'Semifinal 1', matchNumber: 'SF1', entryA: entryA._id, entryB: entryB._id,
    registrationIds: [entryA._id, entryB._id], status: 'scheduled', courtId: court._id,
    designatedUmpireAssignmentId: assignment._id,
    scheduledAt: new Date(now.getTime() - 30000), scheduledEndAt: new Date(now.getTime() + 1800000),
  });
  return { manager, umpire, tournament, category, entryA, entryB, a1, a2, b1, b2, court, assignment, match };
}

function startTimer(agent, match, assignment, body) {
  return agent.post(`/api/umpire/matches/${match._id}/default-timer`).send({
    assignmentId: String(assignment._id), expectedSequence: 0, ...body,
  });
}

describe('default timer duration and arrival', () => {
  it('uses the organizer-set duration instead of five minutes', async () => {
    const f = await doublesSetup({ minutes: 12 });
    const before = Date.now();
    const res = await startTimer(f.umpire.agent, f.match, f.assignment, { absentSide: 'A' }).expect(200);
    const dueAt = new Date(res.body.data.match?.defaultDueAt ?? res.body.data.defaultDueAt ?? 0).getTime();
    assert.ok(dueAt >= before + 12 * 60000 - 5000, 'timer honors the configured minutes');
    assert.ok(dueAt <= Date.now() + 12 * 60000 + 5000);
  });

  it('tracks missing players on both sides and cancels only after the last player arrives', async () => {
    const f = await doublesSetup();
    const absentA = String(f.a1._id);
    const absentB = String(f.b2._id);
    const started = await startTimer(f.umpire.agent, f.match, f.assignment, {
      absentSide: 'both', absentPlayerIds: [absentA, absentB],
    }).expect(200);
    assert.deepEqual(started.body.data.defaultAbsentPlayerIds, [absentA, absentB]);
    const attendance = (expectedSequence, absentPlayerIds) => f.umpire.agent
      .post(`/api/umpire/matches/${f.match._id}/default-arrived`)
      .send({ assignmentId: String(f.assignment._id), expectedSequence, absentPlayerIds });
    const invalid = await attendance(1, [String(f.umpire.user._id)]).expect(422);
    assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
    const remaining = await attendance(1, [absentB]).expect(200);
    assert.equal(remaining.body.data.defaultAbsentSide, 'B');
    assert.deepEqual(remaining.body.data.defaultAbsentPlayerIds, [absentB]);
    assert.equal(remaining.body.data.defaultDueAt, started.body.data.defaultDueAt);
    const allPresent = await attendance(2, []).expect(200);
    assert.equal(allPresent.body.data.defaultDueAt, null);
    assert.equal(allPresent.body.data.defaultAbsentSide, null);
  });

  it('lets the umpire record the arrival and clear the timer', async () => {
    const f = await doublesSetup();
    await startTimer(f.umpire.agent, f.match, f.assignment, { absentSide: 'B' }).expect(200);
    const arrived = await f.umpire.agent.post(`/api/umpire/matches/${f.match._id}/default-arrived`)
      .send({ assignmentId: String(f.assignment._id), expectedSequence: 1 }).expect(200);
    assert.equal(arrived.body.data.match?.defaultDueAt ?? arrived.body.data.defaultDueAt, null);
    const after = await models.matches.findById(f.match._id).lean();
    assert.equal(after.status, 'scheduled');
    assert.equal(after.defaultDueAt, null);
  });
});

describe('automatic default walkovers', () => {
  it('completes expired timers as walkovers without an umpire click', async () => {
    const f = await doublesSetup();
    await models.tournament_categories.updateOne({ _id: f.category._id }, {
      $set: { 'stageFormats.knockout': { pointsPerGame: 31, winBy: 2, cap: 31, gamesPerMatch: 1, slotMinutes: 20 } },
    });
    await startTimer(f.umpire.agent, f.match, f.assignment, { absentSide: 'A' }).expect(200);
    await models.matches.updateOne({ _id: f.match._id }, { $set: { defaultDueAt: new Date(Date.now() - 1000) } });
    const { expired } = await runDefaultTimerExpiryJob({ models, connection });
    assert.equal(expired, 1);
    const done = await models.matches.findById(f.match._id).lean();
    assert.equal(done.status, 'completed');
    assert.equal(done.outcomeType, 'WALKOVER');
    assert.equal(done.resultStats.sideB.pointsFor, 31);
    assert.equal(done.resultStats.sideA.pointsFor, 0);
    assert.equal(done.defaultDueAt, null);
    assert.ok(await models.score_events.exists({ matchId: f.match._id, action: 'walkover' }));
  });

  it('forfeits a partially absent pair when the timer expires', async () => {
    const f = await doublesSetup();
    await startTimer(f.umpire.agent, f.match, f.assignment, {
      absentSide: 'A', absentPlayerId: String(f.a1._id),
    }).expect(200);
    await models.matches.updateOne({ _id: f.match._id }, { $set: { defaultDueAt: new Date(Date.now() - 1000) } });
    const { expired } = await runDefaultTimerExpiryJob({ models, connection });
    assert.equal(expired, 1);
    const done = await models.matches.findById(f.match._id).lean();
    assert.equal(done.status, 'completed');
    assert.equal(String(done.winnerRegistrationId), String(f.entryB._id));
  });

  it('records no result when both sides are absent and notifies the organizer', async () => {
    const f = await doublesSetup();
    await startTimer(f.umpire.agent, f.match, f.assignment, { absentSide: 'both' }).expect(200);
    await models.matches.updateOne({ _id: f.match._id }, { $set: { defaultDueAt: new Date(Date.now() - 1000) } });
    const { expired } = await runDefaultTimerExpiryJob({ models, connection });
    assert.equal(expired, 1);
    const done = await models.matches.findById(f.match._id).lean();
    assert.equal(done.status, 'scheduled');
    assert.ok(!done.outcomeType);
    assert.equal(done.defaultDueAt, null);
    assert.ok(await models.score_events.exists({ matchId: f.match._id, action: 'default_expired' }));
    assert.ok(await models.notifications.exists({ userId: f.manager.user._id, title: 'Default expired with no result' }));
  });

  it('lets the organizer override a partial absence so the pair plays', async () => {
    const f = await doublesSetup();
    await startTimer(f.umpire.agent, f.match, f.assignment, {
      absentSide: 'B', absentPlayerId: String(f.b1._id),
    }).expect(200);
    const denied = await f.manager.agent.post(
      `/api/tournaments/${f.tournament._id}/matches/${f.match._id}/default-override`).send({}).expect(200);
    assert.equal(denied.body.data.status, 'scheduled');
    const cleared = await models.matches.findById(f.match._id).lean();
    assert.equal(cleared.defaultDueAt, null);
    assert.ok(cleared.defaultOverrideBy);
  });

  it('refuses the override when the whole side is missing', async () => {
    const f = await doublesSetup();
    await startTimer(f.umpire.agent, f.match, f.assignment, { absentSide: 'A' }).expect(200);
    const res = await f.manager.agent.post(
      `/api/tournaments/${f.tournament._id}/matches/${f.match._id}/default-override`).send({});
    assert.equal(res.status, 409);
  });
});
