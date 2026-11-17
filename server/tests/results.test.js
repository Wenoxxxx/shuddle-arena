import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createDrawsService } from '../src/services/draws.js';
import { createUmpiresService } from '../src/services/umpires.js';
import { createResultsService, entriesOut, planCategory } from '../src/services/results.js';
import { buildStandings, normalizeTieBreak, RANKED_BY_REGISTRATION_NOTE } from '../src/services/standings.js';
import { manilaDateTime, manilaDayKey } from '../src/services/manila-time.js';

// ── Pure standings: BWF tie-break chain ─────────────────────────────────────

const ONE_GAME = { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 1, roundOverrides: [], walkoverPointCredit: null };
const BEST_OF_THREE = { ...ONE_GAME, gamesPerMatch: 3 };
let clockMs = Date.UTC(2026, 0, 1);
const entry = (id, extra = {}) => ({ _id: id, name: id, team: 'None', playerIds: [`p-${id}`], createdAt: new Date(clockMs += 1000), ...extra });
const played = (a, b, games, extra = {}) => {
  const winsA = games.filter(([x, y]) => x > y).length;
  const winsB = games.length - winsA;
  return {
    _id: `${a}-${b}`, stage: 'group', groupKey: 'A', round: 'Bracket A · Round 1', status: 'completed',
    entryA: a, entryB: b, outcomeType: 'NORMAL', score: { sets: games.map(([x, y]) => ({ a: x, b: y })) },
    winnerRegistrationId: winsA > winsB ? a : b, ...extra,
  };
};
const doubleDefault = (a, b) => ({
  _id: `${a}-${b}`, stage: 'group', groupKey: 'A', round: 'Bracket A · Round 1', status: 'completed',
  entryA: a, entryB: b, outcomeType: 'DOUBLE_DEFAULT', score: { sets: [] }, winnerRegistrationId: null,
});
const order = (bracket) => bracket.standings.map(row => row.entryId);

