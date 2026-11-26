import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { createUmpiresService } from '../src/services/umpires.js';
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
  connection = await mongoose.createConnection(replica.getUri('shuddle_match_umpire'), { autoIndex: false }).asPromise();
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

async function login(roles, firstName) {
  const user = await models.users.create({
    email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName, lastName: 'Ump' }, roles, status: 'active',
  });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}

async function fixture() {
  const now = new Date();
  const day = manilaDayKey(now);
  const manager = await login(['player', 'tournament_organizer'], 'Manager');
  const umpireA = await login(['player'], 'Court');
  const umpireB = await login(['player'], 'Second');
  await models.users.updateOne({ _id: umpireA.user._id }, { $set: { 'profile.lastName': 'Aye' } });
  await models.users.updateOne({ _id: umpireB.user._id }, { $set: { 'profile.lastName': 'Bee' } });
  const tournament = await models.tournaments.create({
    organizerId: manager.user._id, name: `Rotation ${new mongoose.Types.ObjectId()}`,
    status: 'open', schedulePublishedAt: new Date(now.getTime() - 60000),
    startsAt: new Date(now.getTime() - 3600000), endsAt: new Date(now.getTime() + DAY),
    scoringSettings: { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 1, roundOverrides: [] },
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager.user._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0,
    slotLimit: 8, format: 'single_elimination',
  });
  const mkEntry = tag => models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [new mongoose.Types.ObjectId()],
    registeredBy: new mongoose.Types.ObjectId(), status: 'active', paymentStatus: 'paid', entryCode: `${tag}${Date.now() % 100000}`,
  });
  const [entryA, entryB] = await Promise.all([mkEntry('RA'), mkEntry('RB')]);
  const mkCourt = name => models.tournament_courts.create({
    tournamentId: tournament._id, name, status: 'active',
    windows: [{ startAt: new Date(now.getTime() - 3600000), endAt: new Date(now.getTime() + 3600000) }],
  });
  const [court1, court2] = await Promise.all([mkCourt('Court 1'), mkCourt('Court 2')]);
  const service = createUmpiresService(models, connection);
  const inviteA = await service.invite(manager.user, tournament._id, {
    tournamentCourtId: court1._id, playerId: umpireA.user._id, day,
  });
  const inviteB = await service.invite(manager.user, tournament._id, {
    tournamentCourtId: court2._id, playerId: umpireB.user._id, day,
  });
  await service.accept(umpireA.user, inviteA.assignment.id);
  await service.accept(umpireB.user, inviteB.assignment.id);
  await service.unlock(umpireA.user, { assignmentId: inviteA.assignment.id, name: 'Court Aye', code: inviteA.code });
  await service.unlock(umpireB.user, { assignmentId: inviteB.assignment.id, name: 'Second Bee', code: inviteB.code });
  const mkMatch = (court, number, position) => models.matches.create({
    tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position,
    round: 'Semifinal', matchNumber: number, entryA: entryA._id, entryB: entryB._id,
    registrationIds: [entryA._id, entryB._id], status: 'scheduled', courtId: court._id,
    scheduledAt: new Date(now.getTime() - 30000), scheduledEndAt: new Date(now.getTime() + 1800000),
  });
  const match1 = await mkMatch(court1, 'SF1', 1);
  const match2 = await mkMatch(court1, 'SF2', 2);
  return { manager, umpireA, umpireB, tournament, court1, court2, entryA, entryB, match1, match2, inviteA, inviteB, service };
}

const designate = (agent, tournament, match, body) => agent
  .post(`/api/tournaments/${tournament._id}/matches/${match._id}/umpire`).send(body);
const start = (agent, match, assignmentId, expectedSequence = 0) => agent
  .post(`/api/umpire/matches/${match._id}/start`).send({ assignmentId: String(assignmentId), expectedSequence });

describe('one umpire per match', () => {
  it('provisions court and code when designating an unassigned pool umpire', async () => {
    const f = await fixture();
    const extra = await login(['player'], 'Pool');
    const invited = await f.service.invite(f.manager.user, f.tournament._id, { playerId: extra.user._id });
    await f.service.accept(extra.user, invited.assignment.id);
    await designate(f.manager.agent, f.tournament, f.match2, { assignmentId: String(invited.assignment.id) }).expect(200);
    const row = await models.umpire_assignments.findById(invited.assignment.id).lean();
    assert.equal(String(row.tournamentCourtId), String(f.match2.courtId));
    assert.ok(row.codeHash);
    const stored = await models.matches.findById(f.match2._id).lean();
    assert.equal(String(stored.designatedUmpireAssignmentId), String(invited.assignment.id));
    assert.ok(await models.notifications.exists({ userId: extra.user._id, title: 'Umpire match assigned' }));
  });

  it('lets the organizer designate a match umpire; only they can start it', async () => {
    const f = await fixture();
    await designate(f.manager.agent, f.tournament, f.match1, { assignmentId: String(f.inviteB.assignment.id) }).expect(200);
    const stored = await models.matches.findById(f.match1._id).lean();
    assert.equal(String(stored.designatedUmpireAssignmentId), String(f.inviteB.assignment.id));
    const denied = await start(f.umpireA.agent, f.match1, f.inviteA.assignment.id);
    assert.equal(denied.status, 403);
    await start(f.umpireB.agent, f.match1, f.inviteB.assignment.id).expect(200);
    const audit = await models.admin_audit.findOne({ targetId: f.match1._id, action: 'umpire_match_assigned' }).lean();
    assert.ok(audit);
  });

  it('shows the designated cross-court match on the umpire dashboard', async () => {
    const f = await fixture();
    await designate(f.manager.agent, f.tournament, f.match1, { assignmentId: String(f.inviteB.assignment.id) }).expect(200);
    const dashboard = await f.service.dashboard(f.umpireB.user, f.inviteB.assignment.id);
    assert.ok(dashboard.matches.some(match => String(match.id) === String(f.match1._id)));
  });

  it('clearing the designation falls back to the court umpire', async () => {
    const f = await fixture();
    await designate(f.manager.agent, f.tournament, f.match2, { assignmentId: String(f.inviteB.assignment.id) }).expect(200);
    await designate(f.manager.agent, f.tournament, f.match2, { assignmentId: null }).expect(200);
    await start(f.umpireA.agent, f.match2, f.inviteA.assignment.id).expect(200);
  });

  it('rejects outsiders, wrong-tournament scope and finished matches', async () => {
    const f = await fixture();
    const outsider = await login(['player'], 'Out');
    const body = { assignmentId: String(f.inviteB.assignment.id) };
    assert.equal((await designate(outsider.agent, f.tournament, f.match1, body)).status, 403);
    assert.equal((await designate(f.manager.agent, { _id: new mongoose.Types.ObjectId() }, f.match1, body)).status, 404);
    await models.matches.updateOne({ _id: f.match1._id }, { $set: { status: 'completed' } });
    assert.equal((await designate(f.manager.agent, f.tournament, f.match1, body)).status, 409);
  });
});
