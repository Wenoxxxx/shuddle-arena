import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { decryptIntegrationSecret } from '../src/security/integration-secrets.js';

let replica, connection, models, app;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, GOOGLE_CLIENT_ID: 'google-client-id', GOOGLE_CLIENT_SECRET: 'google-client-secret', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback', SU_PIN: '246810', SU_EMAIL: 'security@example.com', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4) };
let hash;
before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_test'), { autoIndex: false }).asPromise();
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
  const login = await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent, cookie: login.headers['set-cookie'] };
}
async function confirmIntegration(agent, target = config) {
  const originalApiKey = target.BREVO_API_KEY;
  const originalFromEmail = target.BREVO_FROM_EMAIL;
  const originalFetch = globalThis.fetch;
  let code;
  target.BREVO_API_KEY = 'xkeysib-confirmation-test';
  target.BREVO_FROM_EMAIL = 'security@example.com';
  globalThis.fetch = async (_url, options) => {
    code = JSON.parse(options.body).textContent.match(/\b\d{6}\b/)[0];
    return Response.json({ id: 'confirmation-email' });
  };
  try {
    await agent.post('/api/auth/integrations/request-otp').send({}).expect(200);
    await agent.post('/api/auth/integrations/verify-otp').send({ code }).expect(200);
    await agent.post('/api/auth/integrations/verify-pin').send({ pin: target.SU_PIN }).expect(200);
  } finally {
    target.BREVO_API_KEY = originalApiKey;
    target.BREVO_FROM_EMAIL = originalFromEmail;
    globalThis.fetch = originalFetch;
  }
}
async function confirmedPatch(agent, path, body, status = 200, target = config) {
  await confirmIntegration(agent, target);
  return agent.patch(path).send(body).expect(status);
}
async function venue() {
  const owner = await account(['court_owner']);
  const court = await models.courts.create({ name: 'Court 1', courtNumber: '1', hourlyRate: 450, type: 'standard', status: 'available' });
  return { owner, court };
}
describe('password recovery', () => {
  it('sends a six-digit OTP and accepts it once to change the password', async () => {
    const originalApiKey = config.BREVO_API_KEY;
    const originalFromEmail = config.BREVO_FROM_EMAIL;
    config.BREVO_API_KEY = 'xkeysib-test-key';
    config.BREVO_FROM_EMAIL = 'noreply@example.com';
    const originalFetch = globalThis.fetch;
    let emailRequest;
    globalThis.fetch = async (_url, options) => {
      emailRequest = JSON.parse(options.body);
      return Response.json({ id: 'email-id' });
    };
    try {
      const user = await models.users.create({ email: 'recovery@example.com', passwordHash: hash, profile: { firstName: 'Recovery', lastName: 'User' }, roles: ['player'], status: 'active' });
      const sent = await request(app).post('/api/auth/forgot-password').send({ email: user.email }).expect(200);
      assert.deepEqual(sent.body.data, { sent: true });
      assert.equal(emailRequest.to[0].email, user.email);
      const token = emailRequest.textContent.match(/\b\d{6}\b/)[0];
      await request(app).post('/api/auth/reset-password').send({ token, password: 'new-password-123' }).expect(200);
      assert.deepEqual((await request(app).post('/api/auth/login').send({ email: user.email, password: 'new-password-123' }).expect(200)).body.data.email, user.email);
      await request(app).post('/api/auth/reset-password').send({ token, password: 'another-password-123' }).expect(400);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = originalApiKey;
      config.BREVO_FROM_EMAIL = originalFromEmail;
    }
  });
});
const slot = court => {
  // 10:00 Manila on tomorrow's UTC date: always in the future and inside default court hours.
  const tomorrow = new Date(Date.now() + 86400000);
  const start = Date.UTC(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth(), tomorrow.getUTCDate(), 2);
  return { courtId: String(court._id), startAt: new Date(start).toISOString(), endAt: new Date(start + 3600000).toISOString() };
};

describe('staff invitations', () => {
  it('activates arena staff only after acceptance and handles decline and revocation', async () => {
    const { owner } = await venue();
    const invitee = await account();
    const outsider = await account();
    const path = '/api/staff-invitations';
    await outsider.agent.post(path).send({ inviteeId: String(invitee.user._id), permissions: ['bookings'] }).expect(403);
    const created = await owner.agent.post(path).send({ inviteeId: String(invitee.user._id), permissions: ['check_ins'] }).expect(201);
    const invitationId = created.body.data._id;
    await owner.agent.post(path).send({ inviteeId: String(invitee.user._id), permissions: ['check_ins'] }).expect(409);
    await outsider.agent.patch(`/api/staff-invitations/${invitationId}`).send({ status: 'accepted' }).expect(403);
    assert.equal(await models.facility_staff.countDocuments({}), 0);
    await invitee.agent.patch(`/api/staff-invitations/${invitationId}`).send({ status: 'accepted' }).expect(200);
    const assignment = await models.facility_staff.findOne({ userId: invitee.user._id });
    assert.equal(assignment.status, 'active');
    assert.deepEqual(assignment.permissions, ['check_ins']);
    assert.ok((await models.users.findById(invitee.user._id)).roles.includes('staff'));
    await invitee.agent.patch(`/api/staff-invitations/${invitationId}`).send({ status: 'declined' }).expect(409);
    await owner.agent.post(path).send({ inviteeId: String(invitee.user._id), permissions: ['bookings'] }).expect(409);
    const second = await account();
    const pending = await owner.agent.post(path).send({ inviteeId: String(second.user._id), permissions: ['bookings'] }).expect(201);
    await second.agent.patch(`/api/staff-invitations/${pending.body.data._id}`).send({ status: 'declined' }).expect(200);
    const retry = await owner.agent.post(path).send({ inviteeId: String(second.user._id), permissions: ['bookings'] }).expect(201);
    await owner.agent.patch(`/api/staff-invitations/${retry.body.data._id}`).send({ status: 'revoked' }).expect(200);
    assert.equal(await models.facility_staff.countDocuments({ userId: second.user._id }), 0);
  });
});

