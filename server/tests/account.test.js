import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';

let replica, connection, models, app, hash;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, EDIT_LOCK_TTL_SECONDS: 300 };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_account'), { autoIndex: false }).asPromise();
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
describe('change password', () => {
  it('needs the current password, keeps this session and signs out the others', async () => {
    const { user, agent } = await account(['superadmin']);
    const other = request.agent(app);
    await other.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
    const wrong = await agent.post('/api/auth/change-password').send({ currentPassword: 'nope-nope-nope', password: 'NewPassword123!' }).expect(400);
    assert.equal(wrong.body.error.code, 'INVALID_PASSWORD');
    await agent.post('/api/auth/change-password').send({ password: 'NewPassword123!' }).expect(400);
    const same = await agent.post('/api/auth/change-password').send({ currentPassword: 'test-password-123', password: 'test-password-123' }).expect(400);
    assert.ok(['SAME_PASSWORD', 'VALIDATION_ERROR'].includes(same.body.error.code));
    await agent.post('/api/auth/change-password').send({ currentPassword: 'test-password-123', password: 'NewPassword123!' }).expect(200);
    await agent.get('/api/auth/me').expect(200);
    await other.get('/api/auth/me').expect(401);
    await request(app).post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(401);
    await request(app).post('/api/auth/login').send({ email: user.email, password: 'NewPassword123!' }).expect(200);
  });

  it('lets a Google-only account set its first password without a current one', async () => {
    const user = await models.users.create({ email: 'google-only@example.com', googleId: 'g-1', profile: { firstName: 'Goo', lastName: 'Gle' }, roles: ['player'], status: 'active' });
    const agent = request.agent(app);
    // Sign in with a temporary password, then remove it to get a signed-in Google-only account.
    await models.users.updateOne({ _id: user._id }, { $set: { passwordHash: hash } });
    await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
    await models.users.updateOne({ _id: user._id }, { $unset: { passwordHash: 1 } });
    await agent.post('/api/auth/change-password').send({ password: 'FirstPassword123!' }).expect(200);
    await request(app).post('/api/auth/login').send({ email: user.email, password: 'FirstPassword123!' }).expect(200);
  });

  it('makes a Google-only account confirm an emailed code before its first password is set', async () => {
    const user = await models.users.create({ email: 'google-otp@example.com', googleId: 'g-2', passwordHash: hash, profile: { firstName: 'Goo', lastName: 'Gle' }, roles: ['player'], status: 'active' });
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
    assert.equal((await agent.get('/api/auth/me').expect(200)).body.data.hasPassword, true);
    // Accounts that already have a password change it with the current one, not a code.
    assert.equal((await agent.post('/api/auth/change-password/request-code').send({}).expect(409)).body.error.code, 'PASSWORD_SET');
    await models.users.updateOne({ _id: user._id }, { $unset: { passwordHash: 1 } });
    assert.equal((await agent.get('/api/auth/me').expect(200)).body.data.hasPassword, false);

    const original = { apiKey: config.BREVO_API_KEY, fromEmail: config.BREVO_FROM_EMAIL };
    const originalFetch = globalThis.fetch;
    let email;
    config.BREVO_API_KEY = 'xkeysib-test-key';
    config.BREVO_FROM_EMAIL = 'noreply@example.com';
    globalThis.fetch = async (_url, options) => { email = JSON.parse(options.body); return Response.json({ id: 'email-id' }); };
    try {
      assert.deepEqual((await agent.post('/api/auth/change-password/request-code').send({}).expect(200)).body.data, { required: true });
      assert.equal(email.to[0].email, 'google-otp@example.com');
      assert.match(email.subject, /password/i);
      const code = email.textContent.match(/\b\d{6}\b/)[0];
      assert.equal((await agent.post('/api/auth/change-password').send({ password: 'FirstPassword123!' }).expect(400)).body.error.code, 'CODE_REQUIRED');
      const wrong = code === '000000' ? '111111' : '000000';
      assert.equal((await agent.post('/api/auth/change-password').send({ password: 'FirstPassword123!', code: wrong }).expect(400)).body.error.code, 'INVALID_CODE');
      await agent.post('/api/auth/change-password').send({ password: 'FirstPassword123!', code }).expect(200);
      assert.equal((await agent.get('/api/auth/me').expect(200)).body.data.hasPassword, true);
      // The code is single-use.
      assert.equal(await models.email_verifications.countDocuments({ email: user.email }), 0);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = original.apiKey;
      config.BREVO_FROM_EMAIL = original.fromEmail;
    }
    await request(app).post('/api/auth/login').send({ email: user.email, password: 'FirstPassword123!' }).expect(200);
  });

  it('requires sign-in', async () => {
    await request(app).post('/api/auth/change-password').send({ currentPassword: 'x', password: 'NewPassword123!' }).expect(401);
  });
});
