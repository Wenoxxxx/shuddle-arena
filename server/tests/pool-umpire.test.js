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
  connection = await mongoose.createConnection(replica.getUri('shuddle_pool_umpire'), { autoIndex: false }).asPromise();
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

async function login(roles, firstName, lastName) {
  const user = await models.users.create({
    email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName, lastName }, roles, status: 'active',
  });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}

async function fixture() {
  const now = new Date();
  const day = manilaDayKey(now);
  const manager = await login(['player', 'tournament_organizer'], 'Pool', 'Manager');
  const umpire = await login(['player'], 'Pool', 'Umpire');
  const tournament = await models.tournaments.create({
    organizerId: manager.user._id, name: `Pool ${new mongoose.Types.ObjectId()}`,
    status: 'open', schedulePublishedAt: new Date(now.getTime() - 60000),
    startsAt: new Date(now.getTime() - 3600000), endsAt: new Date(now.getTime() + DAY),
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager.user._id, role: 'main', status: 'active' });
  const court = await models.tournament_courts.create({
    tournamentId: tournament._id, name: 'Court 1', status: 'active',
    windows: [{ startAt: new Date(now.getTime() - 3600000), endAt: new Date(now.getTime() + 3600000) }],
  });
  const service = createUmpiresService(models, connection);
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0,
    slotLimit: 8, format: 'single_elimination',
  });
  const mkEntry = tag => models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [new mongoose.Types.ObjectId()],
    registeredBy: new mongoose.Types.ObjectId(), status: 'active', paymentStatus: 'paid', entryCode: `${tag}${Date.now() % 100000}`,
  });
  const [entryA, entryB] = await Promise.all([mkEntry('PA'), mkEntry('PB')]);
  const match = await models.matches.create({
    tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1,
    round: 'Semifinal', matchNumber: 'SF1', entryA: entryA._id, entryB: entryB._id,
    registrationIds: [entryA._id, entryB._id], status: 'scheduled', courtId: court._id,
    scheduledAt: new Date(now.getTime() - 30000), scheduledEndAt: new Date(now.getTime() + 1800000),
  });
  return { manager, umpire, tournament, court, day, service, match };
}

