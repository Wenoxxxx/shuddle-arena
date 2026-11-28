import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';

const { ObjectId } = mongoose.Types;
let replica, connection, models, db;
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };
const count = name => db.collection(name).countDocuments();

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_data_layer'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  db = connection.db;
}, { timeout: 180000 });
beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  for (const name of ['teams', 'stored_files']) await db.collection(name).deleteMany({});
});
after(async () => {
  await connection?.close();
  await replica?.stop();
});

const player = (fields = {}) => models.users.create({
  email: `${new ObjectId()}@example.com`, passwordHash: 'hash', roles: ['player'], status: 'active',
  profile: { firstName: 'Ana', lastName: 'Cruz', team: 'Smash Club', teamKey: 'smash club', address: ADDRESS }, ...fields,
});

describe('users are stored across the account tables', () => {
  it('splits roles, profile, address and team, and rebuilds the same document', async () => {
    const user = await player();
    assert.equal(await count('users'), 1);
    assert.equal(await count('user_roles'), 1);
    assert.equal(await count('player_profiles'), 1);
    assert.equal(await count('teams'), 1);
    const stored = await db.collection('users').findOne({ _id: user._id });
    assert.equal(stored.roles, undefined, 'roles are not stored on users');
    assert.equal(stored.profile, undefined, 'the profile is not stored on users');
    const read = await models.users.findById(user._id).lean();
    assert.deepEqual(read.roles, ['player']);
    assert.equal(read.profile.firstName, 'Ana');
    assert.equal(read.profile.team, 'Smash Club');
    assert.equal(read.profile.teamKey, 'smash club');
    assert.equal(read.profile.address.cityName, 'City of Makati');
    assert.equal(read.profile.address.regionCode, '13');
    assert.equal(read.passwordHash, undefined, 'select: false still hides the password hash');
  });

  it('applies update operators, document saves and filters on rebuilt fields', async () => {
    const user = await player();
    const result = await models.users.updateOne({ _id: user._id }, { $addToSet: { roles: 'tournament_organizer' }, $set: { 'profile.phone': '09171234567' } });
    assert.equal(result.modifiedCount, 1);
    const found = await models.users.findOne({ roles: 'tournament_organizer', 'profile.phone': '09171234567' }).select('+passwordHash roles').lean();
    assert.deepEqual(found.roles, ['player', 'tournament_organizer']);
    assert.equal(found.passwordHash, 'hash');
    const doc = await models.users.findById(user._id);
    doc.profile.firstName = 'Anna';
    await doc.save();
    assert.equal((await models.users.findById(user._id).lean()).profile.firstName, 'Anna');
    assert.equal(await models.users.countDocuments({ 'profile.team': 'Smash Club' }), 1);
    assert.deepEqual((await models.users.distinct('roles')).sort(), ['player', 'tournament_organizer']);
  });

  it('keeps a lone middle initial and derives it from a middle name', async () => {
    const user = await player();
    await models.users.updateOne({ _id: user._id }, { $set: { 'profile.middleInitial': 'D' } });
    assert.equal((await models.users.findById(user._id).lean()).profile.middleInitial, 'D');
    await models.users.updateOne({ _id: user._id }, { $set: { 'profile.middleName': 'santos' }, $unset: { 'profile.middleInitial': 1 } });
    const read = await models.users.findById(user._id).lean();
    assert.equal(read.profile.middleInitial, 'S');
    assert.equal((await db.collection('player_profiles').findOne({ userId: user._id })).middleInitial, undefined);
  });

  it('deletes the account tables with the user', async () => {
    const user = await player({ adminPin: { hash: 'pin', setAt: new Date(), failedAttempts: 0 }, staff: { status: 'active', joinedAt: new Date() } });
    assert.equal(await count('admin_pins'), 1);
    assert.equal(await count('staff_memberships'), 1);
    await models.users.deleteOne({ _id: user._id });
    for (const name of ['users', 'user_roles', 'player_profiles', 'admin_pins', 'staff_memberships']) assert.equal(await count(name), 0, name);
  });

  it('upserts through findOneAndUpdate and rejects duplicate emails with E11000', async () => {
    const user = await player();
    await assert.rejects(models.users.create({ email: user.email, roles: ['player'], status: 'active', profile: { firstName: 'B', lastName: 'C' } }), error => error.code === 11000);
    const upserted = await models.integration_settings.findOneAndUpdate(
      { key: 'leaflet' }, { $set: { enabled: true, updatedBy: user._id } }, { upsert: true, new: true },
    ).lean();
    assert.equal(upserted.key, 'leaflet');
    assert.equal((await db.collection('integration_settings').findOne()).integrationKey, 'leaflet');
  });
});

