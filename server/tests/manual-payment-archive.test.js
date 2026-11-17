import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createModels, setupDatabase } from '../src/models/index.js';

const config = {
  SESSION_SECRET: 'test-only-manual-payment-secret-123456',
  SESSION_MAX_AGE_MS: 3600000,
  CORS_ORIGIN: 'http://localhost:5173',
  COOKIE_SECURE: false,
  TRUST_PROXY: 1,
  BCRYPT_ROUNDS: 10,
};

let replica;
let connection;
let models;
let app;
let passwordHash;
let loginNumber = 0;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_manual_payment_archive_test'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  passwordHash = await bcrypt.hash('TEST-DATA-password-123', 10);
}, { timeout: 180000 });

beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  app = await createApp({ connection, models, config });
});

after(async () => {
  await connection?.close();
  await replica?.stop();
});

async function account(email, roles = ['player']) {
  const user = await models.users.create({
    email, passwordHash, roles, status: 'active',
    profile: { firstName: email.split('@')[0], lastName: 'TEST DATA' },
  });
  const agent = request.agent(app);
  await agent.post('/api/auth/login')
    .set('X-Forwarded-For', `198.51.100.${loginNumber += 1}`)
    .send({ email, password: 'TEST-DATA-password-123' }).expect(200);
  return { user, agent };
}

async function tournament(manager) {
  const created = await models.tournaments.create({
    organizerId: manager._id, name: 'TEST DATA - Cash Cup', status: 'open',
    startsAt: new Date(Date.now() + 86400000), endsAt: new Date(Date.now() + 2 * 86400000),
  });
  await models.tournament_organizers.create({
    tournamentId: created._id, userId: manager._id, role: 'main', status: 'active',
  });
  const category = await models.tournament_categories.create({
    tournamentId: created._id, type: 'singles', gender: 'mens', entryFee: 500,
    slotLimit: 8, format: 'single_elimination',
  });
  return { tournament: created, category };
}

describe('manual cash payments and cancelled-entry archive', () => {
  it('records a full over-the-counter payment, activates entry and audits the manager', async () => {
    const manager = await account('manager@example.test', ['player', 'tournament_organizer']);
    const outsider = await account('outsider@example.test', ['player', 'tournament_organizer']);
    const player = await account('player@example.test');
    const { tournament: event, category } = await tournament(manager.user);
    const entry = await models.tournament_registrations.create({
      tournamentId: event._id, categoryId: category._id, playerIds: [player.user._id],
      registeredBy: player.user._id, submittedBy: player.user._id,
      status: 'approved', paymentStatus: 'unpaid', amount: 500, currency: 'PHP',
      entryCode: 'ENT-TESTCASH', paymentDeadline: new Date(Date.now() + 86400000),
      createdAt: new Date(),
    });

    await outsider.agent.post('/api/organizer/payments/manual')
      .send({ registrationId: String(entry._id), reference: 'CASH-RECEIPT-01' }).expect(403);
    const response = await manager.agent.post('/api/organizer/payments/manual')
      .send({ registrationId: String(entry._id), reference: 'CASH-RECEIPT-01' }).expect(201);
    assert.equal(response.body.data.method, 'cash');
    assert.equal(response.body.data.manual, true);
    assert.equal(response.body.data.reference, 'CASH-RECEIPT-01');
    assert.equal(response.body.data.proof, null);

    const savedEntry = await models.tournament_registrations.findById(entry._id).lean();
    const payment = await models.payments.findOne({ registrationId: entry._id, type: 'tournament' }).lean();
    assert.equal(savedEntry.status, 'active');
    assert.equal(savedEntry.paymentStatus, 'paid');
    assert.equal(payment.status, 'paid');
    assert.equal(payment.method, 'cash');
    assert.equal(String(payment.confirmedBy), String(manager.user._id));
    assert.ok(await models.admin_audit.exists({ targetId: entry._id, action: 'manual_payment_recorded' }));
    assert.ok(await models.notifications.exists({ userId: player.user._id, title: 'Payment confirmed' }));
    await manager.agent.post('/api/organizer/payments/manual')
      .send({ registrationId: String(entry._id) }).expect(409);
  });

  it('hides cancelled entries from organizer lists without deleting history', async () => {
    const manager = await account('manager@example.test', ['player', 'tournament_organizer']);
    const outsider = await account('outsider@example.test', ['player', 'tournament_organizer']);
    const player = await account('player@example.test');
    const { tournament: event, category } = await tournament(manager.user);
    const [cancelled, active] = await models.tournament_registrations.create([
      {
        tournamentId: event._id, categoryId: category._id, playerIds: [player.user._id],
        registeredBy: player.user._id, status: 'cancelled', paymentStatus: 'unpaid',
      },
      {
        tournamentId: event._id, categoryId: category._id, playerIds: [outsider.user._id],
        registeredBy: outsider.user._id, status: 'active', paymentStatus: 'paid',
      },
    ]);

    assert.equal((await manager.agent.get(`/api/organizer/registrations?tournamentId=${event._id}`).expect(200)).body.meta.total, 2);
    await outsider.agent.patch(`/api/organizer/registrations/${cancelled._id}/archive`).send({}).expect(403);
    await manager.agent.patch(`/api/organizer/registrations/${active._id}/archive`).send({}).expect(409);
    await manager.agent.patch(`/api/organizer/registrations/${cancelled._id}/archive`).send({}).expect(200);

    const list = await manager.agent.get(`/api/organizer/registrations?tournamentId=${event._id}`).expect(200);
    assert.equal(list.body.meta.total, 1);
    assert.ok(await models.tournament_registrations.exists({ _id: cancelled._id, status: 'cancelled', organizerHiddenAt: { $type: 'date' } }));
    assert.equal((await player.agent.get('/api/entries/mine').expect(200)).body.data.some(item => String(item._id) === String(cancelled._id)), true);
    assert.ok(await models.admin_audit.exists({ targetId: cancelled._id, action: 'cancelled_entry_hidden' }));
  });
});