describe('standings tie-breaks (pure, deterministic)', () => {
  it('two-way tie on wins is decided by head-to-head even against point difference', () => {
    const entries = ['A', 'B', 'C'].map(id => entry(id));
    const matches = [
      played('A', 'B', [[21, 19]]), // A beats B narrowly
      played('B', 'C', [[21, 0]]), // B crushes C
      played('C', 'A', [[21, 19]]), // C beats A
    ];
    // All three on 1 win: three-way, game diff equal (one-game matches), point diff decides.
    const [bracket] = buildStandings({ entries, matches, tieBreak: null, settings: ONE_GAME });
    assert.deepEqual(order(bracket), ['B', 'A', 'C']);

    const twoWay = buildStandings({
      entries: ['A', 'B', 'C'].map(id => entry(id)),
      matches: [played('A', 'B', [[21, 19]]), doubleDefault('A', 'C'), played('B', 'C', [[21, 0]])],
      tieBreak: null, settings: ONE_GAME,
    })[0];
    // A and B tied on 1 win; B has the far better point difference (+19 vs +2) but A won head-to-head.
    assert.deepEqual(order(twoWay), ['A', 'B', 'C']);
    assert.equal(twoWay.note, null);
  });

  it('three-way tie uses game difference, and point difference when game difference is switched off', () => {
    const entries = ['A', 'B', 'C'].map(id => entry(id));
    const matches = [
      played('A', 'B', [[21, 10], [21, 10]]),
      played('B', 'C', [[21, 19], [19, 21], [21, 19]]),
      played('C', 'A', [[21, 5], [10, 21], [21, 5]]),
    ];
    const on = buildStandings({ entries, matches, tieBreak: { gameDifference: true }, settings: BEST_OF_THREE })[0];
    assert.deepEqual(order(on), ['A', 'C', 'B']);
    assert.equal(on.standings[0].gameDifference, 1);
    const off = buildStandings({ entries, matches, tieBreak: { gameDifference: false }, settings: BEST_OF_THREE })[0];
    assert.deepEqual(order(off), ['C', 'A', 'B']);
    assert.equal(off.note, null);
  });

  it('applies head-to-head only when exactly two remain tied after a step', () => {
    const entries = ['A', 'B', 'C'].map(id => entry(id));
    const matches = [
      played('A', 'B', [[21, 19]]),
      played('B', 'C', [[27, 21]]),
      played('C', 'A', [[30, 20]]),
    ];
    // Point difference: A -8, B +4, C +4. B and C remain: B won head-to-head
    // although C scored more points (51 vs 46).
    const [bracket] = buildStandings({ entries, matches, tieBreak: null, settings: ONE_GAME });
    assert.deepEqual(order(bracket), ['B', 'C', 'A']);
    const rows = Object.fromEntries(bracket.standings.map(row => [row.entryId, row]));
    assert.equal(rows.B.pointDifference, rows.C.pointDifference);
    assert.ok(rows.C.pointsFor > rows.B.pointsFor);
  });

  it('four-way tie with double defaults ranks by point difference; double default is a loss for both', () => {
    const entries = ['A', 'B', 'C', 'D', 'E'].map(id => entry(id));
    const matches = [
      played('A', 'B', [[21, 10]]), played('B', 'C', [[21, 15]]),
      played('C', 'D', [[21, 18]]), played('D', 'A', [[22, 20]]),
      doubleDefault('A', 'C'), doubleDefault('B', 'D'),
      ...['A', 'B', 'C', 'D'].map(id => played(id, 'E', [[21, 0]])),
    ];
    const [bracket] = buildStandings({ entries, matches, tieBreak: null, settings: ONE_GAME });
    assert.deepEqual(order(bracket), ['A', 'D', 'C', 'B', 'E']);
    const a = bracket.standings[0];
    assert.equal(a.played, 4);
    assert.equal(a.won, 2);
    assert.equal(a.lost, 2);
    assert.equal(a.pointsFor, 21 + 20 + 21);
  });

  it('falls back to defending-champion seed, then registration order, and says so', () => {
    const early = entry('LATE-ID-Z'); // registered first
    const late = entry('A-LATER'); // registered second
    const matches = [doubleDefault('A-LATER', 'LATE-ID-Z')];
    const plain = buildStandings({ entries: [late, early], matches, tieBreak: null, settings: ONE_GAME })[0];
    assert.deepEqual(order(plain), ['LATE-ID-Z', 'A-LATER']);
    assert.equal(plain.note, RANKED_BY_REGISTRATION_NOTE);
    assert.ok(plain.standings.every(row => row.rankedByRegistration));
    const seeded = buildStandings({ entries: [{ ...late, seed: 1 }, early], matches, tieBreak: null, settings: ONE_GAME })[0];
    assert.deepEqual(order(seeded), ['A-LATER', 'LATE-ID-Z']);
  });

  it('walkover uses the configurable credit per game needed; odd bracket completes with three matches', () => {
    const entries = ['A', 'B', 'C'].map(id => entry(id));
    const walkover = { ...played('A', 'B', []), outcomeType: 'WALKOVER', winnerRegistrationId: 'A', score: { sets: [], walkover: true } };
    const matches = [walkover, played('B', 'C', [[21, 10], [21, 10]]), played('C', 'A', [[21, 10], [21, 10]])];
    const standard = buildStandings({ entries, matches, tieBreak: null, settings: BEST_OF_THREE })[0];
    const rowA = standard.standings.find(row => row.entryId === 'A');
    assert.equal(rowA.pointsFor, 20 + 42); // 21-0 per game needed, two games needed
    assert.equal(rowA.gamesWon, 2);
    assert.equal(standard.complete, true);
    assert.equal(standard.provisional, false);
    const custom = buildStandings({
      entries, matches, tieBreak: null, settings: { ...BEST_OF_THREE, walkoverPointCredit: { winnerPoints: 11, loserPoints: 3 } },
    })[0];
    assert.equal(custom.standings.find(row => row.entryId === 'B').pointsFor, 6 + 42);
    const partial = buildStandings({ entries, matches: matches.slice(0, 2).concat({ ...matches[2], status: 'scheduled', outcomeType: null, winnerRegistrationId: null }), tieBreak: null, settings: BEST_OF_THREE })[0];
    assert.equal(partial.provisional, true);
  });

  it('never consults randomness and is repeatable', () => {
    const entries = ['A', 'B', 'C', 'D'].map(id => entry(id));
    const matches = [doubleDefault('A', 'B'), doubleDefault('C', 'D'), doubleDefault('A', 'C'), doubleDefault('B', 'D'), doubleDefault('A', 'D'), doubleDefault('B', 'C')];
    const original = Math.random;
    Math.random = () => { throw new Error('randomness used'); };
    try {
      const first = buildStandings({ entries, matches, tieBreak: null, settings: ONE_GAME });
      const second = buildStandings({ entries: [...entries].reverse(), matches: [...matches].reverse(), tieBreak: null, settings: ONE_GAME });
      assert.deepEqual(order(first[0]), order(second[0]));
      const plan = planCategory({
        category: { format: 'round_robin' }, matches, entries, settings: ONE_GAME, tieBreak: normalizeTieBreak(null),
      });
      assert.equal(plan.placements.championId, 'A');
    } finally {
      Math.random = original;
    }
  });
});