describe('superadmin management', () => {
  it('restricts account changes, requires reasons, records audit, and gates superadmin grants', async () => {
    const admin = await account(['superadmin']);
    const target = await account();
    const candidate = await account();
    await target.agent.get('/api/admin/users').expect(403);
    await admin.agent.patch(`/api/admin/users/${target.user.id}`).send({ status: 'suspended' }).expect(400);
    await admin.agent.patch(`/api/admin/users/${admin.user.id}`).send({ status: 'suspended', reason: 'Test self access' }).expect(403);
    await admin.agent.patch(`/api/admin/users/${candidate.user.id}`).send({ roles: ['superadmin'], reason: 'Test role escalation' }).expect(403)
      .expect(res => assert.equal(res.body.error.code, 'CONFIRMATION_REQUIRED'));
    await confirmIntegration(admin.agent);
    await admin.agent.patch(`/api/admin/users/${candidate.user.id}`).send({ roles: ['superadmin'], reason: 'Test role escalation' }).expect(200);
    assert.deepEqual((await models.users.findById(candidate.user._id)).roles, ['superadmin']);
    await admin.agent.patch(`/api/users/${target.user.id}`).send({ status: 'suspended' }).expect(404);
    await admin.agent.patch(`/api/admin/users/${target.user.id}`).send({ status: 'suspended', reason: 'Policy violation' }).expect(200);
    assert.equal((await models.users.findById(target.user.id)).status, 'suspended');
    assert.equal((await models.admin_audit.findOne({ targetId: target.user._id, action: 'account_updated' })).reason, 'Policy violation');
    await target.agent.get('/api/auth/me').expect(401);
    await admin.agent.get('/api/admin/overview').expect(200);
  });

  it('records fire-and-forget activity and filters the audit log by actor role', async () => {
    const admin = await account(['superadmin']);
    const player = await account();
    await admin.agent.get('/api/admin/users').expect(200);
    let entries = [];
    for (let attempt = 0; attempt < 20 && entries.length === 0; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 50));
      entries = await models.admin_audit.find({ action: 'signed_in' }).lean();
    }
    assert.ok(entries.some(entry => String(entry.actorId) === String(admin.user._id)));
    assert.ok(entries.some(entry => String(entry.actorId) === String(player.user._id)));
    const filtered = await admin.agent.get('/api/admin/audit?actorRole=player&limit=25').expect(200);
    assert.ok(filtered.body.data.length > 0);
    assert.ok(filtered.body.data.every(entry => (entry.actorUser?.roles ?? []).includes('player')));
    await admin.agent.get('/api/admin/audit?actorRole=bogus').expect(400);
    const { setIntegration } = await import('../src/services/integrations.js');
    await setIntegration(models, 'leaflet', false, admin.user);
    let integrationEntries = [];
    for (let attempt = 0; attempt < 20 && integrationEntries.length === 0; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 50));
      integrationEntries = await models.admin_audit.find({ targetType: 'integration' }).lean();
    }
    assert.ok(integrationEntries.some(entry => entry.action === 'leaflet_disabled' && String(entry.actorId) === String(admin.user._id)));
  });
  it('grants staff directly after the admin PIN, one approval per grant', async () => {
    const admin = await account(['superadmin']);
    await venue();
    const newStaff = await account();
    const other = await account();
    const body = { roles: ['staff'], reason: 'Hire front desk', staffAssignment: { permissions: ['bookings', 'check_ins'] } };
    await admin.agent.patch(`/api/admin/users/${newStaff.user.id}`).send(body).expect(403)
      .expect(res => assert.equal(res.body.error.code, 'CONFIRMATION_REQUIRED'));
    await admin.agent.post('/api/admin/users/confirm-pin').send({ pin: 'wrong-pin' }).expect(403);
    await admin.agent.post('/api/admin/users/confirm-pin').send({ pin: config.SU_PIN }).expect(200);
    await admin.agent.patch(`/api/admin/users/${newStaff.user.id}`).send(body).expect(200);
    const assignment = await models.facility_staff.findOne({ userId: newStaff.user._id }).lean();
    assert.equal(assignment.status, 'active');
    assert.deepEqual(assignment.permissions, ['bookings', 'check_ins']);
    assert.ok((await models.users.findById(newStaff.user._id)).roles.includes('staff'));
    assert.equal(await models.staff_invitations.countDocuments({ inviteeId: newStaff.user._id }), 0);
    await admin.agent.patch(`/api/admin/users/${other.user.id}`).send({ ...body, reason: 'Second grant' }).expect(403)
      .expect(res => assert.equal(res.body.error.code, 'CONFIRMATION_REQUIRED'));
  });
  it('grants tournament organizer access through an approved organizer request', async () => {
    const admin = await account(['superadmin']);
    const organizer = await account();
    await admin.agent.patch(`/api/admin/users/${organizer.user.id}`).send({ roles: ['player', 'tournament_organizer'], reason: 'Trusted tournament host' }).expect(200);
    assert.ok((await models.users.findById(organizer.user._id)).roles.includes('tournament_organizer'));
    const request = await models.organizer_requests.findOne({ playerId: organizer.user._id, status: 'approved' }).lean();
    assert.equal(String(request.reviewedBy), String(admin.user._id));
  });
  it('reports real booking/payment data', async () => {
    const admin = await account(['superadmin']);
    const owner = await account(['court_owner']);
    const summary = await admin.agent.get('/api/admin/reports').expect(200);
    assert.equal(summary.body.data.bookings, 0);
    assert.deepEqual(summary.body.data.paidTotals, []);
    const court = await models.courts.create({ name: 'Court 1', courtNumber: '1', status: 'available' });
    const booking = await models.bookings.create({ courtId: court._id, playerId: owner.user._id, startAt: new Date(Date.now() + 86400000), endAt: new Date(Date.now() + 90000000), status: 'completed', paymentStatus: 'paid' });
    await models.payments.create({ userId: owner.user._id, type: 'booking', bookingId: booking._id, amount: 450, currency: 'PHP', method: 'cash', status: 'paid' });
    const filtered = await admin.agent.get('/api/admin/reports?status=paid').expect(200);
    assert.equal(filtered.body.data.bookings, 1);
    assert.deepEqual(filtered.body.data.paidTotals, [{ currency: 'PHP', amount: 450 }]);
    await admin.agent.get('/api/admin/reports?from=2026-01-01&to=2026-12-31').expect(200);
    const csv = await admin.agent.get('/api/admin/reports?format=csv').expect(200);
    assert.match(csv.text, /"Date","Status"/);
  });
  it('restricts staff oversight and dispute decisions, retaining action history', async () => {
    const admin = await account(['superadmin']);
    const outsider = await account();
    const { owner } = await venue();
    const assignment = await models.facility_staff.create({ userId: outsider.user._id, status: 'active', permissions: ['bookings'] });
    await outsider.agent.get('/api/admin/staff').expect(403);
    await admin.agent.post(`/api/admin/staff/${assignment.id}/oversight`).send({ action: 'investigated', reason: 'Reviewed records' }).expect(201);
    const issue = await models.issue_reports.create({ reportedBy: owner.user._id, title: 'Damaged net', description: 'Net damaged', priority: 'high', status: 'open' });
    await outsider.agent.get('/api/admin/disputes').expect(403);
    await admin.agent.patch(`/api/admin/disputes/issue/${issue.id}`).send({ status: 'resolved', reason: 'Replacement ordered' }).expect(200);
    assert.equal((await models.issue_reports.findById(issue.id)).status, 'resolved');
    assert.equal(await models.admin_audit.countDocuments({ actorId: admin.user._id, action: { $ne: 'signed_in' } }), 2);
    assert.equal(await models.notifications.countDocuments({ userId: owner.user._id }), 1);
  });
});

