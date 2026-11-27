import { createTournamentsController } from '../src/controllers/tournaments.js';
import { createSchedulingController } from '../src/controllers/scheduling.js';
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { reserveCourt } from '../src/services/bookings.js';
import { createDrawsService } from '../src/services/draws.js';
import { createSchedulingService, detectScheduleConflicts, runScheduleReminderJob } from '../src/services/scheduling.js';
import { manilaDateTime, manilaDayKey, manilaParts } from '../src/services/manila-time.js';
import { scheduleQuery } from '../src/validators/scheduling.js';

let replica;
let connection;
let models;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_schedule_test'), { autoIndex: false }).asPromise();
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

async function fixture({ startsAt = new Date(Date.now() + 60 * 60000), linkCourt = true } = {}) {
  const [manager, playerA, playerB, booker] = await models.users.create([
    { email: 'manager@example.test', passwordHash: 'unused', profile: { firstName: 'M', lastName: 'One' }, roles: ['player', 'tournament_organizer'], status: 'active' },
    { email: 'player-a@example.test', passwordHash: 'unused', profile: { firstName: 'A', lastName: 'Player' }, roles: ['player'], status: 'active' },
    { email: 'player-b@example.test', passwordHash: 'unused', profile: { firstName: 'B', lastName: 'Player' }, roles: ['player'], status: 'active' },
    { email: 'booker@example.test', passwordHash: 'unused', profile: { firstName: 'Booker', lastName: 'Player' }, roles: ['player'], status: 'active' },
  ]);
  const bookingCourt = await models.courts.create({
    name: `Court ${new mongoose.Types.ObjectId()}`, courtNumber: '1', hourlyRate: 450, type: 'standard', status: 'available',
  });
  const tournament = await models.tournaments.create({
    organizerId: manager._id, name: 'Manila Open', status: 'closed',
    scoringSettings: {
      pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 1, roundOverrides: [],
      youreNextMinutes: 30,
    },
  });
  await models.tournament_organizers.create({
    tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active',
  });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0, slotLimit: 8,
    format: 'round_robin', drawStatus: 'locked',
  });
  const [entryA, entryB] = await models.tournament_registrations.create([
    { tournamentId: tournament._id, categoryId: category._id, playerIds: [playerA._id], registeredBy: playerA._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-AAAAAA' },
    { tournamentId: tournament._id, categoryId: category._id, playerIds: [playerB._id], registeredBy: playerB._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-BBBBBB' },
  ]);
  const endAt = new Date(+startsAt + 30 * 60000);
  const tournamentCourt = await models.tournament_courts.create({
    tournamentId: tournament._id, name: 'Court 1', courtListingId: linkCourt ? bookingCourt._id : null,
    status: 'active',
    windows: [{ startAt: new Date(+startsAt - 60 * 60000), endAt: new Date(+startsAt + 5 * 60 * 60000) }],
  });
  const match = await models.matches.create({
    tournamentId: tournament._id, categoryId: category._id, stage: 'group', groupKey: 'A',
    roundNo: 1, position: 1, round: 'Group A · Round 1', matchNumber: 'A-1-1',
    entryA: entryA._id, entryB: entryB._id, registrationIds: [entryA._id, entryB._id],
    courtId: linkCourt ? bookingCourt._id : tournamentCourt._id,
    scheduledAt: startsAt, scheduledEndAt: endAt, status: 'scheduled',
  });
  return { manager, playerA, playerB, booker, bookingCourt, tournament, category, entryA, entryB, tournamentCourt, match, endAt };
}

describe('schedule conflicts', () => {
  it('detects shared-player overlap, insufficient rest, double-booked courts and court windows', async () => {
    const { tournament, bookingCourt, entryA, entryB } = await fixture();
    const secondEntry = await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: entryA.categoryId, playerIds: [entryA.playerIds[0]], registeredBy: entryA.playerIds[0],
      status: 'active', paymentStatus: 'paid',
    });
    const start = manilaDateTime('2027-02-01', '10:00');
    const first = {
      _id: new mongoose.Types.ObjectId(), tournamentId: tournament._id, entryA: entryA._id, entryB: entryB._id,
      status: 'scheduled', scheduledAt: start, scheduledEndAt: new Date(+start + 30 * 60000), courtId: bookingCourt._id,
    };
    const overlap = {
      _id: new mongoose.Types.ObjectId(), tournamentId: tournament._id, entryA: secondEntry._id, entryB: entryB._id,
      status: 'scheduled', scheduledAt: new Date(+start + 10 * 60000),
      scheduledEndAt: new Date(+start + 40 * 60000), courtId: bookingCourt._id,
    };
    const conflicts = await detectScheduleConflicts(models, tournament._id, [first, overlap], [{
      _id: new mongoose.Types.ObjectId(), name: 'Tournament court', courtListingId: bookingCourt._id,
      windows: [{ startAt: new Date(+start + 15 * 60000), endAt: new Date(+start + 35 * 60000) }],
    }], tournament);
    assert.ok(conflicts.some(item => item.type === 'court_double_booked'));
    assert.ok(conflicts.some(item => item.type === 'player_overlap'));
    assert.ok(conflicts.some(item => item.type === 'outside_court_window'));

    const rested = {
      ...overlap, _id: new mongoose.Types.ObjectId(),
      scheduledAt: new Date(+first.scheduledEndAt + 10 * 60000),
      scheduledEndAt: new Date(+first.scheduledEndAt + 40 * 60000),
      courtId: new mongoose.Types.ObjectId(),
    };
    const restConflicts = await detectScheduleConflicts(models, tournament._id, [first, rested], [], tournament);
    assert.ok(restConflicts.some(item => item.type === 'insufficient_rest' && item.restMinutes === 10));
  });
});