/** A tournament with one singles category and two paid entries, written through the models. */
async function tournamentFixture() {
  const [organizer, a, b] = await Promise.all([player(), player({ profile: { firstName: 'Ana', lastName: 'Cruz', team: 'Smash Club', teamKey: 'smash club', address: ADDRESS } }), player({ profile: { firstName: 'Ben', lastName: 'Lim', team: 'Net Ninjas', teamKey: 'net ninjas', address: ADDRESS } })]);
  const tournament = await models.tournaments.create({
    organizerId: organizer._id, name: 'Data Cup', status: 'open', sport: 'badminton',
    payment: { bankDetails: 'BPI', paymentDeadline: new Date(), reminderLeadHours: 24 },
    scoringSettings: { youreNextMinutes: 15, roundOverrides: [{ round: 'Final', pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3 }], umpireSettings: { wrongAttemptLimit: 5 } },
    contactPerson: { name: 'Olga', phone: '0917' },
  });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 8, format: 'single_elimination',
    stageFormats: { knockout: { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, slotMinutes: 30 } },
  });
  const entry = (user, team) => models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id, playerIds: [user._id], registeredBy: user._id, submittedBy: user._id,
    status: 'active', amount: 500, teamName: team, teamKey: team.toLowerCase(),
  });
  const [entryA, entryB] = [await entry(a, 'Smash Club'), await entry(b, 'Net Ninjas')];
  return { organizer, a, b, tournament, category, entryA, entryB };
}

