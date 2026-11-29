import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { createDrawsService } from '../src/services/draws.js';
import { createPickleballResultsService } from '../src/services/pickleball/results.js';
import { createResultsService } from '../src/services/results.js';
import { createSchedulingService } from '../src/services/scheduling.js';
import { createUmpiresService } from '../src/services/umpires.js';
import { manilaDateTime, manilaDayKey } from '../src/services/manila-time.js';
import { migratePickleballResults } from '../scripts/migrate-pickleball-results.js';
import { playerName } from '../../shared/player-name.mjs';

let replica;
let connection;
let models;
let hash;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, GOOGLE_CLIENT_ID: 'google-client-id', GOOGLE_CLIENT_SECRET: 'google-client-secret', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4) };

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_pickleball_results_test'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  hash = await bcrypt.hash('test-password-123', 10);
}, { timeout: 180000 });

beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
});

after(async () => {
  await connection?.close();
  await replica?.stop();
});

let accountCounter = 0;
const account = (roles = ['player'], firstName = 'Test') => {
  accountCounter += 1;
  return models.users.create({
    email: `test-pickleball-${accountCounter}@example.test`, passwordHash: hash,
    profile: { firstName, lastName: `User${accountCounter}` }, roles, status: 'active',
  });
};

const bestOfThree = { pointsPerGame: 11, winBy: 2, cap: 99, gamesPerMatch: 3, slotMinutes: 45 };

async function setup({ sport = 'pickleball', format = 'round_robin', pairs = 3, stageFormat = bestOfThree } = {}) {
  const day = manilaDayKey(new Date());
  const manager = await account(['player', 'tournament_organizer'], 'Manager');
  const tournament = await models.tournaments.create({
    organizerId: manager._id, name: `TEST DATA - ${sport} results`, status: 'ongoing', sport,
    startsAt: manilaDateTime(day, '00:00'), endsAt: manilaDateTime(day, '23:00'),
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'doubles', gender: 'mixed', entryFee: 500, slotLimit: 8, format, drawStatus: 'draft',
    ...(sport === 'pickleball' ? { stageFormats: { bracket: stageFormat, knockout: stageFormat } } : {}),
  });
  const entries = [];
  for (let index = 0; index < pairs; index += 1) {
    const pair = await Promise.all([account(['player'], `Pair${index + 1}A`), account(['player'], `Pair${index + 1}B`)]);
    entries.push(await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id, playerIds: pair.map(player => player._id),
      registeredBy: pair[0]._id, status: 'active', paymentStatus: 'paid', entryCode: `ENT-P${String(accountCounter).padStart(5, '0')}`,
    }));
  }
  const draws = createDrawsService(models, connection, { randomInteger: () => 0 });
  await draws.generate(manager, tournament._id, category._id, { drawRevision: 0 });
  await draws.lock(manager, tournament._id, category._id, { drawRevision: 1, confirm: true });
  return {
    day, manager, tournament, category, entries,
    service: createPickleballResultsService(models, connection),
    results: createResultsService(models, connection),
  };
}

const playable = categoryId => models.matches.find({ categoryId, entryA: { $ne: null }, entryB: { $ne: null }, status: 'scheduled' })
  .sort({ roundNo: 1, position: 1, matchNumber: 1 }).lean();
const reload = id => models.matches.findById(id).lean();
const body = (match, games, extra = {}) => ({
  expectedSequence: match.scoreSequence ?? 0, outcomeType: 'NORMAL', games, resetDownstream: false, ...extra,
});
const rejects = (promise, status, pattern) => assert.rejects(promise, error => error.status === status && pattern.test(error.message));
const standingOf = (view, entryId) => view.brackets.flatMap(bracket => bracket.standings).find(row => row.entryId === String(entryId));

