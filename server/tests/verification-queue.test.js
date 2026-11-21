import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import bcrypt from 'bcrypt';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { devOutbox } from '../src/services/tournament-mail.js';

let replica, connection, models, app;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback', SU_PIN: '246810', SU_EMAIL: 'security@example.com', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4) };
let hash;
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_verify'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  hash = await bcrypt.hash('test-password-123', 10);
}, { timeout: 180000 });
beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  devOutbox.length = 0;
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

const pdf = () => ({ buffer: Buffer.from('%PDF-1.4 verification test'), filename: 'doc.pdf', type: 'application/pdf' });
async function uploadDocs(agent) {
  for (const kind of ['valid_id', 'birth_certificate']) {
    const file = pdf();
    await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
  }
}
const submitBody = (overrides = {}) => ({
  firstName: 'Maria',
  lastName: 'Santos',
  middleName: '',
  suffix: '',
  birthdate: '1995-06-15',
  sex: 'female',
  address: ADDRESS,
  phone: '09171234567',
  team: 'Smash Club',
  birthdateConfirmed: true,
  ...overrides,
});

describe('tournament player verification', () => {
  it('requires documents, guardian for minors, and the birthdate confirmation', async () => {
    const { agent } = await account();
    await agent.post('/api/profile/verification').send(submitBody()).expect(422);
    await uploadDocs(agent);
    await agent.post('/api/profile/verification').send({ ...submitBody(), birthdateConfirmed: false }).expect(400);
    const minor = submitBody({ birthdate: '2012-04-09' });
    const blocked = await agent.post('/api/profile/verification').send(minor).expect(422);
    assert.match(blocked.body.error.message, /guardian_id/);
    const file = pdf();
    await agent.post('/api/profile/documents/guardian_id').attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    await agent.post('/api/profile/verification').send(minor).expect(201);
  });

  it('blocks a second submit while pending and returns non-revealing duplicate for verified keys', async () => {
    const first = await account();
    const second = await account();
    await uploadDocs(first.agent);
    await uploadDocs(second.agent);
    await first.agent.post('/api/profile/verification').send(submitBody()).expect(201);
    await first.agent.post('/api/profile/verification').send(submitBody()).expect(409);
    // Players and court owners cannot reach the staff review queue.
    await first.agent.get('/api/staff/verifications').expect(403);
    await (await account(['court_owner'])).agent.get('/api/staff/verifications').expect(403);
    const admin = await account(['staff']);
    const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    const target = queue.body.data.find(item => item.email === first.user.email);
    await admin.agent.post(`/api/staff/verifications/${target.id}/decision`).send({ action: 'approve' }).expect(200);
    assert.equal((await models.users.findById(first.user._id).lean()).profile.idStatus, 'verified');
    const clash = await second.agent.post('/api/profile/verification').send(submitBody()).expect(409);
    assert.equal(clash.body.error.code, 'IDENTITY_TAKEN');
    assert.match(clash.body.error.message, /Log in/i);
    assert.match(clash.body.error.message, /Settings > Recover account/);
    assert.doesNotMatch(clash.body.error.message, new RegExp(first.user.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  });

  it('allows pending collisions but approving the second fails as a possible duplicate', async () => {
    const first = await account();
    const second = await account();
    await uploadDocs(first.agent);
    await uploadDocs(second.agent);
    await first.agent.post('/api/profile/verification').send(submitBody()).expect(201);
    await second.agent.post('/api/profile/verification').send(submitBody()).expect(201);
    const admin = await account(['staff']);
    const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    assert.equal(queue.body.data.length, 2);
    const [oldest, next] = queue.body.data;
    assert.ok(oldest.pendingCollisions.some(item => item.id === next.id));
    await admin.agent.post(`/api/staff/verifications/${oldest.id}/decision`).send({ action: 'approve' }).expect(200);
    const duplicate = await admin.agent.post(`/api/staff/verifications/${next.id}/decision`).send({ action: 'approve' }).expect(409);
    assert.equal(duplicate.body.error.code, 'DUPLICATE_IDENTITY');
    const rejected = await admin.agent.post(`/api/staff/verifications/${next.id}/decision`).send({ action: 'reject', reason: 'possible_duplicate', note: 'Same name and birthdate as a verified player' }).expect(200);
    assert.equal(rejected.body.data.status, 'rejected');
  });

  it('marks overdue requests and reminds staff once, assigns unique TP IDs, logs document views', async () => {
    const player = await account();
    await uploadDocs(player.agent);
    await player.agent.post('/api/profile/verification').send(submitBody()).expect(201);
    await models.users.updateOne(
      { _id: player.user._id },
      { $set: { 'profile.verificationSubmittedAt': new Date(Date.now() - 25 * 3600000) } },
    );
    const admin = await account(['staff']);
    const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    const target = queue.body.data.find(item => item.id === String(player.user._id));
    assert.equal(target.overdue, true);
    assert.equal(queue.body.meta.overdueCount, 1);
    assert.equal(queue.body.meta.remindersSent, 1);
    assert.ok(devOutbox.some(mail => mail.subject.includes('overdue') && mail.to === admin.user.email));
    const again = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    assert.equal(again.body.meta.remindersSent, 0);
    const docs = await admin.agent.get(`/api/staff/verifications/${target.id}/documents`).expect(200);
    assert.equal(docs.body.data.length, 2);
    const link = await admin.agent.get(`/api/staff/verifications/${target.id}/documents/valid_id/url`).expect(200);
    await admin.agent.get(`/api${link.body.data.url.split('/api')[1]}`).expect(200);
    const views = await models.admin_audit.countDocuments({ targetId: player.user._id, action: 'document_viewed' });
    assert.ok(views >= 1);
    const approved = await admin.agent.post(`/api/staff/verifications/${target.id}/decision`).send({ action: 'approve' }).expect(200);
    assert.match(approved.body.data.tournamentPlayerId, /^TP-[A-Z2-9]{8}$/);
    const second = await account();
    await uploadDocs(second.agent);
    await second.agent.post('/api/profile/verification').send(submitBody({ firstName: 'Liza', birthdate: '1990-01-02' })).expect(201);
    const queue2 = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    const other = queue2.body.data.find(item => item.id === String(second.user._id));
    const approved2 = await admin.agent.post(`/api/staff/verifications/${other.id}/decision`).send({ action: 'approve' }).expect(200);
    assert.notEqual(approved2.body.data.tournamentPlayerId, approved.body.data.tournamentPlayerId);
    assert.ok(devOutbox.some(mail => mail.subject.includes(approved.body.data.tournamentPlayerId)));
  });
});
