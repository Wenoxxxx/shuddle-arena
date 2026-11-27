import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createDrawsService } from '../src/services/draws.js';
import { assignedResultFixture } from './assigned-result-fixture.js';
import { createResultsService } from '../src/services/results.js';
import { createWithdrawalsService } from '../src/services/withdrawals.js';
import { createRefundsService } from '../src/services/refunds.js';
import { registrationWindow, slotCount } from '../src/services/entries.js';
import { devOutbox } from '../src/services/tournament-mail.js';

const config = { NODE_ENV: 'test', SESSION_SECRET: 'test-secret-for-refund-proofs-123456', DOCUMENT_URL_TTL_SECONDS: 300 };
let replica;
let connection;
let models;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_withdrawals_test'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
}, { timeout: 180000 });

beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  devOutbox.length = 0;
});

after(async () => {
  await connection?.close();
  await replica?.stop();
});

let accounts = 0;
const account = ({ firstName, role = 'player' }) => models.users.create({
  email: `TEST-WD-${accounts += 1}@example.test`, passwordHash: 'test-only',
  profile: { firstName, lastName: 'TEST' },
  roles: role === 'manager' ? ['player', 'tournament_organizer'] : ['player'], status: 'active',
});
const seeded = seed => {
  let state = seed >>> 0;
  return max => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % max; };
};
const DAY = 86400000;

async function setup({
  format = 'round_robin', type = 'singles', count = 3, cutoffInFuture = true, lock = false, status = 'closed',
} = {}) {
  const manager = await account({ firstName: 'Manager', role: 'manager' });
  const otherManager = await account({ firstName: 'CoManager', role: 'manager' });
  const outsider = await account({ firstName: 'Outsider', role: 'manager' });
  const tournament = await models.tournaments.create({
    organizerId: manager._id, name: 'TEST DATA - Withdrawals', status,
    startsAt: new Date(Date.now() + 5 * DAY), endsAt: new Date(Date.now() + 6 * DAY),
    payment: {
      refundPolicyText: 'Full refund before the cutoff; 50% after.',
      withdrawalCutoff: new Date(Date.now() + (cutoffInFuture ? DAY : -DAY)),
    },
    scoringSettings: { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 1, roundOverrides: [] },
  });
  await models.tournament_organizers.create([
    { tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active' },
    { tournamentId: tournament._id, userId: otherManager._id, role: 'co', status: 'active' },
  ]);
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type, gender: type === 'doubles' ? 'mixed' : 'mens', entryFee: 800, slotLimit: 16, format,
  });
  const entries = [];
  for (let index = 0; index < count; index += 1) {
    const players = [await account({ firstName: `P${index}A` })];
    if (type === 'doubles') players.push(await account({ firstName: `P${index}B` }));
    entries.push(await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id, playerIds: players.map(player => player._id),
      registeredBy: players[0]._id, submittedBy: players[0]._id, ...(players[1] ? { partnerId: players[1]._id, partnerStatus: 'accepted' } : {}),
      status: 'active', paymentStatus: 'paid', amount: 800, currency: 'PHP',
      entryCode: `ENT-W${String(index).padStart(5, '0')}`, teamName: `Team ${index}`,
    }));
    await models.payments.create({
      userId: players[0]._id, type: 'tournament', registrationId: entries.at(-1)._id, amount: 800, currency: 'PHP',
      method: 'gcash', status: 'paid', paidAt: new Date(), createdAt: new Date(),
    });
  }
  if (lock) {
    const draws = createDrawsService(models, connection, { randomInteger: seeded(0xC0FFEE) });
    await draws.generate(manager, tournament._id, category._id, { drawRevision: 0 });
    await draws.lock(manager, tournament._id, category._id, { drawRevision: 1, confirm: true });
  }
  return {
    manager, otherManager, outsider, tournament, category, entries,
    withdrawals: createWithdrawalsService(models, connection, config),
    refunds: createRefundsService(models, connection, config),
    umpireResult: await assignedResultFixture(models, connection, tournament),
    results: createResultsService(models, connection),
    playerOf: async (entry, index = 0) => models.users.findById(entry.playerIds[index]).lean(),
  };
}