// ── Database flow: advancement, corrections, elimination, placements ────────

let replica;
let connection;
let models;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_results_test'), { autoIndex: false }).asPromise();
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

let accounts = 0;
const account = ({ firstName, role = 'player' }) => models.users.create({
  email: `TEST-RESULTS-${accounts += 1}@example.test`, passwordHash: 'test-only',
  profile: { firstName, lastName: 'TEST' },
  roles: role === 'manager' ? ['player', 'tournament_organizer'] : ['player'], status: 'active',
});
const seeded = seed => {
  let state = seed >>> 0;
  return max => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % max; };
};

async function setup({ format = 'group_then_knockout', count = 7, numGroups = 3, qualifyPerGroup = 1 } = {}) {
  const day = manilaDayKey(new Date());
  const manager = await account({ firstName: 'Manager', role: 'manager' });
  const outsider = await account({ firstName: 'Outsider', role: 'manager' });
  const tournament = await models.tournaments.create({
    organizerId: manager._id, name: 'TEST DATA - Results', status: 'ongoing',
    startsAt: manilaDateTime(day, '00:00'), endsAt: new Date(Date.now() + 3 * 86400000),
    scoringSettings: { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 1, roundOverrides: [] },
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 16, format,
    ...(format === 'group_then_knockout' ? { numGroups, qualifyPerGroup } : {}),
  });
  const players = [];
  const entries = [];
  for (let index = 0; index < count; index += 1) {
    const player = await account({ firstName: `Player${index + 1}` });
    players.push(player);
    entries.push(await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id, playerIds: [player._id], registeredBy: player._id,
      status: 'active', paymentStatus: 'paid', entryCode: `ENT-R${String(index).padStart(5, '0')}`, teamName: `Team ${index}`,
    }));
  }
  const draws = createDrawsService(models, connection, { randomInteger: seeded(0xBADC0DE) });
  await draws.generate(manager, tournament._id, category._id, { drawRevision: 0 });
  await draws.lock(manager, tournament._id, category._id, { drawRevision: 1, confirm: true });
  return {
    day, manager, outsider, tournament, category, players, entries,
    umpires: createUmpiresService(models, connection),
    results: createResultsService(models, connection),
  };
}

const record = (ctx, match, winnerSide = 'A', extra = {}) => ctx.umpires.managerResult(ctx.manager, match._id, {
  expectedSequence: match.scoreSequence ?? 0, outcomeType: 'NORMAL',
  games: [winnerSide === 'A' ? { a: 21, b: 10 } : { a: 10, b: 21 }], ...extra,
});
const reload = id => models.matches.findById(id).lean();
const knockout = categoryId => models.matches.find({ categoryId, stage: 'knockout' }).sort({ roundNo: 1, position: 1 }).lean();

