import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createEditionsService, defendingChampionKey } from '../src/services/editions.js';
import { createHistoryService } from '../src/services/history.js';
import { createReportsService, csvCell } from '../src/services/reports.js';
import { createDrawsService } from '../src/services/draws.js';
import { recordActivity } from '../src/services/activity.js';

const config = {
  SESSION_SECRET: 'test-only-history-reports-secret-123456789',
  SESSION_MAX_AGE_MS: 3600000,
  CORS_ORIGIN: 'http://localhost:5173',
  COOKIE_SECURE: false,
  TRUST_PROXY: 0,
  BCRYPT_ROUNDS: 10,
};
const FIXED_SEED = 0x51A7;

let replica;
let connection;
let models;
let app;
let passwordHash;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_history_reports_test'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  passwordHash = await bcrypt.hash('test-password-123', 10);
}, { timeout: 180000 });

beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  app = await createApp({ connection, models, config });
});

after(async () => {
  await connection?.close();
  await replica?.stop();
});

let userNumber = 0;
async function account(name, roles = ['player']) {
  const user = await models.users.create({
    email: `test-history-${userNumber += 1}@example.test`,
    passwordHash,
    profile: { firstName: name, lastName: 'TEST', team: 'TEST Club', phone: '+639170000000' },
    roles,
    status: 'active',
  });
  const agent = request.agent(app);
  const login = await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' });
  assert.equal(login.status, 200, login.text);
  return { user, agent };
}

function seededRandomInteger(seed) {
  let state = seed >>> 0;
  return max => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % max;
  };
}

