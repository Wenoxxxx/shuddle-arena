import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';

let replica, connection, models, app;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, GOOGLE_CLIENT_ID: 'google-client-id', GOOGLE_CLIENT_SECRET: 'google-client-secret', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback' };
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
async function venue() {
  const owner = await account(['court_owner']);
  const facility = await models.facilities.create({ ownerId: owner.user._id, name: 'Arena', location: { address: 'Main street', city: 'Manila' }, status: 'active' });
  const court = await models.courts.create({ facilityId: facility._id, name: 'Court 1', courtNumber: '1', hourlyRate: 450, type: 'standard', status: 'available' });
  return { owner, facility, court };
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
  const start = Date.now() + 86400000;
  return { courtId: String(court._id), startAt: new Date(start).toISOString(), endAt: new Date(start + 3600000).toISOString() };
};

describe('staff invitations', () => {
  it('activates facility-scoped staff only after acceptance and handles decline and revocation', async () => {
    const { owner, facility } = await venue();
    const invitee = await account();
    const outsider = await account();
    const path = `/api/facilities/${facility.id}/staff-invitations`;
    await outsider.agent.post(path).send({ inviteeId: String(invitee.user._id), permissions: ['bookings'] }).expect(403);
    const created = await owner.agent.post(path).send({ inviteeId: String(invitee.user._id), permissions: ['check_ins'] }).expect(201);
    const invitationId = created.body.data._id;
    await owner.agent.post(path).send({ inviteeId: String(invitee.user._id), permissions: ['check_ins'] }).expect(409);
    await outsider.agent.patch(`/api/staff-invitations/${invitationId}`).send({ status: 'accepted' }).expect(403);
    assert.equal(await models.facility_staff.countDocuments({ facilityId: facility._id }), 0);
    await invitee.agent.patch(`/api/staff-invitations/${invitationId}`).send({ status: 'accepted' }).expect(200);
    const assignment = await models.facility_staff.findOne({ facilityId: facility._id, userId: invitee.user._id });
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
    assert.equal(await models.facility_staff.countDocuments({ facilityId: facility._id, userId: second.user._id }), 0);
  });
});