describe('schedule publishing, notifications and booking race', () => {
  it('publishes blocks, sends notices once, and releases affected court blocks on cancellation', async () => {
    const startsAt = manilaDateTime(manilaDayKey(new Date(Date.now() + 86400000)), '10:00');
    const data = await fixture({ startsAt });
    const service = createSchedulingService(models, connection);
    const published = await service.publish(data.manager, data.tournament._id, 0);
    assert.equal(published.matchCount, 1);
    assert.equal(await models.court_blocks.countDocuments({ matchId: data.match._id, status: 'active' }), 1);
    assert.equal(await models.notifications.countDocuments({ related: { tournamentId: data.tournament._id } }), 2);
    await assert.rejects(reserveCourt(models, connection, data.booker, {
      courtId: data.bookingCourt._id, startAt: startsAt, endAt: data.endAt,
    }), error => error.code === 'TOURNAMENT_BLOCKED'
      && error.details.actionUrl === `/player/matches?tournament=${data.tournament._id}`);

    const secondBookingCourt = await models.courts.create({
      name: `Court ${new mongoose.Types.ObjectId()}`, courtNumber: '2', hourlyRate: 450, type: 'standard', status: 'available',
    });
    const secondTournamentCourt = await models.tournament_courts.create({
      tournamentId: data.tournament._id, name: 'Court 2', courtListingId: secondBookingCourt._id, status: 'active',
      windows: [{ startAt: new Date(+startsAt - 60 * 60000), endAt: new Date(+startsAt + 5 * 60 * 60000) }],
    });
    const parts = manilaParts(startsAt);
    await service.edit(data.manager, data.tournament._id, data.match._id, {
      scheduleRevision: 1, courtId: String(secondTournamentCourt._id),
      date: manilaDayKey(startsAt), startTime: `${parts.hour}:${parts.minute}`, locked: false,
    });
    const moved = await models.matches.findById(data.match._id).lean();
    assert.equal(moved.scheduleHistory.length, 1);
    assert.equal(String(moved.courtId), String(secondBookingCourt._id));
    assert.equal(await models.court_blocks.countDocuments({ courtId: data.bookingCourt._id, status: 'active' }), 0);
    assert.equal(await models.court_blocks.countDocuments({ courtId: secondBookingCourt._id, status: 'active' }), 1);
    assert.equal(await models.notifications.countDocuments({ related: { tournamentId: data.tournament._id } }), 4);

    const jobNow = new Date(+startsAt - 5 * 60000);
    assert.deepEqual(await runScheduleReminderJob({ models, now: jobNow }), { reminders: 1 });
    assert.deepEqual(await runScheduleReminderJob({ models, now: jobNow }), { reminders: 0 });
    assert.equal(await models.notifications.countDocuments({ title: "You're next" }), 2);

    const cancelled = await service.cancelCourt(data.manager, data.tournament._id, secondTournamentCourt._id, 2);
    assert.equal(cancelled.affectedMatches.length, 1);
    assert.equal(await models.court_blocks.countDocuments({ matchId: data.match._id, status: 'active' }), 0);
    assert.equal(await models.court_blocks.countDocuments({ matchId: data.match._id, status: 'released' }), 1);
  });

  it('auto-schedules locked category matches in round order and skips byes', async () => {
    const data = await fixture({ startsAt: new Date(Date.now() + 60 * 60000), linkCourt: false });
    const placeholder = await models.matches.create({
      tournamentId: data.tournament._id, categoryId: data.category._id,
      stage: 'knockout', roundNo: 1, position: 1, round: 'Quarterfinal 1', matchNumber: 'QF1',
      entryA: null, entryB: null, registrationIds: [], status: 'scheduled',
    });
    const bye = await models.matches.create({
      tournamentId: data.tournament._id, categoryId: data.category._id,
      stage: 'knockout', roundNo: 1, position: 2, round: 'Quarterfinal 2', matchNumber: 'QF2',
      entryA: data.entryA._id, entryB: null, registrationIds: [data.entryA._id], status: 'bye',
    });
    const result = await createSchedulingService(models, connection).generate(data.manager, data.tournament._id, 0);
    assert.equal(result.count, 2);
    const [group, knockout, skipped] = await Promise.all([
      models.matches.findById(data.match._id).lean(),
      models.matches.findById(placeholder._id).lean(),
      models.matches.findById(bye._id).lean(),
    ]);
    assert.ok(group.scheduledAt < knockout.scheduledAt);
    assert.equal(skipped.scheduledAt, undefined);
    assert.equal(String(group.courtId), String(data.tournamentCourt._id));
  });

  it('rejects one of two concurrent edits with the same schedule revision', async () => {
    const startsAt = new Date(Date.now() + 60 * 60000);
    const data = await fixture({ startsAt, linkCourt: false });
    const service = createSchedulingService(models, connection);
    const times = [startsAt, new Date(+startsAt + 30 * 60000)].map(value => {
      const parts = manilaParts(value);
      return {
        date: manilaDayKey(value), startTime: `${parts.hour}:${parts.minute}`,
      };
    });
    const changes = times.map(time => service.edit(data.manager, data.tournament._id, data.match._id, {
      scheduleRevision: 0, courtId: String(data.tournamentCourt._id), ...time, locked: false,
    }));
    const outcomes = await Promise.allSettled(changes);
    assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(outcomes.filter(result => result.status === 'rejected').length, 1);
    assert.equal((await models.tournaments.findById(data.tournament._id)).scheduleRevision, 1);
  });

  it('unpublishes and releases schedule blocks when a manager resets a published draw', async () => {
    const startsAt = manilaDateTime(manilaDayKey(new Date(Date.now() + 86400000)), '10:00');
    const data = await fixture({ startsAt });
    await createSchedulingService(models, connection).publish(data.manager, data.tournament._id, 0);
    await createDrawsService(models, connection).reset(data.manager, data.tournament._id, data.category._id, {
      drawRevision: 0, confirm: true,
    });
    const tournament = await models.tournaments.findById(data.tournament._id).lean();
    assert.equal(tournament.schedulePublishedAt, null);
    assert.equal(await models.court_blocks.countDocuments({ tournamentId: data.tournament._id, status: 'active' }), 0);
    assert.equal(await models.notifications.countDocuments({ title: 'Tournament schedule unpublished' }), 2);
  });

  it('serializes simultaneous booking and tournament block creation for the same slot', async () => {
    const startsAt = manilaDateTime(manilaDayKey(new Date(Date.now() + 86400000)), '10:00');
    const data = await fixture({ startsAt });
    const service = createSchedulingService(models, connection);
    const booking = reserveCourt(models, connection, data.booker, {
      courtId: data.bookingCourt._id, startAt: startsAt, endAt: data.endAt,
    });
    const block = service.publish(data.manager, data.tournament._id, 0);
    const outcomes = await Promise.allSettled([booking, block]);
    assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(outcomes.filter(result => result.status === 'rejected').length, 1);
    const [createdBookings, activeBlocks] = await Promise.all([
      models.bookings.countDocuments({ courtId: data.bookingCourt._id, status: { $in: ['pending', 'confirmed', 'checked_in'] } }),
      models.court_blocks.countDocuments({ courtId: data.bookingCourt._id, status: 'active' }),
    ]);
    assert.equal(createdBookings + activeBlocks, 1);
  });
});