describe('results flow (database)', () => {
  it('keeps "Bracket X - Top 1" placeholders until a bracket is complete, then advances through byes', async () => {
    const ctx = await setup();
    let view = await ctx.results.categoryView(ctx.manager, ctx.tournament._id, ctx.category._id);
    assert.equal(view.brackets.length, 3);
    assert.deepEqual(view.brackets.map(item => item.label), ['Bracket A', 'Bracket B', 'Bracket C']);
    const firstRound = view.knockout.rounds[0].matches;
    const labels = firstRound.flatMap(match => match.sides.map(side => side.label));
    assert.ok(labels.every(label => /^Bracket [ABC] - Top 1$|^BYE$/.test(label)), labels.join(','));
    assert.ok(!labels.some(label => /Top 2/.test(label)));
    assert.equal(labels.filter(label => label === 'BYE').length, 1);
    assert.equal(view.knockout.rounds[1].matches[0].sides.some(side => /^Winner of G\d$/.test(side.label)), true);
    assert.equal(firstRound.filter(match => match.status !== 'bye').every(match => match.gameNumber), true);

    const groups = await models.matches.find({ categoryId: ctx.category._id, stage: 'group' }).sort({ groupKey: 1, roundNo: 1, position: 1 }).lean();
    const bracketA = groups.filter(match => match.groupKey === 'A');
    for (const match of bracketA.slice(0, -1)) await record(ctx, match);
    view = await ctx.results.categoryView(ctx.manager, ctx.tournament._id, ctx.category._id);
    assert.equal(view.brackets[0].provisional, true);
    assert.ok(!(await knockout(ctx.category._id)).some(match => match.sourceGroupA === 'A' && match.entryA));

    for (const match of groups.filter(item => !bracketA.slice(0, -1).some(done => String(done._id) === String(item._id)))) {
      await record(ctx, match);
    }
    view = await ctx.results.categoryView(ctx.manager, ctx.tournament._id, ctx.category._id);
    assert.ok(view.brackets.every(item => item.complete && !item.provisional));
    const ko = await knockout(ctx.category._id);
    const qualifierIds = view.brackets.map(item => item.standings[0].entryId).sort();
    const roundOne = ko.filter(match => match.roundNo === 1);
    assert.deepEqual(roundOne.flatMap(match => [match.entryA, match.entryB]).filter(Boolean).map(String).sort(), qualifierIds);
    const bye = roundOne.find(match => match.status === 'bye');
    const final = ko.find(match => match.roundNo === 2);
    const byeEntry = String(bye.entryA ?? bye.entryB);
    assert.ok([final.entryA, final.entryB].map(String).includes(byeEntry), 'bye winner advanced into the final');
    assert.ok(await models.admin_audit.exists({ targetId: final._id, action: 'knockout_slot_updated' }));

    // Non-qualifiers are eliminated automatically; qualifiers are still in.
    const allEntries = await models.tournament_registrations.find({ categoryId: ctx.category._id }).lean();
    const out = await entriesOut(models, allEntries);
    assert.equal(out.size, allEntries.length - 3);
    for (const id of qualifierIds) assert.equal(out.has(id), false);

    // Automatic elimination replaces manual confirmation for umpire assignment.
    const loser = allEntries.find(item => out.has(String(item._id)));
    const court = await models.tournament_courts.create({
      tournamentId: ctx.tournament._id, name: 'TEST COURT', status: 'active',
      windows: [{ startAt: manilaDateTime(ctx.day, '00:00'), endAt: manilaDateTime(ctx.day, '23:59') }],
    });
    const eligibility = await ctx.umpires.eligible(ctx.manager, ctx.tournament._id, loser.playerIds[0], court._id, ctx.day);
    assert.equal(eligibility.eliminated, true);
    assert.equal(eligibility.requiresEliminationConfirmation, false);
    const invited = await ctx.umpires.invite(ctx.manager, ctx.tournament._id, {
      tournamentCourtId: court._id, playerId: loser.playerIds[0], day: ctx.day, confirmEliminated: false,
    });
    assert.equal(invited.assignment.eligibilityConfirmedBy, null);
    const qualifier = allEntries.find(item => String(item._id) === qualifierIds[0]);
    const stillIn = await ctx.umpires.eligible(ctx.manager, ctx.tournament._id, qualifier.playerIds[0], court._id, ctx.day);
    assert.equal(stillIn.requiresEliminationConfirmation, true);
  });

  it('blocks corrections that change a started downstream match unless reset is confirmed, then records placements', async () => {
    const ctx = await setup({ format: 'single_elimination', count: 4 });
    let ko = await knockout(ctx.category._id);
    const [semi1, semi2] = ko.filter(match => match.roundNo === 1);
    await record(ctx, semi1, 'A');
    await record(ctx, semi2, 'A');
    let final = (await knockout(ctx.category._id)).find(match => match.roundNo === 2);
    assert.equal(String(final.entryA), String(semi1.entryA));
    assert.equal(String(final.entryB), String(semi2.entryA));
    assert.ok(await models.notifications.exists({ title: 'Your next match' }));

    // Correction that keeps the same winner: no downstream impact, allowed.
    const scoreOnly = await ctx.umpires.managerResult(ctx.manager, semi1._id, {
      expectedSequence: (await reload(semi1._id)).scoreSequence, outcomeType: 'NORMAL', games: [{ a: 21, b: 19 }],
    }, { correction: true });
    assert.deepEqual(scoreOnly.resetMatches, []);

    await record(ctx, final, 'A');
    final = await reload(final._id);
    let category = await models.tournament_categories.findById(ctx.category._id).lean();
    assert.equal(String(category.results.championRegistrationId), String(semi1.entryA));
    assert.equal(String(category.results.runnerUpRegistrationId), String(semi2.entryA));
    assert.deepEqual(category.results.thirdRegistrationIds.map(String).sort(), [semi1.entryB, semi2.entryB].map(String).sort());
    assert.equal(category.results.championPlayerIds.length, 1);
    assert.ok(category.results.completedAt);

    // Flip semifinal 1: the completed final would change, so it is blocked with a list.
    const latest = await reload(semi1._id);
    await assert.rejects(ctx.umpires.managerResult(ctx.manager, semi1._id, {
      expectedSequence: latest.scoreSequence, outcomeType: 'NORMAL', games: [{ a: 10, b: 21 }],
    }, { correction: true }), error => error.code === 'DOWNSTREAM_STARTED'
      && error.details.matches.length === 1 && String(error.details.matches[0].matchId) === String(final._id));
    assert.equal(String((await reload(semi1._id)).winnerRegistrationId), String(semi1.entryA), 'blocked correction rolled back');

    const confirmed = await ctx.umpires.managerResult(ctx.manager, semi1._id, {
      expectedSequence: latest.scoreSequence, outcomeType: 'NORMAL', games: [{ a: 10, b: 21 }], resetDownstream: true,
    }, { correction: true });
    assert.equal(confirmed.resetMatches.length, 1);
    final = await reload(final._id);
    assert.equal(final.status, 'scheduled');
    assert.equal(final.outcomeType, null);
    assert.equal(String(final.entryA), String(semi1.entryB));
    assert.ok(await models.admin_audit.exists({ targetId: final._id, action: 'match_reset_downstream' }));
    assert.ok(await models.score_events.exists({ matchId: final._id, action: 'correction' }));
    category = await models.tournament_categories.findById(ctx.category._id).lean();
    assert.equal(category.results, undefined, 'placements cleared until the final is replayed');

    await record(ctx, final, 'B');
    category = await models.tournament_categories.findById(ctx.category._id).lean();
    assert.equal(String(category.results.championRegistrationId), String(semi2.entryA));
    const champions = await ctx.results.champions(ctx.manager, ctx.tournament._id);
    assert.equal(champions[0].championPlayerIds[0], String(ctx.entries.find(item => String(item._id) === String(semi2.entryA)).playerIds[0]));

    // Complete the tournament: results become read-only.
    const done = await ctx.results.complete(ctx.manager, ctx.tournament._id, {});
    assert.equal(done.status, 'completed');
    await assert.rejects(ctx.umpires.managerResult(ctx.manager, final._id, {
      expectedSequence: (await reload(final._id)).scoreSequence, outcomeType: 'NORMAL', games: [{ a: 21, b: 10 }],
    }, { correction: true }), error => error.code === 'RESULTS_LOCKED');
  });

  it('advances single elimination byes at draw time and numbers only real games', async () => {
    const ctx = await setup({ format: 'single_elimination', count: 5 });
    const ko = await knockout(ctx.category._id);
    const roundOne = ko.filter(match => match.roundNo === 1);
    assert.equal(roundOne.filter(match => match.status === 'bye').length, 3);
    assert.ok(ko.filter(match => match.status === 'bye').every(match => match.gameNumber == null));
    assert.ok(ko.every(match => match.roundNo === 3 || match.nextMatchId));
    const real = roundOne.find(match => match.status === 'scheduled');
    await record(ctx, real, 'B');
    const next = await models.matches.findById(real.nextMatchId).lean();
    assert.equal(String(next[`entry${real.nextSlot}`]), String(real.entryB));
    const out = await entriesOut(models, [await models.tournament_registrations.findById(real.entryA).lean()]);
    assert.equal(out.has(String(real.entryA)), true, 'knockout loser is eliminated');
  });

  it('round robin: disqualification needs confirmation, unplayed matches become walkovers, standings give placements', async () => {
    const ctx = await setup({ format: 'round_robin', count: 3 });
    const target = ctx.entries[0];
    await assert.rejects(
      ctx.results.disqualify(ctx.manager, ctx.tournament._id, ctx.category._id, target._id, {}),
      error => error.code === 'CONFIRMATION_REQUIRED' && error.details.matches.length === 2,
    );
    await assert.rejects(
      ctx.results.disqualify(ctx.outsider, ctx.tournament._id, ctx.category._id, target._id, { confirm: true }),
      error => error.status === 403,
    );
    await ctx.results.disqualify(ctx.manager, ctx.tournament._id, ctx.category._id, target._id, { confirm: true, reason: 'TEST' });
    const matches = await models.matches.find({ categoryId: ctx.category._id }).lean();
    const walkovers = matches.filter(match => match.outcomeType === 'WALKOVER');
    assert.equal(walkovers.length, 2);
    assert.ok(walkovers.every(match => String(match.loserRegistrationId) === String(target._id)));
    const remaining = matches.find(match => match.status === 'scheduled');
    await record(ctx, remaining, 'A');
    const category = await models.tournament_categories.findById(ctx.category._id).lean();
    assert.equal(category.results.source, 'standings');
    assert.equal(String(category.results.championRegistrationId), String(remaining.entryA));
    assert.equal(category.results.placementOrder.length, 3);
    assert.equal(String(category.results.placementOrder[2].registrationId), String(target._id));
  });

  it('serializes concurrent results in one category and keeps standings consistent', async () => {
    const ctx = await setup({ format: 'round_robin', count: 4 });
    const matches = await models.matches.find({ categoryId: ctx.category._id }).lean();
    await Promise.all(matches.map(match => record(ctx, match, 'A')));
    const category = await models.tournament_categories.findById(ctx.category._id).lean();
    assert.equal(category.resultsRevision, matches.length);
    assert.ok(category.results.completedAt);
    const view = await ctx.results.categoryView(ctx.manager, ctx.tournament._id, ctx.category._id);
    assert.equal(view.brackets[0].standings.reduce((sum, row) => sum + row.played, 0), matches.length * 2);
  });

  it('enforces permissions and hides entry ids from players', async () => {
    const ctx = await setup({ format: 'round_robin', count: 3 });
    const draft = await models.tournament_categories.create({
      tournamentId: ctx.tournament._id, type: 'singles', gender: 'womens', entryFee: 500, slotLimit: 8, format: 'round_robin',
    });
    const player = ctx.players[0];
    await assert.rejects(ctx.results.categoryView(player, ctx.tournament._id, draft._id), error => error.status === 404);
    const view = await ctx.results.categoryView(player, ctx.tournament._id, ctx.category._id);
    assert.equal(view.manager, false);
    assert.ok(view.brackets[0].standings.every(row => row.entryId === undefined));
    assert.equal(view.brackets[0].standings.filter(row => row.mine).length, 1);
    await assert.rejects(ctx.results.complete(ctx.outsider, ctx.tournament._id, { confirm: true }), error => error.status === 403);
    await assert.rejects(ctx.results.complete(ctx.manager, ctx.tournament._id, {}),
      error => error.code === 'CONFIRMATION_REQUIRED' && error.details.unfinished.length === 2);
    await assert.rejects(ctx.results.updateTieBreak(ctx.outsider, ctx.tournament._id, { gameDifference: false }), error => error.status === 403);
    const tieBreak = await ctx.results.updateTieBreak(ctx.manager, ctx.tournament._id, { gameDifference: false, order: ['points_scored'] });
    assert.deepEqual(tieBreak.order, ['points_scored', 'game_difference', 'point_difference']);
  });
});
