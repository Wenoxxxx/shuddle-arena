import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createDrawsService } from '../src/services/draws.js';
import { createSchedulingService } from '../src/services/scheduling.js';
import { createUmpiresService, runUmpireCodeExpiryJob } from '../src/services/umpires.js';
import { createResultsController } from '../src/controllers/results.js';
import { createWithdrawalsController } from '../src/controllers/withdrawals.js';
import { createEditionsService } from '../src/services/editions.js';
import { manilaDateTime, manilaDayKey, nextManilaMidnight } from '../src/services/manila-time.js';

let replica;
let connection;
let models;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_umpire_flow_test'), { autoIndex: false }).asPromise();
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
async function account({ firstName, lastName, role = 'player', team } = {}) {
  accountCounter += 1;
  return models.users.create({
    email: `TEST-UMPIRE-${accountCounter}@example.test`, passwordHash: 'test-only',
    profile: { firstName, lastName, ...(team ? { team } : {}) },
    roles: role === 'manager' ? ['player', 'tournament_organizer'] : ['player'], status: 'active',
  });
}

function seededRandomInteger(seed) {
  let state = seed >>> 0;
  return max => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % max;
  };
}

async function entry(tournament, category, players, code, teamName) {
  return models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: players.map(player => player._id),
    registeredBy: players[0]._id, status: 'active', paymentStatus: 'paid',
    entryCode: code, teamName,
  });
}

async function seededTournamentFlow() {
  const day = manilaDayKey(new Date());
  let clock = manilaDateTime(day, '10:00');
  const manager = await account({ firstName: 'Flow', lastName: 'Manager', role: 'manager' });
  const umpireUser = await account({ firstName: 'Court', lastName: 'Umpire' });
  const replacementUmpire = await account({ firstName: 'Second', lastName: 'Umpire' });
  const tournament = await models.tournaments.create({
    organizerId: manager._id, name: `TEST DATA - Umpire flow ${day}`, status: 'ongoing',
    startsAt: manilaDateTime(day, '00:00'),
    endsAt: manilaDateTime(manilaDayKey(new Date(+manilaDateTime(day, '00:00') + 2 * 86400000)), '23:00'),
    scoringSettings: {
      pointsPerGame: 3, winBy: 1, cap: 5, gamesPerMatch: 3, roundOverrides: [],
      youreNextMinutes: 30,
      umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15 },
      walkoverPointCredit: null,
    },
  });
  await models.tournament_organizers.create({
    tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active',
  });
  const singles = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 500,
    slotLimit: 8, format: 'group_then_knockout', qualifyPerGroup: 1, drawStatus: 'draft',
  });
  const doubles = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'doubles', gender: 'mixed', entryFee: 900,
    slotLimit: 8, format: 'group_then_knockout', qualifyPerGroup: 1, drawStatus: 'draft',
  });
  const singlesPlayers = await Promise.all(Array.from({ length: 8 }, (_, index) =>
    account({ firstName: `Singles${index + 1}`, lastName: 'TEST' })));
  const singlesEntries = [];
  for (let index = 0; index < singlesPlayers.length; index += 1) {
    singlesEntries.push(await entry(tournament, singles, [singlesPlayers[index]], `ENT-S${String(index + 1).padStart(5, '0')}`, `S-Team-${index + 1}`));
  }
  const doublesEntries = [];
  for (let index = 0; index < 8; index += 1) {
    const pair = await Promise.all([
      account({ firstName: `Pair${index + 1}A`, lastName: 'TEST' }),
      account({ firstName: `Pair${index + 1}B`, lastName: 'TEST' }),
    ]);
    doublesEntries.push(await entry(tournament, doubles, pair, `ENT-D${String(index + 1).padStart(5, '0')}`, `D-Team-${index + 1}`));
  }
  const previousEdition = await models.tournaments.create({
    organizerId: manager._id, name: `TEST DATA - Previous edition ${day}`, status: 'completed',
    startsAt: manilaDateTime(day, '00:00'), endsAt: manilaDateTime(day, '23:00'),
  });
  await models.tournament_organizers.create({
    tournamentId: previousEdition._id, userId: manager._id, role: 'main', status: 'active',
  });
  const previousCategory = await models.tournament_categories.create({
    tournamentId: previousEdition._id, type: 'singles', gender: 'mens', entryFee: 500,
    slotLimit: 8, format: 'group_then_knockout', numGroups: 2, groupSize: 3,
    qualifyPerGroup: 1, knockoutStartAt: 'final', drawStatus: 'locked',
  });
  const previousChampion = await entry(
    previousEdition, previousCategory, [singlesPlayers[0]], 'ENT-OLD001', 'S-Team-1',
  );
  await models.tournament_categories.updateOne({ _id: previousCategory._id }, { $set: {
    'results.championRegistrationId': previousChampion._id,
    'results.championPlayerIds': [singlesPlayers[0]._id],
    'results.championName': 'Singles1 TEST',
    'results.championTeam': 'S-Team-1',
  } });
  await createEditionsService(models).link(manager, tournament._id, { previousEditionId: previousEdition._id });
  const court = await models.tournament_courts.create({
    tournamentId: tournament._id, name: 'TEST COURT 1', status: 'active',
    windows: [{
      startAt: manilaDateTime(day, '00:00'),
      endAt: manilaDateTime(day, '23:59'),
    }],
  });
  const draws = createDrawsService(models, connection, { randomInteger: seededRandomInteger(0x51ADD1E) });
  for (const category of [singles, doubles]) {
    await draws.generate(manager, tournament._id, category._id, { drawRevision: 0 });
    await draws.lock(manager, tournament._id, category._id, { drawRevision: 1, confirm: true });
  }
  assert.equal((await models.tournament_registrations.findById(singlesEntries[0]._id).lean()).seed, 1);
  const scheduling = createSchedulingService(models, connection);
  const generated = await scheduling.generate(manager, tournament._id, 0);
  assert.equal(generated.scheduleRevision, 1);
  const published = await scheduling.publish(manager, tournament._id, 1);
  assert.equal(published.scheduleRevision, 2);
  const matches = await models.matches.find({ tournamentId: tournament._id })
    .sort({ scheduledAt: 1 }).lean();
  const umpireService = createUmpiresService(models, connection, { now: () => clock });
  const invitation = await umpireService.invite(manager, tournament._id, {
    tournamentCourtId: court._id, playerId: umpireUser._id, day, confirmEliminated: false,
  });
  return {
    manager, umpireUser, replacementUmpire, tournament, singles, doubles,
    singlesEntries, doublesEntries, court, matches, scheduling, umpireService, invitation, day,
    setClock: value => { clock = value; },
    getClock: () => clock,
  };
}

