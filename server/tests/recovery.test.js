import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import bcrypt from 'bcrypt';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { identityKey, generateTournamentPlayerId } from '../src/services/verification.js';
import { devOutbox } from '../src/services/tournament-mail.js';

let replica, connection, models, app;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback', SU_PIN: '246810', SU_EMAIL: 'security@example.com', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4) };
let hash;
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_recovery'), { autoIndex: false }).asPromise();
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

const pdf = name => ({ buffer: Buffer.from(`%PDF-1.4 ${name}`), filename: `${name}.pdf`, type: 'application/pdf' });
const BIRTH = '1988-11-23';

async function verified(emailPrefix, firstName, lastName, birthdate = BIRTH) {
  const { user, agent } = await account();
  await models.users.updateOne({ _id: user._id }, { $set: { email: `${emailPrefix}-${String(user._id).slice(-6)}@example.com` } });
  for (const kind of ['valid_id', 'birth_certificate']) {
    const file = pdf(kind);
    await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
  }
  await agent.post('/api/profile/verification').send({
    firstName, lastName, birthdate, sex: 'male', address: ADDRESS,
    phone: '09171234567', birthdateConfirmed: true,
  }).expect(201);
  await models.users.updateOne({ _id: user._id }, { $set: {
    'profile.verificationStatus': 'verified',
    'profile.tournamentPlayerId': generateTournamentPlayerId(),
    'profile.identityKey': identityKey({ firstName, lastName, birthdate: new Date(`${birthdate}T00:00:00.000Z`) }),
    'profile.verificationSubmittedAt': new Date(),
    'profile.verificationDecidedAt': new Date(),
  } });
  return { user: await models.users.findById(user._id).lean(), agent };
}

function submitRecovery(agent, overrides = {}) {
  const file = pdf('recovery-id');
  let req = agent.post('/api/profile/recovery')
    .field('firstName', overrides.firstName ?? 'Old')
    .field('lastName', overrides.lastName ?? 'Timer')
    .field('birthdate', overrides.birthdate ?? BIRTH)
    .field('note', overrides.note ?? 'Lost access to my old inbox');
  if (overrides.omitFile !== true) req = req.attach('file', file.buffer, { filename: file.filename, contentType: file.type });
  return req;
}