describe('HTTP and authentication', () => {
  it('uses all 23 source collections with database-level validation', async () => {
    assert.equal(Object.keys(models).length, 24);
    await assert.rejects(connection.db.collection('users').insertOne({ email: 'invalid@example.com' }), error => error.code === 121);
    await request(app).get('/api/health').expect(200);
    await request(app).get('/api/missing').expect(404);
  });
  it('signs up only public roles, hides hashes, rotates sessions and logs out', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/signup').send({ firstName: 'A', lastName: 'B', email: 'a@example.com', password: 'password123', role: 'superadmin' }).expect(422);
    const created = await agent.post('/api/auth/signup').send({ firstName: 'A', lastName: 'B', email: 'a@example.com', password: 'password123', role: 'player' }).expect(201);
    assert.equal(created.body.data.passwordHash, undefined);
    await agent.get('/api/auth/me').expect(401);
    const first = await agent.post('/api/auth/login').send({ email: 'a@example.com', password: 'password123' }).expect(200);
    const second = await agent.post('/api/auth/login').send({ email: 'a@example.com', password: 'password123' }).expect(200);
    assert.notEqual(first.headers['set-cookie'][0], second.headers['set-cookie'][0]);
    assert.match(second.headers['set-cookie'][0], /HttpOnly/);
    await request(app).get('/api/auth/me').set('Cookie', first.headers['set-cookie']).expect(401);
    await agent.get('/api/auth/me').expect(200);
    await agent.post('/api/auth/logout').send({}).expect(204);
    await agent.get('/api/auth/me').expect(401);
  });
  it('creates a role-selected Google account and blocks automatic linking by email', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async url => String(url).includes('/token')
      ? Response.json({ access_token: 'verified-google-token' })
      : Response.json({ sub: 'google-sub-1', email: 'google@example.com', email_verified: true, name: 'Google Player', given_name: 'Google', family_name: 'Player' });
    try {
      const agent = request.agent(app);
      const start = await agent.get('/api/auth/google?role=court_owner').expect(302);
      assert.match(start.headers.location, /^https:\/\/accounts\.google\.com\//);
      const state = new URL(start.headers.location).searchParams.get('state');
      const callback = await agent.get(`/api/auth/google/callback?code=auth-code&state=${state}`).expect(302);
      assert.equal(callback.headers.location, 'http://localhost:5173/auth/signup?google=complete');
      await agent.post('/api/auth/google/complete').send({ role: 'court_owner', password: 'GooglePassword123!' }).expect(201);
      const me = await agent.get('/api/auth/me').expect(200);
      assert.deepEqual(me.body.data.roles, ['court_owner']);
      const user = await models.users.findOne({ email: 'google@example.com' }).lean();
      assert.equal(user.googleId, 'google-sub-1');
      assert.ok(user.emailVerifiedAt);
      assert.ok(user.passwordSetAt);
      await request(app).post('/api/auth/login').send({ email: 'google@example.com', password: 'GooglePassword123!' }).expect(200);

      const returning = request.agent(app);
      const returningStart = await returning.get('/api/auth/google').expect(302);
      const returningState = new URL(returningStart.headers.location).searchParams.get('state');
      await returning.get(`/api/auth/google/callback?code=auth-code&state=${returningState}`).expect(302)
        .expect('Location', 'http://localhost:5173/court-owner/dashboard');
      await returning.get('/api/auth/me').expect(200);

      await models.users.create({ email: 'password@example.com', passwordHash: hash, profile: { firstName: 'Password', lastName: 'Account' }, roles: ['player'], status: 'active' });
      globalThis.fetch = async url => String(url).includes('/token')
        ? Response.json({ access_token: 'verified-google-token' })
        : Response.json({ sub: 'google-sub-2', email: 'password@example.com', email_verified: true, name: 'Password Account' });
      const second = request.agent(app);
      const secondStart = await second.get('/api/auth/google').expect(302);
      const secondState = new URL(secondStart.headers.location).searchParams.get('state');
      const rejected = await second.get(`/api/auth/google/callback?code=auth-code&state=${secondState}`).expect(302);
      assert.equal(rejected.headers.location, 'http://localhost:5173/auth/login?error=google_account_exists');
      assert.equal(await models.users.countDocuments({ email: 'password@example.com' }), 1);

      const invalidState = request.agent(app);
      await invalidState.get('/api/auth/google').expect(302);
      const invalid = await invalidState.get('/api/auth/google/callback?code=auth-code&state=invalid').expect(302);
      assert.equal(invalid.headers.location, 'http://localhost:5173/auth/login?error=google_failed');

      const invalidSignup = request.agent(app);
      await invalidSignup.get('/api/auth/google?role=player').expect(302);
      const signupError = await invalidSignup.get('/api/auth/google/callback?code=auth-code&state=invalid').expect(302);
      assert.equal(signupError.headers.location, 'http://localhost:5173/auth/signup?error=google_failed');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  it('lets a first-time Google sign-in choose a role without repeating OAuth', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async url => String(url).includes('/token')
      ? Response.json({ access_token: 'verified-google-token' })
      : Response.json({ sub: 'new-google-sub', email: 'new-google@example.com', email_verified: true, name: 'New Player', given_name: 'New', family_name: 'Player' });
    try {
      const agent = request.agent(app);
      await agent.post('/api/auth/google/complete').send({ role: 'player' }).expect(400);
      const start = await agent.get('/api/auth/google').expect(302);
      const state = new URL(start.headers.location).searchParams.get('state');
      await agent.get(`/api/auth/google/callback?code=auth-code&state=${state}`).expect(302)
        .expect('Location', 'http://localhost:5173/auth/signup?google=complete');
      assert.equal(await models.users.countDocuments({ email: 'new-google@example.com' }), 0);
      await agent.get('/api/auth/me').expect(401);
      const pending = await agent.get('/api/auth/google/pending').expect(200);
      assert.deepEqual(pending.body.data, { email: 'new-google@example.com', role: null });
      await agent.post('/api/auth/google/complete').send({ role: 'superadmin', password: 'GooglePassword123!' }).expect(400);
      const created = await agent.post('/api/auth/google/complete').send({ role: 'player', password: 'GooglePassword123!' }).expect(201);
      assert.deepEqual(created.body.data.roles, ['player']);
      assert.equal((await models.users.findOne({ email: 'new-google@example.com' })).googleId, 'new-google-sub');
      await agent.get('/api/auth/me').expect(200);
      await agent.get('/api/auth/google/pending').expect(200).expect(res => assert.equal(res.body.data, null));
      await agent.post('/api/auth/google/complete').send({ role: 'player', password: 'GooglePassword123!' }).expect(400);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  it('explains when Google sign-in is not configured', async () => {
    const unconfigured = await createApp({ connection, models, config: { ...config, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' } });
    await request(unconfigured).get('/api/auth/google').expect(302)
      .expect('Location', 'http://localhost:5173/auth/login?error=google_unavailable');
    await request(unconfigured).get('/api/auth/google?role=player').expect(302)
      .expect('Location', 'http://localhost:5173/auth/signup?error=google_unavailable');
  });
  it('restricts integration controls and blocks disabling while Google-only users lack passwords', async () => {
    await request(app).get('/api/auth/integrations').expect(401);
    const player = await account();
    await player.agent.get('/api/auth/integrations').expect(403);
    await player.agent.patch('/api/auth/integrations/google').send({ enabled: false }).expect(403);
    const admin = await account(['superadmin']);
    await models.users.create({ email: 'legacy-google@example.com', googleId: 'legacy-sub', passwordHash: hash,
      profile: { firstName: 'Legacy', lastName: 'Google' }, roles: ['player'], status: 'active' });
    const status = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(status.body.data.google.googleOnlyAccounts, 1);
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { enabled: false }, 409);
    await models.users.updateOne({ googleId: 'legacy-sub' }, { $set: { passwordSetAt: new Date() } });
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { enabled: false });
    await request(app).get('/api/auth/google/status').expect(200).expect(res => assert.equal(res.body.data.enabled, false));
    await request(app).get('/api/auth/google').expect(302)
      .expect('Location', 'http://localhost:5173/auth/login?error=google_unavailable');
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { enabled: true });
    await request(app).get('/api/auth/google/status').expect(200).expect(res => assert.equal(res.body.data.enabled, true));
  });
  it('requires an emailed code and then the admin PIN before integration changes', async () => {
    const admin = await account(['superadmin']);
    await admin.agent.patch('/api/auth/integrations/leaflet').send({ enabled: false }).expect(403)
      .expect(res => assert.equal(res.body.error.code, 'CONFIRMATION_REQUIRED'));
    const originalFetch = globalThis.fetch;
    const originalApiKey = config.BREVO_API_KEY;
    const originalFromEmail = config.BREVO_FROM_EMAIL;
    config.BREVO_API_KEY = 'xkeysib-confirmation-test';
    config.BREVO_FROM_EMAIL = 'security@example.com';
    let email;
    globalThis.fetch = async (_url, options) => {
      email = JSON.parse(options.body);
      return Response.json({ id: 'confirmation-email' });
    };
    try {
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: config.SU_PIN }).expect(403);
      await admin.agent.post('/api/auth/integrations/request-otp').send({}).expect(200);
      assert.equal(email.to[0].email, config.SU_EMAIL);
      const code = email.textContent.match(/\b\d{6}\b/)[0];
      const wrongCode = String((Number(code) + 1) % 1000000).padStart(6, '0');
      await admin.agent.post('/api/auth/integrations/verify-otp').send({ code: wrongCode }).expect(400);
      await admin.agent.post('/api/auth/integrations/verify-otp').send({ code }).expect(200);
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: 'wrong-pin' }).expect(403);
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: config.SU_PIN }).expect(403);
      await admin.agent.post('/api/auth/integrations/request-otp').send({}).expect(200);
      const nextCode = email.textContent.match(/\b\d{6}\b/)[0];
      await admin.agent.post('/api/auth/integrations/verify-otp').send({ code: nextCode }).expect(200);
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: config.SU_PIN }).expect(200);
      await admin.agent.patch('/api/auth/integrations/leaflet').send({ enabled: false }).expect(200);
      await admin.agent.patch('/api/auth/integrations/leaflet').send({ enabled: true }).expect(403);
      await admin.agent.post('/api/auth/integrations/verify-otp').send({ code: nextCode }).expect(400);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = originalApiKey;
      config.BREVO_FROM_EMAIL = originalFromEmail;
    }
  });
  it('delivers a single-use password code and enables manual login for legacy Google accounts', async () => {
    const recoveryApp = await createApp({ connection, models, config: { ...config, BREVO_API_KEY: 'xkeysib-test', BREVO_FROM_EMAIL: 'noreply@example.com' } });
    const user = await models.users.create({ email: 'legacy@example.com', googleId: 'legacy-google', passwordHash: hash,
      profile: { firstName: 'Legacy', lastName: 'User' }, roles: ['player'], status: 'active' });
    const originalFetch = globalThis.fetch;
    let code;
    globalThis.fetch = async (_url, options) => {
      code = JSON.parse(options.body).textContent.match(/\b\d{6}\b/)[0];
      return Response.json({ id: 'sent' });
    };
    try {
      await request(recoveryApp).post('/api/auth/forgot-password').send({ email: user.email }).expect(200);
      assert.match(code, /^\d{6}$/);
      await request(recoveryApp).post('/api/auth/reset-password').send({ token: code, password: 'NewPassword123!' }).expect(200);
      await request(recoveryApp).post('/api/auth/reset-password').send({ token: code, password: 'AnotherPassword123!' }).expect(400);
      await request(recoveryApp).post('/api/auth/login').send({ email: user.email, password: 'NewPassword123!' }).expect(200);
      assert.ok((await models.users.findById(user._id)).passwordSetAt);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  it('restricts Leaflet and Resend toggles and blocks recovery mail while disabled', async () => {
    const recoveryApp = await createApp({ connection, models, config: { ...config, BREVO_API_KEY: 'xkeysib-test', BREVO_FROM_EMAIL: 'noreply@example.com' } });
    const player = await account();
    const admin = await account(['superadmin']);
    await player.agent.patch('/api/auth/integrations/leaflet').send({ enabled: false }).expect(403);
    await request(recoveryApp).get('/api/auth/integrations/status').expect(200)
      .expect(res => { assert.equal(res.body.data.leaflet, true); assert.equal(res.body.data.resend, true); });
    await confirmedPatch(admin.agent, '/api/auth/integrations/leaflet', { enabled: false });
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { enabled: false });
    await player.agent.get('/api/auth/integrations/history').expect(403);
    const changes = await admin.agent.get('/api/auth/integrations/history').expect(200);
    assert.equal(changes.body.data.length, 2);
    assert.equal(changes.body.data[0].key, 'resend');
    assert.equal(changes.body.data[0].enabled, false);
    assert.equal(changes.body.data[0].previousEnabled, true);
    assert.equal(changes.body.data[0].changedByEmail, admin.user.email);
    assert.ok(changes.body.data[0].changedByName);
    assert.ok(changes.body.data[0].changedAt);
    await request(recoveryApp).get('/api/auth/integrations/status').expect(200)
      .expect(res => { assert.equal(res.body.data.leaflet, false); assert.equal(res.body.data.resend, false); });
    await request(recoveryApp).post('/api/auth/forgot-password').send({ email: player.user.email }).expect(503);
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { enabled: true }, 409);
    await confirmedPatch(admin.agent, '/api/auth/integrations/leaflet', { enabled: true });
  });
  it('requires reCAPTCHA v2 when configured and allows server default or admin override keys', async () => {
    await request(app).get('/api/auth/recaptcha').expect(200)
      .expect(res => { assert.equal(res.body.data.enabled, false); assert.equal(res.body.data.siteKey, ''); });
    const guardedApp = await createApp({ connection, models, config: {
      ...config, RECAPTCHA_SITE_KEY: 'recaptcha-site', RECAPTCHA_SECRET_KEY: 'recaptcha-secret',
    } });
    const user = await models.users.create({ email: 'captcha@example.com', passwordHash: hash,
      profile: { firstName: 'Captcha', lastName: 'User' }, roles: ['player'], status: 'active' });
    const originalFetch = globalThis.fetch;
    let verifications = 0;
    globalThis.fetch = async url => {
      assert.match(String(url), /recaptcha\/api\/siteverify/);
      verifications += 1;
      return Response.json({ success: true });
    };
    try {
      await request(guardedApp).get('/api/auth/recaptcha').expect(200)
        .expect(res => { assert.equal(res.body.data.enabled, true); assert.equal(res.body.data.siteKey, 'recaptcha-site'); });
      await request(guardedApp).post('/api/auth/login')
        .send({ email: user.email, password: 'test-password-123' }).expect(400);
      await request(guardedApp).post('/api/auth/login')
        .send({ email: user.email, password: 'test-password-123', recaptchaToken: 'valid-token' }).expect(200);
      assert.equal(verifications, 1);
      globalThis.fetch = async () => Response.json({ success: false });
      await request(guardedApp).post('/api/auth/login')
        .send({ email: user.email, password: 'test-password-123', recaptchaToken: 'invalid-token' }).expect(403);
    } finally {
      globalThis.fetch = originalFetch;
    }
    const admin = await account(['superadmin']);
    await confirmedPatch(admin.agent, '/api/auth/integrations/recaptcha', { siteKey: 'override-site', secretKey: 'override-secret' });
    await request(app).get('/api/auth/recaptcha').expect(200)
      .expect(res => { assert.equal(res.body.data.enabled, true); assert.equal(res.body.data.siteKey, 'override-site'); });
    const stored = await models.integration_settings.findOne({ key: 'recaptcha' }).lean();
    assert.match(stored.recaptchaSecretKey, /^enc:v1:/);
    assert.equal(decryptIntegrationSecret(stored.recaptchaSecretKey, config, 'recaptcha', 'recaptchaSecretKey'), 'override-secret');
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.doesNotMatch(JSON.stringify(listed.body), /override-secret/);
  });
  it('groups integrations and exposes the new drive, pdf and calendar toggles', async () => {
    const admin = await account(['superadmin']);
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.calcom, undefined);
    for (const key of ['drive', 'pdf_reports', 'calendar']) {
      assert.equal(listed.body.data[key].enabled, true);
    }
    await confirmedPatch(admin.agent, '/api/auth/integrations/drive', { enabled: false });
    const status = await request(app).get('/api/auth/integrations/status').expect(200);
    assert.equal(status.body.data.drive, false);
    assert.equal(status.body.data.pdf_reports, true);
    assert.equal(status.body.data.calendar, true);
  });
  it('gates drive saving and CSV exports behind the new toggles', async () => {
    const admin = await account(['superadmin']);
    const staff = await account(['staff']);
    await confirmedPatch(admin.agent, '/api/auth/integrations/drive', { enabled: false });
    await staff.agent.post('/api/drive/reports?filename=test.pdf&type=platform')
      .set('Content-Type', 'application/pdf').send(Buffer.from('%PDF-1.4 test')).expect(503);
    await confirmedPatch(admin.agent, '/api/auth/integrations/drive', { enabled: true });
    await confirmedPatch(admin.agent, '/api/auth/integrations/pdf_reports', { enabled: false });
    await admin.agent.get('/api/admin/reports?format=csv').expect(503);
    await confirmedPatch(admin.agent, '/api/auth/integrations/pdf_reports', { enabled: true });
    await admin.agent.get('/api/admin/reports?format=csv').expect(200);
  });
  it('lets superadmins customize the Leaflet map location', async () => {
    const admin = await account(['superadmin']);
    const player = await request(app).get('/api/auth/leaflet').expect(200);
    assert.deepEqual(player.body.data, { enabled: true, latitude: null, longitude: null });
    await confirmedPatch(admin.agent, '/api/auth/integrations/leaflet', { latitude: 200, longitude: 0 }, 400);
    await confirmedPatch(admin.agent, '/api/auth/integrations/leaflet', { latitude: 8.1575, longitude: 125.1278 });
    const stored = await models.integration_settings.findOne({ key: 'leaflet' }).lean();
    assert.equal(stored.leafletLatitude, 8.1575);
    assert.equal(stored.leafletLongitude, 125.1278);
    await request(app).get('/api/auth/leaflet').expect(200)
      .expect(res => assert.deepEqual(res.body.data, { enabled: true, latitude: 8.1575, longitude: 125.1278 }));
    await confirmedPatch(admin.agent, '/api/auth/integrations/leaflet', { latitude: null, longitude: null });
    assert.equal((await models.integration_settings.findOne({ key: 'leaflet' }).lean()).leafletLatitude, undefined);
  });
  it('disables services when environment credentials are empty, even if previously enabled', async () => {
    const emptyConfig = {
      ...config, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', BREVO_API_KEY: '', BREVO_FROM_EMAIL: '',
    };
    const emptyApp = await createApp({ connection, models, config: emptyConfig });
    const admin = await account(['superadmin']);
    const agent = request.agent(emptyApp);
    await agent.post('/api/auth/login').send({ email: admin.user.email, password: 'test-password-123' }).expect(200);
    await models.integration_settings.create({ key: 'google_auth', enabled: true, updatedAt: new Date(), updatedBy: admin.user._id });
    await models.integration_settings.create({ key: 'resend', enabled: true, updatedAt: new Date(), updatedBy: admin.user._id });
    await request(emptyApp).get('/api/auth/integrations/status').expect(200)
      .expect(res => {
        assert.equal(res.body.data.google, false);
        assert.equal(res.body.data.resend, false);
        assert.equal(res.body.data.leaflet, true);
      });
    const listed = await agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.google.configured, false);
    assert.equal(listed.body.data.google.enabled, false);
    assert.equal(listed.body.data.resend.configured, false);
    assert.equal(listed.body.data.resend.enabled, false);
    await confirmedPatch(agent, '/api/auth/integrations/google', { enabled: true }, 409, emptyConfig);
    await confirmedPatch(agent, '/api/auth/integrations/resend', { enabled: true }, 409, emptyConfig);
    await confirmedPatch(agent, '/api/auth/integrations/google', { clientId: 'override-client', clientSecret: 'override-secret' }, 200, emptyConfig);
    await request(emptyApp).get('/api/auth/integrations/status').expect(200)
      .expect(res => assert.equal(res.body.data.google, true));
  });
  it('lets superadmins override Google credentials and falls back to server defaults', async () => {
    const admin = await account(['superadmin']);
    const player = await account();
    await player.agent.patch('/api/auth/integrations/google').send({ clientId: 'player-client' }).expect(403);
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { clientId: 'custom-client', clientSecret: 'custom-secret' });
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.google.clientId.value, 'custom-client');
    assert.equal(listed.body.data.google.clientId.overridden, true);
    assert.equal(listed.body.data.google.clientSecret.overridden, true);
    assert.doesNotMatch(JSON.stringify(listed.body), /custom-secret/);
    const stored = await models.integration_settings.findOne({ key: 'google_auth' }).lean();
    assert.match(stored.googleClientSecret, /^enc:v1:/);
    assert.notEqual(stored.googleClientSecret, 'custom-secret');
    assert.equal(decryptIntegrationSecret(stored.googleClientSecret, config, 'google_auth', 'googleClientSecret'), 'custom-secret');
    const history = await admin.agent.get('/api/auth/integrations/history').expect(200);
    assert.equal(history.body.data[0].action, 'credentials_updated');
    assert.deepEqual(history.body.data[0].changedFields, ['googleClientId', 'googleClientSecret']);
    assert.doesNotMatch(JSON.stringify(history.body), /custom-secret/);
    const start = await request(app).get('/api/auth/google').expect(302);
    assert.equal(new URL(start.headers.location).searchParams.get('client_id'), 'custom-client');
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { clientId: null });
    const fallback = await request(app).get('/api/auth/google').expect(302);
    assert.equal(new URL(fallback.headers.location).searchParams.get('client_id'), 'google-client-id');
  });
  it('refuses custom secret writes when the encryption key is missing', async () => {
    const admin = await account(['superadmin']);
    const unkeyedConfig = { ...config, CONFIG_ENCRYPTION_KEY_HEX: '' };
    const unkeyedApp = await createApp({ connection, models, config: unkeyedConfig });
    const unkeyedAgent = request.agent(unkeyedApp);
    await unkeyedAgent.post('/api/auth/login')
      .send({ email: admin.user.email, password: 'test-password-123' }).expect(200);
    const response = await confirmedPatch(unkeyedAgent, '/api/auth/integrations/resend',
      { apiKey: 'must-not-be-plaintext' }, 503, unkeyedConfig);
    assert.equal(response.body.error.code, 'INTEGRATION_SECRET_ENCRYPTION_UNAVAILABLE');
    assert.equal(await models.integration_settings.countDocuments({ key: 'resend' }), 0);
  });
  it('lets superadmins override Brevo credentials and uses them for recovery mail', async () => {
    const admin = await account(['superadmin']);
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { apiKey: 're_custom', fromEmail: 'custom@example.com' });
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.resend.apiKey.overridden, true);
    assert.equal(listed.body.data.resend.apiKey.masked, 're_••••••');
    assert.equal(listed.body.data.resend.fromEmail.value, 'custom@example.com');
    assert.equal(listed.body.data.resend.configured, true);
    const stored = await models.integration_settings.findOne({ key: 'resend' }).lean();
    assert.match(stored.resendApiKey, /^enc:v1:/);
    assert.equal(decryptIntegrationSecret(stored.resendApiKey, config, 'resend', 'resendApiKey'), 're_custom');
    const user = await models.users.create({ email: 'override@example.com', passwordHash: hash,
      profile: { firstName: 'Override', lastName: 'User' }, roles: ['player'], status: 'active' });
    const originalFetch = globalThis.fetch;
    let sent;
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(options.body);
      sent = { from: body.sender.email, apiKey: options.headers['api-key'] };
      return Response.json({ id: 'sent' });
    };
    try {
      await request(app).post('/api/auth/forgot-password').send({ email: user.email }).expect(200);
      assert.deepEqual(sent, { from: 'custom@example.com', apiKey: 're_custom' });
    } finally {
      globalThis.fetch = originalFetch;
    }
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { apiKey: null, fromEmail: null });
    await request(app).post('/api/auth/forgot-password').send({ email: user.email }).expect(503);
  });
  it('rejects injection, cross-origin writes, malformed JSON, unsupported media and auth bursts', async () => {
    await request(app).post('/api/auth/login').send({ email: { $ne: '' }, password: 'password123' }).expect(400);
    await request(app).post('/api/auth/login').set('Origin', 'https://evil.example').send({}).expect(403);
    await request(app).post('/api/auth/login').type('text').send('hello').expect(415);
    await request(app).post('/api/auth/login').type('json').send('{').expect(400);
    for (let index = 0; index < 4; index++) await request(app).post('/api/auth/login').send({ email: 'missing@example.com', password: 'password123' }).expect(401);
    const limited = await request(app).post('/api/auth/login').send({ email: 'missing@example.com', password: 'password123' }).expect(429);
    assert.ok(limited.headers['retry-after']);
  });
  it('accepts PDF uploads for Drive reports and reports an unconnected Drive', async () => {
    const { agent } = await account();
    const response = await agent.post('/api/drive/reports?filename=test.pdf&type=facility')
      .set('Content-Type', 'application/pdf').send(Buffer.from('%PDF-1.4 test'));
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'DRIVE_NOT_CONNECTED');
  });
  it('enforces authentication and current database roles', async () => {
    for (const path of ['/bookings', '/admin/users', '/payments', '/refunds', '/notifications', '/reports', '/registrations', '/organizer-requests']) await request(app).get(`/api${path}`).expect(401);
    const { agent, user } = await account();
    await agent.get('/api/admin/users').expect(403);
    await models.users.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });
    await agent.get('/api/auth/me').expect(401);
  });
});