describe('pickleball final result entry', () => {
  it('saves valid 2-0 and 2-1 best-of-three results and marks the matches completed', async () => {
    const ctx = await setup();
    const [first, second] = await playable(ctx.category._id);

    const saved = await ctx.service.record(ctx.manager, ctx.tournament._id, first._id, body(first, [{ a: 11, b: 7 }, { a: 11, b: 9 }], {
      courtLabel: 'Court 2', refereeName: 'Ref Cruz', notes: 'Clean match',
    }));
    assert.equal(saved.match.status, 'completed');
    assert.equal(saved.match.winnerSide, 0);
    assert.equal(saved.status, 'completed');
    assert.deepEqual(saved.score.sets.map(({ a, b }) => [a, b]), [[11, 7], [11, 9]]);
    assert.equal(String(saved.winnerRegistrationId), String(first.entryA));
    assert.equal(saved.resultEntry.refereeName, 'Ref Cruz');
    const stored = await reload(first._id);
    assert.equal(stored.status, 'completed');
    assert.ok(stored.completedAt instanceof Date);
    assert.deepEqual(stored.score.sets.map(({ a, b }) => [a, b]), [[11, 7], [11, 9]]);
    assert.equal(String(stored.winnerRegistrationId), String(first.entryA));
    assert.equal(stored.resultEntry.courtLabel, 'Court 2');
    assert.equal(stored.resultEntry.refereeName, 'Ref Cruz');
    assert.equal(stored.resultEntry.gamesPerMatch, 3);
    assert.equal(stored.scoreState, undefined, 'no live score state is kept');

    await ctx.service.record(ctx.manager, ctx.tournament._id, second._id, body(second, [{ a: 9, b: 11 }, { a: 11, b: 8 }, { a: 11, b: 13 }]));
    const decided = await reload(second._id);
    assert.equal(String(decided.winnerRegistrationId), String(second.entryB), '2-1 goes to the side that won two games');
    assert.deepEqual(decided.resultStats.sideB, { gamesFor: 2, gamesAgainst: 1, pointsFor: 32, pointsAgainst: 31 });
  });

  it('rejects impossible scores and incomplete or over-long matches without saving', async () => {
    const ctx = await setup();
    const [match] = await playable(ctx.category._id);
    const submit = games => ctx.service.record(ctx.manager, ctx.tournament._id, match._id, body(match, games));
    await rejects(submit([{ a: 11, b: 10 }, { a: 11, b: 0 }]), 422, /Game 1: A game must be won by 2/);
    await rejects(submit([{ a: 12, b: 5 }, { a: 11, b: 0 }]), 422, /12-5 is not possible/);
    await rejects(submit([{ a: 11, b: 11 }, { a: 11, b: 0 }]), 422, /cannot end in a tie/);
    await rejects(submit([{ a: 11, b: 3 }, { a: 11, b: 4 }, { a: 11, b: 5 }]), 422, /Game 3 was not needed/);
    await rejects(submit([{ a: 11, b: 3 }]), 422, /Not decided yet.*Enter game 2/);
    await rejects(submit([{ a: 11, b: 3 }, { a: 3, b: 11 }]), 422, /Enter game 3/);
    const untouched = await reload(match._id);
    assert.equal(untouched.status, 'scheduled');
    assert.equal(untouched.scoreSequence ?? 0, 0);
  });

  it('checks scores against a format picked for the match (best of 5 to 15)', async () => {
    const ctx = await setup();
    const [match] = await playable(ctx.category._id);
    const format = { pointsPerGame: 15, gamesPerMatch: 5 };
    await rejects(ctx.service.record(ctx.manager, ctx.tournament._id, match._id, body(match, [{ a: 11, b: 5 }, { a: 11, b: 5 }], { format })),
      422, /winner needs at least 15/);
    await ctx.service.record(ctx.manager, ctx.tournament._id, match._id, body(match, [
      { a: 15, b: 10 }, { a: 10, b: 15 }, { a: 17, b: 15 }, { a: 13, b: 15 }, { a: 15, b: 3 },
    ], { format }));
    const stored = await reload(match._id);
    assert.equal(stored.resultEntry.pointsPerGame, 15);
    assert.equal(stored.resultEntry.gamesPerMatch, 5);
  });

  it('updates standings after a submission and recalculates them when an admin edits the result', async () => {
    const ctx = await setup();
    const [match] = await playable(ctx.category._id);
    await ctx.service.record(ctx.manager, ctx.tournament._id, match._id, body(match, [{ a: 11, b: 7 }, { a: 11, b: 9 }]));
    let view = await ctx.results.categoryView(ctx.manager, ctx.tournament._id, ctx.category._id);
    let winner = standingOf(view, match.entryA);
    let loser = standingOf(view, match.entryB);
    assert.deepEqual([winner.won, winner.lost, winner.pointsFor, winner.pointsAgainst, winner.pointDifference], [1, 0, 22, 16, 6]);
    assert.deepEqual([loser.won, loser.lost, loser.pointsFor, loser.pointsAgainst, loser.pointDifference], [0, 1, 16, 22, -6]);

    await rejects(ctx.service.record(ctx.manager, ctx.tournament._id, match._id, body(await reload(match._id), [{ a: 0, b: 11 }, { a: 0, b: 11 }])),
      409, /already has a result/);

    const completed = await reload(match._id);
    await ctx.service.edit(ctx.manager, ctx.tournament._id, match._id, body(completed, [{ a: 5, b: 11 }, { a: 11, b: 6 }, { a: 4, b: 11 }], {
      notes: 'Scoresheet re-checked',
    }));
    view = await ctx.results.categoryView(ctx.manager, ctx.tournament._id, ctx.category._id);
    winner = standingOf(view, match.entryB);
    loser = standingOf(view, match.entryA);
    assert.deepEqual([winner.won, winner.lost, winner.pointsFor, winner.pointsAgainst], [1, 0, 28, 20]);
    assert.deepEqual([loser.won, loser.lost, loser.pointDifference], [0, 1, -8]);
    const edited = await reload(match._id);
    assert.equal(edited.corrected, true);
    assert.equal(+edited.completedAt, +completed.completedAt, 'an edit keeps the original completion time');
    assert.equal(String(edited.resultEntry.editedBy), String(ctx.manager._id));
  });

  it('advances the winner in an elimination bracket and moves it again when the result is edited', async () => {
    const ctx = await setup({ format: 'single_elimination', pairs: 4 });
    const [semi] = await playable(ctx.category._id);
    const final = () => models.matches.findOne({ categoryId: ctx.category._id, stage: 'knockout', round: 'Final' }).lean();
    await ctx.service.record(ctx.manager, ctx.tournament._id, semi._id, body(semi, [{ a: 11, b: 4 }, { a: 11, b: 6 }]));
    let next = await final();
    assert.ok([next.entryA, next.entryB].map(String).includes(String(semi.entryA)), 'the winner moves into the final');

    await ctx.service.edit(ctx.manager, ctx.tournament._id, semi._id, body(await reload(semi._id), [{ a: 4, b: 11 }, { a: 6, b: 11 }]));
    next = await final();
    const sides = [next.entryA, next.entryB].map(String);
    assert.ok(sides.includes(String(semi.entryB)) && !sides.includes(String(semi.entryA)), 'the edited winner replaces the old one');
  });

  it('saves a result only once when it is submitted twice at the same time', async () => {
    const ctx = await setup();
    const [match] = await playable(ctx.category._id);
    const submit = () => ctx.service.record(ctx.manager, ctx.tournament._id, match._id, body(match, [{ a: 11, b: 2 }, { a: 11, b: 3 }]));
    const outcomes = await Promise.allSettled([submit(), submit()]);
    assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1);
    assert.equal(outcomes.find(outcome => outcome.status === 'rejected').reason.status, 409);
    assert.equal((await reload(match._id)).scoreSequence, 1);
    assert.equal(await models.score_events.countDocuments({ matchId: match._id, action: 'completed' }), 1);
  });

  it('only lets organizers of the tournament submit, and leaves badminton results to the umpire', async () => {
    const ctx = await setup();
    const [match] = await playable(ctx.category._id);
    const otherOrganizer = await account(['player', 'tournament_organizer'], 'Other');
    await rejects(ctx.service.record(otherOrganizer, ctx.tournament._id, match._id, body(match, [{ a: 11, b: 2 }, { a: 11, b: 3 }])),
      403, /outside your account scope/);

    const app = await createApp({ connection, models, config });
    const login = async user => {
      const agent = request.agent(app);
      await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
      return agent;
    };
    const path = `/api/tournaments/${ctx.tournament._id}/matches/${match._id}/result`;
    const payload = { expectedSequence: 0, games: [{ a: 11, b: 2 }, { a: 11, b: 3 }] };
    const player = await login(await account(['player'], 'Player'));
    const denied = await player.post(path).send(payload).expect(403);
    assert.equal(denied.body.error.code, 'FORBIDDEN');
    await (await login(ctx.manager)).post(path).send(payload).expect(201);

    const badminton = await setup({ sport: 'badminton' });
    const [badmintonMatch] = await playable(badminton.category._id);
    await rejects(badminton.service.record(badminton.manager, badminton.tournament._id, badmintonMatch._id, body(badmintonMatch, [{ a: 21, b: 5 }])),
      409, /recorded by the court umpire/);
  });
});