async function coinToss(data, user, match, assignmentId) {
  const [entryA, entryB] = await Promise.all([
    models.tournament_registrations.findById(match.entryA).select('playerIds').lean(),
    models.tournament_registrations.findById(match.entryB).select('playerIds').lean(),
  ]);
  return data.umpireService.coinToss(user, match._id, assignmentId, match.scoreSequence ?? 0, {
    serverSide: 'A', serverPlayerId: String(entryA.playerIds[0]),
    receiverPlayerId: String(entryB.playerIds[0]), endA: 'near',
  });
}

async function point(data, user, assignmentId, match, side) {
  const updated = await data.umpireService.point(user, match._id, assignmentId, match.scoreSequence ?? 0, side);
  if (['interval', 'change_ends', 'next_game'].includes(updated.scoreState.prompt)) {
    return data.umpireService.resolvePrompt(user, match._id, assignmentId, updated.scoreSequence);
  }
  return updated;
}

describe('umpire-only scoring lockdown and correction window', () => {
  async function scoringFixture() {
    const manager = await account({ firstName: 'Lock', lastName: 'Manager', role: 'manager' });
    const umpireUser = await account({ firstName: 'Court', lastName: 'Umpire' });
    const outsider = await account({ firstName: 'Out', lastName: 'Sider' });
    const players = await Promise.all([1, 2, 3, 4].map(number => account({ firstName: `LockP${number}`, lastName: 'TEST' })));
    const day = manilaDayKey(new Date());
    let clock = manilaDateTime(day, '10:00');
    const tournament = await models.tournaments.create({
      organizerId: manager._id, name: 'TEST DATA - Scoring lockdown', status: 'ongoing',
      startsAt: manilaDateTime(day, '00:00'), endsAt: nextManilaMidnight(clock),
      scoringSettings: {
        pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 1, roundOverrides: [],
        youreNextMinutes: 30,
        umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, startEarlyMinutes: 30 },
        walkoverPointCredit: null,
      },
    });
    await models.tournament_organizers.create({
      tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active',
    });
    const category = await models.tournament_categories.create({
      tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0, slotLimit: 8,
      format: 'single_elimination', drawStatus: 'locked',
      stageFormats: {
        bracket: { pointsPerGame: 31, winBy: 2, cap: 31, gamesPerMatch: 1, slotMinutes: 20 },
        knockout: { pointsPerGame: 31, winBy: 2, cap: 31, gamesPerMatch: 1, slotMinutes: 20 },
      },
    });
    const [entryA, entryB, entryC, entryD] = await models.tournament_registrations.create([
      [players[0]], [players[1]], [players[2]], [players[3]],
    ].map((pair, index) => ({
      tournamentId: tournament._id, categoryId: category._id, playerIds: pair.map(player => player._id),
      registeredBy: pair[0]._id, status: 'active', paymentStatus: 'paid',
      entryCode: `ENT-LK00${index + 1}`, teamName: `Lock Club ${index + 1}`,
    })));
    const court = await models.tournament_courts.create({
      tournamentId: tournament._id, name: 'TEST Lock Court 1', status: 'active',
      windows: [{ startAt: manilaDateTime(day, '00:00'), endAt: manilaDateTime(day, '23:59') }],
    });
    const semi1 = await models.matches.create({
      tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1,
      round: 'Semifinal 1', matchNumber: 'SF1', entryA: entryA._id, entryB: entryB._id,
      registrationIds: [entryA._id, entryB._id], status: 'scheduled',
      courtId: court._id, scheduledAt: manilaDateTime(day, '10:00'), scheduledEndAt: manilaDateTime(day, '10:20'),
    });
    const semi2 = await models.matches.create({
      tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 2,
      round: 'Semifinal 2', matchNumber: 'SF2', entryA: entryC._id, entryB: entryD._id,
      registrationIds: [entryC._id, entryD._id], status: 'scheduled',
      courtId: court._id, scheduledAt: manilaDateTime(day, '12:00'), scheduledEndAt: manilaDateTime(day, '12:20'),
    });
    const final = await models.matches.create({
      tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 2, position: 1,
      round: 'Final', matchNumber: 'F1', entryA: null, entryB: null, registrationIds: [],
      status: 'scheduled', courtId: court._id,
      scheduledAt: manilaDateTime(day, '14:00'), scheduledEndAt: manilaDateTime(day, '14:20'),
      nextMatchId: null,
    });
    await models.matches.updateOne({ _id: semi1._id }, { $set: { nextMatchId: final._id, nextSlot: 'A' } });
    await models.matches.updateOne({ _id: semi2._id }, { $set: { nextMatchId: final._id, nextSlot: 'B' } });
    const umpireService = createUmpiresService(models, connection, { now: () => clock });
    const invitation = await umpireService.invite(manager, tournament._id, {
      tournamentCourtId: court._id, playerId: umpireUser._id, day, confirmEliminated: false,
    });
    await umpireService.accept(umpireUser, invitation.assignment.id);
    for (const match of [semi1, semi2]) {
      await umpireService.assignMatchUmpire(manager, tournament._id, match._id, { assignmentId: invitation.assignment.id });
    }
    await umpireService.unlock(umpireUser, {
      assignmentId: invitation.assignment.id, name: 'Court Umpire', code: invitation.code,
    });
    const record = (user, matchId, body) => umpireService.umpireResult(user, matchId, {
      assignmentId: invitation.assignment.id,
      expectedSequence: 0, outcomeType: 'NORMAL', games: [{ a: 31, b: 5 }], ...body,
    });
    return {
      manager, umpireUser, outsider, tournament, category, court, day, umpireService, invitation, record, semi1, semi2, final,
      setClock: value => { clock = value; },
    };
  }

  it('keeps result entry with the assigned umpire and rejects organizer score controls', async () => {
    const fixture = await scoringFixture();
    const { manager, umpireUser, outsider, umpireService, invitation, semi1 } = fixture;
    await assert.rejects(umpireService.umpireResult(manager, semi1._id, {
      assignmentId: invitation.assignment.id, expectedSequence: 0, outcomeType: 'NORMAL', games: [{ a: 31, b: 5 }],
    }), error => error.status === 403);
    await assert.rejects(umpireService.umpireResult(outsider, semi1._id, {
      assignmentId: invitation.assignment.id, expectedSequence: 0, outcomeType: 'NORMAL', games: [{ a: 31, b: 5 }],
    }), error => error.status === 403);
    const results = createResultsController(models, connection);
    await assert.rejects(results.disqualify({}, {}), error => error.status === 403);
    const withdrawals = createWithdrawalsController(models, connection, {});
    await assert.rejects(withdrawals.confirmWalkovers({}, {}), error => error.status === 403);
    const recorded = await fixture.record(umpireUser, semi1._id, {});
    assert.equal(recorded.match.status, 'completed');
    assert.ok(recorded.match.completedAt);
  });

  it('allows a match to start at the five-minute cutoff', async () => {
    const { umpireUser, umpireService, invitation, semi1, tournament, setClock } = await scoringFixture();
    const earliestStart = new Date(+semi1.scheduledAt - 5 * 60000);
    await models.tournaments.updateOne({ _id: tournament._id }, { $set: { schedulePublishedAt: earliestStart } });
    const start = () => umpireService.startMatch(umpireUser, invitation.assignment.id, semi1._id, 0);

    setClock(new Date(+earliestStart - 1));
    await assert.rejects(start, error => error.code === 'MATCH_START_TOO_EARLY');
    setClock(earliestStart);
    assert.equal((await start()).match.status, 'live');
  });

  it('requires reasons for retirements and disqualifications', async () => {
    const fixture = await scoringFixture();
    const { umpireUser, umpireService, invitation, semi1, semi2, tournament } = fixture;
    await models.tournaments.updateOne({ _id: tournament._id }, { $set: { schedulePublishedAt: new Date() } });
    // The fixture puts SF1 at 10:00 Manila on the real clock; starting it before 09:55 failed with MATCH_START_TOO_EARLY.
    await models.matches.updateOne({ _id: semi1._id }, { $set: { scheduledAt: new Date(), scheduledEndAt: new Date(Date.now() + 20 * 60000) } });
    const started = await umpireService.startMatch(umpireUser, invitation.assignment.id, semi1._id, 0);
    const [entryA, entryB] = await Promise.all([
      models.tournament_registrations.findById(started.match.entryA).select('playerIds').lean(),
      models.tournament_registrations.findById(started.match.entryB).select('playerIds').lean(),
    ]);
    const tossed = await umpireService.coinToss(umpireUser, semi1._id, invitation.assignment.id, started.match.scoreSequence, {
      serverSide: 'A', serverPlayerId: String(entryA.playerIds[0]),
      receiverPlayerId: String(entryB.playerIds[0]), endA: 'near',
    });
    await assert.rejects(umpireService.retire(umpireUser, semi1._id, invitation.assignment.id, tossed.scoreSequence, 'A', ''),
      error => error.code === 'VALIDATION_ERROR');
    const retired = await umpireService.retire(umpireUser, semi1._id, invitation.assignment.id, tossed.scoreSequence, 'A', 'Ankle injury');
    assert.equal(retired.outcomeType, 'RETIRED');
    await assert.rejects(fixture.record(umpireUser, semi2._id, { outcomeType: 'DISQUALIFIED', winnerSide: 'A', reason: '' }),
      error => error.code === 'VALIDATION_ERROR');
  });

  it('closes the correction window after 10 minutes, a started court match, or a started fed match', async () => {
    const fixture = await scoringFixture();
    const { umpireUser, umpireService, invitation, record, semi1, final } = fixture;
    const completed = (await record(umpireUser, semi1._id, {})).match;
    const correct = body => umpireService.umpireResult(umpireUser, completed._id, {
      assignmentId: invitation.assignment.id, expectedSequence: completed.scoreSequence,
      outcomeType: 'NORMAL', games: [{ a: 31, b: 6 }], ...body,
    }, { correction: true });
    await models.matches.updateOne({ _id: completed._id }, { $set: { completedAt: new Date(+completed.completedAt - 11 * 60000) } });
    await assert.rejects(correct({}), error => error.code === 'CORRECTION_WINDOW_CLOSED');
    await models.matches.updateOne({ _id: completed._id }, { $set: { completedAt: completed.completedAt } });
    const reopened = await correct({});
    assert.equal(reopened.match.corrected, true);
    await models.matches.updateOne({ _id: fixture.semi2._id }, { $set: { status: 'live' } });
    await assert.rejects(correct({}), error => error.code === 'CORRECTION_WINDOW_CLOSED');
    await models.matches.updateOne({ _id: fixture.semi2._id }, { $set: { status: 'scheduled' } });
    await record(umpireUser, fixture.semi2._id, {});
    await models.matches.updateOne({ _id: final._id }, { $set: { status: 'live', entryA: completed.entryA, entryB: completed.entryB } });
    await assert.rejects(correct({}), error => error.code === 'CORRECTION_WINDOW_CLOSED');
    const rolledBack = await models.matches.findById(completed._id).lean();
    assert.deepEqual(rolledBack.score.sets, [{ a: 31, b: 6 }]);
    await models.admin_audit.countDocuments({ targetId: completed._id, action: 'match_result_corrected' }).then(count => assert.ok(count >= 1));
  });
});