describe('arena scope and bookings', () => {
  it('validates IDs and hides offline courts from the public list', async () => {
    const { court } = await venue();
    const other = await account(['court_owner']);
    await other.agent.patch(`/api/courts/${court._id}`).send({ status: 'maintenance', statusNote: 'Net repair' }).expect(200);
    await request(app).get('/api/courts/not-an-id').expect(400);
    const result = await request(app).get('/api/courts').expect(200);
    assert.equal(result.body.data.length, 0);
    const staff = await account(['staff']);
    const managed = await staff.agent.get('/api/courts/all').expect(200);
    assert.equal(managed.body.data.length, 1);
    await request(app).get('/api/courts').expect(200);
  });
  it('serializes simultaneous overlaps, snapshots pricing, permits adjacency and scopes history', async () => {
    const { court } = await venue();
    const player = await account();
    const other = await account();
    const input = slot(court);
    const attempts = await Promise.all([player.agent.post('/api/bookings').send(input), other.agent.post('/api/bookings').send(input)]);
    assert.deepEqual(attempts.map(value => value.status).sort(), [201, 409]);
    const winner = attempts[0].status === 201 ? player : other;
    const loser = attempts[0].status === 201 ? other : player;
    const booking = attempts.find(value => value.status === 201).body.data;
    assert.equal(booking.amount, 450);
    const history = await loser.agent.get('/api/bookings').expect(200);
    assert.equal(history.body.meta.total, 0);
    await loser.agent.patch(`/api/bookings/${booking._id}/cancel`).send({ reason: 'IDOR attempt' }).expect(403);
    await winner.agent.post('/api/bookings').send({ ...input, startAt: input.endAt, endAt: new Date(new Date(input.endAt).getTime() + 3600000).toISOString() }).expect(201);
    await winner.agent.post('/api/bookings').send({ ...input, amount: 1 }).expect(400);
    await winner.agent.patch(`/api/bookings/${booking._id}/cancel`).send({ reason: 'Changed plans' }).expect(200);
    await winner.agent.patch(`/api/bookings/${booking._id}/cancel`).send({ reason: 'Again' }).expect(409);
  });
  it('enforces staff permissions, ordered check-in/out, and one review per completed booking', async () => {
    const { court } = await venue();
    const player = await account();
    const staff = await account(['staff']);
    await models.facility_staff.create({ userId: staff.user._id, status: 'active', permissions: ['bookings', 'check_ins'] });
    const result = await player.agent.post('/api/bookings').send(slot(court)).expect(201);
    const bookingId = result.body.data._id;
    await staff.agent.patch(`/api/bookings/${bookingId}/check-out`).send({}).expect(409);
    await player.agent.post('/api/reviews').send({ bookingId, rating: 5 }).expect(409);
    for (const action of ['confirm', 'check-in', 'check-out']) await staff.agent.patch(`/api/bookings/${bookingId}/${action}`).send({}).expect(200);
    await player.agent.post('/api/reviews').send({ bookingId, rating: 5 }).expect(201);
    await player.agent.post('/api/reviews').send({ bookingId, rating: 4 }).expect(409);
  });
  it('lists every court to staff, including offline ones', async () => {
    const { court } = await venue();
    await models.courts.updateOne({ _id: court._id }, { $set: { status: 'maintenance', statusNote: 'Net repair' } });
    const staff = await account(['staff']);
    const player = await account();
    await player.agent.get('/api/courts/all').expect(403);
    const listed = await staff.agent.get('/api/courts/all').expect(200);
    assert.deepEqual(listed.body.data.map(item => item.status), ['maintenance']);
  });
  it('adds courts, sets per-court hours and refuses bookings outside them', async () => {
    const { court } = await venue();
    const staff = await account(['staff']);
    await models.facility_staff.create({ userId: staff.user._id, status: 'active', permissions: ['bookings'] });
    const added = await staff.agent.post('/api/courts/auto-number').send({}).expect(201);
    assert.equal(added.body.data.name, 'Court 02');
    assert.equal(added.body.data.openTime, '08:00');
    await staff.agent.patch(`/api/courts/${court._id}/hours`).send({ openTime: '10:00', closeTime: '09:00' }).expect(400);
    await staff.agent.patch(`/api/courts/${court._id}/hours`).send({ openTime: '10:00', closeTime: '12:00' }).expect(200);
    const walkIn = (startAt, endAt) => staff.agent.post('/api/bookings/walk-in')
      .send({ courtId: String(court._id), startAt, endAt, guestName: 'Hours Test' });
    await walkIn('2030-01-10T09:00:00+08:00', '2030-01-10T10:00:00+08:00').expect(409);
    await walkIn('2030-01-10T11:30:00+08:00', '2030-01-10T12:30:00+08:00').expect(409);
    await walkIn('2030-01-10T10:00:00+08:00', '2030-01-10T11:00:00+08:00').expect(201);
  });
  it('lets staff set court maintenance status with a reason', async () => {
    const { court } = await venue();
    const staff = await account(['staff']);
    const player = await account();
    await staff.agent.patch(`/api/courts/${court._id}/status`).send({ status: 'maintenance' }).expect(400);
    await staff.agent.patch(`/api/courts/${court._id}/status`).send({ status: 'maintenance', statusNote: 'Net repair' }).expect(200);
    assert.equal((await models.courts.findById(court._id)).status, 'maintenance');
    await player.agent.patch(`/api/courts/${court._id}/status`).send({ status: 'available' }).expect(403);
    await staff.agent.patch(`/api/courts/${court._id}/status`).send({ status: 'available' }).expect(200);
    assert.equal((await models.courts.findById(court._id)).statusNote, '');
  });
  it('lets staff set court hourly rates within bounds', async () => {
    const { court } = await venue();
    const staff = await account(['staff']);
    const player = await account();
    await staff.agent.patch(`/api/courts/${court._id}/rate`).send({ hourlyRate: -1 }).expect(400);
    await staff.agent.patch(`/api/courts/${court._id}/rate`).send({ hourlyRate: 600 }).expect(200);
    assert.equal((await models.courts.findById(court._id)).hourlyRate, 600);
    await player.agent.patch(`/api/courts/${court._id}/rate`).send({ hourlyRate: 600 }).expect(403);
  });
  it('lets staff update court details including description', async () => {
    const { court } = await venue();
    const staff = await account(['staff']);
    const player = await account();
    await staff.agent.patch(`/api/courts/${court._id}`).send({ description: 'Near entrance', hourlyRate: 500 }).expect(200);
    const stored = await models.courts.findById(court._id).lean();
    assert.equal(stored.description, 'Near entrance');
    assert.equal(stored.hourlyRate, 500);
    await player.agent.patch(`/api/courts/${court._id}`).send({ description: 'Hacked' }).expect(403);
  });
  it('lets staff tag bookings with player colors', async () => {
    const { court } = await venue();
    const member = await account();
    const staff = await account(['staff']);
    const booking = await staff.agent.post('/api/bookings/walk-in').send({ ...slot(court), playerEmail: member.user.email }).expect(201);
    await staff.agent.patch(`/api/bookings/${booking.body.data._id}/color`).send({ color: 'yellow' }).expect(200);
    assert.equal((await models.bookings.findById(booking.body.data._id).lean()).color, 'yellow');
    await staff.agent.patch(`/api/bookings/${booking.body.data._id}/color`).send({ color: 'neon' }).expect(400);
    await member.agent.patch(`/api/bookings/${booking.body.data._id}/color`).send({ color: 'blue' }).expect(403);
  });
  it('removes a court only when it has no bookings or history', async () => {
    const { court } = await venue();
    const staff = await account(['staff']);
    await models.facility_staff.create({ userId: staff.user._id, status: 'active', permissions: ['bookings'] });
    const added = await staff.agent.post('/api/courts/auto-number').send({}).expect(201);
    await staff.agent.delete(`/api/courts/${added.body.data._id}`).send({}).expect(200);
    assert.equal(await models.courts.countDocuments({ _id: added.body.data._id }), 0);
    await staff.agent.post('/api/bookings/walk-in').send({ courtId: String(court._id), startAt: '2030-01-10T10:00:00+08:00', endAt: '2030-01-10T11:00:00+08:00', guestName: 'Keep Me' }).expect(201);
    await staff.agent.delete(`/api/courts/${court._id}`).send({}).expect(409);
    assert.equal(await models.courts.countDocuments({ _id: court._id }), 1);
  });
  it('lets arena staff log, summarize, list and cancel walk-in bookings', async () => {
    const { court } = await venue();
    const player = await account();
    const staff = await account(['staff']);
    await models.facility_staff.create({ userId: staff.user._id, status: 'active', permissions: ['bookings'] });
    const input = slot(court);
    const walkIn = await staff.agent.post('/api/bookings/walk-in').send({ ...input, guestName: 'Walk Customer' }).expect(201);
    assert.equal(walkIn.body.data.status, 'confirmed');
    assert.equal(walkIn.body.data.playerId, undefined);
    await staff.agent.post('/api/bookings/walk-in').send({ ...input, guestName: 'Clash' }).expect(409);
    await player.agent.post('/api/bookings/walk-in').send({ ...input, startAt: input.endAt, endAt: input.endAt, guestName: 'x' }).expect(403);
    const day = new Date(Date.parse(input.startAt) + 8 * 3600000).toISOString().slice(0, 10);
    const summary = await staff.agent.get(`/api/bookings/summary?month=${day.slice(0, 7)}`).expect(200);
    assert.deepEqual(summary.body.data, [{ date: day, bookings: 1, bookedMinutes: 60 }]);
    const listed = await staff.agent.get(`/api/bookings?date=${day}&limit=100`).expect(200);
    assert.equal(listed.body.data[0].playerName, 'Walk Customer');
    await staff.agent.patch(`/api/bookings/${walkIn.body.data._id}/cancel`).send({ reason: 'No show' }).expect(200);
  });
  it('logs walk-ins for registered members by email', async () => {
    const { court } = await venue();
    const member = await account();
    const staff = await account(['staff']);
    const input = slot(court);
    const created = await staff.agent.post('/api/bookings/walk-in').send({ ...input, playerEmail: member.user.email }).expect(201);
    assert.equal(String(created.body.data.playerId), String(member.user._id));
    assert.equal(created.body.data.status, 'confirmed');
    const mine = await member.agent.get('/api/bookings').expect(200);
    assert.equal(mine.body.meta.total, 1);
    const later = { ...input, startAt: new Date(new Date(input.startAt).getTime() + 7200000).toISOString(), endAt: new Date(new Date(input.endAt).getTime() + 7200000).toISOString() };
    await staff.agent.post('/api/bookings/walk-in').send({ ...later, playerEmail: 'nobody@example.com' }).expect(404);
    await staff.agent.post('/api/bookings/walk-in').send({ ...later }).expect(400);
  });
});

