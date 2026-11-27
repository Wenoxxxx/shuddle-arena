import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { migrateNormalize, planMigration } from '../scripts/migrate-normalize.js';
import { createModels } from '../src/models/index.js';

const { ObjectId } = mongoose.Types;
let replica, source, target;

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  source = await mongoose.createConnection(replica.getUri('legacy_source'), { autoIndex: false }).asPromise();
  target = await mongoose.createConnection(replica.getUri('normalized_target'), { autoIndex: false }).asPromise();
}, { timeout: 180000 });
after(async () => {
  await source?.close();
  await target?.close();
  await replica?.stop();
});

/** A small pre-normalization database written with the old document shapes. */
async function seedLegacy(db) {
  const now = new Date('2026-11-01T02:00:00Z');
  const organizer = new ObjectId(); const playerA = new ObjectId(); const playerB = new ObjectId(); const playerC = new ObjectId();
  const profile = (firstName, team) => ({
    firstName, lastName: 'Cruz', team, teamKey: team.toLowerCase(), birthdate: new Date('1995-01-02'), sex: 'male',
    address: { regionCode: '13', regionName: 'NCR', provinceCode: '803', provinceName: 'Makati', cityCode: '80300', cityName: 'City of Makati', barangayCode: '80300001', barangayName: 'Bangkal' },
    idStatus: 'unverified', duplicateFlag: false, verificationStatus: 'none',
  });
  await db.collection('users').insertMany([
    { _id: organizer, email: 'org@example.com', roles: ['player', 'tournament_organizer'], status: 'active', profile: profile('Olga', 'Smash Club'), createdAt: now, updatedAt: now, lockedAt: null },
    { _id: playerA, email: 'a@example.com', roles: ['player'], status: 'active', profile: profile('Ana', 'Smash Club'), terms: { version: '2026-01', acceptedAt: now }, createdAt: now, updatedAt: now },
    { _id: playerB, email: 'b@example.com', roles: ['player'], status: 'active', profile: profile('Ben', 'Net Ninjas'), createdAt: now, updatedAt: now },
    { _id: playerC, email: 'c@example.com', roles: ['player', 'staff'], status: 'active', profile: profile('Cy', 'Net Ninjas'), staff: { status: 'active', joinedAt: now }, createdAt: now, updatedAt: now },
  ]);
  const tournament = new ObjectId();
  await db.collection('tournaments').insertOne({
    _id: tournament, organizerId: organizer, name: 'Legacy Open', sport: 'badminton', status: 'ongoing', jerseyOption: true,
    payment: { bankDetails: 'BPI 123', paymentDeadline: now, reminderLeadHours: 24 },
    scoringSettings: { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, roundOverrides: [{ round: 'Final', pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3 }], youreNextMinutes: 15, umpireSettings: { wrongAttemptLimit: 5, cooldownMinutes: 10, startEarlyMinutes: 15 }, restRequired: false },
    contactPerson: { name: 'Olga', phone: '0917', email: 'org@example.com' },
    createdAt: now, updatedAt: now,
  });
  await db.collection('tournament_organizers').insertOne({ _id: new ObjectId(), tournamentId: tournament, userId: organizer, role: 'main', status: 'active', createdAt: now });
  const category = new ObjectId();
  await db.collection('tournament_categories').insertOne({
    _id: category, tournamentId: tournament, type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 8, format: 'single_elimination',
    drawStatus: 'locked', stageFormats: { knockout: { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 3, slotMinutes: 30 } }, createdAt: now, updatedAt: now,
  });
  const entryA = new ObjectId(); const entryB = new ObjectId();
  await db.collection('tournament_registrations').insertMany([
    { _id: entryA, tournamentId: tournament, categoryId: category, playerIds: [playerA], registeredBy: playerA, submittedBy: playerA, registrantId: playerA, status: 'active', paymentStatus: 'paid', amount: 500, currency: 'PHP', teamName: 'Smash Club', teamKey: 'smash club', entryCode: 'ENT-A', createdAt: now, updatedAt: now },
    { _id: entryB, tournamentId: tournament, categoryId: category, playerIds: [playerB], registeredBy: playerB, submittedBy: playerB, registrantId: playerB, status: 'active', paymentStatus: 'paid', amount: 500, currency: 'PHP', teamName: 'Net Ninjas', teamKey: 'net ninjas', entryCode: 'ENT-B', createdAt: now, updatedAt: now },
    { _id: new ObjectId(), tournamentId: tournament, playerIds: [playerC], registeredBy: playerC, status: 'submitted', paymentStatus: 'unpaid', createdAt: now },
  ]);
  const payment = new ObjectId();
  await db.collection('payments').insertOne({
    _id: payment, userId: playerA, type: 'tournament', registrationId: entryA, amount: 500, currency: 'PHP', method: 'gcash', provider: 'gcash', status: 'paid',
    jerseySizes: [{ playerId: playerA, size: 'M' }], createdAt: now, paidAt: now,
  });
  await db.collection('matches').insertOne({
    _id: new ObjectId(), tournamentId: tournament, categoryId: category, stage: 'knockout', roundNo: 1, position: 1, gameNumber: 1,
    round: 'Final', matchNumber: '1-1', entryA, entryB, labelA: 'Ana Cruz · Smash Club', labelB: 'Ben Cruz · Net Ninjas', registrationIds: [entryA, entryB],
    status: 'completed', outcomeType: 'NORMAL', winnerRegistrationId: entryA, loserRegistrationId: entryB,
    score: { sets: [{ a: 21, b: 15 }, { a: 21, b: 18 }], walkover: false, note: '' },
    resultStats: { sideA: { gamesFor: 2, gamesAgainst: 0, pointsFor: 42, pointsAgainst: 33 }, sideB: { gamesFor: 0, gamesAgainst: 2, pointsFor: 33, pointsAgainst: 42 } },
    drawRevision: 1, createdAt: now, updatedAt: now,
  });
  const court = new ObjectId();
  await db.collection('courts').insertOne({ _id: court, name: 'Court 1', courtNumber: '1', status: 'available', hourlyRate: 450, createdAt: now, updatedAt: now });
  const booking = new ObjectId();
  await db.collection('bookings').insertOne({ _id: booking, courtId: court, playerId: playerB, startAt: now, endAt: new Date(now.getTime() + 3600000), durationMinutes: 60, amount: 450, status: 'completed', paymentStatus: 'paid', source: 'counter', createdAt: now, updatedAt: now });
  await db.collection('refund_requests').insertOne({ _id: new ObjectId(), bookingId: booking, paymentId: null, requestedBy: playerB, amount: 450, reason: 'Rain', status: 'pending', createdAt: now });
  await db.collection('notifications').insertOne({ _id: new ObjectId(), userId: playerA, type: 'tournament', channel: 'in_app', title: 'Hi', message: 'Hello', related: { tournamentId: tournament, registrationId: entryA }, createdAt: now });
  return { tournament, entryA, entryB, playerA, booking };
}

