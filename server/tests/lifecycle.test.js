// Full tournament lifecycle, end to end, on an in-memory test replica set only.
// Real API (supertest) for every player and manager step; real services for the two
// steps that need determinism the API cannot give: a seeded draw, and umpire scoring
// with a controlled clock. All data is marked "TEST DATA".

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createDrawsService } from '../src/services/draws.js';
import { createUmpiresService } from '../src/services/umpires.js';
import { identityKey, generateTournamentPlayerId } from '../src/services/verification.js';
import { manilaDateTime, manilaDayKey } from '../src/services/manila-time.js';

const config = {
  SESSION_SECRET: 'test-only-lifecycle-secret-1234567890',
  SESSION_MAX_AGE_MS: 3600000,
  CORS_ORIGIN: 'http://localhost:5173',
  COOKIE_SECURE: false,
  TRUST_PROXY: 1,
  BCRYPT_ROUNDS: 10,
  NODE_ENV: 'test',
};
const DAY = 86400000;
const PASSWORD = 'TEST-DATA-password-123';
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };
const PDF = { filename: 'TEST-DATA-document.pdf', contentType: 'application/pdf' };
const DOC = Buffer.from('%PDF-1.4 TEST DATA');
const stageFormat = { pointsPerGame:21,winBy:2,cap:30,gamesPerMatch:1,slotMinutes:20 };
const SCORING = {
  restRequired:false,youreNextMinutes:30,
  umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, startEarlyMinutes: 5 },
  walkoverPointCredit: { winnerPoints: 21, loserPoints: 0 },
};

let replica;
let connection;
let models;
let app;
let passwordHash;
let ip = 0;
const bugs = [];

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  const uri = replica.getUri('shuddle_lifecycle_test');
  // Guard: this test only ever runs against the in-memory server it just started.
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/shuddle_lifecycle_test/);
  connection = await mongoose.createConnection(uri, { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  app = await createApp({ connection, models, config });
  passwordHash = await bcrypt.hash(PASSWORD, 10);
}, { timeout: 180000 });

after(async () => {
  await connection?.close();
  await replica?.stop();
});

const seeded = seed => {
  let state = seed >>> 0;
  return max => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % max; };
};

async function login(email) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').set('X-Forwarded-For', `198.51.100.${ip += 1}`).send({ email, password: PASSWORD }).expect(200);
  return agent;
}

async function account(email, firstName, roles = ['player']) {
  const user = await models.users.create({ email, passwordHash, roles, status: 'active', profile: { firstName, lastName: 'TEST DATA' } });
  return { user, agent: await login(email) };
}

/** Real sign-up through the API, then a normal login. */
async function signUp(email, firstName) {
  await request(app).post('/api/auth/signup').set('X-Forwarded-For', `198.51.100.${ip += 1}`)
    .send({ firstName, lastName: 'TEST DATA', email, password: PASSWORD, role: 'player' }).expect(201);
  return { user: await models.users.findOne({ email }).lean(), agent: await login(email) };
}

async function readyProfile(player, { firstName, sex, team }) {
  await player.agent.patch('/api/profile').send({
    firstName, lastName: 'TEST DATA', middleInitial: 'M', suffix: 'Jr.', birthdate: '1996-05-10', sex, team, address: ADDRESS,
  }).expect(200);
  await player.agent.post('/api/profile/documents/valid_id').attach('file', DOC, PDF).expect(201);
  await player.agent.post('/api/profile/documents/birth_certificate').attach('file', DOC, PDF).expect(201);
  await player.agent.post('/api/profile/verification').send({
    firstName, lastName: 'TEST DATA', middleName: '', suffix: 'Jr.', birthdate: '1996-05-10', sex, address: ADDRESS,
    phone: '09171234567', team, birthdateConfirmed: true,
  }).expect(201);
  await models.users.updateOne({ _id: player.user._id }, { $set: {
    'profile.verificationStatus': 'verified',
    'profile.tournamentPlayerId': generateTournamentPlayerId(),
    'profile.identityKey': identityKey({ firstName, lastName: 'TEST DATA', birthdate: new Date('1996-05-10T00:00:00.000Z') }),
    'profile.verificationSubmittedAt': new Date(),
    'profile.verificationDecidedAt': new Date(),
  } });
  return player;
}