describe('umpire flow — isolated deterministic test data', () => {

  it('allows only the unlocked assigned umpire to record a match withdrawal',async()=>{
    const {umpireService,manager,umpireUser,replacementUmpire,invitation,matches,tournament}=await seededTournamentFlow();
    const assignmentId=invitation.assignment.id;
    const match=matches.find(m=>m.stage==='group' && m.entryA && m.entryB);
    const withdraw=user=>umpireService.withdraw(user,match._id,assignmentId,0,'B','Player withdrew');
    await assert.rejects(withdraw(manager),e=>e.status===403);
    await umpireService.accept(umpireUser,assignmentId);
    await assert.rejects(withdraw(umpireUser),e=>e.status===403);
    await umpireService.unlock(umpireUser,{assignmentId,name:'Court Umpire',code:invitation.code});
    await assert.rejects(withdraw(replacementUmpire),e=>e.status===403);
    await assert.rejects(withdraw(umpireUser),e=>e.status===403);
    await umpireService.assignMatchUmpire(manager, tournament._id, match._id, { assignmentId });
    const result=await withdraw(umpireUser);
    assert.equal(result.outcomeType,'WITHDRAWN');
    assert.equal(String(result.winnerRegistrationId),String(match.entryA));
    const monitor=await umpireService.managerMatches(manager,tournament._id,{page:1,limit:20,status:'completed'});
    assert.equal(monitor.data.find(m=>String(m.id)===String(match._id)).winnerSide,0);
    assert.equal(await models.score_events.countDocuments({matchId:match._id,action:'withdrawn',umpireAssignmentId:assignmentId}),1);
  });

  it('hard-blocks unplayed entries and audits manual elimination confirmation for the next day', async () => {
    const flow = await seededTournamentFlow();
    const entryRecord = flow.singlesEntries[0];
    const playerId = entryRecord.playerIds[0];
    const related = await models.matches.find({ tournamentId: flow.tournament._id, registrationIds: entryRecord._id }).lean();
    assert.ok(related.length > 0);
    let eligibility = await flow.umpireService.eligible(
      flow.manager, flow.tournament._id, playerId, flow.court._id, flow.day,
    );
    assert.equal(eligibility.eligible, false);
    assert.ok(eligibility.remainingMatches.length > 0);
    await assert.rejects(flow.umpireService.invite(flow.manager, flow.tournament._id, {
      tournamentCourtId: flow.court._id, playerId, day: flow.day, confirmEliminated: true,
    }), error => error.code === 'UMPIRE_INELIGIBLE');

    await models.matches.updateMany(
      { tournamentId: flow.tournament._id, registrationIds: entryRecord._id },
      { $set: { status: 'completed' } },
    );
    const nextDay = manilaDayKey(new Date(+manilaDateTime(flow.day, '00:00') + 86400000));
    await models.tournament_courts.updateOne({ _id: flow.court._id }, {
      $push: { windows: { startAt: manilaDateTime(nextDay, '00:00'), endAt: manilaDateTime(nextDay, '23:59') } },
    });
    await assert.rejects(flow.umpireService.invite(flow.manager, flow.tournament._id, {
      tournamentCourtId: flow.court._id, playerId, day: nextDay, confirmEliminated: false,
    }), error => error.code === 'ELIMINATION_CONFIRMATION_REQUIRED');
    const result = await flow.umpireService.invite(flow.manager, flow.tournament._id, {
      tournamentCourtId: flow.court._id, playerId, day: nextDay, confirmEliminated: true,
    });
    assert.equal(String(result.assignment.eligibilityConfirmedBy), String(flow.manager._id));
    assert.ok(await models.admin_audit.exists({
      targetId: result.assignment.id, actorId: flow.manager._id, action: 'umpire_elimination_confirmed',
    }));
  });

  it('runs group/doubles draw, schedule publish, umpire scoring, outcomes, correction, resume and code lockout', async () => {
    const flow = await seededTournamentFlow();
    const { manager, umpireUser, replacementUmpire, tournament, singles, doubles, court, day, invitation, umpireService } = flow;
    assert.match(tournament.name, /^TEST DATA -/);
    assert.equal((await models.tournament_categories.find({ tournamentId: tournament._id, drawStatus: 'locked' })).length, 2);
    assert.ok(flow.matches.length >= 12);
    assert.ok((await models.tournaments.findById(tournament._id)).schedulePublishedAt);

    const [umpireAssignment] = await models.umpire_assignments.find({ tournamentId: tournament._id }).lean();
    assert.equal(umpireAssignment.code, undefined);
    assert.notEqual(umpireAssignment.codeHash, invitation.code);
    await assert.rejects(umpireService.invite(manager, tournament._id, {
      tournamentCourtId: court._id, playerId: replacementUmpire._id, day, confirmEliminated: false,
    }), error => error.code === 'CONFLICT');

    await umpireService.accept(umpireUser, umpireAssignment._id);
    const initialDashboard = await umpireService.unlock(umpireUser, {
      assignmentId: umpireAssignment._id, name: 'Court Umpire', code: invitation.code,
    });
    assert.equal(initialDashboard.matches.length, 0);

    const singlesGroups = await models.matches.find({
      categoryId: singles._id, stage: 'group',
    }).sort({ scheduledAt: 1 }).lean();
    const doublesGroups = await models.matches.find({
      categoryId: doubles._id, stage: 'group',
    }).sort({ scheduledAt: 1 }).lean();
    const advanceToMatch = match => flow.setClock(new Date(Math.max(+flow.getClock(), +match.scheduledAt)));
    const selections = [...singlesGroups.slice(0, 3), ...doublesGroups.slice(0, 2)];
    for (const match of selections) {
      await umpireService.assignMatchUmpire(manager, tournament._id, match._id, { assignmentId: umpireAssignment._id });
    }
    const dashboard = await umpireService.dashboard(umpireUser, umpireAssignment._id);
    assert.equal(dashboard.matches.length, selections.length);
    assert.ok(dashboard.matches.every(match => !('contact' in match) && !('code' in match)));
    assert.ok(dashboard.matches.every(match => match.category && match.court && Array.isArray(match.scores)),
      'dashboard carries the match card fields');
    advanceToMatch(singlesGroups[0]);
    const normalMatch = await umpireService.startMatch(umpireUser, umpireAssignment._id, singlesGroups[0]._id, 0);
    assert.equal(normalMatch.match.status, 'live');
    let match = await coinToss(flow, umpireUser, normalMatch.match, umpireAssignment._id);
    let firstPoint = await umpireService.point(umpireUser, match._id, umpireAssignment._id, match.scoreSequence, 'A');
    const undone = await umpireService.undo(umpireUser, match._id, umpireAssignment._id, firstPoint.scoreSequence);
    assert.equal(undone.scoreState.games.at(-1).a, 0);
    assert.equal(undone.scoreState.games.at(-1).b, 0);
    match = undone;
    for (const [side, count] of [['A', 3], ['B', 3], ['A', 3]]) {
      for (let index = 0; index < count; index += 1) {
        match = await point(flow, umpireUser, umpireAssignment._id, match, side);
      }
    }
    assert.equal(match.scoreState.matchWinnerSide, 'A');
    const completed = await umpireService.complete(umpireUser, match._id, umpireAssignment._id, match.scoreSequence);
    assert.equal(completed.outcomeType, 'NORMAL');
    assert.equal(String(completed.winnerRegistrationId), String(normalMatch.match.entryA));
    assert.equal(completed.score.sets.length, 3);
    assert.equal(completed.score.sets[0].a, 3);
    assert.equal(completed.score.sets[1].a, 0);
    assert.equal(completed.score.sets[1].b, 3);
    assert.equal(completed.score.sets[2].a, 3);

    await assert.rejects(umpireService.umpireResult(manager,completed._id,{assignmentId:umpireAssignment._id}),e=>e.status===403);
    const corrected = await umpireService.umpireResult(umpireUser, completed._id, {
      assignmentId:umpireAssignment._id,
      expectedSequence: completed.scoreSequence, outcomeType: 'NORMAL',
      games: [{ a: 3, b: 0 }, { a: 0, b: 3 }, { a: 3, b: 2 }],
      reason: 'TEST DATA correction',
    }, { correction: true });
    assert.equal(corrected.match.corrected, true);
    assert.equal(corrected.match.resultStats.sideA.gamesFor, 2);
    assert.equal(corrected.match.resultStats.sideA.pointsFor, 6);
    assert.equal(corrected.match.resultStats.sideB.pointsAgainst, 6);
    assert.equal(await models.score_events.countDocuments({ matchId: completed._id, action: 'correction' }), 1);

    advanceToMatch(singlesGroups[1]);
    const retirementStart = await umpireService.startMatch(umpireUser, umpireAssignment._id, singlesGroups[1]._id, 0);
    match = await coinToss(flow, umpireUser, retirementStart.match, umpireAssignment._id);
    match = await point(flow, umpireUser, umpireAssignment._id, match, 'A');
    match = await point(flow, umpireUser, umpireAssignment._id, match, 'A');
    match = await point(flow, umpireUser, umpireAssignment._id, match, 'A');
    match = await point(flow, umpireUser, umpireAssignment._id, match, 'B');
    const retired = await umpireService.retire(umpireUser, match._id, umpireAssignment._id, match.scoreSequence, 'A', 'TEST DATA retirement');
    assert.equal(retired.outcomeType, 'RETIRED');
    assert.equal(String(retired.winnerRegistrationId), String(retired.entryB));
    assert.equal(retired.score.sets[0].a, 3);
    assert.equal(retired.score.sets[0].b, 0);
    assert.equal(retired.score.sets[1].a, 0);
    assert.equal(retired.score.sets[1].b, 1);

    advanceToMatch(doublesGroups[0]);
    const walkoverStart = await umpireService.startDefaultTimer(umpireUser, doublesGroups[0]._id, umpireAssignment._id, 0, 'A');
    assert.ok(walkoverStart.defaultDueAt);
    flow.setClock(new Date(+flow.getClock() + 5 * 60000));
    const walkover = await umpireService.finalizeDefault(umpireUser, doublesGroups[0]._id, umpireAssignment._id, walkoverStart.scoreSequence);
    assert.equal(walkover.outcomeType, 'WALKOVER');
    assert.equal(walkover.score.sets.length, 0);
    assert.equal(walkover.resultStats.sideA.pointsFor, 0);
    assert.equal(walkover.resultStats.sideB.pointsFor, 6); // Two games at the fixture's 3-point target.

    advanceToMatch(doublesGroups[1]);
    const doubleTimer = await umpireService.startDefaultTimer(umpireUser, doublesGroups[1]._id, umpireAssignment._id, 0, 'both');
    flow.setClock(new Date(+flow.getClock() + 5 * 60000));
    const doubleDefault = await umpireService.finalizeDefault(umpireUser, doublesGroups[1]._id, umpireAssignment._id, doubleTimer.scoreSequence);
    assert.equal(doubleDefault.status, 'scheduled');
    assert.equal(doubleDefault.outcomeType ?? null, null);
    assert.equal(doubleDefault.defaultDueAt ?? null, null);
    assert.ok(await models.score_events.exists({ matchId: doublesGroups[1]._id, action: 'default_expired' }));
    assert.ok(await models.notifications.exists({ userId: manager._id, title: 'Default expired with no result' }));

    const resumeMatch = singlesGroups[2];
    advanceToMatch(resumeMatch);
    const resumeStarted = await umpireService.startMatch(umpireUser, umpireAssignment._id, resumeMatch._id, 0);
    match = await coinToss(flow, umpireUser, resumeStarted.match, umpireAssignment._id);
    await point(flow, umpireUser, umpireAssignment._id, match, 'A');
    const reassigned = await umpireService.regenerate(manager, tournament._id, umpireAssignment._id, {
      playerId: replacementUmpire._id, confirmEliminated: false,
    });
    await umpireService.accept(replacementUmpire, umpireAssignment._id);
    const resumedDashboard = await umpireService.unlock(replacementUmpire, {
      assignmentId: umpireAssignment._id, name: 'Second Umpire', code: reassigned.code,
    });
    const resumedMatch = resumedDashboard.matches.find(item => String(item.id) === String(resumeMatch._id));
    assert.equal(resumedMatch.scoreState.games.at(-1).a, 1);
    match = await umpireService.startMatch(replacementUmpire, umpireAssignment._id, resumeMatch._id, resumedMatch.scoreSequence).then(result => result.match);
    match = await point(flow, replacementUmpire, umpireAssignment._id, match, 'A');
    assert.equal(match.scoreState.games.at(-1).a, 2);
    assert.equal(match.status, 'live');

    const lockCode = await umpireService.regenerate(manager, tournament._id, umpireAssignment._id, {});
    const wrongCode = lockCode.code === '000000' ? '999999' : '000000';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await assert.rejects(umpireService.unlock(replacementUmpire, {
        assignmentId: umpireAssignment._id, name: 'Second Umpire', code: wrongCode,
      }), error => error.code === 'INVALID_UMPIRE_CODE');
    }
    const locked = await models.umpire_assignments.findById(umpireAssignment._id).lean();
    assert.equal(locked.wrongAttempts, 5);
    assert.ok(locked.lockedUntil > flow.getClock());
    await assert.rejects(umpireService.unlock(replacementUmpire, {
      assignmentId: umpireAssignment._id, name: 'Second Umpire', code: lockCode.code,
    }), error => error.code === 'UMPIRE_CODE_LOCKED');
    assert.equal(await models.notifications.countDocuments({ title: 'Umpire code locked' }), 1);

    const lateCourt = await models.tournament_courts.create({
      tournamentId: tournament._id, name: 'TEST COURT 2', status: 'active',
      windows: [{ startAt: manilaDateTime(day, '00:00'), endAt: manilaDateTime(day, '23:59') }],
    });
    const lateAssignment = await umpireService.invite(manager, tournament._id, {
      tournamentCourtId: lateCourt._id, playerId: replacementUmpire._id, day, confirmEliminated: false,
    });
    await umpireService.accept(replacementUmpire, lateAssignment.assignment.id);
    flow.setClock(new Date(+nextManilaMidnight(manilaDateTime(day, '00:00')) - 1));
    const lastMinute = await umpireService.unlock(replacementUmpire, {
      assignmentId: lateAssignment.assignment.id, name: 'Second Umpire', code: lateAssignment.code,
    });
    assert.equal(lastMinute.assignment.day, day);
    flow.setClock(nextManilaMidnight(manilaDateTime(day, '00:00')));
    await assert.rejects(umpireService.unlock(replacementUmpire, {
      assignmentId: lateAssignment.assignment.id, name: 'Second Umpire', code: lateAssignment.code,
    }), error => error.code === 'UMPIRE_CODE_EXPIRED');
    assert.deepEqual(await runUmpireCodeExpiryJob({ models, at: flow.getClock() }), { expired: 1 });
    assert.deepEqual(await runUmpireCodeExpiryJob({ models, at: flow.getClock() }), { expired: 0 });

    const final = await models.matches.findById(completed._id).lean();
    assert.equal(final.outcomeType, 'NORMAL');
    assert.equal(final.resultStats.sideA.pointsFor, 6);
    assert.equal((await models.matches.findById(retired._id)).outcomeType, 'RETIRED');
    assert.equal((await models.matches.findById(walkover._id)).outcomeType, 'WALKOVER');
    assert.equal((await models.matches.findById(doubleDefault._id)).status, 'scheduled');
  });

  it('hides BYE and unscheduled matches from live monitoring and sorts by time', async () => {
    const { umpireService, manager, tournament, matches } = await seededTournamentFlow();
    const timed = matches.filter(match => match.scheduledAt);
    assert.ok(timed.length > 0);
    const categoryId = timed[0].categoryId;
    const [bye, unscheduled] = await models.matches.create([
      {
        tournamentId: tournament._id, categoryId, stage: 'knockout', roundNo: 1, position: 99,
        round: 'Quarterfinal 99', matchNumber: 'QF99', entryA: timed[0].entryA, entryB: null,
        registrationIds: [timed[0].entryA].filter(Boolean), status: 'bye',
      },
      {
        tournamentId: tournament._id, categoryId, stage: 'knockout', roundNo: 1, position: 98,
        round: 'Quarterfinal 98', matchNumber: 'QF98', entryA: timed[0].entryA, entryB: timed[0].entryB,
        registrationIds: [timed[0].entryA, timed[0].entryB].filter(Boolean), status: 'scheduled',
        courtId: null, scheduledAt: null, scheduledEndAt: null, unscheduledReason: 'No court window fits.',
      },
    ]);
    const monitor = await umpireService.managerMatches(manager, tournament._id, { page: 1, limit: 100 });
    const ids = monitor.data.map(match => String(match.id));
    assert.ok(!ids.includes(String(bye._id)));
    assert.ok(!ids.includes(String(unscheduled._id)));
    assert.ok(monitor.data.every(match => match.scheduledAt));
    const times = monitor.data.map(match => +new Date(match.scheduledAt));
    assert.deepEqual(times, [...times].sort((first, second) => first - second));
  });
});