describe('history, reports, exports, audit and editions', () => {
  it('keeps player history private, links editions, seeds defending champion, and scopes reports', async () => {
    const manager = await account('Manager', ['player', 'tournament_organizer']);
    const outsider = await account('Outsider', ['player', 'tournament_organizer']);
    const player = await account('Champion');
    const opponent = await account('Opponent');
    const currentOpponent = await account('Current');
    const now = new Date();

    const previous = await models.tournaments.create({
      organizerId: manager.user._id, name: 'TEST DATA - Previous edition', status: 'completed',
      startsAt: now, endsAt: now, completedAt: now,
    });
    await models.tournament_organizers.create({ tournamentId: previous._id, userId: manager.user._id, role: 'main', status: 'active' });
    const previousCategory = await models.tournament_categories.create({
      tournamentId: previous._id, type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 8,
      format: 'single_elimination', drawStatus: 'locked',
    });
    const [previousEntry, opponentEntry] = await models.tournament_registrations.create([
      {
        tournamentId: previous._id, categoryId: previousCategory._id, playerIds: [player.user._id],
        registeredBy: player.user._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-TEST001',
        teamName: 'TEST Club',
      },
      {
        tournamentId: previous._id, categoryId: previousCategory._id, playerIds: [opponent.user._id],
        registeredBy: opponent.user._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-TEST002',
        teamName: 'Other TEST Club',
      },
    ]);
    await models.tournament_categories.updateOne({ _id: previousCategory._id }, { $set: {
      'results.completedAt': now,
      'results.source': 'knockout',
      'results.championRegistrationId': previousEntry._id,
      'results.championPlayerIds': [player.user._id],
      'results.championName': 'Champion TEST',
      'results.championTeam': 'TEST Club',
      'results.placementOrder': [
        { rank: 1, registrationId: previousEntry._id, name: 'Champion TEST', team: 'TEST Club' },
        { rank: 2, registrationId: opponentEntry._id, name: 'Opponent TEST', team: 'Other TEST Club' },
      ],
    } });
    await models.matches.create({
      tournamentId: previous._id, categoryId: previousCategory._id, stage: 'knockout', roundNo: 1, position: 1,
      round: 'Final', gameNumber: 1, matchNumber: 'G1', entryA: previousEntry._id, entryB: opponentEntry._id,
      registrationIds: [previousEntry._id, opponentEntry._id], status: 'completed', outcomeType: 'NORMAL',
      winnerRegistrationId: previousEntry._id, score: { sets: [{ a: 21, b: 15 }] },
    });

    const current = await models.tournaments.create({
      organizerId: manager.user._id, name: 'TEST DATA - Current edition', status: 'ongoing',
      startsAt: now, endsAt: new Date(+now + 86400000),
    });
    await models.tournament_organizers.create({ tournamentId: current._id, userId: manager.user._id, role: 'main', status: 'active' });
    const currentCategory = await models.tournament_categories.create({
      tournamentId: current._id, type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 8,
      format: 'single_elimination', drawStatus: 'draft',
    });
    const [defender] = await models.tournament_registrations.create([
      {
        tournamentId: current._id, categoryId: currentCategory._id, playerIds: [player.user._id],
        registeredBy: player.user._id, status: 'active', paymentStatus: 'paid', amount: 500,
        entryCode: 'ENT-TEST003', teamName: 'TEST Club',
      },
      {
        tournamentId: current._id, categoryId: currentCategory._id, playerIds: [currentOpponent.user._id],
        registeredBy: currentOpponent.user._id, status: 'active', paymentStatus: 'paid', amount: 500,
        entryCode: 'ENT-TEST004', teamName: 'Other TEST Club',
      },
    ]);
    await models.payments.create({
      userId: player.user._id, type: 'tournament', registrationId: defender._id, amount: 500,
      currency: 'PHP', method: 'gcash', status: 'paid', providerReference: 'TEST-REF-1',
      confirmedAt: now, createdAt: now,
    });
    await models.tournament_registrations.create({
      tournamentId: current._id, categoryId: currentCategory._id, playerIds: [opponent.user._id],
      registeredBy: opponent.user._id, status: 'under_review', paymentStatus: 'unpaid', amount: 500,
      entryCode: 'ENT-TEST005', teamName: 'Other TEST Club',
    });

    const editions = createEditionsService(models);
    const link = await editions.link(manager.user, current._id, { previousEditionId: previous._id });
    assert.equal(String(link.seriesId), String(previous._id));
    assert.equal(link.editionNumber, 2);
    const laterInSeries = await models.tournaments.create({
      organizerId: manager.user._id, name: 'TEST DATA - Descendant edition', status: 'completed',
      seriesId: previous._id, editionNumber: 3, startsAt: now, endsAt: now,
    });
    await models.tournament_organizers.create({ tournamentId: laterInSeries._id, userId: manager.user._id, role: 'main', status: 'active' });
    await assert.rejects(
      editions.link(manager.user, current._id, { previousEditionId: laterInSeries._id }),
      error => error.status === 409,
    );
    const linkedCurrent = await models.tournaments.findById(current._id).lean();
    assert.equal(String(await defendingChampionKey(models, linkedCurrent, currentCategory)), String(player.user._id));

    const randomInteger = seededRandomInteger(FIXED_SEED);
    await createDrawsService(models, connection, { randomInteger }).generate(manager.user, current._id, currentCategory._id, { drawRevision: 0 });
    assert.equal((await models.tournament_registrations.findById(defender._id).lean()).seed, 1);

    const history = createHistoryService(models);
    const publicRecord = await history.record(outsider.user, player.user._id, { page: 1, limit: 10 });
    assert.deepEqual(publicRecord.summary, { tournaments: 1, entries: 1, wins: 1, losses: 0 });
    assert.equal(publicRecord.data[0].matches[0].games[0], '21-15');
    const publicJson = JSON.stringify(publicRecord);
    assert.ok(!publicJson.includes(String(player.user._id)));
    assert.ok(!publicJson.includes(String(previousEntry._id)));
    assert.ok(!publicJson.includes(player.user.email));
    assert.ok(!publicJson.includes('+639170000000'));
    assert.equal((await history.list(player.user, { page: 1, limit: 10 })).meta.total, 2);
    assert.equal((await history.matches(player.user, previous._id, previousCategory._id, { page: 1, limit: 10 })).data.length, 1);

    const reports = createReportsService(models);
    const report = await reports.report(manager.user, current._id);
    assert.equal(report.totals.net, 500);
    assert.equal(report.totals.paid, 2);
    assert.equal(report.totals.unpaid, 0);
    await manager.agent.get(`/api/tournaments/${current._id}/report`).expect(200);
    await manager.agent.get(`/api/tournaments/${current._id}/exports/masterlist`).expect(200);
    await manager.agent.get(`/api/tournaments/${current._id}/audit`).expect(200);
    await outsider.agent.get(`/api/tournaments/${current._id}/report`).expect(403);
    await outsider.agent.get(`/api/players/${player.user._id}/record`).expect(200);
    await assert.rejects(reports.report(outsider.user, current._id), error => error.status === 403);
    assert.equal((await reports.dashboard(outsider.user)).tournaments.length, 0);

    const masterlist = await reports.exportCsv(manager.user, current._id, 'masterlist');
    assert.match(masterlist.csv, /ENT-TEST003/);
    assert.doesNotMatch(masterlist.csv, /ENT-TEST005/);
    assert.match(masterlist.csv, /test-history-/);
    assert.match(masterlist.csv, /\+639170000000/);
    const payments = await reports.exportCsv(manager.user, current._id, 'payments');
    assert.match(payments.csv, /TEST-REF-1/);
    const results = await reports.exportCsv(manager.user, previous._id, 'results');
    assert.match(results.csv, /21-15/);
    assert.equal(await models.admin_audit.countDocuments({ action: { $in: ['export_masterlist', 'export_payments', 'export_results'] } }), 4);
    await assert.rejects(reports.audit(outsider.user, current._id, { page: 1, limit: 20 }), error => error.status === 403);

    await models.admin_audit.create([{
      actorId: manager.user._id, targetId: current._id, targetType: 'tournament', action: 'umpire_code_generated',
      reason: 'Test code redaction', before: '', after: JSON.stringify({ code: '123456', codeSalt: 'secret-salt', codeHash: 'secret-hash' }),
    }]);
    const audit = await reports.audit(manager.user, current._id, { page: 1, limit: 20 });
    assert.match(audit.data[0].after, /\[redacted\]/);
    assert.doesNotMatch(audit.data[0].after, /123456|secret-salt|secret-hash/);
  });

  it('requires sign-in for tournament history, reports and tournament routes', async () => {
    for (const path of [
      '/api/tournaments', '/api/tournaments/000000000000000000000001',
      '/api/history/tournaments', '/api/players/me/record',
      '/api/organizer/dashboard', '/api/tournaments/000000000000000000000001/report',
      '/api/tournaments/000000000000000000000001/audit',
    ]) await request(app).get(path).expect(401);
  });
  it('uses the documented pagination range for history and organizer registrations', async () => {
    const { agent } = await account('Manager', ['player', 'tournament_organizer']);
    for (const path of ['/api/history/tournaments', '/api/organizer/registrations']) {
      await agent.get(path).expect(200).expect(res => assert.equal(res.body.meta.limit, 20));
      await agent.get(path).query({ limit: 100 }).expect(200).expect(res => assert.equal(res.body.meta.limit, 100));
      await agent.get(path).query({ limit: 101 }).expect(400);
    }
  });

  it('caps court-code attempts per IP before authentication', async () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await request(app).post('/api/umpire/unlock').send({}).expect(401);
    }
    await request(app).post('/api/umpire/unlock').send({}).expect(429);
  });

  it('escapes whitespace-prefixed spreadsheet formulas', () => {
    assert.equal(csvCell(' =1+1'), '"\' =1+1"');
    assert.equal(csvCell('safe value'), '"safe value"');
  });

  it('redacts secret-like fields in shared activity audit writes', async () => {
    const manager = await account('Audit manager', ['tournament_organizer']);
    const tournament = await models.tournaments.create({
      organizerId: manager.user._id, name: 'TEST DATA - Audit', status: 'draft',
    });
    recordActivity(models, {
      actorId: manager.user._id, targetId: tournament._id, targetType: 'tournament',
      action: 'test_secret_redaction', after: JSON.stringify({ umpireCode: '123456', accessToken: 'private-token', codeGeneration: 2 }),
    });
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (await models.admin_audit.exists({ action: 'test_secret_redaction' })) break;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    const row = await models.admin_audit.findOne({ action: 'test_secret_redaction' }).lean();
    assert.match(row.after, /\[redacted\]/);
    assert.doesNotMatch(row.after, /123456|private-token/);
    assert.match(row.after, /"codeGeneration":2/);
  });
});