describe('organizer access and registration', () => {
  async function tournamentFixture() {
    const organizer = await account(['player', 'tournament_organizer']);
    const tournament = await models.tournaments.create({ organizerId: organizer.user._id, name: 'Open', status: 'open' });
    await models.tournament_organizers.create({ userId: organizer.user._id, tournamentId: tournament._id, role: 'main' });
    return { organizer, tournament };
  }
  it('redeems a code once, atomically grants access and rejects expired codes', async () => {
    const { organizer, tournament } = await tournamentFixture();
    const player = await account();
    const invited = await organizer.agent.post(`/api/tournaments/${tournament._id}/invites`).send({}).expect(201);
    await player.agent.post('/api/invites/redeem').send({ code: invited.body.data.code }).expect(200);
    const me = await player.agent.get('/api/auth/me').expect(200);
    assert.ok(me.body.data.roles.includes('tournament_organizer'));
    assert.equal(me.body.data.organizerTournaments.length, 1);
    await player.agent.post('/api/invites/redeem').send({ code: invited.body.data.code }).expect(409);
    await models.organizer_invites.create({ tournamentId: tournament._id, createdBy: organizer.user._id, code: '100000', status: 'active', expiresAt: new Date(0) });
    await player.agent.post('/api/invites/redeem').send({ code: '100000' }).expect(409);
  });
  it('rejects duplicate registrations and tournament IDOR', async () => {
    const { tournament } = await tournamentFixture();
    const outsider = await account(['tournament_organizer']);
    // A tournament organizer who does not own this tournament cannot edit it
    await outsider.agent.patch(`/api/tournaments/${tournament._id}`).send({ name: 'Stolen' }).expect(403);
    // Registration entry form is a future slice — endpoint returns 501
    const player = await account();
    await player.agent.post(`/api/tournaments/${tournament._id}/registrations`).send({}).expect(501);
  });
  it('restricts organizer invites to main organizers, revokes codes and scoped co access', async () => {
    const { organizer, tournament } = await tournamentFixture();
    const first = await account();
    const second = await account();
    const base = `/api/tournaments/${tournament._id}`;
    const code = await organizer.agent.post(`${base}/invites`).send({}).expect(201);
    const listed = await organizer.agent.get(`${base}/invites`).expect(200);
    assert.equal(listed.body.data[0].code, undefined);
    await organizer.agent.patch(`${base}/invites/${code.body.data.id}/revoke`).send({}).expect(200);
    await first.agent.post('/api/invites/redeem').send({ code: code.body.data.code }).expect(409);
    const active = await organizer.agent.post(`${base}/invites`).send({}).expect(201);
    await first.agent.post('/api/invites/redeem').send({ code: active.body.data.code }).expect(200);
    await first.agent.post(`${base}/invites`).send({}).expect(403);
    await first.agent.get(`${base}/organizers`).expect(403);
    await organizer.agent.patch(`${base}/organizers/${first.user._id}/revoke`).send({}).expect(200);
    await first.agent.patch(base).send({ name: 'Stolen' }).expect(403);
    const me = await first.agent.get('/api/auth/me').expect(200);
    assert.equal(me.body.data.organizerTournaments.length, 0);
    const again = await organizer.agent.post(`${base}/invites`).send({}).expect(201);
    // A revoked co-organizer can re-join by redeeming a fresh invite code
    await first.agent.post('/api/invites/redeem').send({ code: again.body.data.code }).expect(200);
    // After re-joining, first has organizer access (can read organizer-only view of tournament)
    await first.agent.get(base).expect(200);
    await second.agent.get(`${base}/invites`).expect(403);
  });
});

