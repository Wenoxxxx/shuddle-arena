import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import bcrypt from 'bcrypt';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';

let replica, connection, models, app;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback', SU_PIN: '246810', SU_EMAIL: 'security@example.com', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4) };
let hash;
const DAY = 86400000;
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_gate'), { autoIndex: false }).asPromise();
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

async function account(roles = ['player']) {
  const user = await models.users.create({ email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash, profile: { firstName: 'Test', lastName: 'User' }, roles, status: 'active' });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}

const pdf = name => ({ buffer: Buffer.from(`%PDF-1.4 ${name}`), filename: `${name}.pdf`, type: 'application/pdf' });
async function verify(agent, overrides = {}) {
  const birthdate = overrides.birthdate ?? '1995-06-15';
  const status = (await agent.get('/api/profile/verification').expect(200)).body.data.status;
  if (status !== 'pending') {
    await agent.post('/api/profile/verification').send({
      firstName: overrides.firstName ?? 'Gate', lastName: overrides.lastName ?? 'Keeper', middleName: '',
      suffix: '', birthdate, sex: overrides.sex ?? 'male', address: ADDRESS,
      phone: '09171234567', team: '', birthdateConfirmed: true,
    }).expect(201);
  }
  const admin = await account(['superadmin']);
  const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
  const me = await models.users.findOne({ email: (await agent.get('/api/profile').expect(200)).body.data.email }).lean();
  const target = queue.body.data.find(item => item.id === String(me._id));
  await admin.agent.post(`/api/staff/verifications/${target.id}/decision`).send({ action: 'approve' }).expect(200);
  return admin;
}

async function openTournament() {
  const organizer = await account(['player', 'tournament_organizer']);
  const now = Date.now();
  const tournament = await models.tournaments.create({
    organizerId: organizer.user._id, name: `Gate Cup ${new mongoose.Types.ObjectId()}`,
    status: 'open', registrationOpensAt: new Date(now - DAY), registrationClosesAt: new Date(now + DAY * 8),
    startsAt: new Date(now + DAY * 10), endsAt: new Date(now + DAY * 12),
  });
  const singles = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 16, format: 'single_elimination',
  });
  const doubles = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'doubles', gender: 'mens', entryFee: 800, slotLimit: 16, format: 'single_elimination',
  });
  return { organizer, tournament, singles, doubles };
}

describe('tournament entry verification gating', () => {
  it('blocks entries until verified and shows the status', async () => {
    const { tournament, singles } = await openTournament();
    const { agent } = await account();
    const blocked = await agent.post(`/api/tournaments/${tournament._id}/entries`).send({ categoryId: String(singles._id) }).expect(403);
    assert.equal(blocked.body.error.code, 'VERIFICATION_REQUIRED');
    for (const kind of ['valid_id', 'birth_certificate']) {
      const file = pdf(kind);
      await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    await agent.post('/api/profile/verification').send({
      firstName: 'Gate', lastName: 'Keeper', birthdate: '1995-06-15', sex: 'male',
      address: ADDRESS, phone: '09171234567', birthdateConfirmed: true,
    }).expect(201);
    const pending = await agent.post(`/api/tournaments/${tournament._id}/entries`).send({ categoryId: String(singles._id) }).expect(403);
    assert.equal(pending.body.error.code, 'VERIFICATION_REQUIRED');
    await verify(agent);
    const created = await agent.post(`/api/tournaments/${tournament._id}/entries`).send({ categoryId: String(singles._id) }).expect(201);
    assert.equal(created.body.data.status, 'under_review');
    assert.equal(created.body.data.players[0].verificationStatus, 'verified');
    assert.match(created.body.data.players[0].tournamentPlayerId, /^TP-/);
  });

  it('hides the withdraw button once the schedule is published', async () => {
    const { tournament, singles } = await openTournament();
    const { agent, user } = await account();
    for (const kind of ['valid_id', 'birth_certificate']) {
      const file = pdf(kind);
      await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    await verify(agent, { firstName: 'With', lastName: 'Drawer' });
    const created = await agent.post(`/api/tournaments/${tournament._id}/entries`).send({ categoryId: String(singles._id) }).expect(201);
    await models.tournament_registrations.updateOne({ _id: created.body.data._id }, { $set: { status: 'active' } });
    const before = await agent.get('/api/entries/mine').expect(200);
    assert.equal(before.body.data[0].canWithdraw, true);
    await models.tournaments.updateOne({ _id: tournament._id }, { $set: { schedulePublishedAt: new Date() } });
    const after = await agent.get('/api/entries/mine').expect(200);
    assert.equal(after.body.data[0].canWithdraw, false);
  });

  it('blocks new entries while a name/sex change request is pending', async () => {
    const { tournament, singles } = await openTournament();
    const { agent } = await account();
    for (const kind of ['valid_id', 'birth_certificate']) {
      const file = pdf(kind);
      await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    await verify(agent);
    for (const kind of ['marriage_certificate', 'new_valid_id']) {
      const file = pdf(kind);
      await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    await agent.post('/api/profile/verification/change-requests').send({
      reason: 'marriage', requestedFirstName: 'Gate', requestedLastName: 'Changed', requestedSex: 'male',
    }).expect(201);
    const blocked = await agent.post(`/api/tournaments/${tournament._id}/entries`).send({ categoryId: String(singles._id) }).expect(409);
    assert.equal(blocked.body.error.code, 'CHANGE_REQUEST_PENDING');
  });

  it('requires a verified partner and only lists verified players in partner search', async () => {
    const { tournament, doubles } = await openTournament();
    const submitter = await account();
    for (const kind of ['valid_id', 'birth_certificate']) {
      const file = pdf(kind);
      await submitter.agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    await verify(submitter.agent, { firstName: 'Submit', lastName: 'Ter' });
    const partner = await account();
    const unverified = await submitter.agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(doubles._id), partnerId: String(partner.user._id) }).expect(409);
    assert.equal(unverified.body.error.code, 'PARTNER_NOT_VERIFIED');
    const searchEmpty = await submitter.agent.get('/api/players/partner-search').query({ q: 'Nobody' }).expect(200);
    assert.ok(!searchEmpty.body.data.some(player => player.id === String(partner.user._id)));
    for (const kind of ['valid_id', 'birth_certificate']) {
      const file = pdf(kind);
      await partner.agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    await verify(partner.agent, { firstName: 'Part', lastName: 'Ner' });
    const search = await submitter.agent.get('/api/players/partner-search').query({ q: 'Part Ner' }).expect(200);
    const found = search.body.data.find(player => player.id === String(partner.user._id));
    assert.ok(found);
    assert.equal(found.verificationStatus, 'verified');
    assert.match(found.tournamentPlayerId, /^TP-/);
    const created = await submitter.agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(doubles._id), partnerId: String(partner.user._id) }).expect(201);
    assert.equal(created.body.data.status, 'pending_partner');
  });
});