const record = (ctx, match, winnerSide = 'A') => ctx.umpireResult(match._id, {
  expectedSequence: match.scoreSequence ?? 0, outcomeType: 'NORMAL',
  games: [winnerSide === 'A' ? { a: 21, b: 10 } : { a: 10, b: 21 }],
});

describe('withdrawals and refunds', () => {
  it('doubles withdrawal before the cutoff and before the lock: partner notified, slot released, refund pending', async () => {
    const ctx = await setup({ type: 'doubles', count: 2 });
    const entry = ctx.entries[0];
    const submitter = await ctx.playerOf(entry, 0);
    const partner = await ctx.playerOf(entry, 1); // not the submitter: read-only
    await assert.rejects(ctx.withdrawals.info(partner, entry._id), error => error.status === 404);
    await assert.rejects(ctx.withdrawals.withdraw(partner, entry._id, { reason: 'injury_illness' }), error => error.status === 404);
    assert.equal(await slotCount(models, ctx.category._id), 2);
    const info = await ctx.withdrawals.info(submitter, entry._id);
    assert.equal(info.mode, 'withdraw');
    assert.match(info.refundPolicyText, /Full refund/);
    const result = await ctx.withdrawals.withdraw(submitter, entry._id, { reason: 'injury_illness' });
    assert.equal(result.mode, 'withdrawn');
    assert.equal(result.slotReleased, true);
    assert.equal(result.needsWalkoverConfirmation, false);
    const stored = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(stored.status, 'withdrawn');
    assert.equal(stored.refundStatus, 'refund_pending');
    assert.equal(stored.withdrawal.beforeCutoff, true);
    assert.equal(await slotCount(models, ctx.category._id), 1);
    const refund = await models.refunds.findOne({ registrationId: entry._id }).lean();
    assert.equal(refund.status, 'pending');
    assert.equal(refund.amount, 800);
    assert.ok(await models.notifications.exists({ userId: entry.playerIds[0], title: 'Entry withdrawn' }));
    assert.ok(await models.notifications.exists({ userId: entry.playerIds[1], title: 'Your doubles entry was withdrawn' }));
    assert.ok(await models.notifications.exists({ userId: ctx.manager._id, title: 'Entry withdrawn' }));
    assert.ok(await models.admin_audit.exists({ targetId: entry._id, action: 'entry_withdrawn' }));
    assert.ok(await models.admin_audit.exists({ targetId: refund._id, action: 'refund_queued' }));
    assert.ok(devOutbox.some(mail => /Entry withdrawn/.test(mail.subject)));
    await assert.rejects(ctx.withdrawals.withdraw(submitter, entry._id, { reason: 'injury_illness' }), error => error.status === 409);
    const stranger = await account({ firstName: 'Stranger' });
    await assert.rejects(ctx.withdrawals.withdraw(stranger, ctx.entries[1]._id, { reason: 'other', note: 'x' }), error => error.status === 404);
  });

  it('after the cutoff the player can only request; the manager denies or approves', async () => {
    const ctx = await setup({ cutoffInFuture: false });
    const entry = ctx.entries[0];
    const player = await ctx.playerOf(entry);
    assert.equal((await ctx.withdrawals.info(player, entry._id)).mode, 'request');
    const sent = await ctx.withdrawals.withdraw(player, entry._id, { reason: 'cannot_attend' });
    assert.equal(sent.mode, 'request');
    assert.equal((await models.tournament_registrations.findById(entry._id).lean()).status, 'active');
    await assert.rejects(ctx.withdrawals.withdraw(player, entry._id, { reason: 'cannot_attend' }), error => error.status === 409);
    await assert.rejects(ctx.withdrawals.decideRequest(ctx.outsider, entry._id, { action: 'approve' }), error => error.status === 403);
    const listed = await ctx.withdrawals.list(ctx.manager, { page: 1, limit: 20, view: 'requests' });
    assert.equal(listed.meta.requestCount, 1);
    await ctx.withdrawals.decideRequest(ctx.manager, entry._id, { action: 'deny', note: 'Too close to play' });
    let stored = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(stored.status, 'active');
    assert.equal(stored.withdrawalRequest.status, 'denied');
    assert.ok(await models.notifications.exists({ userId: player._id, title: 'Withdrawal request denied' }));
    await ctx.withdrawals.withdraw(player, entry._id, { reason: 'injury_illness' });
    const approved = await ctx.withdrawals.decideRequest(ctx.manager, entry._id, { action: 'approve' });
    assert.equal(approved.status, 'withdrawn');
    stored = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(stored.withdrawal.beforeCutoff, false);
    assert.equal(stored.withdrawalRequest.status, 'approved');
    assert.equal((await models.refunds.findOne({ registrationId: entry._id }).lean()).source, 'withdrawal_request');
    await assert.rejects(ctx.withdrawals.decideRequest(ctx.manager, entry._id, { action: 'approve' }), error => error.status === 409);
  });

  it('blocks player withdrawals after the schedule is published', async () => {
    const ctx = await setup();
    const entry = ctx.entries[0];
    const player = await ctx.playerOf(entry);
    assert.equal((await ctx.withdrawals.info(player, entry._id)).mode, 'withdraw');
    await models.tournaments.updateOne({ _id: ctx.tournament._id }, { $set: { schedulePublishedAt: new Date() } });
    const info = await ctx.withdrawals.info(player, entry._id);
    assert.equal(info.mode, 'none');
    assert.equal(info.schedulePublished, true);
    await assert.rejects(ctx.withdrawals.withdraw(player, entry._id, { reason: 'injury_illness' }),
      error => error.status === 409 && /published/.test(error.message));
    assert.equal((await models.tournament_registrations.findById(entry._id).lean()).status, 'active');
  });

  it('after the lock: walkovers are automatic; standings and placements update', async () => {
    const ctx = await setup({ lock: true });
    const [target, ...others] = ctx.entries;
    const player = await ctx.playerOf(target);
    const result = await ctx.withdrawals.withdraw(player, target._id, { reason: 'injury_illness' });
    assert.equal(result.needsWalkoverConfirmation, false);
    assert.equal(result.slotReleased, false);
    assert.equal(result.walkovers, 2);
    await assert.rejects(ctx.withdrawals.confirmWalkovers(ctx.outsider, target._id), error => error.status === 403);
    await assert.rejects(ctx.withdrawals.confirmWalkovers(ctx.manager, target._id), error => error.status === 403);
    const stored = await models.tournament_registrations.findById(target._id).lean();
    assert.ok(stored.withdrawal.walkoversConfirmedAt);
    let matches = await models.matches.find({ categoryId: ctx.category._id }).lean();
    const walkovers = matches.filter(match => match.outcomeType === 'WALKOVER');
    assert.equal(walkovers.length, 2);
    assert.ok(walkovers.every(match => String(match.loserRegistrationId) === String(target._id) && match.score.note === 'Opponent withdrew'));
    assert.equal(matches.length, 3, 'entry and history are never deleted');
    await record(ctx, matches.find(match => match.status === 'scheduled'));
    const view = await ctx.results.categoryView(ctx.manager, ctx.tournament._id, ctx.category._id);
    assert.equal(view.brackets[0].complete, true);
    assert.equal(view.brackets[0].standings.at(-1).entryId, String(target._id));
    assert.ok(others.some(entry => String(entry._id) === view.brackets[0].standings[0].entryId));
    assert.ok(view.placements.champion);
  });

  it('knockout advancement continues after an automatic withdrawal walkover', async () => {
    const ctx = await setup({ format: 'single_elimination', count: 4, lock: true });
    const semis = await models.matches.find({ categoryId: ctx.category._id, roundNo: 1 }).sort({ position: 1 }).lean();
    const withdrawing = ctx.entries.find(entry => String(entry._id) === String(semis[0].entryA));
    await ctx.withdrawals.withdraw(await ctx.playerOf(withdrawing), withdrawing._id, { reason: 'injury_illness' });
    const final = await models.matches.findOne({ categoryId: ctx.category._id, roundNo: 2 }).lean();
    assert.equal(String(final.entryA), String(semis[0].entryB));
  });

  it('refund decisions are race-safe, read-only afterwards, and update the entry and payment', async () => {
    const ctx = await setup({ count: 2 });
    const entry = ctx.entries[0];
    await ctx.withdrawals.withdraw(await ctx.playerOf(entry), entry._id, { reason: 'schedule_conflict' });
    const refund = await models.refunds.findOne({ registrationId: entry._id }).lean();
    await assert.rejects(ctx.refunds.decide(ctx.manager, refund._id, { decision: 'refunded', amount: 900, reference: 'X' }), error => error.status === 422);
    await assert.rejects(ctx.refunds.decide(ctx.outsider, refund._id, { decision: 'denied', note: 'no' }), error => error.status === 403);
    const proof = { originalname: 'refund.png', mimetype: 'image/png', size: 4, buffer: Buffer.from('test') };
    const outcomes = await Promise.allSettled([
      ctx.refunds.decide(ctx.manager, refund._id, { decision: 'refunded', amount: 800, reference: 'GC-1' }, proof),
      ctx.refunds.decide(ctx.otherManager, refund._id, { decision: 'denied', note: 'Policy' }),
    ]);
    assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
    assert.equal(outcomes.filter(item => item.status === 'rejected' && item.reason.status === 409).length, 1);
    const stored = await models.refunds.findById(refund._id).lean();
    const registration = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(registration.refundStatus, stored.status === 'refunded' ? 'refunded' : 'refund_denied');
    if (stored.status === 'refunded') {
      assert.equal((await models.payments.findOne({ registrationId: entry._id }).lean()).status, 'refunded');
      assert.equal(registration.paymentStatus, 'refunded', 'paymentStatus follows the ledger');
      const url = await ctx.refunds.proofUrl(ctx.manager, refund._id);
      assert.match(url.url, /proof\/content\?token=/);
      await assert.rejects(ctx.refunds.proofStream(ctx.manager, refund._id, 'bad.token'), error => error.status === 403);
    } else {
      const files = await connection.db.collection('refund_proofs.files').countDocuments();
      assert.equal(files, 0, 'losing upload removed');
    }
    await assert.rejects(ctx.refunds.decide(ctx.manager, refund._id, { decision: 'denied', note: 'again' }), error => error.status === 409);
    const list = await ctx.refunds.list(ctx.manager, { page: 1, limit: 20 });
    assert.equal(list.meta.total, 1);
    assert.equal(list.meta.totals.toRefund, 0);
    const outsiderList = await ctx.refunds.list(ctx.outsider, { page: 1, limit: 20 });
    assert.equal(outsiderList.meta.total, 0);
    assert.ok(await models.admin_audit.exists({ targetId: refund._id, action: { $in: ['refund_recorded', 'refund_denied'] } }));
  });

  it('late entries: leave out with a refund, or reset the draw only when no match has a score', async () => {
    const ctx = await setup({ format: 'single_elimination', count: 4, lock: true });
    const makeLate = async code => {
      const player = await account({ firstName: code });
      return models.tournament_registrations.create({
        tournamentId: ctx.tournament._id, categoryId: ctx.category._id, playerIds: [player._id], registeredBy: player._id,
        status: 'active', paymentStatus: 'paid', amount: 800, currency: 'PHP', entryCode: code, teamName: 'Late',
      });
    };
    const late = await makeLate('ENT-LATE01');
    const draw = await createDrawsService(models, connection).getManagerDraw(ctx.manager, ctx.tournament._id, ctx.category._id);
    assert.equal(draw.lateEntries, 1);
    assert.equal(draw.lateEntryList[0].entryCode, 'ENT-LATE01');
    await ctx.withdrawals.lateEntry(ctx.manager, late._id, { action: 'refund' });
    const stored = await models.tournament_registrations.findById(late._id).lean();
    assert.equal(stored.status, 'cancelled');
    assert.equal(stored.refundStatus, 'refund_pending');
    assert.equal((await models.refunds.findOne({ registrationId: late._id }).lean()).source, 'late_entry');

    const second = await makeLate('ENT-LATE02');
    const first = await models.matches.findOne({ categoryId: ctx.category._id, roundNo: 1, status: 'scheduled' }).lean();
    await record(ctx, first);
    await assert.rejects(ctx.withdrawals.lateEntry(ctx.manager, second._id, { action: 'reset_draw', confirm: true }),
      error => error.code === 'DRAW_HAS_SCORES');
    await models.matches.updateOne({ _id: first._id }, { $set: { status: 'scheduled', outcomeType: null, winnerRegistrationId: null, score: { sets: [] } }, $unset: { scoreState: 1, resultStats: 1 } });
    await models.matches.updateMany({ categoryId: ctx.category._id, roundNo: 2 }, { $set: { entryA: null, entryB: null, registrationIds: [] } });
    const reset = await ctx.withdrawals.lateEntry(ctx.manager, second._id, { action: 'reset_draw', confirm: true });
    assert.equal(reset.drawStatus, null);
    assert.equal(await models.matches.countDocuments({ categoryId: ctx.category._id }), 0);
  });

  it('postponed: new dates, entries stay, schedule unpublished, blocks released, players notified', async () => {
    const ctx = await setup({ count: 2, status: 'ongoing' });
    const court = await models.courts.create({ name: 'Court 01', courtNumber: '01', status: 'available' });
    await models.tournaments.updateOne({ _id: ctx.tournament._id }, { $set: { schedulePublishedAt: new Date(), scheduleRevision: 3 } });
    await models.court_blocks.create({
      tournamentId: ctx.tournament._id, matchId: new mongoose.Types.ObjectId(), courtId: court._id,
      startAt: new Date(Date.now() + 5 * DAY), endAt: new Date(Date.now() + 5 * DAY + 3600000), status: 'active',
    });
    await assert.rejects(ctx.withdrawals.postpone(ctx.outsider, ctx.tournament._id, { startsAt: new Date(), endsAt: new Date() }), error => error.status === 403);
    await assert.rejects(ctx.withdrawals.postpone(ctx.manager, ctx.tournament._id, {}), error => error.status === 422);
    const startsAt = new Date(Date.now() + 30 * DAY);
    const result = await ctx.withdrawals.postpone(ctx.manager, ctx.tournament._id, { startsAt, endsAt: new Date(+startsAt + DAY), reason: 'Typhoon' });
    assert.equal(result.releasedBlocks, 1);
    const tournament = await models.tournaments.findById(ctx.tournament._id).lean();
    assert.equal(tournament.status, 'postponed');
    assert.equal(tournament.schedulePublishedAt, null);
    assert.equal(tournament.scheduleRevision, 4);
    assert.equal(+tournament.startsAt, +startsAt);
    assert.ok(tournament.postponement.previousStartsAt);
    assert.equal(await models.court_blocks.countDocuments({ status: 'active' }), 0);
    assert.equal(await models.tournament_registrations.countDocuments({ status: 'active' }), 2);
    assert.equal(await models.notifications.countDocuments({ title: 'Tournament postponed' }), 2);
    assert.ok(await models.admin_audit.exists({ targetId: ctx.tournament._id, action: 'tournament_postponed' }));
  });

  it('cancelled: confirmation, every paid entry queued for refund, unpaid entries ended, blocks released', async () => {
    const ctx = await setup({ count: 2, status: 'open' });
    const unpaidPlayer = await account({ firstName: 'Unpaid' });
    const unpaid = await models.tournament_registrations.create({
      tournamentId: ctx.tournament._id, categoryId: ctx.category._id, playerIds: [unpaidPlayer._id], registeredBy: unpaidPlayer._id,
      status: 'approved', paymentStatus: 'unpaid', amount: 800, entryCode: 'ENT-UNPAID',
    });
    const court = await models.courts.create({ name: 'Court 02', courtNumber: '02', status: 'available' });
    await models.court_blocks.create({
      tournamentId: ctx.tournament._id, matchId: new mongoose.Types.ObjectId(), courtId: court._id,
      startAt: new Date(Date.now() + 5 * DAY), endAt: new Date(Date.now() + 5 * DAY + 3600000), status: 'active',
    });
    await assert.rejects(ctx.withdrawals.cancel(ctx.manager, ctx.tournament._id, { reason: 'Venue closed' }),
      error => error.code === 'CONFIRMATION_REQUIRED' && error.details.paidEntries === 2 && error.details.toRefund === 1600);
    const result = await ctx.withdrawals.cancel(ctx.manager, ctx.tournament._id, { reason: 'Venue closed', confirm: true });
    assert.equal(result.refunds, 2);
    assert.equal(result.releasedBlocks, 1);
    assert.equal((await models.tournaments.findById(ctx.tournament._id).lean()).status, 'cancelled');
    const refunds = await models.refunds.find({ type: 'tournament', registrationId: { $in: await models.tournament_registrations.find({ tournamentId: ctx.tournament._id }).distinct('_id') } }).lean();
    assert.equal(refunds.length, 2);
    assert.ok(refunds.every(item => item.source === 'tournament_cancelled' && item.status === 'pending'));
    assert.equal((await models.tournament_registrations.findById(unpaid._id).lean()).status, 'cancelled');
    assert.equal(await models.tournament_registrations.countDocuments({ refundStatus: 'refund_pending' }), 2);
    assert.equal(await models.court_blocks.countDocuments({ status: 'active' }), 0);
    assert.equal(await models.notifications.countDocuments({ title: 'Tournament cancelled' }), 3);
    const list = await ctx.refunds.list(ctx.manager, { page: 1, limit: 20, tournamentId: String(ctx.tournament._id) });
    assert.equal(list.meta.totals.toRefund, 1600);
    await assert.rejects(ctx.withdrawals.cancel(ctx.manager, ctx.tournament._id, { reason: 'again', confirm: true }), error => error.status === 409);
  });

  it('reopens registration with a new closing time until a draw is locked or the schedule is published', async () => {
    const ctx = await setup({ count: 1, status: 'closed' });
    const closedAt = new Date(Date.now() - DAY);
    await models.tournaments.updateOne({ _id: ctx.tournament._id }, { $set: {
      registrationOpensAt: new Date(Date.now() - 10 * DAY), registrationClosesAt: closedAt,
    } });
    const reopen = (user, at) => ctx.withdrawals.reopenRegistration(user, ctx.tournament._id, { registrationClosesAt: at });
    const inTwoDays = new Date(Date.now() + 2 * DAY);

    await assert.rejects(reopen(ctx.outsider, inTwoDays), error => error.status === 403);
    await assert.rejects(reopen(ctx.manager, new Date(Date.now() - 60000)), error => error.status === 422 && /future/.test(error.message));
    await assert.rejects(reopen(ctx.manager, new Date(Date.now() + 7 * DAY)), error => error.status === 422 && /before play starts/.test(error.message));

    const result = await reopen(ctx.otherManager, inTwoDays);
    assert.equal(result.status, 'open');
    const tournament = await models.tournaments.findById(ctx.tournament._id).lean();
    assert.equal(tournament.status, 'open');
    assert.equal(+tournament.registrationClosesAt, +inTwoDays);
    assert.equal(registrationWindow(tournament), null, 'players can enter again');
    const audit = await models.admin_audit.findOne({ targetId: ctx.tournament._id, action: 'tournament_registration_reopened' }).lean();
    assert.match(audit.before, new RegExp(closedAt.toISOString()));
    assert.ok(await models.notifications.exists({ title: 'Registration reopened' }));
    await assert.rejects(reopen(ctx.manager, inTwoDays), error => error.status === 409 && /already open/.test(error.message));

    // An open tournament whose deadline passed can reopen without being closed first.
    await models.tournaments.updateOne({ _id: ctx.tournament._id }, { $set: { registrationClosesAt: closedAt } });
    assert.equal((await reopen(ctx.manager, inTwoDays)).status, 'open');

    await models.tournaments.updateOne({ _id: ctx.tournament._id }, { $set: { status: 'closed', schedulePublishedAt: new Date() } });
    await assert.rejects(reopen(ctx.manager, inTwoDays), error => error.code === 'SCHEDULE_PUBLISHED');
    await models.tournaments.updateOne({ _id: ctx.tournament._id }, { $set: { schedulePublishedAt: null } });
    await models.tournament_categories.updateOne({ _id: ctx.category._id }, { $set: { drawStatus: 'locked' } });
    await assert.rejects(reopen(ctx.manager, inTwoDays), error => error.code === 'DRAW_LOCKED');
    await models.tournaments.updateOne({ _id: ctx.tournament._id }, { $set: { status: 'ongoing' } });
    await assert.rejects(reopen(ctx.manager, inTwoDays), error => error.status === 409 && /ongoing/.test(error.message));
  });
});