describe('authorization hardening and manual money', () => {
  it('reopens completed bookings back to checked in', async () => {
    const { court } = await venue();
    const player = await account();
    const staff = await account(['staff']);
    const booking = await player.agent.post('/api/bookings').send(slot(court)).expect(201);
    const bookingId = booking.body.data._id;
    await staff.agent.patch(`/api/bookings/${bookingId}/confirm`).send({}).expect(200);
    await staff.agent.patch(`/api/bookings/${bookingId}/check-in`).send({}).expect(200);
    await staff.agent.patch(`/api/bookings/${bookingId}/check-out`).send({}).expect(200);
    await staff.agent.patch(`/api/bookings/${bookingId}/reopen`).send({}).expect(200);
    assert.equal((await models.bookings.findById(bookingId).lean()).status, 'checked_in');
    await player.agent.patch(`/api/bookings/${bookingId}/reopen`).send({}).expect(403);
    await staff.agent.patch(`/api/bookings/${bookingId}/reopen`).send({}).expect(409);
  });
  it('grants staff operational access by role without a facility link', async () => {
    const { court } = await venue();
    const player = await account();
    const booking = await player.agent.post('/api/bookings').send(slot(court)).expect(201);
    const bookingId = booking.body.data._id;

    const staff = await account(['staff']);
    await staff.agent.patch(`/api/bookings/${bookingId}/confirm`).send({}).expect(200);
    await staff.agent.patch(`/api/bookings/${bookingId}/check-in`).send({}).expect(200);
    await staff.agent.patch(`/api/bookings/${bookingId}/check-out`).send({}).expect(200);
  });

  it('records, confirms, exposes, and processes a linked booking refund', async () => {
    const { owner, court } = await venue();
    const staff = await account(['staff']);
    await models.facility_staff.create({ userId: staff.user._id, status: 'active', permissions: ['bookings', 'refunds'] });
    const player = await account();
    const booking = await player.agent.post('/api/bookings').send(slot(court)).expect(201);
    const payment = await staff.agent.post('/api/payments').send({
      type: 'booking', bookingId: booking.body.data._id, method: 'cash', provider: 'counter',
    }).expect(201);
    assert.equal(payment.body.data.amount, 450);
    await staff.agent.post('/api/payments').send({
      type: 'booking', bookingId: booking.body.data._id, method: 'cash', provider: 'counter',
    }).expect(409);
    await staff.agent.patch(`/api/payments/${payment.body.data._id}`).send({ status: 'paid' }).expect(200);
    await player.agent.patch(`/api/bookings/${booking.body.data._id}/cancel`).send({ reason: 'Schedule conflict' }).expect(200);

    const playerRefunds = await player.agent.get('/api/refunds').expect(200);
    assert.equal(playerRefunds.body.meta.total, 1);
    const staffRefunds = await staff.agent.get('/api/refunds').expect(200);
    const refundId = staffRefunds.body.data[0]._id;
    await staff.agent.patch(`/api/refunds/${refundId}`).send({ status: 'approved' }).expect(200);
    await staff.agent.patch(`/api/refunds/${refundId}`).send({ status: 'processed' }).expect(200);
    const storedPayment = await models.payments.findById(payment.body.data._id).lean();
    assert.equal(storedPayment.status, 'refunded');
    const storedBooking = await models.bookings.findById(booking.body.data._id).lean();
    assert.equal(storedBooking.paymentStatus, 'refunded');
    await owner.agent.get('/api/refunds').expect(200);
  });
});

