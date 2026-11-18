import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createDrawsService } from '../src/services/draws.js';
import { createSchedulingService } from '../src/services/scheduling.js';
import { createUmpiresService, runUmpireCodeExpiryJob } from '../src/services/umpires.js';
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
      umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 15, startEarlyMinutes: 5 },
      walkoverPointCredit: null,
    },
  });
  await models.tournament_organizers.create({
    tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active',
  });
  const singles = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 500,
    slotLimit: 8, format: 'group_then_knockout', numGroups: 2, groupSize: 3,
    qualifyPerGroup: 1, knockoutStartAt: 'final', drawStatus: 'draft',
  });
  const doubles = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'doubles', gender: 'mixed', entryFee: 900,
    slotLimit: 8, format: 'group_then_knockout', numGroups: 2, groupSize: 3,
    qualifyPerGroup: 1, knockoutStartAt: 'final', drawStatus: 'draft',
  });
  const singlesPlayers = await Promise.all(Array.from({ length: 6 }, (_, index) =>
    account({ firstName: `Singles${index + 1}`, lastName: 'TEST' })));
  const singlesEntries = [];
  for (let index = 0; index < singlesPlayers.length; index += 1) {
    singlesEntries.push(await entry(tournament, singles, [singlesPlayers[index]], `ENT-S${String(index + 1).padStart(5, '0')}`, `S-Team-${index + 1}`));
  }
  const doublesEntries = [];
  for (let index = 0; index < 6; index += 1) {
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
    let dashboard = await umpireService.unlock(umpireUser, {
      assignmentId: umpireAssignment._id, name: 'Court Umpire', code: invitation.code,
    });
    assert.equal(dashboard.matches.length, flow.matches.length);
    assert.ok(dashboard.matches.every(match => !('contact' in match) && !('code' in match)));
    assert.ok(dashboard.matches.every(match => match.category && match.court && Array.isArray(match.scores)),
      'dashboard carries the match card fields');

    const singlesGroups = await models.matches.find({
      categoryId: singles._id, stage: 'group',
    }).sort({ scheduledAt: 1 }).lean();
    const doublesGroups = await models.matches.find({
      categoryId: doubles._id, stage: 'group',
    }).sort({ scheduledAt: 1 }).lean();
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

    const walkoverStart = await umpireService.startDefaultTimer(umpireUser, doublesGroups[0]._id, umpireAssignment._id, 0, 'A');
    assert.ok(walkoverStart.defaultDueAt);
    flow.setClock(new Date(+flow.getClock() + 5 * 60000));
    const walkover = await umpireService.finalizeDefault(umpireUser, doublesGroups[0]._id, umpireAssignment._id, walkoverStart.scoreSequence);
    assert.equal(walkover.outcomeType, 'WALKOVER');
    assert.equal(walkover.score.sets.length, 0);
    assert.equal(walkover.resultStats.sideA.pointsFor, 0);
    assert.equal(walkover.resultStats.sideB.pointsFor, 42); // default credit 21-0 per game needed (2 of 3)

    const doubleTimer = await umpireService.startDefaultTimer(umpireUser, doublesGroups[1]._id, umpireAssignment._id, 0, 'both');
    flow.setClock(new Date(+flow.getClock() + 5 * 60000));
    const doubleDefault = await umpireService.finalizeDefault(umpireUser, doublesGroups[1]._id, umpireAssignment._id, doubleTimer.scoreSequence);
    assert.equal(doubleDefault.outcomeType, 'DOUBLE_DEFAULT');
    assert.equal(doubleDefault.winnerRegistrationId, null);
    assert.equal(doubleDefault.loserRegistrationId, null);

    const resumeMatch = singlesGroups[2];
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
    assert.equal((await models.matches.findById(doubleDefault._id)).outcomeType, 'DOUBLE_DEFAULT');
  });
});