describe('schedule list query', () => {
  it('treats the date filter as optional, as the organizer and player schedule pages send none by default', () => {
    assert.deepEqual(scheduleQuery.parse({ page: '1', limit: '20' }), { page: 1, limit: 20 });
    assert.equal(scheduleQuery.parse({ date: '2026-12-01' }).date, '2026-12-01');
    assert.throws(() => scheduleQuery.parse({ date: '12/01/2026' }));
  });
});

describe('conflict messages and earliest valid time', () => {
  const RAW_CODES = ['slot_length_changed', 'outside_court_window', 'feeder_not_finished', 'court_double_booked', 'player_overlap', 'insufficient_rest'];
  async function planned() {
    const f = await fixture({ startsAt: manilaDateTime('2028-03-01', '10:00') });
    await models.tournaments.updateOne({ _id: f.tournament._id }, { $set: {
      status: 'open', startsAt: manilaDateTime('2028-03-01', '08:00'), endsAt: manilaDateTime('2028-03-01', '18:00'),
    } });
    const format = { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, slotMinutes: 30 };
    await models.tournament_categories.updateOne({ _id: f.category._id }, { $set: { stageFormats: { bracket: format, knockout: format } } });
    await models.matches.updateOne({ _id: f.match._id }, { $set: {
      stage: 'group', groupKey: 'A', roundNo: 1, position: 1, round: 'Bracket A · Round 1', matchNumber: 'A-1-1',
      scheduledAt: manilaDateTime('2028-03-01', '10:00'), scheduledEndAt: manilaDateTime('2028-03-01', '10:30'),
    } });
    const child = await models.matches.create({
      tournamentId: f.tournament._id, categoryId: f.category._id, stage: 'knockout', roundNo: 1, position: 1,
      round: 'Semifinal 1', matchNumber: 'SF-1', sourceGroupA: 'A', entryA: null, entryB: null,
      registrationIds: [], status: 'scheduled', courtId: f.tournamentCourt.courtListingId ?? f.tournamentCourt._id,
      scheduledAt: manilaDateTime('2028-03-01', '10:10'), scheduledEndAt: manilaDateTime('2028-03-01', '10:40'),
    });
    return { ...f, child };
  }
  it('describes every conflict in plain words without raw codes', async () => {
    const f = await planned();
    const tournament = await models.tournaments.findById(f.tournament._id).lean();
    const courts = await models.tournament_courts.find({ tournamentId: f.tournament._id }).lean();
    const all = await models.matches.find({ tournamentId: f.tournament._id }).lean();
    const conflicts = await detectScheduleConflicts(models, f.tournament._id, all, courts, tournament);
    assert.ok(conflicts.some(item => item.type === 'feeder_not_finished'));
    assert.ok(conflicts.some(item => item.type === 'court_double_booked'));
    for (const conflict of conflicts) {
      assert.equal(typeof conflict.message, 'string');
      assert.ok(conflict.message.length > 20);
      for (const code of RAW_CODES) assert.ok(!conflict.message.includes(code), `${code} leaked into "${conflict.message}"`);
    }
    const feeder = conflicts.find(item => item.type === 'feeder_not_finished');
    assert.match(feeder.message, /Semifinal 1/);
    assert.match(feeder.message, /Bracket A/);
  });
  it('hides raw conflict codes from the organiser API', async () => {
    const f = await planned();
    const controller = createSchedulingController(models, connection);
    let body;
    await controller.conflicts(
      { user: f.manager, params: { id: String(f.tournament._id) }, queryInput: { page: 1, limit: 20 } },
      { json: result => { body = result; } },
    );
    assert.ok(body.data.length > 0);
    for (const conflict of body.data) {
      assert.ok(!('type' in conflict));
      assert.equal(typeof conflict.message, 'string');
    }
    assert.ok(!JSON.stringify(body).match(/feeder_not_finished|court_double_booked|player_overlap|insufficient_rest|outside_court_window|slot_length_changed/));
  });
  it('previews and applies the earliest valid time, then audits it', async () => {
    const f = await planned();
    const service = createSchedulingService(models, connection);
    const revision = (await models.tournaments.findById(f.tournament._id).lean()).scheduleRevision ?? 0;
    const preview = await service.earliest(f.manager, f.tournament._id, f.child._id);
    assert.ok(+preview.scheduledAt >= +manilaDateTime('2028-03-01', '10:30') + 30 * 60000);
    assert.equal(+preview.scheduledEndAt - +preview.scheduledAt, 30 * 60000);
    const moved = await service.moveToEarliest(f.manager, f.tournament._id, f.child._id, revision);
    assert.equal(moved.scheduleRevision, revision + 1);
    const after = await models.matches.findById(f.child._id).lean();
    assert.equal(+after.scheduledAt, +preview.scheduledAt);
    assert.equal(after.unscheduledReason, null);
    assert.equal(await models.admin_audit.countDocuments({ targetId: f.tournament._id, action: 'match_moved_earliest' }), 1);
    const tournament = await models.tournaments.findById(f.tournament._id).lean();
    const courts = await models.tournament_courts.find({ tournamentId: f.tournament._id }).lean();
    const remaining = (await detectScheduleConflicts(models, f.tournament._id,
      await models.matches.find({ tournamentId: f.tournament._id }).lean(), courts, tournament))
      .filter(item => [item.matchId, item.otherMatchId].some(value => String(value) === String(f.child._id)));
    assert.equal(remaining.length, 0);
  });
  it('refuses locked matches and reports when no slot fits', async () => {
    const f = await planned();
    const service = createSchedulingService(models, connection);
    await models.matches.updateOne({ _id: f.child._id }, { $set: { scheduleLocked: true } });
    await assert.rejects(service.earliest(f.manager, f.tournament._id, f.child._id), error => error.code === 'CONFLICT');
    await models.matches.updateOne({ _id: f.child._id }, { $set: { scheduleLocked: false, scheduledAt: null, scheduledEndAt: null, courtId: null } });
    await models.tournament_courts.updateMany({ tournamentId: f.tournament._id }, { $set: { windows: [{
      startAt: manilaDateTime('2028-03-01', '10:00'), endAt: manilaDateTime('2028-03-01', '10:10'),
    }] } });
    await assert.rejects(service.earliest(f.manager, f.tournament._id, f.child._id), error => error.code === 'NO_SLOT_AVAILABLE');
  });
});