describe('migrate-normalize', () => {
  it('plans without writing, then copies the legacy shapes into the normalized collections idempotently', async () => {
    const ids = await seedLegacy(source.db);
    const dryRun = await migrateNormalize(source, null, { apply: false });
    assert.equal(dryRun.mode, 'dry-run');
    assert.equal((await target.db.listCollections().toArray()).length, 0, 'a dry run writes nothing');
    assert.equal(dryRun.skipped.filter(item => item.collection === 'tournament_registrations').length, 1, 'an entry without a category is listed, not migrated');
    assert.equal(dryRun.mismatchTotals['paymentStatus.cashBackfill'], 2, 'the counter booking and entry B, paid without a ledger row, are backfilled and logged');

    const applied = await migrateNormalize(source, target, { apply: true });
    const { verification } = applied;
    assert.deepEqual(Object.entries(verification.parents).filter(([, row]) => !row.ok), []);
    assert.deepEqual(Object.entries(verification.children).filter(([, row]) => !row.ok), []);
    assert.deepEqual(verification.orphans, {});
    assert.deepEqual(verification.invalid, {});
    assert.equal(verification.parents.refunds.target, 1, 'the legacy booking refund joined refunds');

    const models = createModels(target);
    const entry = await models.tournament_registrations.findById(ids.entryA).lean();
    assert.equal(String(entry.tournamentId), String(ids.tournament));
    assert.equal(entry.paymentStatus, 'paid');
    assert.equal(entry.teamName, 'Smash Club');
    const payment = await models.payments.findOne({ registrationId: ids.entryA }).lean();
    assert.deepEqual(payment.jerseySizes.map(item => item.size), ['M']);
    const [match] = await models.matches.find({ tournamentId: ids.tournament }).lean();
    assert.equal(match.labelA, 'Ana Cruz · Smash Club');
    assert.deepEqual(match.resultStats.sideA, { gamesFor: 2, gamesAgainst: 0, pointsFor: 42, pointsAgainst: 33 });
    assert.equal(String(match.loserRegistrationId), String(ids.entryB));
    const tournament = await models.tournaments.findById(ids.tournament).lean();
    assert.equal(String(tournament.organizerId), String((await source.db.collection('tournaments').findOne()).organizerId));
    assert.equal(tournament.scoringSettings.roundOverrides[0].round, 'Final');
    assert.equal((await models.bookings.findById(ids.booking).lean()).paymentStatus, 'paid');

    const counts = async () => Object.fromEntries(await Promise.all((await target.db.listCollections().toArray()).map(async ({ name }) => [name, await target.db.collection(name).countDocuments()])));
    const before = await counts();
    await migrateNormalize(source, target, { apply: true });
    assert.deepEqual(await counts(), before, 'a second run gives the same result');
    assert.equal(await source.db.collection('refund_requests').countDocuments(), 1, 'the source is never modified');
  });

  it('merges legacy refunds once and skips refunds without a payable payment', () => {
    const booking = new ObjectId();
    const plan = planMigration({
      users: [], courts: [], bookings: [{ _id: booking, courtId: new ObjectId(), startAt: new Date(), endAt: new Date(), status: 'cancelled', paymentStatus: 'unpaid' }],
      payments: [], refunds: [], refund_requests: [{ _id: new ObjectId(), bookingId: booking, paymentId: null, amount: 10, status: 'pending', createdAt: new Date() }],
      tournament_refunds: [],
    });
    assert.equal(plan.legacyMerged, 0);
    assert.equal(plan.skipped[0].reason, 'no paid payment for the booking');
  });
});