describe('superadmin management', () => {
  it('restricts account changes, requires reasons, records audit, and blocks privilege escalation', async () => {
    const admin = await account(['superadmin']);
    const target = await account();
    await target.agent.get('/api/admin/users').expect(403);
    await admin.agent.patch(`/api/admin/users/${target.user.id}`).send({ status: 'suspended' }).expect(400);
    await admin.agent.patch(`/api/admin/users/${admin.user.id}`).send({ status: 'suspended', reason: 'Test self access' }).expect(403);
    await admin.agent.patch(`/api/admin/users/${target.user.id}`).send({ roles: ['superadmin'], reason: 'Test role escalation' }).expect(400);
    await admin.agent.patch(`/api/users/${target.user.id}`).send({ status: 'suspended' }).expect(404);
    await admin.agent.patch(`/api/admin/users/${target.user.id}`).send({ status: 'suspended', reason: 'Policy violation' }).expect(200);
    assert.equal((await models.users.findById(target.user.id)).status, 'suspended');
    assert.equal((await models.admin_audit.findOne({ targetId: target.user._id })).reason, 'Policy violation');
    await target.agent.get('/api/auth/me').expect(401);
    await admin.agent.get('/api/admin/overview').expect(200);
  });

  it('reviews a facility, notifies owner, and reports real booking/payment data', async () => {
    const admin = await account(['superadmin']);
    const owner = await account(['court_owner']);
    const facility = await models.facilities.create({ ownerId: owner.user._id, name: 'Review Arena', location: { address: 'Market street', city: 'Manila' }, status: 'pending_review' });
    assert.equal((await admin.agent.get('/api/admin/overview').expect(200)).body.data.pendingFacilities, 1);
    await owner.agent.patch(`/api/admin/facilities/${facility.id}/verification`).send({ decision: 'approved', reason: 'Documents checked' }).expect(403);
    await admin.agent.patch(`/api/admin/facilities/${facility.id}/verification`).send({ decision: 'approved', reason: 'Documents checked' }).expect(200);
    assert.equal((await models.facilities.findById(facility.id)).status, 'active');
    assert.equal(await models.notifications.countDocuments({ userId: owner.user._id }), 1);
    const summary = await admin.agent.get('/api/admin/reports').expect(200);
    assert.equal(summary.body.data.bookings, 0);
    assert.deepEqual(summary.body.data.paidTotals, []);
    const court = await models.courts.create({ facilityId: facility._id, name: 'Court 1', courtNumber: '1', status: 'available' });
    const booking = await models.bookings.create({ facilityId: facility._id, courtId: court._id, playerId: owner.user._id, startAt: new Date(Date.now() + 86400000), endAt: new Date(Date.now() + 90000000), status: 'completed', paymentStatus: 'paid' });
    await models.payments.create({ userId: owner.user._id, type: 'booking', bookingId: booking._id, amount: 450, currency: 'PHP', method: 'cash', status: 'paid' });
    const filtered = await admin.agent.get(`/api/admin/reports?facilityId=${facility.id}&status=paid`).expect(200);
    assert.equal(filtered.body.data.bookings, 1);
    assert.deepEqual(filtered.body.data.paidTotals, [{ currency: 'PHP', amount: 450 }]);
    await admin.agent.get('/api/admin/reports?from=2026-01-01&to=2026-12-31').expect(200);
    const csv = await admin.agent.get('/api/admin/reports?format=csv').expect(200);
    assert.match(csv.text, /"Date","Status"/);
  });
  it('restricts staff oversight and dispute decisions, retaining action history', async () => {
    const admin = await account(['superadmin']);
    const outsider = await account();
    const { owner, facility } = await venue();
    const assignment = await models.facility_staff.create({ userId: outsider.user._id, facilityId: facility._id, status: 'active', permissions: ['bookings'] });
    await outsider.agent.get('/api/admin/staff').expect(403);
    await admin.agent.post(`/api/admin/staff/${assignment.id}/oversight`).send({ action: 'investigated', reason: 'Reviewed records' }).expect(201);
    const issue = await models.issue_reports.create({ facilityId: facility._id, reportedBy: owner.user._id, title: 'Damaged net', description: 'Net damaged', priority: 'high', status: 'open' });
    await outsider.agent.get('/api/admin/disputes').expect(403);
    await admin.agent.patch(`/api/admin/disputes/issue/${issue.id}`).send({ status: 'resolved', reason: 'Replacement ordered' }).expect(200);
    assert.equal((await models.issue_reports.findById(issue.id)).status, 'resolved');
    assert.equal(await models.admin_audit.countDocuments({ actorId: admin.user._id }), 2);
    assert.equal(await models.notifications.countDocuments({ userId: owner.user._id }), 1);
  });
});