describe('invite-first umpire pool', () => {
  it('keeps the assigned code visible and reusable until the match ends', async () => {
    const f = await fixture();
    const invited = await f.service.invite(f.manager.user, f.tournament._id, { playerId: f.umpire.user._id });
    assert.equal(invited.code, null);
    assert.ok(!invited.assignment.tournamentCourtId);
    await assert.rejects(
      f.service.invite(f.manager.user, f.tournament._id, { playerId: f.umpire.user._id }),
      error => error.status === 409,
    );
    const mine = await f.service.listMine(f.umpire.user);
    assert.ok(mine.some(row => String(row.id) === String(invited.assignment.id)));
    await f.service.accept(f.umpire.user, invited.assignment.id);
    await assert.rejects(
      f.service.unlock(f.umpire.user, { assignmentId: invited.assignment.id, name: 'Pool Umpire', code: '000000' }),
      error => error.code === 'UMPIRE_NOT_ASSIGNED',
    );
    const assigned = await f.service.assignMatch(f.manager.user, f.tournament._id, invited.assignment.id, {
      matchId: f.match._id,
    });
    assert.equal(String(assigned.assignment.tournamentCourtId), String(f.court._id));
    assert.equal(String((await models.matches.findById(f.match._id).lean()).designatedUmpireAssignmentId), String(invited.assignment.id));
    const note = await models.notifications.findOne({ userId: f.umpire.user._id, title: 'Umpire match assigned' }).lean();
    assert.ok(note && /code is \d{6}/.test(note.message));
    assert.equal(note.actionUrl, '/player/umpire');
    assert.equal(String(note.related.matchId), String(f.match._id));
    const assignmentsUrl = `/api/tournaments/${f.tournament._id}/umpire-assignments`;
    const matchesUrl = `/api/organizer/matches?tournamentId=${f.tournament._id}`;
    const roster = await f.manager.agent.get(assignmentsUrl).expect('Cache-Control', 'no-store').expect(200);
    assert.equal(roster.body.data[0].playerName, 'Pool Umpire');
    assert.equal(roster.body.data[0].code, assigned.code);
    const monitor = await f.manager.agent.get(matchesUrl).expect('Cache-Control', 'no-store').expect(200);
    assert.equal(monitor.body.data[0].designatedUmpire, 'Pool Umpire');
    assert.equal(monitor.body.data[0].umpireCode, assigned.code);
    await f.umpire.agent.get(assignmentsUrl).expect(403);
    const player = await f.umpire.agent.get('/api/umpire/assignments').expect(200);
    assert.equal(player.body.data[0].code, undefined);
    assert.ok(await models.admin_audit.exists({ targetId: invited.assignment.id, action: 'umpire_assigned' }));
    const unlocked = await f.service.unlock(f.umpire.user, {
      assignmentId: invited.assignment.id, name: 'Pool Umpire', code: note.message.match(/code is (\d{6})/)[1],
    });
    assert.ok(unlocked.matches);
    const afterUnlock = await f.manager.agent.get(assignmentsUrl).expect(200);
    assert.equal(afterUnlock.body.data[0].code, null);
    assert.equal(afterUnlock.body.data[0].canSendCode, false);
    await f.service.startMatch(f.umpire.user, invited.assignment.id, f.match._id, 0);
    const monitorAfterUnlock = await f.manager.agent.get(matchesUrl).expect(200);
    assert.equal(monitorAfterUnlock.body.data[0].umpireCode, assigned.code);
    await f.service.unlock(f.umpire.user, { assignmentId: invited.assignment.id, code: assigned.code });
    await models.matches.updateOne({ _id: f.match._id }, { $set: { status: 'completed' } });
    const monitorAfterFinish = await f.manager.agent.get(matchesUrl).expect(200);
    assert.equal(monitorAfterFinish.body.data[0].umpireCode, null);
    await assert.rejects(
      f.service.unlock(f.umpire.user, { assignmentId: invited.assignment.id, code: assigned.code }),
      { code: 'INVALID_UMPIRE_CODE' },
    );
  });

  it('lets the organizer recover when an existing assignment has no code notification', async () => {
    const f = await fixture();
    const invited = await f.service.invite(f.manager.user, f.tournament._id, { playerId: f.umpire.user._id });
    const assignmentId = invited.assignment.id;
    await f.service.accept(f.umpire.user, assignmentId);
    await f.service.assignMatch(f.manager.user, f.tournament._id, assignmentId, { matchId: f.match._id });
    await models.notifications.deleteOne({ userId: f.umpire.user._id, title: 'Umpire match assigned' });
    const roster = () => f.service.listManager(f.manager.user, f.tournament._id, { page: 1, limit: 20 });
    const [missing] = (await roster()).data;
    assert.equal(missing.code, null);
    assert.equal(missing.canSendCode, true);
    const monitor = () => f.service.managerMatches(f.manager.user, f.tournament._id, { page: 1, limit: 20 });
    assert.equal((await monitor()).data[0].umpireCodeAssignmentId, String(assignmentId));
    const issued = await f.service.assignMatchUmpire(f.manager.user, f.tournament._id, f.match._id, { assignmentId, resendCode: true });
    const [recovered] = (await roster()).data;
    assert.equal(recovered.code, issued.code);
    assert.equal(recovered.canSendCode, false);
    const notice = await models.notifications.findOne({ userId: f.umpire.user._id, title: 'Umpire match assigned' }).lean();
    assert.equal(notice.actionUrl, '/player/umpire');
    assert.ok(notice.message.includes(issued.code));
  });

  it('refuses assignment before accept and on ineligible or unknown scope', async () => {
    const f = await fixture();
    const invited = await f.service.invite(f.manager.user, f.tournament._id, { playerId: f.umpire.user._id });
    await assert.rejects(
      f.service.assignMatch(f.manager.user, f.tournament._id, invited.assignment.id, {
        matchId: f.match._id,
      }),
      error => error.status === 409,
    );
    const outsider = await login(['player'], 'Out', 'Sider');
    const res = await outsider.agent.post(
      `/api/tournaments/${f.tournament._id}/umpire-assignments/${invited.assignment.id}/assign`).send({
      matchId: String(f.match._id),
    });
    assert.equal(res.status, 403);
    await assert.rejects(
      f.service.regenerate(f.manager.user, f.tournament._id, invited.assignment.id, {}),
      error => error.code === 'CONFLICT',
    );
  });

  it('revoking releases the court slot and remove clears pending designations', async () => {
    const f = await fixture();
    const invited = await f.service.invite(f.manager.user, f.tournament._id, { playerId: f.umpire.user._id });
    await f.service.accept(f.umpire.user, invited.assignment.id);
    await f.service.assignMatch(f.manager.user, f.tournament._id, invited.assignment.id, { matchId: f.match._id });
    await f.service.revoke(f.manager.user, f.tournament._id, invited.assignment.id);
    const removed = await f.service.removeAssignment(f.manager.user, f.tournament._id, invited.assignment.id);
    assert.equal(String(removed.id), String(invited.assignment.id));
    assert.equal(await models.umpire_assignments.countDocuments({ _id: invited.assignment.id }), 0);
    const undesignated = await models.matches.findById(f.match._id).lean();
    assert.equal(undesignated.designatedUmpireAssignmentId ?? null, null);
    const second = await login(['player'], 'Second', 'Umpire');
    const invited2 = await f.service.invite(f.manager.user, f.tournament._id, { playerId: second.user._id });
    await f.service.accept(second.user, invited2.assignment.id);
    await f.service.assignMatch(f.manager.user, f.tournament._id, invited2.assignment.id, { matchId: f.match._id });
    await f.service.revoke(f.manager.user, f.tournament._id, invited2.assignment.id);
    const third = await login(['player'], 'Third', 'Umpire');
    const invited3 = await f.service.invite(f.manager.user, f.tournament._id, { playerId: third.user._id });
    await f.service.accept(third.user, invited3.assignment.id);
    await f.service.assignMatch(f.manager.user, f.tournament._id, invited3.assignment.id, { matchId: f.match._id });
    await models.matches.updateOne({ _id: f.match._id }, { $set: { status: 'live', activeUmpireAssignmentId: invited3.assignment.id } });
    await assert.rejects(
      f.service.removeAssignment(f.manager.user, f.tournament._id, invited3.assignment.id),
      error => error.status === 409,
    );
  });
});
