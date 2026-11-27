import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createDrawsService } from '../src/services/draws.js';
import { createWithdrawalsService } from '../src/services/withdrawals.js';
import { slotCount } from '../src/services/entries.js';
import { devOutbox } from '../src/services/tournament-mail.js';

const config = {
  NODE_ENV: 'test', SESSION_SECRET: 'test-only-organizer-cancel-secret-123456', SESSION_MAX_AGE_MS: 3600000,
  CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 1, BCRYPT_ROUNDS: 10,
  DOCUMENT_URL_TTL_SECONDS: 300,
};
const DAY = 86400000;
const PASSWORD = 'TEST-DATA-password-123';
let replica;
let connection;
let models;
let passwordHash;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_organizer_cancel_test'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  passwordHash = await bcrypt.hash(PASSWORD, 10);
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
const account = ({ firstName, manager = false }) => models.users.create({
  email: `test-oc-${accounts += 1}@example.test`, passwordHash,
  profile: { firstName, lastName: 'TEST' },
  roles: manager ? ['player', 'tournament_organizer'] : ['player'], status: 'active',
});
const seeded = seed => {
  let state = seed >>> 0;
  return max => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state % max; };
};

async function setup({ lock = false, startsInDays = 5, type = 'singles' } = {}) {
  const manager = await account({ firstName: 'Manager', manager: true });
  const outsider = await account({ firstName: 'Outsider', manager: true });
  const tournament = await models.tournaments.create({
    organizerId: manager._id, name: 'TEST DATA - Organizer cancel', status: 'closed',
    startsAt: new Date(Date.now() + startsInDays * DAY), endsAt: new Date(Date.now() + (startsInDays + 1) * DAY),
    payment: { refundPolicyText: 'TEST DATA - full refund before the draw.' },
    scoringSettings: { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 1, roundOverrides: [] },
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: manager._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type, gender: type === 'doubles' ? 'mixed' : 'mens', entryFee: 800, slotLimit: 16, format: 'round_robin',
  });
  const entries = [];
  for (let index = 0; index < 3; index += 1) {
    const players = [await account({ firstName: `P${index}A` })];
    if (type === 'doubles') players.push(await account({ firstName: `P${index}B` }));
    entries.push(await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id, playerIds: players.map(player => player._id),
      registeredBy: players[0]._id, submittedBy: players[0]._id,
      ...(players[1] ? { partnerId: players[1]._id, partnerStatus: 'accepted' } : {}),
      status: 'active', paymentStatus: 'paid', amount: 800, currency: 'PHP',
      entryCode: `ENT-OC${String(index).padStart(4, '0')}`, teamName: `Team ${index}`,
    }));
  }
  if (lock) {
    const draws = createDrawsService(models, connection, { randomInteger: seeded(0xBADC0DE) });
    await draws.generate(manager, tournament._id, category._id, { drawRevision: 0 });
    await draws.lock(manager, tournament._id, category._id, { drawRevision: 1, confirm: true });
  }
  return { manager, outsider, tournament, category, entries, withdrawals: createWithdrawalsService(models, connection, config) };
}

