import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createDrawsService } from '../src/services/draws.js';
import { createSchedulingService } from '../src/services/scheduling.js';
import { createUmpiresService } from '../src/services/umpires.js';
import { createResultsService } from '../src/services/results.js';
import { manilaDateTime, manilaDayKey } from '../src/services/manila-time.js';

let replica;
let connection;
let models;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_pickleball_umpire_test'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
}, { timeout: 180000 });

beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
});

after(async () => {
  await connection?.close();
  await replica?.stop();
});

let accountCounter = 0;
const account = ({ firstName, lastName, manager = false }) => {
  accountCounter += 1;
  return models.users.create({
    email: `TEST-PICKLEBALL-${accountCounter}@example.test`, passwordHash: 'test-only',
    profile: { firstName, lastName }, roles: manager ? ['player', 'tournament_organizer'] : ['player'], status: 'active',
  });
};

// Small 5-point games keep the test short; the engine treats every target the same way.
const shortGame = { pointsPerGame: 5, winBy: 2, cap: 99, gamesPerMatch: 1, slotMinutes: 20 };

async function pickleballFlow({ pickleballRules = { timeoutsPerGame: 1 }, format = 'single_elimination', pairs = 4 } = {}) {
  const day = manilaDayKey(new Date());
  const clock = manilaDateTime(day, '10:00');
  const manager = await account({ firstName: 'Pickle', lastName: 'Manager', manager: true });
  const umpireUser = await account({ firstName: 'Court', lastName: 'Umpire' });
  const tournament = await models.tournaments.create({
    organizerId: manager._id, name: `TEST DATA - Pickleball ${day}`, status: 'ongoing', sport: 'pickleball', pickleballRules,
    startsAt: manilaDateTime(day, '00:00'), endsAt: manilaDateTime(day, '23:00'),
    scoringSettings: { youreNextMinutes: 30, umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, startEarlyMinutes: 5 } },
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active' });
  const doubles = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'doubles', gender: 'mixed', entryFee: 500, slotLimit: 8,
    format, drawStatus: 'draft', stageFormats: { bracket: shortGame, knockout: shortGame },
  });
  for (let index = 0; index < pairs; index += 1) {
    const pair = await Promise.all([
      account({ firstName: `Pair${index + 1}A`, lastName: 'TEST' }),
      account({ firstName: `Pair${index + 1}B`, lastName: 'TEST' }),
    ]);
    await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: doubles._id, playerIds: pair.map(player => player._id),
      registeredBy: pair[0]._id, status: 'active', paymentStatus: 'paid', entryCode: `ENT-P${String(index + 1).padStart(5, '0')}`,
    });
  }
  const court = await models.tournament_courts.create({
    tournamentId: tournament._id, name: 'TEST PICKLEBALL COURT', status: 'active',
    windows: [{ startAt: manilaDateTime(day, '00:00'), endAt: manilaDateTime(day, '23:59') }],
  });
  const draws = createDrawsService(models, connection, { randomInteger: () => 0 });
  await draws.generate(manager, tournament._id, doubles._id, { drawRevision: 0 });
  await draws.lock(manager, tournament._id, doubles._id, { drawRevision: 1, confirm: true });
  const scheduling = createSchedulingService(models, connection);
  await scheduling.generate(manager, tournament._id, 0);
  await scheduling.publish(manager, tournament._id, 1);
  const umpireService = createUmpiresService(models, connection, { now: () => clock });
  const invitation = await umpireService.invite(manager, tournament._id, {
    tournamentCourtId: court._id, playerId: umpireUser._id, day, confirmEliminated: false,
  });
  const assignmentId = invitation.assignment.id;
  await umpireService.accept(umpireUser, assignmentId);
  const firstMatch = await models.matches.findOne({ categoryId: doubles._id, entryA: { $ne: null }, entryB: { $ne: null } })
    .sort({ scheduledAt: 1 }).lean();
  await umpireService.assignMatchUmpire(manager, tournament._id, firstMatch._id, { assignmentId });
  const dashboard = await umpireService.unlock(umpireUser, { assignmentId, name: 'Court Umpire', code: invitation.code });
  return { umpireService, umpireUser, assignmentId, dashboard, firstMatch, tournament, doubles, manager };
}

// Service calls return Mongoose documents; compare plain values, not the subdocuments.
const plainGame = match => ({ a: match.scoreState.games[0].a, b: match.scoreState.games[0].b });

async function startDoubles(flow) {
  const { umpireService, umpireUser, assignmentId, firstMatch } = flow;
  const started = await umpireService.startMatch(umpireUser, assignmentId, firstMatch._id, 0);
  const [entryA, entryB] = await Promise.all([
    models.tournament_registrations.findById(firstMatch.entryA).lean(),
    models.tournament_registrations.findById(firstMatch.entryB).lean(),
  ]);
  const match = await umpireService.coinToss(umpireUser, firstMatch._id, assignmentId, started.match.scoreSequence, {
    serverSide: 'A', serverPlayerId: String(entryA.playerIds[0]), receiverPlayerId: String(entryB.playerIds[0]), endA: 'near',
  });
  return { match, entryA, entryB };
}

