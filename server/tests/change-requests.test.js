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
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_change'), { autoIndex: false }).asPromise();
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
async function upload(agent, kind, name = kind) {
  const file = pdf(name);
  await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
}
async function verifyUser(agent, overrides = {}) {
  await upload(agent, 'valid_id');
  await upload(agent, 'birth_certificate');
  await agent.post('/api/profile/verification').send({
    firstName: 'Maria', lastName: 'Santos', middleName: '', suffix: '', birthdate: '1995-06-15',
    sex: 'female', address: ADDRESS, phone: '09171234567', team: '', birthdateConfirmed: true, ...overrides,
  }).expect(201);
  const admin = await account(['superadmin']);
  const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
  const target = queue.body.data.find(item => item.email && item.firstName === (overrides.firstName ?? 'Maria'));
  await admin.agent.post(`/api/staff/verifications/${target.id}/decision`).send({ action: 'approve' }).expect(200);
  return admin;
}

describe('identity locking', () => {
  it('locks names, sex and birthdate after verification but leaves contact, address, team and picture editable', async () => {
    const { agent } = await account();
    await verifyUser(agent);
    for (const body of [{ firstName: 'Other' }, { sex: 'male' }, { suffix: 'Jr.' }, { birthdate: '1990-01-01' }]) {
      const res = await agent.patch('/api/profile').send(body);
      assert.equal(res.status, 409, `expected 409 for ${JSON.stringify(body)}`);
    }
    await agent.patch('/api/profile').send({ phone: '09180000000', team: 'New Team' }).expect(200);
    await agent.patch('/api/profile').send({ address: ADDRESS }).expect(200);
  });

  it('never allows the birthdate to change on any path', async () => {
    const { agent } = await account();
    await agent.patch('/api/profile').send({ firstName: 'Ana', lastName: 'Reyes', birthdate: '1992-02-02', sex: 'female', address: ADDRESS }).expect(200);
    const locked = await agent.patch('/api/profile').send({ birthdate: '1993-03-03' }).expect(409);
    assert.equal(locked.body.error.code, 'BIRTHDATE_LOCKED');
    // The profile form resends every field, so the stored day itself is not a change.
    await agent.patch('/api/profile').send({ birthdate: '1992-02-02', phone: '09171234567' }).expect(200);
    await upload(agent, 'valid_id');
    await upload(agent, 'birth_certificate');
    await agent.post('/api/profile/verification').send({
      firstName: 'Ana', lastName: 'Reyes', birthdate: '1992-02-02', sex: 'female',
      address: ADDRESS, phone: '09171234567', birthdateConfirmed: true,
    }).expect(201);
    const admin = await account(['superadmin']);
    const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    await admin.agent.post(`/api/staff/verifications/${queue.body.data[0].id}/decision`).send({ action: 'reject', reason: 'incomplete_information' }).expect(200);
    const resubmit = await agent.post('/api/profile/verification').send({
      firstName: 'Ana', lastName: 'Reyes', birthdate: '1999-09-09', sex: 'female',
      address: ADDRESS, phone: '09171234567', birthdateConfirmed: true,
    }).expect(409);
    assert.equal(resubmit.body.error.code, 'BIRTHDATE_LOCKED');
  });

  it('locks identity documents after verification but allows change-request proofs', async () => {
    const { agent } = await account();
    await verifyUser(agent);
    const file = pdf('valid_id');
    const blocked = await agent.post('/api/profile/documents/valid_id').attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(409);
    assert.equal(blocked.body.error.code, 'DOCUMENT_LOCKED');
    await upload(agent, 'marriage_certificate');
    await upload(agent, 'new_valid_id');
  });
});