async function enter(player, tournamentId, categoryId) {
  const created = await player.agent.post(`/api/tournaments/${tournamentId}/entries`).send({ categoryId: String(categoryId) }).expect(201);
  return created.body.data._id;
}

async function approve(manager, entryId) {
  await manager.agent.patch(`/api/organizer/registrations/${entryId}`).send({ action: 'approve' }).expect(200);
}

async function pay(player, manager, entryId) {
  const entry = await models.tournament_registrations.findById(entryId).lean();
  await player.agent.post(`/api/entries/${entryId}/payment`)
    .field('reference', `TEST-${String(entryId).slice(-6)}`).field('method', 'gcash')
    .field('amountPaid', String(entry.amount)).field('confirmed', 'true')
    .attach('proof', Buffer.from('%PDF-1.4 TEST DATA proof'), { filename: 'TEST-DATA-proof.pdf', contentType: 'application/pdf' })
    .expect(201);
  const payment = await models.payments.findOne({ registrationId: entryId }).sort({ createdAt: -1 }).lean();
  await manager.agent.patch(`/api/organizer/payments/${payment._id}`).send({ action: 'confirm' }).expect(200);
}

async function createTournament(manager, name, now, overrides = {}) {
  const created = await manager.agent.post('/api/tournaments').send({
    name: `TEST DATA - ${name}`, venue: 'TEST DATA Sports Hall',
    description: 'TEST DATA - season tournament', rules: 'TEST DATA - standard rules',
    posterUrl: 'https://example.com/test-poster.png',
    startsAt: new Date(now + DAY), endsAt: new Date(now + 3 * DAY),
    registrationOpensAt: new Date(now - DAY), registrationClosesAt: new Date(now + DAY / 2),
    contactPerson: { name: 'TEST DATA Coach', phone: '+63 917 000 0000', email: 'coach@example.test' },
    payment: {
      gcashQrUrl: 'https://example.com/test-qr.png', bankDetails: 'TEST DATA Bank 0000',
      paymentDeadline: new Date(now + 2 * DAY), refundPolicyText: 'TEST DATA - full refund before the cutoff',
      withdrawalCutoff: new Date(now + DAY / 2),
    },
    ...overrides,
  }).expect(201);
  return created.body.data._id;
}

