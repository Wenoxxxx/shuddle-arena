import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { manilaDayKey } from '../src/services/manila-time.js';

let replica, connection, models, app, hash;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, EDIT_LOCK_TTL_SECONDS: 300 };
const dayAgo = days => manilaDayKey(Date.now() - days * 86400000);

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_staff_reports'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  hash = await bcrypt.hash('test-password-123', 10);
}, { timeout: 180000 });
beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  app = await createApp({ connection, models, config });
});
after(async () => {
  await connection?.close();
  await replica?.stop();
});

async function account(roles, firstName = 'Test') {
  const user = await models.users.create({ email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash, profile: { firstName, lastName: 'User' }, roles, status: 'active' });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}
const payment = extra => ({ type: 'booking', bookingId: new mongoose.Types.ObjectId(), amount: 450, currency: 'PHP', method: 'cash', status: 'paid', ...extra });

describe('staff reports', () => {
  it('rejects other roles, unknown reports and unknown filters', async () => {
    await request(app).get('/api/staff/reports/players').expect(401);
    for (const role of ['player', 'court_owner']) {
      const other = await account([role]);
      await other.agent.get('/api/staff/reports/revenue').expect(403);
    }
    const staff = await account(['staff']);
    await staff.agent.get('/api/staff/reports/audit').expect(400);
    await staff.agent.get('/api/staff/reports/tournaments?status=draft').expect(400);
    await staff.agent.get('/api/staff/reports/players?from=2026-02-02&to=2026-02-01').expect(422);
    await staff.agent.get('/api/admin/reports').expect(403);
    await staff.agent.get(`/api/bookings/revenue?month=${dayAgo(0).slice(0, 7)}`).expect(403);
  });

  it('totals recent court collections by day or week, without tournament money', async () => {
    const staff = await account(['staff']);
    await models.payments.create(payment({ paidAt: new Date() }));
    await models.payments.create(payment({ amount: 0.1, status: 'refunded', method: 'gcash', paidAt: new Date() }));
    await models.payments.create(payment({ type: 'tournament', bookingId: null, amount: 9999, paidAt: new Date() }));
    await models.payments.create(payment({ status: 'pending' }));
    const { body: { data } } = await staff.agent.get('/api/staff/reports/revenue').expect(200);
    assert.equal(data.rows.length, 7);
    assert.deepEqual(data.rows[0], [dayAgo(0), 2, 450.1]);
    const cash = await staff.agent.get('/api/staff/reports/revenue?status=cash').expect(200);
    assert.equal(cash.body.data.summary[0].value, 450);
    const weekly = await staff.agent.get(`/api/staff/reports/revenue?group=week&from=${dayAgo(30)}`).expect(200);
    assert.ok(weekly.body.data.rows.length >= 5 && weekly.body.data.rows.length <= 6);
    assert.equal(weekly.body.data.summary[0].value, 450.1);
    assert.equal(weekly.body.data.rows.reduce((total, row) => total + row[1], 0), 2);
    await staff.agent.get(`/api/staff/reports/revenue?from=${dayAgo(32)}&to=${dayAgo(1)}`).expect(422);
    await staff.agent.get(`/api/staff/reports/revenue?to=${dayAgo(40)}`).expect(422);
    await staff.agent.get(`/api/staff/reports/revenue?to=${dayAgo(-2)}`).expect(422);
  });

  it('lists tournaments, organizers and players without drafts or contact details', async () => {
    const staff = await account(['staff']);
    const organizer = await account(['player', 'tournament_organizer'], 'Olive');
    const player = await account(['player'], '=Ana');
    const base = { organizerId: organizer.user._id, startsAt: new Date('2026-05-01T00:00:00Z') };
    const open = await models.tournaments.create({ ...base, name: 'Open Cup', status: 'open' });
    const draft = await models.tournaments.create({ ...base, name: 'Secret Draft', status: 'draft' });
    for (const item of [open, draft]) await models.tournament_organizers.create({ tournamentId: item._id, userId: organizer.user._id, role: 'main', status: 'active' });
    const category = await models.tournament_categories.create({ tournamentId: open._id, type: 'singles', gender: 'mens', entryFee: 0, slotLimit: 8, format: 'single_elimination' });
    for (const status of ['active', 'withdrawn']) {
      await models.tournament_registrations.create({ tournamentId: open._id, categoryId: category._id, playerIds: [player.user._id], registeredBy: player.user._id, status, paymentStatus: 'paid' });
    }
    const startAt = new Date('2026-05-01T02:00:00Z');
    for (const status of ['completed', 'cancelled']) {
      await models.bookings.create({ courtId: new mongoose.Types.ObjectId(), playerId: player.user._id, startAt, endAt: new Date(startAt.getTime() + 3600000), status, paymentStatus: 'paid' });
    }

    const tournaments = await staff.agent.get('/api/staff/reports/tournaments').expect(200);
    assert.deepEqual(tournaments.body.data.rows, [['Open Cup', 'badminton', 'open', '', '2026-05-01', '', 1, 1]]);
    const none = await staff.agent.get('/api/staff/reports/tournaments?from=2026-05-02').expect(200);
    assert.equal(none.body.data.total, 0);
    const organizers = await staff.agent.get('/api/staff/reports/organizers').expect(200);
    assert.deepEqual(organizers.body.data.rows[0].slice(0, 3), ['Olive User', 'badminton', 'active']);
    assert.equal(organizers.body.data.rows[0][4], 1);
    const players = await staff.agent.get('/api/staff/reports/players').expect(200);
    assert.deepEqual(players.body.data.rows, [['=Ana User', 1, 1, 0, 1, 1]]);
    const entered = await staff.agent.get('/api/staff/reports/players?status=entered').expect(200);
    assert.deepEqual(entered.body.data.rows, [['=Ana User', 0, 0, 0, 0, 1]]);
    for (const response of [tournaments, organizers, players]) assert.doesNotMatch(response.text, /@example\.com/);

    const csv = await staff.agent.get('/api/staff/reports/players?format=csv').expect(200);
    assert.match(csv.text, /"'=Ana User"/);
    assert.equal(await models.reports.countDocuments({ requestedBy: staff.user._id, format: 'csv' }), 1);
  });
});