describe('tournaments, entries and matches', () => {
  it('splits tournament settings and finds tournaments by their main organizer', async () => {
    const { organizer, tournament } = await tournamentFixture();
    for (const name of ['tournament_payment_settings', 'tournament_scoring_settings', 'tournament_round_overrides']) assert.equal(await count(name), 1, name);
    const main = await db.collection('tournament_organizers').findOne({ tournamentId: tournament._id });
    assert.equal(main.role, 'main');
    const read = await models.tournaments.findOne({ organizerId: organizer._id }).lean();
    assert.equal(String(read.organizerId), String(organizer._id));
    assert.equal(read.payment.bankDetails, 'BPI');
    assert.equal(read.scoringSettings.roundOverrides[0].round, 'Final');
    assert.equal(read.scoringSettings.umpireSettings.wrongAttemptLimit, 5);
    assert.deepEqual(read.contactPerson, { name: 'Olga', phone: '0917' });
    // An explicit main organizer row (as the create-tournament route writes) replaces the automatic one.
    await models.tournament_organizers.create({ tournamentId: tournament._id, userId: organizer._id, role: 'main', status: 'active' });
    assert.equal(await count('tournament_organizers'), 1);
    await models.tournaments.updateOne({ _id: tournament._id }, { $set: { postponement: { startsAt: new Date(), reason: 'Rain', by: organizer._id } } });
    await models.tournaments.updateOne({ _id: tournament._id }, { $set: { postponement: { startsAt: new Date(), reason: 'Typhoon', by: organizer._id } } });
    assert.equal(await count('tournament_postponements'), 2, 'each postponement is kept');
    assert.equal((await models.tournaments.findById(tournament._id).lean()).postponement.reason, 'Typhoon');
  });

  it('stores entry players, invites, team, guests and withdrawal, and derives tournament and payment status', async () => {
    const { tournament, entryA, a, b } = await tournamentFixture();
    let read = await models.tournament_registrations.findById(entryA._id).lean();
    assert.equal(String(read.tournamentId), String(tournament._id));
    assert.equal(read.paymentStatus, 'unpaid');
    assert.equal(read.teamName, 'Smash Club');
    assert.equal(String(read.registrantId), String(a._id), 'the registrant is the first player when no invite names someone');
    assert.deepEqual(await models.tournament_registrations.find({ tournamentId: tournament._id, playerIds: a._id }).distinct('_id'), [entryA._id]);

    await models.tournament_registrations.updateOne({ _id: entryA._id }, { $set: { partnerId: b._id, partnerStatus: 'pending', partnerInvitedAt: new Date() }, $push: { playerIds: b._id } });
    await models.payments.create({ userId: a._id, type: 'tournament', registrationId: entryA._id, amount: 500, currency: 'PHP', method: 'gcash', status: 'paid', jerseySizes: [{ playerId: a._id, size: 'M' }] });
    read = await models.tournament_registrations.findOne({ partnerId: b._id, partnerStatus: 'pending' }).lean();
    assert.equal(read.paymentStatus, 'paid');
    assert.deepEqual(read.playerIds.map(String), [String(a._id), String(b._id)]);
    assert.equal((await db.collection('registration_players').findOne({ playerId: a._id })).jerseySize, 'M');

    await models.tournament_registrations.updateOne({ _id: entryA._id }, { $set: {
      status: 'withdrawn', withdrawal: { at: new Date(), by: a._id, reason: 'injury', beforeCutoff: true, drawLocked: false },
      guests: [{ firstName: 'Gia', lastName: 'Uy', birthdate: new Date('2010-01-01'), sex: 'female', cityCode: '80300', teamName: 'Juniors' }],
    } });
    const payment = await models.payments.findOne({ registrationId: entryA._id }).lean();
    await models.refunds.create({ type: 'tournament', registrationId: entryA._id, paymentId: payment._id, amount: 500, status: 'pending', source: 'withdrawal' });
    read = await models.tournament_registrations.findById(entryA._id).lean();
    assert.equal(read.refundStatus, 'refund_pending');
    assert.equal(read.withdrawal.reason, 'injury');
    assert.equal(read.guests[0].cityName, 'City of Makati');
    assert.equal(read.guests[0].teamName, 'Juniors');
    const refund = await models.refunds.findOne({ type: 'tournament', registrationId: entryA._id }).lean();
    assert.equal(String(refund.registrationId), String(entryA._id));
    assert.equal((await db.collection('refunds').findOne()).registrationId, undefined, 'a refund with a payment reaches its entry through it');
  });

  it('stores match slots, games and live state, and derives labels, loser and result stats', async () => {
    const { tournament, category, entryA, entryB } = await tournamentFixture();
    const next = await models.matches.create({ tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 2, position: 1, round: 'Final', matchNumber: '2-1', entryA: null, entryB: null, labelA: 'Winner of G1', labelB: 'TBD', status: 'scheduled', drawRevision: 1 });
    const match = await models.matches.create({
      tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1, round: 'Semifinals', matchNumber: '1-1',
      entryA: entryA._id, entryB: entryB._id, labelA: 'old snapshot', registrationIds: [entryA._id, entryB._id], status: 'live',
      nextMatchId: next._id, nextSlot: 'A', drawRevision: 1,
      score: { sets: [{ a: 21, b: 15 }, { a: 3, b: 1 }], walkover: false },
      scoreState: { currentGame: 2, games: [{ a: 21, b: 15 }, { a: 3, b: 1 }], gamesWonA: 1, gamesWonB: 0, serverSide: 'A', ends: { A: 'near', B: 'far' },
        courtSides: { A: { left: entryA.playerIds[0], right: null }, B: { left: entryB.playerIds[0], right: null } }, prompt: null, matchWinnerSide: null },
    });
    assert.equal(await count('match_entries'), 4);
    assert.equal(await count('match_games'), 2);
    assert.equal(await count('match_court_positions'), 2);
    let read = await models.matches.findById(match._id).lean();
    assert.equal(read.labelA, 'Ana Cruz · Smash Club', 'labels of known entries come from the entry');
    assert.equal(String(read.tournamentId), String(tournament._id));
    assert.deepEqual(read.scoreState.ends, { A: 'near', B: 'far' });
    assert.equal(read.scoreState.courtSides.A.right, null);
    assert.equal((await models.matches.findById(next._id).lean()).labelA, 'Winner of G1', 'an unknown slot keeps its placeholder');

    await models.matches.updateOne({ _id: match._id, status: 'live' }, { $set: {
      status: 'completed', outcomeType: 'NORMAL', winnerRegistrationId: entryA._id, completedAt: new Date(),
      'score.sets': [{ a: 21, b: 15 }, { a: 21, b: 18 }], 'scoreState.games': [{ a: 21, b: 15 }, { a: 21, b: 18 }],
    } });
    read = await models.matches.findOne({ registrationIds: entryB._id, status: 'completed' }).lean();
    assert.equal(String(read.loserRegistrationId), String(entryB._id));
    assert.deepEqual(read.resultStats.sideA, { gamesFor: 2, gamesAgainst: 0, pointsFor: 42, pointsAgainst: 33 });
    assert.equal(await count('match_games'), 2);
    assert.equal(await models.matches.countDocuments({ tournamentId: tournament._id }), 2);
  });
});