describe('pickleball referee flow without live scoring', () => {
  async function refereeSetup() {
    const ctx = await setup({ format: 'single_elimination', pairs: 4, stageFormat: { ...bestOfThree, gamesPerMatch: 1, slotMinutes: 20 } });
    const clock = manilaDateTime(ctx.day, '10:00');
    const court = await models.tournament_courts.create({
      tournamentId: ctx.tournament._id, name: 'TEST PICKLEBALL COURT', status: 'active',
      windows: [{ startAt: manilaDateTime(ctx.day, '00:00'), endAt: manilaDateTime(ctx.day, '23:59') }],
    });
    const scheduling = createSchedulingService(models, connection);
    await scheduling.generate(ctx.manager, ctx.tournament._id, 0);
    await scheduling.publish(ctx.manager, ctx.tournament._id, 1);
    const umpires = createUmpiresService(models, connection, { now: () => clock });
    const referee = await account(['player'], 'Court');
    const invitation = await umpires.invite(ctx.manager, ctx.tournament._id, {
      tournamentCourtId: court._id, playerId: referee._id, day: ctx.day, confirmEliminated: false,
    });
    const assignmentId = invitation.assignment.id;
    await umpires.accept(referee, assignmentId);
    const name = playerName(referee.profile);
    const match = await models.matches.findOne({ categoryId: ctx.category._id, entryA: { $ne: null }, entryB: { $ne: null } })
      .sort({ scheduledAt: 1 }).lean();
    const designation = await umpires.assignMatch(ctx.manager, ctx.tournament._id, assignmentId, { matchId: match._id });
    const dashboard = await umpires.unlock(referee, { assignmentId, name, code: designation.code });
    return { ...ctx, umpires, referee, assignmentId, dashboard, match };
  }

  it('blocks live scoring and lets the referee enter the final score once', async () => {
    const ctx = await refereeSetup();
    assert.equal(ctx.dashboard.sport, 'pickleball');
    assert.deepEqual(ctx.dashboard.matches[0].rules, { pointsPerGame: 11, winBy: 2, cap: 99, gamesPerMatch: 1 });
    await rejects(ctx.umpires.startMatch(ctx.referee, ctx.assignmentId, ctx.match._id, 0), 409, /not scored live/);

    await rejects(ctx.umpires.umpireResult(ctx.referee, ctx.match._id, {
      assignmentId: ctx.assignmentId, expectedSequence: 0, outcomeType: 'NORMAL', games: [{ a: 11, b: 10 }],
    }), 422, /won by 2/);
    const saved = await ctx.umpires.umpireResult(ctx.referee, ctx.match._id, {
      assignmentId: ctx.assignmentId, expectedSequence: 0, outcomeType: 'NORMAL', games: [{ a: 13, b: 11 }],
    });
    assert.equal(saved.match.status, 'completed');
    assert.equal((await reload(ctx.match._id)).scoreState, undefined);
  });

  it('migrates matches left live by the old scoring so they can take a final result', async () => {
    const ctx = await refereeSetup();
    // The pre-migration state: retired live rules on the tournament, and a match left live with a live score state.
    await connection.db.collection('tournament_scoring_settings').updateOne({ tournamentId: ctx.tournament._id },
      { $set: { rallyScoring: false, timeoutsPerGame: 2 } }, { upsert: true });
    await models.matches.updateOne({ _id: ctx.match._id }, { $set: {
      status: 'live', score: { sets: [{ a: 4, b: 2 }] },
      scoreState: { currentGame: 1, games: [{ a: 4, b: 2 }], serverSide: 'A' },
    } });
    const live = await ctx.umpires.liveMatch(ctx.referee, ctx.match._id);
    assert.equal(live.status, 'scheduled', 'old live pickleball matches read as upcoming before the migration');

    const dryRun = await migratePickleballResults(connection);
    assert.deepEqual([dryRun.tournamentRulesRemoved, dryRun.unfinishedLiveMatches, dryRun.liveStatesRemoved], [1, 1, 1]);
    assert.equal((await reload(ctx.match._id)).status, 'live', 'a dry run writes nothing');
    await migratePickleballResults(connection, { apply: true });
    const migrated = await reload(ctx.match._id);
    assert.equal(migrated.status, 'scheduled');
    assert.deepEqual(migrated.score.sets, []);
    assert.equal(migrated.scoreState, undefined);
    const rules = await connection.db.collection('tournament_scoring_settings').findOne({ tournamentId: ctx.tournament._id });
    assert.equal(rules.rallyScoring, undefined);
    assert.equal(rules.timeoutsPerGame, undefined);

    await ctx.service.record(ctx.manager, ctx.tournament._id, ctx.match._id, body(migrated, [{ a: 11, b: 6 }]));
    assert.equal((await reload(ctx.match._id)).status, 'completed');
  });
});