describe('pickleball umpire scoring through the shared umpire flow', () => {
  it('scores side-out doubles, tracks timeouts, undoes and completes the match', async () => {
    const flow = await pickleballFlow();
    const { umpireService, umpireUser, assignmentId } = flow;
    assert.equal(flow.dashboard.sport, 'pickleball');
    assert.deepEqual(flow.dashboard.pickleballRules, { rallyScoring: false, timeoutsPerGame: 1 });

    let { match } = await startDoubles(flow);
    assert.equal(match.scoreState.serverNumber, 2, 'doubles opens at 0-0-2');
    const rally = side => umpireService.point(umpireUser, match._id, assignmentId, match.scoreSequence, side);

    match = await rally('B');
    assert.deepEqual(plainGame(match), { a: 0, b: 0 }, 'receiving side cannot score in side-out');
    assert.equal(match.scoreState.serverSide, 'B');
    assert.equal(match.scoreState.serverNumber, 1);

    match = await umpireService.timeout(umpireUser, match._id, assignmentId, match.scoreSequence, 'A');
    assert.equal(match.scoreState.timeoutsUsed.A, 1);
    await assert.rejects(umpireService.timeout(umpireUser, match._id, assignmentId, match.scoreSequence, 'A'),
      error => error.status === 422 && /No timeouts left/.test(error.message));
    match = await umpireService.undo(umpireUser, match._id, assignmentId, match.scoreSequence);
    assert.equal(match.scoreState.timeoutsUsed.A, 0, 'undo reverses the last timeout');

    match = await rally('B');
    assert.deepEqual(plainGame(match), { a: 0, b: 1 });
    for (let i = 0; i < 4; i += 1) match = await rally('B');
    assert.equal(match.scoreState.matchWinnerSide, 'B');
    const completed = await umpireService.complete(umpireUser, match._id, assignmentId, match.scoreSequence);
    assert.equal(completed.outcomeType, 'NORMAL');
    assert.deepEqual(completed.score.sets.map(({ a, b }) => ({ a, b })), [{ a: 0, b: 5 }]);
    assert.equal(String(completed.winnerRegistrationId), String(flow.firstMatch.entryB));
    assert.equal(await models.score_events.countDocuments({ matchId: match._id, action: 'timeout' }), 1);

    const live = await umpireService.liveMatch(umpireUser, match._id);
    assert.equal(live.sport, 'pickleball');
    assert.equal(live.serve.call, '5-0-1');
    assert.ok(!('serverPlayerId' in live.serve), 'public live view hides player ids');
  });

  it('rejects an 11-10 style result from manual entry', async () => {
    const flow = await pickleballFlow();
    const { umpireService, umpireUser, assignmentId } = flow;
    const { match } = await startDoubles(flow);
    await assert.rejects(umpireService.umpireResult(umpireUser, match._id, {
      assignmentId, expectedSequence: match.scoreSequence, outcomeType: 'NORMAL', games: [{ a: 5, b: 4 }],
    }), error => error.status === 422 && /valid winning score/.test(error.message));
  });

  it('applies rally scoring when the tournament enables it', async () => {
    const flow = await pickleballFlow({ pickleballRules: { rallyScoring: true } });
    let { match } = await startDoubles(flow);
    assert.equal(match.scoreState.serverNumber, null);
    match = await flow.umpireService.point(flow.umpireUser, match._id, flow.assignmentId, match.scoreSequence, 'B');
    assert.deepEqual(plainGame(match), { a: 0, b: 1 });
  });

  it('generates, schedules and plays into a double-elimination draw', async () => {
    const flow = await pickleballFlow({ format: 'double_elimination', pairs: 5 });
    const matches = await models.matches.find({ categoryId: flow.doubles._id }).lean();
    assert.deepEqual(['winners', 'losers', 'grand_final'].map(bracket => matches.filter(m => m.bracket === bracket).length), [7, 6, 1]);
    assert.ok(matches.filter(m => m.status !== 'bye').every(m => m.scheduledAt), 'every playable match is scheduled');
    const grandFinal = matches.find(m => m.bracket === 'grand_final');
    const feeders = matches.filter(m => [grandFinal.sourceMatchA, grandFinal.sourceMatchB].some(s => String(s) === String(m._id)));
    assert.ok(feeders.every(m => m.scheduledAt < grandFinal.scheduledAt), 'grand final is scheduled after its feeders');

    let { match } = await startDoubles(flow);
    for (let i = 0; i < 5 && match.status === 'live'; i += 1) {
      match = await flow.umpireService.point(flow.umpireUser, match._id, flow.assignmentId, match.scoreSequence, match.scoreState.serverSide);
    }
    await flow.umpireService.complete(flow.umpireUser, match._id, flow.assignmentId, match.scoreSequence);
    const dropped = await models.matches.findOne({ categoryId: flow.doubles._id, $or: [
      { sourceMatchA: match._id, sourceTakeA: 'loser' }, { sourceMatchB: match._id, sourceTakeB: 'loser' },
    ] }).lean();
    const loser = String(match.scoreState.matchWinnerSide === 'A' ? match.entryB : match.entryA);
    assert.ok([dropped.entryA, dropped.entryB].map(String).includes(loser), 'the loser drops into the losers bracket');

    const view = await createResultsService(models, connection).categoryView(flow.manager, flow.tournament._id, flow.doubles._id);
    assert.deepEqual([...new Set(view.knockout.rounds.map(round => round.bracket))], ['winners', 'losers', 'grand_final']);
    const labels = view.knockout.rounds.flatMap(round => round.matches.flatMap(m => m.sides.map(side => side.label)));
    assert.ok(labels.some(label => /^Loser of G\d+$/.test(label)), 'losers bracket slots name their feeder');
    const losersRound3 = view.knockout.rounds.find(round => round.name === 'Losers Round 3');
    assert.ok(!losersRound3.matches[0].sides.some(side => side.bye), 'a pending winners-bracket loser is not shown as a bye');
  });
});