describe('player Matches page data', () => {
  async function matchesFixture() {
    const [manager, player, other, stranger] = await models.users.create([
      { email: 'matches-manager@example.test', passwordHash: 'unused', profile: { firstName: 'M', lastName: 'One' }, roles: ['player', 'tournament_organizer'], status: 'active' },
      { email: 'matches-player@example.test', passwordHash: 'unused', profile: { firstName: 'Mine', lastName: 'Player' }, roles: ['player'], status: 'active' },
      { email: 'matches-other@example.test', passwordHash: 'unused', profile: { firstName: 'O', lastName: 'Player' }, roles: ['player'], status: 'active' },
      { email: 'matches-stranger@example.test', passwordHash: 'unused', profile: { firstName: 'S', lastName: 'Tranger' }, roles: ['player'], status: 'active' },
    ]);
    const tournament = await models.tournaments.create({
      organizerId: manager._id, name: 'Matches Cup', status: 'open',
      startsAt: manilaDateTime('2028-05-01', '08:00'), endsAt: manilaDateTime('2028-05-02', '18:00'),
      schedulePublishedAt: new Date(), scoringSettings: { restRequired: true },
    });
    await models.tournament_organizers.create({
      tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active',
    });
    const format = { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, slotMinutes: 30 };
    const category = await models.tournament_categories.create({
      tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0, slotLimit: 8,
      format: 'single_elimination', drawStatus: 'locked', stageFormats: { bracket: format, knockout: format },
    });
    const [entryA, entryB, entryC] = await models.tournament_registrations.create([
      { tournamentId: tournament._id, categoryId: category._id, playerIds: [player._id], registeredBy: player._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-M1' },
      { tournamentId: tournament._id, categoryId: category._id, playerIds: [other._id], registeredBy: other._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-M2' },
      { tournamentId: tournament._id, categoryId: category._id, playerIds: [stranger._id], registeredBy: stranger._id, status: 'active', paymentStatus: 'paid', entryCode: 'ENT-M3' },
    ]);
    const court = await models.tournament_courts.create({
      tournamentId: tournament._id, name: 'Court 1', status: 'active',
      windows: [
        { startAt: manilaDateTime('2028-05-01', '08:00'), endAt: manilaDateTime('2028-05-01', '18:00') },
        { startAt: manilaDateTime('2028-05-02', '08:00'), endAt: manilaDateTime('2028-05-02', '18:00') },
      ],
    });
    const mine = await models.matches.create({
      tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1,
      round: 'Semifinal 1', matchNumber: 'SF1', entryA: entryA._id, entryB: entryB._id,
      registrationIds: [entryA._id, entryB._id], status: 'scheduled', courtId: court._id,
      scheduledAt: manilaDateTime('2028-05-01', '10:00'), scheduledEndAt: manilaDateTime('2028-05-01', '10:30'),
    });
    const tba = await models.matches.create({
      tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 2,
      round: 'Semifinal 2', matchNumber: 'SF2', entryA: entryA._id, entryB: entryC._id,
      registrationIds: [entryA._id, entryC._id], status: 'scheduled', courtId: null,
      scheduledAt: null, scheduledEndAt: null, unscheduledReason: 'No court window fits the slot and player availability.',
    });
    const service = createSchedulingService(models, connection);
    return { manager, player, stranger, tournament, category, court, mine, tba, service };
  }
  const query = (overrides = {}) => ({ page: 1, limit: 20, ...overrides });

  it('lists day tabs and filters by day and status, and never shows unscheduled matches', async () => {
    const f = await matchesFixture();
    const schedule = await f.service.getPlayerSchedule(f.player, f.tournament._id, query({}));
    assert.deepEqual(schedule.days.map(day => day.date), ['2028-05-01', '2028-05-02']);
    assert.match(schedule.days[0].label, /^Day 1 - /);
    assert.equal(schedule.unscheduledCount, 0);
    assert.equal(schedule.hasEntry, true);
    assert.ok(schedule.data.every(match => match.scheduledAt));
    assert.ok(!schedule.data.some(match => String(match.id) === String(f.tba._id)));
    const dayOne = await f.service.getPlayerSchedule(f.player, f.tournament._id, query({ date: '2028-05-01' }));
    assert.deepEqual(dayOne.data.map(match => String(match.id)), [String(f.mine._id)]);
    const pending = await f.service.getPlayerSchedule(f.player, f.tournament._id, query({ status: 'live' }));
    assert.equal(pending.data.length, 0);
    const stranger = await f.service.getPlayerSchedule(f.stranger, f.tournament._id, query({}));
    assert.equal(stranger.hasEntry, true);
    assert.equal((await f.service.getPlayerSchedule(f.manager, f.tournament._id, query({}))).hasEntry, false);
  });

  it('blocks publishing while matches still need a time', async () => {
    const f = await matchesFixture();
    await models.tournaments.updateOne({ _id: f.tournament._id }, { $set: { schedulePublishedAt: null } });
    await models.matches.create({
      tournamentId: f.tournament._id, categoryId: f.category._id, stage: 'knockout', roundNo: 1, position: 99,
      round: 'Quarterfinal 99', matchNumber: 'QF99', entryA: f.mine.entryA, entryB: null,
      registrationIds: [f.mine.entryA], status: 'bye',
    });
    await assert.rejects(
      f.service.publish(f.manager, f.tournament._id, 0),
      error => error.code === 'UNSCHEDULED' && /still need a time/.test(error.message),
    );
    await models.matches.updateOne(
      { _id: f.tba._id },
      { $set: { courtId: f.court._id, scheduledAt: manilaDateTime('2028-05-01', '11:00'), scheduledEndAt: manilaDateTime('2028-05-01', '11:30'), unscheduledReason: null } },
    );
    const revision = (await models.tournaments.findById(f.tournament._id).lean()).scheduleRevision ?? 0;
    const published = await f.service.publish(f.manager, f.tournament._id, revision);
    assert.equal(published.matchCount, 2);
  });

  it('sorts player matches by scheduled time', async () => {
    const f = await matchesFixture();
    await models.matches.updateOne(
      { _id: f.tba._id },
      { $set: { courtId: f.court._id, scheduledAt: manilaDateTime('2028-05-01', '09:00'), scheduledEndAt: manilaDateTime('2028-05-01', '09:30'), unscheduledReason: null } },
    );
    const schedule = await f.service.getPlayerSchedule(f.player, f.tournament._id, query({}));
    const times = schedule.data.map(match => +new Date(match.scheduledAt));
    assert.deepEqual(times, [...times].sort((a, b) => a - b));
  });

  it('lists unscheduled matches with reasons for the organizer', async () => {
    const f = await matchesFixture();
    const bye = await models.matches.create({
      tournamentId: f.tournament._id, categoryId: f.category._id, stage: 'knockout', roundNo: 1, position: 99,
      round: 'Quarterfinal 99', matchNumber: 'QF99', entryA: f.mine.entryA, entryB: null,
      registrationIds: [f.mine.entryA], status: 'bye',
    });
    const manager = await f.service.getManager(f.manager, f.tournament._id, { page: 1, limit: 20 });
    assert.equal(manager.meta.unscheduledCount, 1);
    assert.equal(manager.meta.unscheduled.length, 1);
    assert.equal(String(manager.meta.unscheduled[0].id), String(f.tba._id));
    assert.equal(manager.meta.unscheduled[0].round, 'Semifinal 2');
    assert.ok(manager.meta.unscheduled[0].reason);
    assert.ok(!manager.meta.unscheduled.some(item => String(item.id) === String(bye._id)));
  });

  it('sorts timed matches before unscheduled, with BYE last', async () => {
    const f = await matchesFixture();
    const bye = await models.matches.create({
      tournamentId: f.tournament._id, categoryId: f.category._id, stage: 'knockout', roundNo: 1, position: 99,
      round: 'Quarterfinal 99', matchNumber: 'QF99', entryA: f.mine.entryA, entryB: null,
      registrationIds: [f.mine.entryA], status: 'bye',
    });
    const manager = await f.service.getManager(f.manager, f.tournament._id, { page: 1, limit: 20 });
    assert.deepEqual(
      manager.matches.map(match => String(match._id)),
      [String(f.mine._id), String(f.tba._id), String(bye._id)],
    );
  });

  it('sorts confirmed matchups before TBD placeholders', async () => {
    const f = await matchesFixture();
    const tbd = await models.matches.create({
      tournamentId: f.tournament._id, categoryId: f.category._id, stage: 'knockout', roundNo: 1, position: 98,
      round: 'Semifinal 3', matchNumber: 'SF3', entryA: f.mine.entryA, entryB: null,
      registrationIds: [f.mine.entryA], status: 'scheduled',
    });
    const manager = await f.service.getManager(f.manager, f.tournament._id, { page: 1, limit: 20 });
    assert.deepEqual(
      manager.matches.map(match => String(match._id)),
      [String(f.mine._id), String(f.tba._id), String(tbd._id)],
    );
  });

  it('marks the signed-in side, slot length, and umpire state for cards', async () => {
    const f = await matchesFixture();
    const schedule = await f.service.getPlayerSchedule(f.player, f.tournament._id, query({ mine: true }));
    assert.equal(schedule.data.length, 1);
    const mine = schedule.data.find(match => String(match.id) === String(f.mine._id));
    assert.equal(mine.mySide, 0);
    assert.equal(mine.gamesPerMatch, 3);
    assert.ok(Array.isArray(mine.sides[0].rosterNames) && mine.sides[0].rosterNames.length > 0);
    const manager = await f.service.getManager(f.manager, f.tournament._id, { page: 1, limit: 20 });
    const listed = manager.matches.find(match => String(match._id) === String(f.mine._id));
    assert.equal(listed.gamesPerMatch, 3);
    assert.ok(listed.sides[0].rosterNames.length > 0);
    assert.ok('umpire' in listed && listed.umpire === null);
  });
});

describe('daily court planner and configuration fixes', () => {
  const date = '2028-02-01';
  const day = {date,count:1,startTime:'08:00',endTime:'09:00',lunchStart:'',lunchEnd:'',dinnerStart:'',dinnerEnd:''};
  async function setup({shared=false}={}) {
    const f = await fixture({startsAt:manilaDateTime(date,'08:00')});
    const id=f.tournament._id;
    await models.tournaments.updateOne({_id:id},{$set:{startsAt:manilaDateTime(date,'08:00'),endsAt:manilaDateTime(date,'18:00')}});
    const format = {pointsPerGame:21,winBy:2,cap:30,gamesPerMatch:3,slotMinutes:30};
    await models.tournament_categories.updateOne({_id:f.category._id},{$set:{stageFormats:{bracket:format,knockout:format}}});
    await models.matches.updateOne({_id:f.match._id},{$set:{scheduledAt:null,scheduledEndAt:null,courtId:null}});
    for(let i=0;i<(shared?1:2);i++) await models.matches.create({
      tournamentId:id,categoryId:f.category._id,stage:'group',groupKey:'B',round:'Bracket B',position:i+2,matchNumber:'B'+i,status:'scheduled',
      ...(shared?{entryA:f.entryA._id}:{}),
    });
    const service=createSchedulingService(models,connection);
    await service.configure(f.manager,id,{scheduleRevision:0,day});
    return {...f,id,service};
  }
  for(const lock of ['live','published']) {
    it('rejects a category scoring edit when '+lock,async()=>{
      const f=await setup();
      if(lock==='live') await models.matches.updateOne({_id:f.match._id},{$set:{status:'live'}});
      else await models.tournaments.updateOne({_id:f.id},{$set:{schedulePublishedAt:new Date()}});
      const format={pointsPerGame:31,winBy:2,cap:31,gamesPerMatch:1,slotMinutes:20};
      const req={user:f.manager,params:{id:String(f.id),catId:String(f.category._id)},input:{stageFormats:{bracket:format,knockout:format}}};
      await assert.rejects(createTournamentsController(models,connection,{}).updateCategory(req,{}),e=>e.code==='SCORING_LOCKED');
    });
  }
  for(const key of ['court','extend','day','format','rest']) {
    it('applies and audits the '+key+' fix and recomputes its effect',async()=>{
      const f=await setup({shared:key==='rest'});
      const before=await f.service.fit(f.manager,f.id);
      const option=before.options.find(o=>o.key.split('-')[0]===key);
      assert.ok(option,key);
      await f.service.configure(f.manager,f.id,{scheduleRevision:before.revision,option:option.key});
      const after=await f.service.fit(f.manager,f.id);
      assert.equal(after.shortMatches,option.shortMatches);
      assert.equal(after.shortMinutes,option.shortMinutes);
      assert.ok(after.shortMinutes<before.shortMinutes);
      assert.equal(await models.admin_audit.countDocuments({targetId:f.id,reason:option.label}),1);
    });
  }
  it('keeps published slots while scheduling remaining and aligns booking blocks with the daily break',async()=>{
    const f=await setup();
    await models.matches.deleteOne({tournamentId:f.id,matchNumber:'B1'});
    await f.service.generate(f.manager,f.id,1);
    const first=await models.matches.findOne({tournamentId:f.id,scheduledAt:{$ne:null}}).lean();
    await models.matches.updateOne({_id:first._id},{$set:{scheduleLocked:true}});
    await f.service.publish(f.manager,f.id,2);
    await f.service.configure(f.manager,f.id,{scheduleRevision:3,day:{...day,endTime:'11:00',lunchStart:'09:00',lunchEnd:'10:00'}});
    await f.service.generate(f.manager,f.id,4,true);
    const after=await models.matches.findById(first._id).lean();
    assert.equal(+after.scheduledAt,+first.scheduledAt);
    assert.equal(await models.matches.countDocuments({tournamentId:f.id,scheduledAt:null}),0);
    const blocks=await models.court_blocks.find({tournamentCourtId:f.tournamentCourt._id,status:'active'}).sort({startAt:1}).lean();
    assert.equal(blocks.length,2);
    assert.equal(+blocks[0].endAt,+manilaDateTime(date,'09:00'));
    assert.equal(+blocks[1].startAt,+manilaDateTime(date,'10:00'));
  });
});