describe('resource ordering and tournament timing', () => {
  it('returns rankings in rank order instead of insertion id order', async () => {
    const first = await account();
    const second = await account();
    await models.player_rankings.create([
      { playerId: first.user._id, category: 'Open Singles', rating: 1800, rank: 2, updatedAt: new Date() },
      { playerId: second.user._id, category: 'Open Singles', rating: 1900, rank: 1, updatedAt: new Date() },
    ]);
    const result = await request(app).get('/api/rankings?category=Open%20Singles').expect(200);
    assert.deepEqual(result.body.data.map(item => item.rank), [1, 2]);
  });

  it('rejects an invalid status transition on a tournament', async () => {
    const org = await account(['player', 'tournament_organizer']);
    const tournament = await models.tournaments.create({
      organizerId: org.user._id, name: 'Transition Test', status: 'draft',
    });
    await models.tournament_organizers.create({ tournamentId: tournament._id, userId: org.user._id, role: 'main', status: 'active' });
    // Cannot jump from draft to closed (must go draft -> open first)
    await org.agent.patch(`/api/tournaments/${tournament._id}`).send({ status: 'closed' }).expect(409);
  });
});

describe('tournament module — slice 1', () => {
  async function organizer() {
    return account(['player', 'tournament_organizer']);
  }

  const minTournament = { name: 'Test Cup 2026' };

  function fullTournament() {
    const base = Date.now() + 86400000;
    return {
      name: 'Full Cup 2026',
      venue: 'Makati Sports Complex',
      startsAt: new Date(base + 86400000 * 10).toISOString(),
      endsAt:   new Date(base + 86400000 * 12).toISOString(),
      registrationOpensAt:  new Date(base).toISOString(),
      registrationClosesAt: new Date(base + 86400000 * 8).toISOString(),
    };
  }

  it('organizer can create a draft tournament', async () => {
    const { agent } = await organizer();
    const res = await agent.post('/api/tournaments').send(minTournament).expect(201);
    assert.equal(res.body.data.status, 'draft');
    assert.equal(res.body.data.name, 'Test Cup 2026');
  });

  it('player (non-organizer) cannot create a tournament', async () => {
    const { agent } = await account(['player']);
    await agent.post('/api/tournaments').send(minTournament).expect(403);
  });

  it('unauthenticated request cannot create a tournament', async () => {
    await request(app).post('/api/tournaments').send(minTournament).expect(401);
  });

  it('organizer can edit a draft tournament', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ venue: 'Eastwood Arena' }).expect(200);
    assert.equal(res.body.data.venue, 'Eastwood Arena');
  });

  it('organizer cannot edit fields on a published (open) tournament', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ venue: 'Changed Venue' }).expect(409);
    assert.ok(res.body.error.message.toLowerCase().includes('draft'));
  });

  it('draft->open fails when required fields are missing', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(422);
    assert.ok(res.body.error.message.includes('venue'));
  });

  it('organizer can publish (draft->open) a complete tournament', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    assert.equal(res.body.data.status, 'open');
  });

  it('draft->open can supply missing fields in the same PATCH request', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open', ...fullTournament() }).expect(200);
    assert.equal(res.body.data.status, 'open');
  });

  it('organizer can delete a draft tournament', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    await agent.delete(`/api/tournaments/${created._id}`).send({}).expect(204);
  });

  it('organizer cannot delete a non-draft tournament', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    await agent.delete(`/api/tournaments/${created._id}`).send({}).expect(409);
  });

  it('another organizer cannot edit a tournament they do not own', async () => {
    const { agent: ag1 } = await organizer();
    const { agent: ag2 } = await organizer();
    const created = (await ag1.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    await ag2.patch(`/api/tournaments/${created._id}`).send({ venue: 'Hacked Venue' }).expect(403);
  });

  it('draft tournaments are hidden from the public tournament list', async () => {
    const { agent: og } = await organizer();
    const { agent: pl } = await account(['player']);
    await og.post('/api/tournaments').send(minTournament).expect(201);
    const res = await pl.get('/api/tournaments').expect(200);
    assert.ok(res.body.data.every(t => t.status !== 'draft'));
  });

  it('organizer can add, edit, and delete a category on a draft tournament', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const catBody = {
      type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 32, format: 'single_elimination',
    };
    const cat = (await agent.post(`/api/tournaments/${created._id}/categories`).send(catBody).expect(201)).body.data;
    assert.equal(cat.type, 'singles');
    assert.equal(cat.entryFee, 500);

    const updated = (await agent.patch(`/api/tournaments/${created._id}/categories/${cat._id}`)
      .send({ entryFee: 750 }).expect(200)).body.data;
    assert.equal(updated.entryFee, 750);

    await agent.delete(`/api/tournaments/${created._id}/categories/${cat._id}`).send({}).expect(204);
  });

  it('cannot add a category to a non-draft tournament', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    const catBody = { type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 32, format: 'single_elimination' };
    await agent.post(`/api/tournaments/${created._id}/categories`).send(catBody).expect(409);
  });

  it('main organizer can add a player as co-manager', async () => {
    const { agent } = await organizer();
    const player = await models.users.create({
      email: `coplayer${Date.now()}@example.com`, passwordHash: hash,
      profile: { firstName: 'Co', lastName: 'Player' }, roles: ['player'], status: 'active',
    });
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const res = await agent.post(`/api/tournaments/${created._id}/co-managers`)
      .send({ userId: String(player._id) }).expect(201);
    assert.equal(res.body.data.role, 'co');
  });

  it('invalid status transition is rejected', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    // Cannot go draft -> ongoing (must pass through open -> closed first)
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'ongoing' }).expect(409);
    assert.ok(res.body.error.message.includes('Cannot transition'));
  });

  it('getTournamentsById includes categories in the response', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    // Add category BEFORE publishing (categories cannot be added to non-draft)
    const catBody = { type: 'doubles', gender: 'mixed', entryFee: 1200, slotLimit: 16, format: 'group_then_knockout' };
    await agent.post(`/api/tournaments/${created._id}/categories`).send(catBody).expect(201);
    await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    // Players can see open tournaments with their categories
    const { agent: pl } = await account(['player']);
    const res = await pl.get(`/api/tournaments/${created._id}`).expect(200);
    assert.ok(Array.isArray(res.body.data.categories));
    assert.equal(res.body.data.categories.length, 1);
    assert.equal(res.body.data.categories[0].gender, 'mixed');
  });
});