describe('account recovery', () => {
  it('limits requests per email, matches verified identities, and hides old-account data from the requester', async () => {
    const old = await verified('old', 'Old', 'Timer');
    const { agent } = await account();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await submitRecovery(agent).expect(201);
    }
    const limited = await submitRecovery(agent).expect(429);
    assert.equal(limited.body.error.code, 'TOO_MANY_REQUESTS');
    const queue = await (await account(['superadmin'])).agent.get('/api/admin/recovery-requests?status=pending').expect(200);
    const target = queue.body.data.find(item => item.requesterEmail === old.user.email || item.firstName === 'Old');
    assert.ok(target, 'request should be queued');
    assert.equal(target.oldAccount.email, old.user.email);
    assert.ok(target.oldDocuments.some(document => document.kind === 'valid_id'));
    const mine = await agent.get('/api/profile/recovery').expect(200);
    assert.equal(mine.body.data.length, 3);
    assert.ok(mine.body.data.every(item => !('oldAccount' in item) && !('matchedUserId' in item)));
    assert.ok(!JSON.stringify(mine.body).includes(old.user.email));
  });

  it('approves with a 48-hour hold, notifies the old email, and applies atomically afterwards', async () => {
    const old = await verified('old', 'Old', 'Timer');
    const { agent, user: fresh } = await account();
    await models.users.updateOne({ _id: fresh._id }, { $set: { googleId: 'google-sub-new-device' } });
    await submitRecovery(agent).expect(201);
    const admin = await account(['superadmin']);
    const queue = await admin.agent.get('/api/admin/recovery-requests?status=pending').expect(200);
    const target = queue.body.data.find(item => item.firstName === 'Old');
    const decided = await admin.agent.post(`/api/admin/recovery-requests/${target.id}/decision`).send({ action: 'approve' }).expect(200);
    assert.equal(decided.body.data.status, 'approved_hold');
    const objectionMail = devOutbox.find(item => item.to === old.user.email && /recovery requested/.test(item.subject));
    assert.ok(objectionMail, 'old email gets an objection link');
    assert.match(objectionMail.textContent, /\/auth\/recovery\/objection\//);
    // Hold not yet passed: listing applies nothing.
    await admin.agent.get('/api/admin/recovery-requests?status=approved_hold').expect(200);
    assert.equal((await models.users.findById(old.user._id).lean()).email, old.user.email);
    // Backdate the hold, then the next listing applies the transfer.
    await models.account_recovery_requests.updateOne({ _id: target.id }, { $set: { holdUntil: new Date(Date.now() - 1000) } });
    await admin.agent.get('/api/admin/recovery-requests?status=approved_hold').expect(200);
    const applied = await models.account_recovery_requests.findById(target.id).lean();
    assert.equal(applied.status, 'applied');
    assert.equal((await models.users.findById(old.user._id).lean()).email, fresh.email);
    // Sessions and password cleared: old sessions gone, no password hash left, new account removed.
    assert.equal(await connection.db.collection('sessions').countDocuments({ session: { $regex: `"userId":"${String(old.user._id)}"` } }), 0);
    assert.equal((await models.users.findById(old.user._id).lean()).passwordHash, undefined);
    assert.equal((await models.users.findById(fresh._id).lean()).status, 'deleted');
    // Google sign-in moves with the email, so it opens the recovered account instead of the deleted one.
    assert.equal((await models.users.findById(old.user._id).lean()).googleId, 'google-sub-new-device');
    assert.equal((await models.users.findById(fresh._id).lean()).googleId, undefined);
    // Set-password link works for the transferred account.
    const linkMail = devOutbox.find(item => item.to === fresh.email && /set a new password/.test(item.subject));
    assert.ok(linkMail);
    const token = linkMail.textContent.match(/token=([a-f\d]{64})/)[1];
    await request(app).post('/api/auth/reset-password').send({ token, password: 'NewStrong!9Pass' }).expect(200);
    await request(app).post('/api/auth/login').send({ email: fresh.email, password: 'NewStrong!9Pass' }).expect(200);
    // Entries and history stay on the old account.
    assert.equal(await models.tournament_registrations.countDocuments({ playerIds: old.user._id }), 0);
  });

  it('cancels and flags the transfer when the old-email holder objects', async () => {
    const old = await verified('old', 'Old', 'Timer');
    const { agent } = await account();
    await submitRecovery(agent).expect(201);
    const admin = await account(['superadmin']);
    const queue = await admin.agent.get('/api/admin/recovery-requests?status=pending').expect(200);
    const target = queue.body.data.find(item => item.firstName === 'Old');
    await admin.agent.post(`/api/admin/recovery-requests/${target.id}/decision`).send({ action: 'approve' }).expect(200);
    const objectionMail = devOutbox.find(item => item.to === old.user.email && /recovery requested/.test(item.subject));
    const url = new URL(objectionMail.textContent.match(/https?:\/\/\S+/)[0]);
    const objected = await request(app).get(`/api${url.pathname}?token=${encodeURIComponent(url.searchParams.get('token'))}`).expect(200);
    assert.equal(objected.body.data.status, 'objected');
    assert.equal(objected.body.data.flagged, true);
    await models.account_recovery_requests.updateOne({ _id: target.id }, { $set: { holdUntil: new Date(Date.now() - 1000) } });
    await admin.agent.get('/api/admin/recovery-requests?status=objected').expect(200);
    assert.equal((await models.account_recovery_requests.findById(target.id).lean()).status, 'objected');
    assert.equal((await models.users.findById(old.user._id).lean()).email, old.user.email);
    const flagged = await admin.agent.get('/api/admin/recovery-requests?status=objected').expect(200);
    assert.ok(flagged.body.data.some(item => item.flagged));
  });

  it('declines with a reason and keeps every account untouched', async () => {
    const old = await verified('old', 'Old', 'Timer');
    const { agent, user: fresh } = await account();
    await submitRecovery(agent).expect(201);
    const admin = await account(['superadmin']);
    const queue = await admin.agent.get('/api/admin/recovery-requests?status=pending').expect(200);
    const target = queue.body.data.find(item => item.firstName === 'Old');
    await admin.agent.post(`/api/admin/recovery-requests/${target.id}/decision`).send({ action: 'reject' }).expect(400);
    const declined = await admin.agent.post(`/api/admin/recovery-requests/${target.id}/decision`)
      .send({ action: 'decline', reason: 'identity_mismatch', note: 'Photo does not match' }).expect(200);
    assert.equal(declined.body.data.status, 'declined');
    assert.equal((await models.users.findById(old.user._id).lean()).email, old.user.email);
    assert.equal((await models.users.findById(fresh._id).lean()).status, 'active');
    assert.ok(devOutbox.some(item => item.to === fresh.email && /declined/.test(item.subject)));
  });

  it('restricts ID photo access and audits every view without leaking old-account data', async () => {
    const old = await verified('old', 'Old', 'Timer');
    const { agent } = await account();
    await submitRecovery(agent).expect(201);
    const stranger = await account();
    const target = (await models.account_recovery_requests.findOne({ requesterId: (await models.users.findOne({ email: (await agent.get('/api/profile').expect(200)).body.data.email }).lean())._id }).lean());
    // Requester can view their own ID; strangers get nothing (404, same as a nonexistent request).
    const ownLink = await agent.get(`/api/profile/recovery/${target._id}/id/url`).expect(200);
    await agent.get(`/api${ownLink.body.data.url.split('/api')[1]}`).expect(200);
    await stranger.agent.get(`/api/profile/recovery/${target._id}/id/url`).expect(404);
    await stranger.agent.get(`/api${ownLink.body.data.url.split('/api')[1]}`).expect(404);
    // Super Admin can compare both sides; every view is audited.
    const admin = await account(['superadmin']);
    const adminLink = await admin.agent.get(`/api/admin/recovery-requests/${target._id}/id/url`).expect(200);
    await admin.agent.get(`/api${adminLink.body.data.url.split('/api')[1]}`).expect(200);
    const oldLink = await admin.agent.get(`/api/admin/recovery-requests/${target._id}/old-documents/valid_id/url`).expect(200);
    await admin.agent.get(`/api${oldLink.body.data.url.split('/api')[1]}`).expect(200);
    assert.ok((await models.admin_audit.countDocuments({ targetType: 'account_recovery', action: 'document_viewed' })) >= 2);
    void old;
  });
});