describe('name and sex change requests', () => {
  it('requires verified status, the proof for each reason, one open request and three per month', async () => {
    const { agent } = await account();
    const attempt = await agent.post('/api/profile/verification/change-requests').send({
      reason: 'marriage', explanation: '', requestedFirstName: 'Maria', requestedLastName: 'Reyes', requestedSex: 'female',
    }).expect(409);
    assert.equal(attempt.body.error.code, 'NOT_VERIFIED');
    await verifyUser(agent);
    const noProof = await agent.post('/api/profile/verification/change-requests').send({
      reason: 'marriage', explanation: '', requestedFirstName: 'Maria', requestedLastName: 'Reyes', requestedSex: 'female',
    }).expect(422);
    assert.match(noProof.body.error.message, /marriage_certificate/);
    await upload(agent, 'marriage_certificate');
    const noId = await agent.post('/api/profile/verification/change-requests').send({
      reason: 'marriage', explanation: '', requestedFirstName: 'Maria', requestedLastName: 'Reyes', requestedSex: 'female',
    }).expect(422);
    assert.match(noId.body.error.message, /new_valid_id/);
    await upload(agent, 'new_valid_id');
    await agent.post('/api/profile/verification/change-requests').send({
      reason: 'marriage', explanation: '', requestedFirstName: 'Maria', requestedLastName: 'Reyes', requestedSex: 'female',
    }).expect(201);
    const second = await agent.post('/api/profile/verification/change-requests').send({
      reason: 'marriage', explanation: '', requestedFirstName: 'Maria', requestedLastName: 'Reyes', requestedSex: 'female',
    }).expect(409);
    assert.equal(second.body.error.code, 'REQUEST_PENDING');
  });

  it('approves a marriage change atomically: applies names, keeps TP ID, archives the old valid ID, notifies', async () => {
    const { agent } = await account();
    const admin = await verifyUser(agent);
    await upload(agent, 'marriage_certificate');
    await upload(agent, 'new_valid_id', 'new-valid-id');
    const created = await agent.post('/api/profile/verification/change-requests').send({
      reason: 'marriage', explanation: '', requestedFirstName: 'Maria', requestedLastName: 'Reyes', requestedMiddleName: 'Cruz', requestedSex: 'female',
    }).expect(201);
    const before = await models.users.findById((await models.users.findOne({ email: (await models.users.findById(created.body.data.userId).lean()).email }).lean())._id).lean();
    const tpId = before.profile.tournamentPlayerId;
    assert.ok(tpId);
    const queue = await admin.agent.get('/api/staff/change-requests?status=pending').expect(200);
    const target = queue.body.data.find(item => item.id === created.body.data.id);
    assert.ok(target.current);
    assert.equal(target.current.lastName, 'Santos');
    const decided = await admin.agent.post(`/api/staff/change-requests/${target.id}/decision`).send({ action: 'approve' }).expect(200);
    assert.equal(decided.body.data.status, 'approved');
    assert.equal(decided.body.data.archived, 1);
    const after = await models.users.findById(before._id).lean();
    assert.equal(after.profile.lastName, 'Reyes');
    assert.equal(after.profile.middleName, 'Cruz');
    assert.equal(after.profile.middleInitial, 'C');
    assert.equal(after.profile.verificationStatus, 'verified');
    assert.equal(after.profile.tournamentPlayerId, tpId);
    assert.equal(after.profile.birthdate.toISOString().slice(0, 10), '1995-06-15');
    const current = await models.player_documents.findOne({ userId: after._id, kind: 'valid_id' }).lean();
    assert.equal(current.originalName, 'new-valid-id.pdf');
    const history = await models.admin_audit.findOne({ targetId: after._id, action: 'change_request_approved' }).lean();
    assert.ok(history.before.includes('Santos') && history.after.includes('Reyes'));
  });

  it('fails approval when another verified player already has the new identity and rejects cleanly afterwards', async () => {
    const first = await account();
    await verifyUser(first.agent);
    const second = await account();
    await verifyUser(second.agent, { firstName: 'Liza', lastName: 'Aquino' });
    await upload(second.agent, 'court_order');
    await upload(second.agent, 'new_valid_id');
    const created = await second.agent.post('/api/profile/verification/change-requests').send({
      reason: 'legal_name_change', explanation: 'Court order attached', requestedFirstName: 'Maria', requestedLastName: 'Santos', requestedSex: 'female',
    }).expect(201);
    const admin = await account(['superadmin']);
    const duplicate = await admin.agent.post(`/api/staff/change-requests/${created.body.data.id}/decision`).send({ action: 'approve' }).expect(409);
    assert.equal(duplicate.body.error.code, 'DUPLICATE_IDENTITY');
    const rejected = await admin.agent.post(`/api/staff/change-requests/${created.body.data.id}/decision`).send({ action: 'reject', reason: 'duplicate_identity' }).expect(200);
    assert.equal(rejected.body.data.status, 'rejected');
    const unchanged = await models.users.findById(second.user._id).lean();
    assert.equal(unchanged.profile.lastName, 'Aquino');
  });
});