describe('normalized constraints (brief section 7, items 1 and 2)', () => {
  it('rejects invalid rows and duplicate keys', async () => {
    const { tournament, category, organizer, entryA } = await tournamentFixture();
    await assert.rejects(db.collection('user_roles').insertOne({ userId: organizer._id, role: 'wizard' }), error => error.code === 121);
    await assert.rejects(db.collection('player_profiles').insertOne({ userId: organizer._id }), error => error.code === 121);
    await assert.rejects(db.collection('user_roles').insertOne({ userId: organizer._id, role: 'player' }), error => error.code === 11000, 'duplicate role');
    await assert.rejects(db.collection('player_profiles').insertOne({ userId: organizer._id, firstName: 'X', lastName: 'Y', idStatus: 'unverified', duplicateFlag: false }), error => error.code === 11000, 'second profile');
    const other = await player();
    await assert.rejects(db.collection('tournament_organizers').insertOne({ tournamentId: tournament._id, userId: other._id, role: 'main', status: 'active', createdAt: new Date() }), error => error.code === 11000, 'second active main organizer');
    await assert.rejects(db.collection('stage_formats').insertOne({ categoryId: category._id, stage: 'knockout' }), error => error.code === 11000, 'duplicate stage');
    const match = await models.matches.create({ tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1, round: 'Final', matchNumber: '1-1', entryA: entryA._id, status: 'scheduled', score: { sets: [{ a: 1, b: 0 }] } });
    await assert.rejects(db.collection('match_games').insertOne({ matchId: match._id, gameNo: 1, pointsA: 0, pointsB: 0 }), error => error.code === 11000, 'duplicate game number');
    await models.score_events.create({ matchId: match._id, sequence: 1, actorId: organizer._id, action: 'start', before: '{}', after: '{}' });
    await assert.rejects(models.score_events.create({ matchId: match._id, sequence: 1, actorId: organizer._id, action: 'point', before: '{}', after: '{}' }), error => error.code === 11000, 'duplicate sequence');
    const verified = { verificationStatus: 'verified', identityKey: 'cruz|ana|1990-01-01', birthdate: new Date('1990-01-01') };
    await player({ profile: { firstName: 'Ana', lastName: 'Cruz', ...verified } });
    await assert.rejects(player({ profile: { firstName: 'Ana', lastName: 'Cruz', ...verified } }), error => error.code === 11000, 'second verified player with the same identity');
  });

  it('keeps pool umpire invites on their tournament and court invites on their court', async () => {
    const { tournament, organizer, a } = await tournamentFixture();
    const court = await models.tournament_courts.create({ tournamentId: tournament._id, name: 'Court 1', status: 'active', windows: [{ startAt: new Date(), endAt: new Date(Date.now() + 3600000) }] });
    await models.umpire_assignments.create({ tournamentId: tournament._id, playerId: a._id, invitedBy: organizer._id, status: 'invited', wrongAttempts: 0 });
    await models.umpire_assignments.create({ tournamentId: tournament._id, tournamentCourtId: court._id, day: '2026-12-01', playerId: a._id, invitedBy: organizer._id, status: 'invited', wrongAttempts: 0 });
    const stored = await db.collection('umpire_assignments').find().sort({ _id: 1 }).toArray();
    assert.equal(String(stored[0].tournamentId), String(tournament._id), 'pool invites keep their tournament');
    assert.equal(stored[1].tournamentId, undefined, 'court invites reach the tournament through the court');
    assert.equal(await models.umpire_assignments.countDocuments({ tournamentId: tournament._id, playerId: a._id }), 2);
    assert.equal(await models.umpire_assignments.countDocuments({ tournamentId: tournament._id, tournamentCourtId: { $exists: false } }), 1);
  });
});