describe('organizer cancels an approved entry', () => {
  it('before the draw is locked: asks for confirmation, then cancels, releases the slot and queues a refund', async () => {
    const ctx = await setup();
    const entry = ctx.entries[0];
    await assert.rejects(ctx.withdrawals.organizerCancel(ctx.manager, entry._id, { reason: 'Failed eligibility check' }), error => {
      assert.equal(error.code, 'CONFIRMATION_REQUIRED');
      assert.equal(error.details.refund, true);
      assert.match(error.message, /refund queue/);
      return true;
    });
    assert.equal((await models.tournament_registrations.findById(entry._id).lean()).status, 'active');

    const result = await ctx.withdrawals.organizerCancel(ctx.manager, entry._id, { reason: 'Failed eligibility check', confirm: true });
    assert.equal(result.refund, true);
    const stored = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(stored.status, 'cancelled');
    assert.equal(stored.refundStatus, 'refund_pending');
    assert.equal(stored.withdrawal.byOrganizer, true);
    assert.equal(await slotCount(models, ctx.category._id), 2);
    const refund = await models.refunds.findOne({ registrationId: entry._id }).lean();
    assert.equal(refund.source, 'organizer_cancelled');
    assert.equal(refund.amount, 800);
    assert.ok(await models.notifications.exists({ userId: entry.playerIds[0], title: 'Entry cancelled by the organizer' }));
    assert.ok(await models.admin_audit.exists({ targetId: entry._id, action: 'entry_cancelled_by_organizer' }));
    assert.ok(devOutbox.some(mail => /Entry cancelled/.test(mail.subject)));
    await assert.rejects(
      ctx.withdrawals.organizerCancel(ctx.manager, entry._id, { reason: 'again', confirm: true }),
      error => error.status === 409,
    );
  });

  it('after the draw is locked: no refund, and the entry leaves the bracket as walkovers', async () => {
    const ctx = await setup({ lock: true });
    const entry = ctx.entries[0];
    const before = await models.matches.find({ registrationIds: entry._id }).lean();
    assert.equal(before.length, 2);
    await assert.rejects(ctx.withdrawals.organizerCancel(ctx.manager, entry._id, { reason: 'No-show at check-in' }), error => {
      assert.equal(error.details.refund, false);
      assert.equal(error.details.walkovers, 2);
      assert.match(error.message, /no refund/);
      return true;
    });
    const result = await ctx.withdrawals.organizerCancel(ctx.manager, entry._id, { reason: 'No-show at check-in', confirm: true });
    assert.equal(result.refund, false);
    assert.equal(result.walkovers, 2);
    const stored = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(stored.status, 'cancelled');
    assert.equal(stored.refundStatus, null);
    assert.ok(stored.withdrawal.walkoversConfirmedAt);
    assert.equal(await models.refunds.countDocuments({ registrationId: entry._id }), 0);
    const after = await models.matches.find({ registrationIds: entry._id }).lean();
    assert.ok(after.every(match => match.status === 'completed' && match.outcomeType === 'WALKOVER'));
    assert.ok(after.every(match => String(match.winnerRegistrationId) !== String(entry._id)));
  });

  it('is refused on the tournament day, for unapproved entries, and for managers of other tournaments', async () => {
    const ctx = await setup();
    const onTheDay = createWithdrawalsService(models, connection, config, { now: () => new Date(ctx.tournament.startsAt) });
    await assert.rejects(
      onTheDay.organizerCancel(ctx.manager, ctx.entries[0]._id, { reason: 'Too late', confirm: true }),
      error => error.code === 'CANCELLATION_CLOSED',
    );
    await models.tournament_registrations.updateOne({ _id: ctx.entries[1]._id }, { $set: { status: 'under_review' } });
    await assert.rejects(
      ctx.withdrawals.organizerCancel(ctx.manager, ctx.entries[1]._id, { reason: 'Not approved', confirm: true }),
      error => error.status === 409,
    );
    await assert.rejects(
      ctx.withdrawals.organizerCancel(ctx.outsider, ctx.entries[2]._id, { reason: 'Not mine', confirm: true }),
      error => error.status === 403,
    );
    assert.equal((await models.tournament_registrations.findById(ctx.entries[2]._id).lean()).status, 'active');
  });
});

describe('players remove ended entries from My entries', () => {
  let loginNumber = 0;
  async function signIn(app, user) {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').set('X-Forwarded-For', `198.51.100.${loginNumber += 1}`)
      .send({ email: user.email, password: PASSWORD }).expect(200);
    return agent;
  }

  it('hides the entry for that partner only, and waits for a pending refund', async () => {
    const ctx = await setup({ type: 'doubles' });
    const app = await createApp({ connection, models, config });
    const [first, partner] = await Promise.all(ctx.entries[0].playerIds.map(playerId => models.users.findById(playerId).lean()));
    const manager = await signIn(app, ctx.manager);
    const player = await signIn(app, first);
    const other = await signIn(app, partner);
    const entryId = String(ctx.entries[0]._id);

    await player.patch(`/api/entries/${entryId}/archive`).send({}).expect(409);
    assert.equal((await manager.get(`/api/organizer/registrations/${entryId}`).expect(200)).body.data.canOrganizerCancel, true);
    await manager.post(`/api/organizer/registrations/${entryId}/cancel`).send({ reason: 'Eligibility' }).expect(409);
    await manager.post(`/api/organizer/registrations/${entryId}/cancel`).send({ reason: 'Eligibility', confirm: true }).expect(200);
    const review = (await manager.get(`/api/organizer/registrations/${entryId}`).expect(200)).body.data;
    assert.equal(review.canOrganizerCancel, false);
    assert.equal(review.cancellation.byOrganizer, true);

    const pending = (await player.get('/api/entries/mine').expect(200)).body.data.find(entry => entry._id === entryId);
    assert.equal(pending.canArchive, false);
    const blocked = await player.patch(`/api/entries/${entryId}/archive`).send({}).expect(409);
    assert.equal(blocked.body.error.code, 'REFUND_PENDING');

    // refundStatus is derived from the entry's refund, so record the refund decision.
    await models.refunds.updateOne({ registrationId: entryId }, { $set: { status: 'refunded', refundedAmount: 1, decidedAt: new Date() } });
    assert.equal((await player.get('/api/entries/mine').expect(200)).body.data.find(entry => entry._id === entryId).canArchive, true);
    await player.patch(`/api/entries/${entryId}/archive`).send({}).expect(200);
    assert.equal((await player.get('/api/entries/mine').expect(200)).body.data.some(entry => entry._id === entryId), false);
    assert.equal((await other.get('/api/entries/mine').expect(200)).body.data.some(entry => entry._id === entryId), true);

    const stranger = await signIn(app, await account({ firstName: 'Stranger' }));
    await stranger.patch(`/api/entries/${entryId}/archive`).send({}).expect(404);
    assert.ok(await models.tournament_registrations.exists({ _id: entryId }));
  });
});