describe('HTTP and authentication', () => {
  it('uses all 23 source collections with database-level validation', async () => {
    assert.equal(Object.keys(models).length, 23);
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
    await admin.agent.patch('/api/auth/integrations/google').send({ enabled: false }).expect(409);
    await models.users.updateOne({ googleId: 'legacy-sub' }, { $set: { passwordSetAt: new Date() } });
    await admin.agent.patch('/api/auth/integrations/google').send({ enabled: false }).expect(200);
    await request(app).get('/api/auth/google/status').expect(200).expect(res => assert.equal(res.body.data.enabled, false));
    await request(app).get('/api/auth/google').expect(302)
      .expect('Location', 'http://localhost:5173/auth/login?error=google_unavailable');
    await admin.agent.patch('/api/auth/integrations/google').send({ enabled: true }).expect(200);
    await request(app).get('/api/auth/google/status').expect(200).expect(res => assert.equal(res.body.data.enabled, true));
  });
  it('delivers a single-use password link and enables manual login for legacy Google accounts', async () => {
    const recoveryApp = await createApp({ connection, models, config: { ...config, BREVO_API_KEY: 'xkeysib-test', BREVO_FROM_EMAIL: 'noreply@example.com' } });
    const user = await models.users.create({ email: 'legacy@example.com', googleId: 'legacy-google', passwordHash: hash,
      profile: { firstName: 'Legacy', lastName: 'User' }, roles: ['player'], status: 'active' });
    const originalFetch = globalThis.fetch;
    let link;
    globalThis.fetch = async (_url, options) => {
      link = JSON.parse(options.body).textContent.match(/http:\/\/\S+/)[0];
      return Response.json({ id: 'sent' });
    };
    try {
      await request(recoveryApp).post('/api/auth/forgot-password').send({ email: user.email }).expect(200);
      assert.match(link, /\/auth\/reset-password\?token=/);
      const token = new URL(link).searchParams.get('token');
      await request(recoveryApp).post('/api/auth/reset-password').send({ token, password: 'NewPassword123!' }).expect(200);
      await request(recoveryApp).post('/api/auth/reset-password').send({ token, password: 'AnotherPassword123!' }).expect(400);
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
    await admin.agent.patch('/api/auth/integrations/leaflet').send({ enabled: false }).expect(200);
    await admin.agent.patch('/api/auth/integrations/resend').send({ enabled: false }).expect(200);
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
    await admin.agent.patch('/api/auth/integrations/resend').send({ enabled: true }).expect(409);
    await admin.agent.patch('/api/auth/integrations/leaflet').send({ enabled: true }).expect(200);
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
    await admin.agent.patch('/api/auth/integrations/recaptcha')
      .send({ siteKey: 'override-site', secretKey: 'override-secret' }).expect(200);
    await request(app).get('/api/auth/recaptcha').expect(200)
      .expect(res => { assert.equal(res.body.data.enabled, true); assert.equal(res.body.data.siteKey, 'override-site'); });
  });
  it('serves Cal.com bookings to scheduling roles and gates them behind the integration', async () => {
    const admin = await account(['superadmin']);
    const staff = await account(['staff']);
    const player = await account();
    const date = '2026-11-05';
    const apiKey = 'cal_live_test_key';
    await player.agent.get(`/api/calendar/events?date=${date}`).expect(403);
    await player.agent.patch('/api/auth/integrations/calcom').send({ apiKey }).expect(403);
    await staff.agent.get(`/api/calendar/events?date=${date}`).expect(200)
      .expect(res => assert.deepEqual(res.body.data, { enabled: false, events: [] }));
    await admin.agent.patch('/api/auth/integrations/calcom').send({ apiKey }).expect(200);
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.calcom.configured, true);
    assert.equal(listed.body.data.calcom.apiKey.overridden, true);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      const request = new URL(String(url));
      assert.equal(request.origin + request.pathname, 'https://api.cal.com/v2/bookings');
      assert.equal(request.searchParams.get('afterStart'), `${date}T00:00:00.000Z`);
      assert.equal(request.searchParams.get('beforeEnd'), '2026-11-06T00:00:00.000Z');
      assert.equal(options.headers.Authorization, `Bearer ${apiKey}`);
      assert.equal(options.headers['cal-api-version'], '2026-05-01');
      return Response.json({ status: 'success', pagination: { nextCursor: null, hasMore: false }, data: [
        { id: 1, uid: 'booking-1', title: 'Court 1 session', status: 'accepted', start: '2026-11-05T09:00:00Z', end: '2026-11-05T10:00:00Z', location: 'Court 1', attendees: [{ name: 'Alyssa Morgan' }] },
        { id: 2, uid: 'booking-2', title: 'Cancelled session', status: 'cancelled', start: '2026-11-05T11:00:00Z', end: '2026-11-05T12:00:00Z' },
      ] });
    };
    try {
      const events = await staff.agent.get(`/api/calendar/events?date=${date}`).expect(200);
      assert.equal(events.body.data.enabled, true);
      assert.deepEqual(events.body.data.events.map(event => event.title), ['Court 1 session']);
      assert.equal(events.body.data.events[0].location, 'Alyssa Morgan · Court 1');
    } finally {
      globalThis.fetch = originalFetch;
    }
    await staff.agent.get('/api/calendar/events?date=not-a-date').expect(400);
    await admin.agent.patch('/api/auth/integrations/calcom').send({ enabled: false }).expect(200);
    await staff.agent.get(`/api/calendar/events?date=${date}`).expect(200)
      .expect(res => assert.deepEqual(res.body.data, { enabled: false, events: [] }));
  });
  it('lets players add a Cal.com booking without exposing update or cancel routes', async () => {
    const admin = await account(['superadmin']);
    const player = await account();
    const staff = await account(['staff']);
    await admin.agent.patch('/api/auth/integrations/calcom').send({ apiKey: 'cal_live_test_key', eventTypeId: '123456' }).expect(200);
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.calcom.eventTypeId.value, '123456');
    assert.equal(listed.body.data.calcom.eventTypeId.overridden, true);
    const body = { startAt: '2026-11-06T09:00:00Z', endAt: '2026-11-06T10:00:00Z' };
    await staff.agent.post('/api/calendar/bookings').send(body).expect(403);
    await player.agent.post('/api/calendar/bookings').send({ startAt: body.startAt, endAt: body.startAt }).expect(400);
    await player.agent.post('/api/calendar/bookings').send({ startAt: body.startAt, endAt: '2026-11-06T18:00:00Z' }).expect(400);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), 'https://api.cal.com/v2/bookings');
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, 'Bearer cal_live_test_key');
      assert.equal(options.headers['cal-api-version'], '2026-02-25');
      const sent = JSON.parse(options.body);
      assert.equal(sent.eventTypeId, 123456);
      assert.equal(sent.start, '2026-11-06T09:00:00.000Z');
      assert.equal(sent.lengthInMinutes, 60);
      assert.equal(sent.attendee.email, player.user.email);
      assert.equal(sent.attendee.timeZone, 'Asia/Manila');
      return Response.json({ status: 'success', data: { uid: 'booking-uid', title: 'Court session', start: sent.start } }, { status: 201 });
    };
    try {
      const created = await player.agent.post('/api/calendar/bookings').send(body).expect(201);
      assert.equal(created.body.data.uid, 'booking-uid');
    } finally {
      globalThis.fetch = originalFetch;
    }
    await player.agent.patch('/api/calendar/bookings/booking-uid/cancel').send({}).expect(404);
  });
  it('disables services when environment credentials are empty, even if previously enabled', async () => {
    const emptyApp = await createApp({ connection, models, config: {
      ...config, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', BREVO_API_KEY: '', BREVO_FROM_EMAIL: '',
    } });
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
    await agent.patch('/api/auth/integrations/google').send({ enabled: true }).expect(409);
    await agent.patch('/api/auth/integrations/resend').send({ enabled: true }).expect(409);
    await agent.patch('/api/auth/integrations/google').send({ clientId: 'override-client', clientSecret: 'override-secret' }).expect(200);
    await request(emptyApp).get('/api/auth/integrations/status').expect(200)
      .expect(res => assert.equal(res.body.data.google, true));
  });
  it('lets superadmins override Google credentials and falls back to server defaults', async () => {
    const admin = await account(['superadmin']);
    const player = await account();
    await player.agent.patch('/api/auth/integrations/google').send({ clientId: 'player-client' }).expect(403);
    await admin.agent.patch('/api/auth/integrations/google')
      .send({ clientId: 'custom-client', clientSecret: 'custom-secret' }).expect(200);
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.google.clientId.value, 'custom-client');
    assert.equal(listed.body.data.google.clientId.overridden, true);
    assert.equal(listed.body.data.google.clientSecret.overridden, true);
    const start = await request(app).get('/api/auth/google').expect(302);
    assert.equal(new URL(start.headers.location).searchParams.get('client_id'), 'custom-client');
    await admin.agent.patch('/api/auth/integrations/google').send({ clientId: null }).expect(200);
    const fallback = await request(app).get('/api/auth/google').expect(302);
    assert.equal(new URL(fallback.headers.location).searchParams.get('client_id'), 'google-client-id');
  });
  it('lets superadmins override Brevo credentials and uses them for recovery mail', async () => {
    const admin = await account(['superadmin']);
    await admin.agent.patch('/api/auth/integrations/resend')
      .send({ apiKey: 're_custom', fromEmail: 'custom@example.com' }).expect(200);
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.resend.apiKey.overridden, true);
    assert.equal(listed.body.data.resend.apiKey.masked, 're_••••••');
    assert.equal(listed.body.data.resend.fromEmail.value, 'custom@example.com');
    assert.equal(listed.body.data.resend.configured, true);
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
    await admin.agent.patch('/api/auth/integrations/resend')
      .send({ apiKey: null, fromEmail: null }).expect(200);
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
  it('enforces authentication and current database roles', async () => {
    for (const path of ['/bookings', '/admin/users', '/payments', '/refunds', '/notifications', '/reports', '/registrations', '/organizer-requests']) await request(app).get(`/api${path}`).expect(401);
    const { agent, user } = await account();
    await agent.get('/api/admin/users').expect(403);
    await models.users.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });
    await agent.get('/api/auth/me').expect(401);
  });
});