describe('1-to-1 splits of long tables (split addenda)', () => {
  it('stores tournaments as a core plus 1-to-1 rows and reads them back flat', async () => {
    const { tournament, organizer } = await tournamentFixture();
    const core = await db.collection('tournaments').findOne({ _id: tournament._id });
    assert.deepEqual(Object.keys(core).sort(), ['_id', 'createdAt', 'name', 'sport', 'status', 'updatedAt']);
    for (const name of ['tournament_details', 'tournament_schedules', 'tournament_registration_settings', 'tournament_contacts']) {
      assert.equal(await db.collection(name).countDocuments({ tournamentId: tournament._id }), 1, name);
    }
    assert.equal(await count('tournament_lifecycle'), 0, 'optional rows exist only with a value');
    assert.equal(await count('tournament_editions'), 0);
    await models.tournaments.updateOne({ _id: tournament._id }, { $set: { venue: 'Hall A', startsAt: new Date('2027-01-02'), archivedAt: new Date(), editionNumber: 2 } });
    const read = await models.tournaments.findOne({ venue: 'Hall A', archivedAt: { $ne: null } }).lean();
    assert.equal(read.editionNumber, 2);
    assert.equal(read.contactPerson.name, 'Olga');
    assert.equal(String(read.organizerId), String(organizer._id));
    assert.equal(await models.tournaments.countDocuments({ startsAt: { $gte: new Date('2027-01-01') } }), 1);
    await assert.rejects(db.collection('tournament_schedules').insertOne({ tournamentId: tournament._id }), error => error.code === 11000, 'one schedule per tournament');
    await models.tournaments.deleteOne({ _id: tournament._id });
    for (const name of ['tournament_details', 'tournament_schedules', 'tournament_lifecycle', 'tournament_editions']) assert.equal(await count(name), 0, name);
  });

  it('writes the core and its required 1-to-1 rows in one transaction', async () => {
    const organizer = await player();
    await assert.rejects(connection.transaction(async session => {
      await models.tournaments.create([{ organizerId: organizer._id, name: 'Rolled back', status: 'draft' }], { session });
      throw new Error('stop');
    }), /stop/);
    for (const name of ['tournaments', 'tournament_details', 'tournament_schedules', 'tournament_registration_settings', 'tournament_organizers']) assert.equal(await count(name), 0, name);
  });

  it('splits profiles, payments, bookings, categories, entries, matches and umpire codes', async () => {
    const { tournament, category, entryA, entryB, a, organizer } = await tournamentFixture();
    assert.equal(await db.collection('player_contacts').countDocuments({ barangayCode: '80300001' }), 3);
    assert.equal((await db.collection('player_profiles').findOne({ userId: a._id })).barangayCode, undefined);
    assert.equal(await count('category_draw_settings'), 1);
    const court = await models.courts.create({ name: 'Split court', courtNumber: '9', status: 'available' });
    const booking = await models.bookings.create({ courtId: court._id, playerId: a._id, startAt: new Date(), endAt: new Date(Date.now() + 3600000), status: 'checked_in', checkedInAt: new Date() });
    assert.equal(await count('booking_check_ins'), 1);
    assert.equal(await count('booking_cancellations'), 0);
    assert.ok((await models.bookings.findOne({ checkedInAt: { $ne: null } }).lean()).checkedInAt);
    const payment = await models.payments.create({ userId: a._id, type: 'booking', bookingId: booking._id, amount: 450, currency: 'PHP', method: 'gcash', provider: 'gcash', providerReference: 'REF-1', status: 'failed' });
    await models.payments.create({ userId: a._id, type: 'booking', bookingId: booking._id, amount: 450, currency: 'PHP', method: 'gcash', provider: 'gcash', providerReference: 'REF-1', status: 'pending' });
    await assert.rejects(models.payments.create({ userId: a._id, type: 'booking', bookingId: booking._id, amount: 450, currency: 'PHP', method: 'gcash', provider: 'gcash', providerReference: 'REF-1', status: 'pending' }),
      error => error.code === 11000, 'a reference is used by one live payment at a time; a failed one may be reused');
    assert.equal((await models.payments.findById(payment._id).lean()).providerReference, 'REF-1');
    await models.tournament_registrations.updateOne({ _id: entryA._id }, { $set: { paymentDeadline: new Date(), decision: 'approved', decidedBy: organizer._id } });
    assert.equal(await models.tournament_registrations.countDocuments({ decision: 'approved', paymentDeadline: { $ne: null } }), 1);
    const match = await models.matches.create({ tournamentId: tournament._id, categoryId: category._id, stage: 'knockout', roundNo: 1, position: 1, round: 'Final', matchNumber: '1-1', entryA: entryA._id, entryB: entryB._id, status: 'scheduled', scheduledAt: new Date() });
    assert.equal(await count('match_schedule_slots'), 1);
    assert.equal(await count('match_results'), 0);
    await models.matches.updateOne({ _id: match._id }, { $set: { status: 'completed', outcomeType: 'WALKOVER', winnerRegistrationId: entryA._id } });
    assert.equal((await models.matches.findOne({ outcomeType: 'WALKOVER' }).lean()).winnerRegistrationId.toString(), String(entryA._id));
    await models.umpire_assignments.create({ tournamentId: tournament._id, playerId: a._id, invitedBy: organizer._id, status: 'invited', wrongAttempts: 0 });
    assert.equal((await db.collection('umpire_access_codes').findOne()).codeHash, undefined, 'a pool invite has no code yet');
  });
});