describe('tournament lifecycle (TEST DATA, in-memory database only)', () => {
  it('runs sign-up to history, reports and exports', async () => {
    const now = Date.now();
    const manager = await account('test-data-manager@example.test', 'Manager', ['player', 'tournament_organizer']);

    // ── Linked previous edition with a stored champion (defending-champion source) ──
    const previous = await models.tournaments.create({
      organizerId: manager.user._id, name: 'TEST DATA - City Open 2025', status: 'completed',
      startsAt: new Date(now - 400 * DAY), endsAt: new Date(now - 399 * DAY), completedAt: new Date(now - 399 * DAY),
    });
    await models.tournament_organizers.create({ tournamentId: previous._id, userId: manager.user._id, role: 'main', status: 'active' });

    // ── Players: two real sign-ups, the rest seeded accounts; all complete profiles + ID upload ──
    const teams = ['TEST Smash', 'TEST Smash', 'TEST Drop', 'TEST Drop', 'TEST Clear', 'TEST Clear', 'TEST Net', 'TEST Net'];
    const men = [];
    for (let index = 0; index < 10; index += 1) {
      const email = `test-data-man-${index + 1}@example.test`;
      const player = index < 2 ? await signUp(email, `Man${index + 1}`) : await account(email, `Man${index + 1}`);
      men.push(await readyProfile(player, { firstName: `Man${index + 1}`, sex: 'male', team: teams[index] ?? 'TEST Late' }));
    }
    const women = [];
    for (let index = 0; index < 3; index += 1) {
      const player = await account(`test-data-woman-${index + 1}@example.test`, `Woman${index + 1}`);
      women.push(await readyProfile(player, { firstName: `Woman${index + 1}`, sex: 'female', team: `TEST W${index + 1}` }));
    }
    const previousMens = await models.tournament_categories.create({
      tournamentId: previous._id, type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 16, format: 'single_elimination', drawStatus: 'locked',
    });
    // Placements name a real entry; the champion's players and name are read through it.
    const previousChampion = await models.tournament_registrations.create({
      tournamentId: previous._id, categoryId: previousMens._id, playerIds: [men[5].user._id], registeredBy: men[5].user._id,
      status: 'active', amount: 500, teamName: 'TEST Clear', createdAt: new Date(now - 420 * DAY),
    });
    await models.tournament_categories.updateOne({ _id: previousMens._id }, { $set: { results: {
      completedAt: new Date(now - 399 * DAY), source: 'knockout',
      championRegistrationId: previousChampion._id, championPlayerIds: [men[5].user._id],
      championName: 'Man6 TEST DATA', championTeam: 'TEST Clear', thirdRegistrationIds: [], thirdNames: [],
      placementOrder: [{ rank: 1, registrationId: previousChampion._id }],
    } } });

    // ── Tournament setup, edition link, scoring settings, publish ──
    const tournamentId = await createTournament(manager, 'City Open 2026', now);
    await manager.agent.patch(`/api/tournaments/${tournamentId}/edition`).send({ previousEditionId: String(previous._id) }).expect(200);
    const mens = (await manager.agent.post(`/api/tournaments/${tournamentId}/categories`).send({
      stageFormats:{bracket:stageFormat,knockout:stageFormat},
      type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 16, format: 'group_then_knockout',
      numGroups: 2, qualifyPerGroup: 2, knockoutStartAt: 'semis', citySeparation: true,
    }).expect(201)).body.data;
    const womens = (await manager.agent.post(`/api/tournaments/${tournamentId}/categories`).send({
      stageFormats:{bracket:stageFormat,knockout:stageFormat},
      type: 'singles', gender: 'womens', entryFee: 400, slotLimit: 8, format: 'round_robin',
    }).expect(201)).body.data;
    await manager.agent.patch(`/api/tournaments/${tournamentId}/scoring-settings`).send(SCORING).expect(200);
    await manager.agent.patch(`/api/tournaments/${tournamentId}`).send({ status: 'open' }).expect(200);

    // ── Entries, review, payment (9 men incl. one who withdraws; 3 women; 1 late man approved, unpaid) ──
    const menEntries = [];
    for (const player of men.slice(0, 9)) {
      const entryId = await enter(player, tournamentId, mens._id);
      await approve(manager, entryId);
      await pay(player, manager, entryId);
      menEntries.push(entryId);
    }
    const lateEntryId = await enter(men[9], tournamentId, mens._id);
    await approve(manager, lateEntryId);
    const womenEntries = [];
    for (const player of women) {
      const entryId = await enter(player, tournamentId, womens._id);
      await approve(manager, entryId);
      await pay(player, manager, entryId);
      womenEntries.push(entryId);
    }
    assert.equal(await models.tournament_registrations.countDocuments({ tournamentId, status: 'active' }), 12);

    // ── Withdrawal BEFORE the lock: slot released, refund queued and recorded ──
    const withdrawn = await men[8].agent.post(`/api/entries/${menEntries[8]}/withdraw`).send({ reason: 'injury_illness' }).expect(200);
    assert.equal(withdrawn.body.data.mode, 'withdrawn');
    assert.equal(withdrawn.body.data.slotReleased, true);
    const earlyRefund = await models.refunds.findOne({ registrationId: menEntries[8] }).lean();
    await manager.agent.patch(`/api/organizer/refunds/${earlyRefund._id}`)
      .field('decision', 'refunded').field('amount', '500').field('reference', 'TEST-REFUND-1').expect(200);
    await manager.agent.patch(`/api/organizer/refunds/${earlyRefund._id}`).field('decision', 'denied').field('note', 'again').expect(409);

    // ── Close registration, seeded draw with separation and the defending champion, lock ──
    await manager.agent.patch(`/api/tournaments/${tournamentId}`).send({ status: 'closed' }).expect(200);
    const draws = createDrawsService(models, connection, { randomInteger: seeded(0x5EED2026) });
    const managerUser = await models.users.findById(manager.user._id).lean();
    const generated = await draws.generate(managerUser, tournamentId, mens._id, { drawRevision: 0 });
    assert.ok(generated.warnings.some(warning => /Defending champion Man6/.test(warning)), generated.warnings.join(' | '));
    const championEntry = await models.tournament_registrations.findOne({ categoryId: mens._id, playerIds: men[5].user._id }).lean();
    assert.equal(championEntry.seed, 1);
    await draws.generate(managerUser, tournamentId, womens._id, { drawRevision: 0 });
    for (const category of [mens, womens]) {
      await manager.agent.post(`/api/tournaments/${tournamentId}/categories/${category._id}/draw/lock`).send({ drawRevision: 1, confirm: true }).expect(200);
    }
    const groupMatches = await models.matches.find({ categoryId: mens._id, stage: 'group' }).lean();
    const groupEntries = key => [...new Set(groupMatches.filter(match => match.groupKey === key).flatMap(match => [String(match.entryA), String(match.entryB)]))].sort();
    const registrations = await models.tournament_registrations.find({ categoryId: mens._id }).lean();
    const teamOf = entryId => registrations.find(entry => String(entry._id) === entryId).teamName;
    for (const key of ['A', 'B']) {
      const members = groupEntries(key);
      assert.equal(members.length, 4);
      assert.equal(new Set(members.map(teamOf)).size, 4, `team separation in Bracket ${key}`);
    }

    // ── Late entry: paid after the lock, left out of the draw and refunded ──
    await pay(men[9], manager, lateEntryId);
    const drawView = (await manager.agent.get(`/api/tournaments/${tournamentId}/categories/${mens._id}/draw`).expect(200)).body.data;
    assert.ok(drawView.entries.some(entry => entry.name === 'Man1 TEST DATA Jr.'));
    assert.equal(drawView.lateEntries, 1);
    await manager.agent.post(`/api/organizer/registrations/${lateEntryId}/late-entry`).send({ action: 'refund' }).expect(200);
    assert.equal((await models.tournament_registrations.findById(lateEntryId).lean()).refundStatus, 'refund_pending');

    // ── Withdrawal AFTER the lock (women's round robin): walkovers are automatic ──
    const autoWalkovers = await women[2].agent.post(`/api/entries/${womenEntries[2]}/withdraw`).send({ reason: 'cannot_attend' }).expect(200);
    assert.equal(autoWalkovers.body.data.walkovers, 2);
    await manager.agent.post(`/api/organizer/withdrawals/${womenEntries[2]}/walkovers`).send({}).expect(403);

    // ── Schedule: court, generate, publish ──
    const day = manilaDayKey(new Date(now + DAY));
    await manager.agent.post(`/api/tournaments/${tournamentId}/schedule/courts`).send({
      name: 'TEST Court 1', windows: [{ date: day, startTime: '08:00', endTime: '23:00' }], scheduleRevision: 0,
    }).expect(201);
    await manager.agent.post(`/api/tournaments/${tournamentId}/schedule/generate`).send({ scheduleRevision: 1 }).expect(200);
    await manager.agent.post(`/api/tournaments/${tournamentId}/schedule/publish`).send({ scheduleRevision: 2 }).expect(200);
    await manager.agent.patch(`/api/tournaments/${tournamentId}`).send({ status: 'ongoing' }).expect(200);

    // ── Umpire: invite, accept, unlock with the court code; scoring uses a controlled clock ──
    const cards = (await men[0].agent.get('/api/my/matches').expect(200)).body.data.data;
    assert.ok(cards.some(match => match.sides.some(side => side.rosterNames.includes('TEST DATA, Man1 M. Jr.'))));
    const live = (await men[0].agent.get('/api/matches/' + cards[0].id + '/live').expect(200)).body.data;
    assert.ok(live.sides.some(side => side.names.includes('Man1 TEST DATA Jr.')));
    const schedule = (await men[0].agent.get('/api/tournaments/' + tournamentId + '/schedule/player?limit=100').expect(200)).body;
    assert.match(JSON.stringify(schedule.data), /TEST DATA, Man1 M\. Jr\./);
    const umpire = await account('test-data-umpire@example.test', 'Umpire');
    const court = await models.tournament_courts.findOne({ tournamentId }).lean();
    let clock = manilaDateTime(day, '08:00');
    const umpires = createUmpiresService(models, connection, { now: () => clock });
    const invite = await umpires.invite(managerUser, tournamentId, { tournamentCourtId: court._id, playerId: umpire.user._id, day, confirmEliminated: false });
    await umpires.accept(umpire.user, invite.assignment.id);
    await umpires.unlock(umpire.user, { assignmentId: invite.assignment.id, name: 'Umpire TEST DATA', code: invite.code });
    const assignmentId = invite.assignment.id;
    // Only the umpire the organizer designated for a match may score it.
    const designate = matchId => models.matches.updateOne({ _id: matchId }, { $set: { designatedUmpireAssignmentId: assignmentId } });
    async function recordResult(matchId,winnerId,loserPoints,path='result',extra={},expectedStatus=200) {
      await designate(matchId);
      const match=await models.matches.findById(matchId).lean();
      clock=match.scheduledAt ?? clock;
      const game=String(match.entryA)===String(winnerId) ? {a:21,b:loserPoints} : {a:loserPoints,b:21};
      try {
        const data=await umpires.umpireResult(umpire.user,matchId,{assignmentId,expectedSequence:match.scoreSequence ?? 0,
          outcomeType:'NORMAL',games:[game],...extra},{correction:path==='correction'});
        assert.equal(expectedStatus,200);
        return {status:200,body:{data}};
      } catch(error) {
        assert.equal(error.status,expectedStatus,error.stack);
        return {status:error.status,body:{error}};
      }
    }
    await manager.agent.post(`/api/organizer/matches/${mens._id}/result`).send({}).expect(404);
    await manager.agent.patch(`/api/organizer/matches/${mens._id}/correction`).send({}).expect(404);
    const scoreByUmpire = async (matchId, winnerId, loserPoints) => {
      await designate(matchId);
      let match = await models.matches.findById(matchId).lean();
      clock = match.scheduledAt;
      match = (await umpires.startMatch(umpire.user, assignmentId, matchId, match.scoreSequence ?? 0)).match;
      const [a, b] = await Promise.all([match.entryA, match.entryB].map(entryId => models.tournament_registrations.findById(entryId).lean()));
      match = await umpires.coinToss(umpire.user, matchId, assignmentId, match.scoreSequence, {
        serverSide: 'A', serverPlayerId: String(a.playerIds[0]), receiverPlayerId: String(b.playerIds[0]), endA: 'near',
      });
      const winnerSide = String(match.entryA) === String(winnerId) ? 'A' : 'B';
      const loserSide = winnerSide === 'A' ? 'B' : 'A';
      const award = async side => {
        match = await umpires.point(umpire.user, matchId, assignmentId, match.scoreSequence, side);
        if (['interval', 'change_ends'].includes(match.scoreState.prompt)) {
          match = await umpires.resolvePrompt(umpire.user, matchId, assignmentId, match.scoreSequence);
        }
      };
      for (let point = 0; point < loserPoints; point += 1) await award(loserSide);
      for (let point = 0; point < 21; point += 1) await award(winnerSide);
      return umpires.complete(umpire.user, matchId, assignmentId, match.scoreSequence);
    };

    // ── Bracket stage with a three-way tie broken by point difference (no registration fallback) ──
    // Per bracket: e0 beats e1 21-19, e1 beats e2 21-10, e2 beats e0 21-15, everyone beats e3 21-10.
    // Point difference: e1 +20, e0 +7, e2 +6 → order e1, e0, e2, e3.
    const expectedOrder = {};
    for (const key of ['A', 'B']) {
      const [e0, e1, e2, e3] = groupEntries(key);
      expectedOrder[key] = [e1, e0, e2, e3];
      const plan = [[e0, e1, 19], [e1, e2, 10], [e2, e0, 15], [e0, e3, 10], [e1, e3, 10], [e2, e3, 10]];
      for (const [winner, loser, loserPoints] of plan) {
        const match = groupMatches.find(item => item.groupKey === key
          && [String(item.entryA), String(item.entryB)].sort().join() === [winner, loser].sort().join());
        if (key === 'A' && winner === e0 && loser === e1) await scoreByUmpire(match._id, winner, loserPoints);
        else await recordResult(match._id, winner, loserPoints);
      }
    }
    const standings = (await manager.agent.get(`/api/tournaments/${tournamentId}/categories/${mens._id}/results`).expect(200)).body.data;
    for (const bracket of standings.brackets) {
      assert.ok(bracket.standings.every(row => row.name.endsWith(' Jr.')));
      assert.equal(bracket.complete, true);
      assert.deepEqual(bracket.standings.map(row => row.entryId), expectedOrder[bracket.key], `Bracket ${bracket.key} ranking`);
      assert.ok(bracket.standings.every(row => !row.rankedByRegistration));
    }

    // ── Advancement: crossing pattern A1 v B2, B1 v A2; umpire scores a knockout match ──
    const semis = await models.matches.find({ categoryId: mens._id, stage: 'knockout', roundNo: 1 }).sort({ position: 1 }).lean();
    const qualifiers = new Set([expectedOrder.A[0], expectedOrder.A[1], expectedOrder.B[0], expectedOrder.B[1]]);
    assert.deepEqual(new Set(semis.flatMap(match => [String(match.entryA), String(match.entryB)])), qualifiers);
    for (const semi of semis) {
      const groupsOf = [semi.entryA, semi.entryB].map(entryId => expectedOrder.A.includes(String(entryId)) ? 'A' : 'B');
      assert.notEqual(groupsOf[0], groupsOf[1], 'same-bracket qualifiers never meet in round one');
    }
    await scoreByUmpire(semis[0]._id, semis[0].entryA, 15);
    await recordResult(semis[1]._id, semis[1].entryA, 12);
    let final = await models.matches.findOne({ categoryId: mens._id, stage: 'knockout', roundNo: 2 }).lean();
    assert.equal(String(final.entryA), String(semis[0].entryA));
    await recordResult(final._id, final.entryA, 17);

    // ── Score correction after the final was played: the result is final ──
    const blocked = await recordResult(semis[0]._id, semis[0].entryB, 18, 'correction', {}, 409);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.error.code, 'CORRECTION_WINDOW_CLOSED');

    // ── Women's round robin completes with the walkovers ──
    const womensOpen = await models.matches.findOne({ categoryId: womens._id, status: 'scheduled' }).lean();
    await recordResult(womensOpen._id, womensOpen.entryA, 11);

    // ── Final placements and completion ──
    const mensResults = await models.tournament_categories.findById(mens._id).lean();
    assert.equal(String(mensResults.results.championRegistrationId), String(final.entryA));
    assert.equal(String(mensResults.results.runnerUpRegistrationId), String(final.entryB));
    assert.equal(mensResults.results.thirdRegistrationIds.length, 2);
    assert.ok((await models.tournament_categories.findById(womens._id).lean()).results.completedAt);
    await manager.agent.post(`/api/tournaments/${tournamentId}/complete`).send({}).expect(200);
    await recordResult(final._id, final.entryA, 10, 'correction', {}, 410);

    // ── History, player record, report, exports, audit ──
    const champion = registrations.find(entry => String(entry._id) === String(final.entryA));
    const championPlayer = men.find(player => String(player.user._id) === String(champion.playerIds[0]));
    const history = (await championPlayer.agent.get('/api/history/tournaments').expect(200)).body;
    const current = history.data.find(item => item.id === String(tournamentId));
    assert.match(JSON.stringify(current), /TEST DATA Jr\./);
    assert.equal(current.series.edition, 2);
    assert.equal(current.series.id, String(previous._id));
    const record = (await championPlayer.agent.get('/api/players/me/record').expect(200)).body;
    assert.equal(record.data.find(item => item.tournament.id === String(tournamentId)).placement.label, 'Champion');
    const publicView = (await women[0].agent.get(`/api/tournaments/${tournamentId}/categories/${mens._id}/results`).expect(200)).body.data;
    assert.match(JSON.stringify(publicView.knockout.rounds), /TEST DATA Jr\./);
    assert.ok(publicView.brackets.every(bracket => bracket.standings.every(row => row.entryId === undefined)));

    const report = (await manager.agent.get(`/api/tournaments/${tournamentId}/report`).expect(200)).body.data;
    assert.equal(report.totals.categoriesCompleted, 2);
    assert.equal(report.totals.refunded, 500);
    assert.equal(report.totals.collected, 9 * 500 + 3 * 400 + 500);
    assert.equal(report.totals.net, report.totals.collected - 500);
    const masterlist = await manager.agent.get(`/api/tournaments/${tournamentId}/exports/masterlist`).expect(200);
    assert.match(masterlist.text, /Man1 TEST DATA Jr\./);
    assert.doesNotMatch(masterlist.text, /profile.pictures|avatarUrl|data:image/i);
    assert.match(masterlist.text, /Entry code/);
    assert.match(masterlist.text, /test-data-man-1@example\.test/);
    assert.doesNotMatch(masterlist.text, /proof|valid_id|\.pdf/i);
    await manager.agent.get(`/api/tournaments/${tournamentId}/exports/payments`).expect(200);
    const results = await manager.agent.get(`/api/tournaments/${tournamentId}/exports/results`).expect(200);
    assert.match(results.text, /TEST DATA Jr\./);
    assert.match(results.text, /placement/);
    const outsider = await account('test-data-outsider@example.test', 'Outsider', ['player', 'tournament_organizer']);
    await outsider.agent.get(`/api/tournaments/${tournamentId}/exports/masterlist`).expect(403);
    await men[0].agent.get(`/api/tournaments/${tournamentId}/exports/masterlist`).expect(403);
    const audit = (await manager.agent.get(`/api/tournaments/${tournamentId}/audit?limit=100`).expect(200)).body;
    assert.ok(audit.data.some(row => row.action === 'export_masterlist'));
    assert.ok(audit.data.every(row => !/codeHash|codeSalt/.test(`${row.before}${row.after}`) || /\[redacted\]/.test(`${row.before}${row.after}`)));

    // ── Postponed tournament: new dates, entry stays, players notified ──
    const postponedId = await createTournament(manager, 'Postponed Cup', now);
    const postponedCategory = (await manager.agent.post(`/api/tournaments/${postponedId}/categories`).send({
      type: 'singles', gender: 'mens', entryFee: 300, slotLimit: 8, format: 'single_elimination',
    }).expect(201)).body.data;
    await manager.agent.patch(`/api/tournaments/${postponedId}`).send({ status: 'open' }).expect(200);
    const postponedEntry = await enter(men[0], postponedId, postponedCategory._id);
    await approve(manager, postponedEntry);
    await pay(men[0], manager, postponedEntry);
    await manager.agent.post(`/api/tournaments/${postponedId}/postpone`).send({
      startsAt: new Date(now + 30 * DAY).toISOString(), endsAt: new Date(now + 31 * DAY).toISOString(), reason: 'TEST DATA weather',
    }).expect(200);
    assert.equal((await models.tournaments.findById(postponedId).lean()).status, 'postponed');
    assert.equal((await models.tournament_registrations.findById(postponedEntry).lean()).status, 'active');
    assert.ok(await models.notifications.exists({ userId: men[0].user._id, title: 'Tournament postponed' }));

    // ── Cancelled tournament: paid entry to the refund queue, refund recorded ──
    const cancelledId = await createTournament(manager, 'Cancelled Cup', now);
    const cancelledCategory = (await manager.agent.post(`/api/tournaments/${cancelledId}/categories`).send({
      type: 'singles', gender: 'mens', entryFee: 250, slotLimit: 8, format: 'single_elimination',
    }).expect(201)).body.data;
    await manager.agent.patch(`/api/tournaments/${cancelledId}`).send({ status: 'open' }).expect(200);
    const cancelledEntry = await enter(men[1], cancelledId, cancelledCategory._id);
    await approve(manager, cancelledEntry);
    await pay(men[1], manager, cancelledEntry);
    const confirmCancel = await manager.agent.post(`/api/tournaments/${cancelledId}/cancel`).send({ reason: 'TEST DATA venue closed' }).expect(409);
    assert.equal(confirmCancel.body.error.details.paidEntries, 1);
    await manager.agent.post(`/api/tournaments/${cancelledId}/cancel`).send({ reason: 'TEST DATA venue closed', confirm: true }).expect(200);
    const cancelRefund = await models.refunds.findOne({ registrationId: cancelledEntry }).lean();
    assert.equal(cancelRefund.source, 'tournament_cancelled');
    await manager.agent.patch(`/api/organizer/refunds/${cancelRefund._id}`)
      .field('decision', 'refunded').field('amount', '250').field('reference', 'TEST-REFUND-2').expect(200);
    assert.equal((await models.tournament_registrations.findById(cancelledEntry).lean()).refundStatus, 'refunded');

    assert.deepEqual(bugs, []);
  }, { timeout: 300000 });
});