describe('facility scope and bookings', () => {
  it('hides pending facilities, validates IDs and prevents owner IDOR', async () => {
    const { facility, court } = await venue();
    const other = await account(['court_owner']);
    await other.agent.patch(`/api/courts/${court._id}`).send({ hourlyRate: 1 }).expect(403);
    await request(app).get('/api/courts/not-an-id').expect(400);
    await models.facilities.updateOne({ _id: facility._id }, { $set: { status: 'pending_review' } });
    const result = await request(app).get('/api/courts').expect(200);
    assert.equal(result.body.meta.total, 0);
  });

  it('stores and exposes a facility GCash QR image reference without gateway behavior', async () => {
    const { owner, facility } = await venue();
    await owner.agent.patch(`/api/facilities/${facility._id}`).send({
      gcashQrCodeUrl: '/images/facilities/arena-gcash.png',
    }).expect(200);
    const result = await request(app).get(`/api/facilities/${facility._id}`).expect(200);
    assert.equal(result.body.data.gcashQrCodeUrl, '/images/facilities/arena-gcash.png');
    await owner.agent.patch(`/api/facilities/${facility._id}`).send({
      gcashQrCodeUrl: 'http://insecure.example/qr.png',
    }).expect(400);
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
    const { facility, court } = await venue();
    const player = await account();
    const staff = await account(['staff']);
    await models.facility_staff.create({ facilityId: facility._id, userId: staff.user._id, status: 'active', permissions: ['bookings', 'check_ins'] });
    const result = await player.agent.post('/api/bookings').send(slot(court)).expect(201);
    const bookingId = result.body.data._id;
    await staff.agent.patch(`/api/bookings/${bookingId}/check-out`).send({}).expect(409);
    await player.agent.post('/api/reviews').send({ bookingId, rating: 5 }).expect(409);
    for (const action of ['confirm', 'check-in', 'check-out']) await staff.agent.patch(`/api/bookings/${bookingId}/${action}`).send({}).expect(200);
    await player.agent.post('/api/reviews').send({ bookingId, rating: 5 }).expect(201);
    await player.agent.post('/api/reviews').send({ bookingId, rating: 4 }).expect(409);
  });
});

describe('organizer access and registration', () => {
  async function tournamentFixture() {
    const organizer = await account(['player', 'tournament_organizer']);
    const tournament = await models.tournaments.create({ organizerId: organizer.user._id, name: 'Open', format: 'singles', status: 'registration_open', registration: { opensAt: new Date(Date.now() - 3600000), closesAt: new Date(Date.now() + 86400000), fee: 500, capacity: 2 } });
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
    const player = await account();
    const outsider = await account(['tournament_organizer']);
    await outsider.agent.patch(`/api/tournaments/${tournament._id}`).send({ name: 'Stolen' }).expect(403);
    const registration = await player.agent.post(`/api/tournaments/${tournament._id}/registrations`).send({}).expect(201);
    assert.equal(registration.body.data.amount, 500);
    assert.equal(registration.body.data.currency, 'PHP');
    await player.agent.post(`/api/tournaments/${tournament._id}/registrations`).send({}).expect(409);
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
    await first.agent.post('/api/invites/redeem').send({ code: again.body.data.code }).expect(200);
    await first.agent.patch(base).send({ name: 'Allowed' }).expect(200);
    await second.agent.get(`${base}/invites`).expect(403);
  });
});

describe('authorization hardening and manual money', () => {
  it('requires a facility staff link and permission for owner-staff operational actions', async () => {
    const { owner, facility, court } = await venue();
    await models.users.updateOne({ _id: owner.user._id }, { $addToSet: { roles: 'staff' } });
    const player = await account();
    const booking = await player.agent.post('/api/bookings').send(slot(court)).expect(201);
    await owner.agent.patch(`/api/bookings/${booking.body.data._id}/confirm`).send({}).expect(403);

    const staff = await account(['staff']);
    const [assignment] = await models.facility_staff.create([{ facilityId: facility._id, userId: staff.user._id, status: 'active', permissions: ['bookings'] }]);
    await staff.agent.patch(`/api/bookings/${booking.body.data._id}/confirm`).send({}).expect(200);
    await owner.agent.patch(`/api/facility-staff/${assignment._id}`).send({ status: 'inactive' }).expect(200);
    await staff.agent.patch(`/api/bookings/${booking.body.data._id}/check-in`).send({}).expect(403);
  });

  it('records, confirms, exposes, and processes a linked booking refund', async () => {
    const { owner, facility, court } = await venue();
    const staff = await account(['staff']);
    await models.facility_staff.create({ facilityId: facility._id, userId: staff.user._id, status: 'active', permissions: ['bookings', 'refunds'] });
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
    const facilityRefunds = await staff.agent.get(`/api/refunds?facilityId=${facility._id}`).expect(200);
    const refundId = facilityRefunds.body.data[0]._id;
    await staff.agent.patch(`/api/refunds/${refundId}`).send({ status: 'approved' }).expect(200);
    await staff.agent.patch(`/api/refunds/${refundId}`).send({ status: 'processed' }).expect(200);
    const storedPayment = await models.payments.findById(payment.body.data._id).lean();
    assert.equal(storedPayment.status, 'refunded');
    const storedBooking = await models.bookings.findById(booking.body.data._id).lean();
    assert.equal(storedBooking.paymentStatus, 'refunded');
    await owner.agent.get(`/api/refunds?facilityId=${facility._id}`).expect(200);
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

  it('rejects opening registration outside its configured time window', async () => {
    const organizer = await account(['player', 'tournament_organizer']);
    const tournament = await models.tournaments.create({
      organizerId: organizer.user._id, name: 'Future Open', format: 'singles', status: 'draft',
      registration: { opensAt: new Date(Date.now() + 3600000), closesAt: new Date(Date.now() + 7200000), fee: 500, capacity: 8 },
    });
    await models.tournament_organizers.create({ tournamentId: tournament._id, userId: organizer.user._id, role: 'main' });
    await organizer.agent.patch(`/api/tournaments/${tournament._id}`).send({ status: 'registration_open' }).expect(409);
  });
});
