import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { signedDocumentToken } from '../src/services/documents.js';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { identityKey } from '../src/services/verification.js';
import { decryptIntegrationSecret } from '../src/security/integration-secrets.js';
import { devOutbox } from '../src/services/tournament-mail.js';
import { readConfig } from '../src/config/env.js';
import { password } from '../src/validators/auth.js';
import { settle } from './payment-fixture.js';

let replica, connection, models, app;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, GOOGLE_CLIENT_ID: 'google-client-id', GOOGLE_CLIENT_SECRET: 'google-client-secret', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4) };
let hash, pinHash;
/** Each superadmin test account gets its own PIN, as real admins create theirs on first sign-in. */
const ADMIN_PIN = '246813';
/** Official PSGC codes (Metro Manila region, Makati city) used for complete player profiles in tests. */
const COMPLETE_ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };
before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_test'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  hash = await bcrypt.hash('test-password-123', 10);
  pinHash = await bcrypt.hash(ADMIN_PIN, 10);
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
  const user = await models.users.create({ email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash, profile: { firstName: 'Test', lastName: 'User' }, roles, status: 'active',
    ...(roles.includes('superadmin') ? { adminPin: { hash: pinHash, setAt: new Date(), failedAttempts: 0 } } : {}) });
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
    const { body } = await agent.post('/api/auth/integrations/request-otp').send({}).expect(200);
    if (!body.data.unlocked) await agent.post('/api/auth/integrations/verify-otp').send({ code }).expect(200);
    await agent.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(200);
  } finally {
    target.BREVO_API_KEY = originalApiKey;
    target.BREVO_FROM_EMAIL = originalFromEmail;
    globalThis.fetch = originalFetch;
  }
}
// Fake provider APIs for credential checks: 'bad-*' values are rejected, everything else is a real pair.
async function providerFetch(url, options) {
  const href = String(url);
  if (href.startsWith('https://oauth2.googleapis.com/token')) {
    const secret = new URLSearchParams(options.body).get('client_secret');
    return secret.startsWith('bad-') ? Response.json({ error: 'invalid_client' }, { status: 401 }) : Response.json({ error: 'invalid_grant' }, { status: 400 });
  }
  if (href.startsWith('https://www.google.com/recaptcha/api/siteverify')) {
    const form = new URLSearchParams(options.body);
    if (form.get('secret').startsWith('bad-')) return Response.json({ success: false, 'error-codes': ['invalid-input-secret'] });
    return Response.json({ success: form.get('response') === 'valid-token' });
  }
  if (href === 'https://api.brevo.com/v3/senders') {
    return options.headers['api-key'].startsWith('bad-')
      ? Response.json({ message: 'Key not found' }, { status: 401 })
      : Response.json({ senders: [{ email: 'custom@example.com', active: true }] });
  }
  if (href === 'https://api.brevo.com/v3/senders/domains') return Response.json({ domains: [{ domain_name: 'verified.example', authenticated: true }] });
  throw new Error(`Unexpected fetch ${href}`);
}
async function confirmedPatch(agent, path, body, status = 200, target = config) {
  await confirmIntegration(agent, target);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = providerFetch;
  try {
    return await agent.patch(path).send(body).expect(status);
  } finally {
    globalThis.fetch = originalFetch;
  }
}
const SITE_KEY = '6LcustomSiteKey_00000000000000000000000-';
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
      assert.match(emailRequest.htmlContent, /SHUDDLE ARENA/);
      assert.match(emailRequest.htmlContent, /#0c6017/);
      assert.ok(emailRequest.htmlContent.includes(token));
      await request(app).post('/api/auth/reset-password').send({ token, password: 'NewPassword123!' }).expect(200);
      assert.deepEqual((await request(app).post('/api/auth/login').send({ email: user.email, password: 'NewPassword123!' }).expect(200)).body.data.email, user.email);
      await request(app).post('/api/auth/reset-password').send({ token, password: 'AnotherPassword123!' }).expect(400);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = originalApiKey;
      config.BREVO_FROM_EMAIL = originalFromEmail;
    }
  });
});
describe('signup email verification', () => {
  it('emails a code, rejects wrong or missing codes, and verifies the account once', async () => {
    const original = { apiKey: config.BREVO_API_KEY, fromEmail: config.BREVO_FROM_EMAIL };
    config.BREVO_API_KEY = 'xkeysib-test-key';
    config.BREVO_FROM_EMAIL = 'noreply@example.com';
    const originalFetch = globalThis.fetch;
    let emailRequest;
    globalThis.fetch = async (_url, options) => { emailRequest = JSON.parse(options.body); return Response.json({ id: 'email-id' }); };
    try {
      const body = { firstName: 'New', lastName: 'Player', email: 'new@example.com', password: 'Password123!', role: 'player' };
      const sent = await request(app).post('/api/auth/signup/request-code').send({ email: 'NEW@example.com' }).expect(200);
      assert.deepEqual(sent.body.data, { required: true });
      assert.equal(emailRequest.to[0].email, 'new@example.com');
      const code = emailRequest.textContent.match(/\b\d{6}\b/)[0];
      await request(app).post('/api/auth/signup/request-code').send({ email: 'new@example.com' }).expect(429);
      await request(app).post('/api/auth/signup').send(body).expect(400);
      const wrong = code === '000000' ? '111111' : '000000';
      await request(app).post('/api/auth/signup').send({ ...body, code: wrong }).expect(400);
      const created = await request(app).post('/api/auth/signup').send({ ...body, code }).expect(201);
      assert.ok((await models.users.findById(created.body.data.id)).emailVerifiedAt);
      assert.equal(await models.email_verifications.countDocuments(), 0);
      await request(app).post('/api/auth/signup/request-code').send({ email: 'new@example.com' }).expect(409);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = original.apiKey;
      config.BREVO_FROM_EMAIL = original.fromEmail;
    }
  });
  it('locks a code after five wrong guesses', async () => {
    await models.email_verifications.create({ email: 'lock@example.com', codeHash: 'x', expiresAt: new Date(Date.now() + 60000), attempts: 5 });
    const { signupVerification } = await import('../src/services/signup-verification.js');
    const verification = signupVerification(models, { ...config, BREVO_API_KEY: 'xkeysib-test-key', BREVO_FROM_EMAIL: 'noreply@example.com' });
    await assert.rejects(verification.consume('lock@example.com', '123456'), { code: 'INVALID_CODE' });
  });
  it('skips verification while email is off and refuses a code then', async () => {
    assert.deepEqual((await request(app).post('/api/auth/signup/request-code').send({ email: 'off@example.com' }).expect(200)).body.data, { required: false });
    const body = { firstName: 'Off', lastName: 'Mail', email: 'off@example.com', password: 'Password123!', role: 'player' };
    await request(app).post('/api/auth/signup').send({ ...body, code: '123456' }).expect(400);
    await request(app).post('/api/auth/signup').send(body).expect(201);
  });
  it('keeps the accepted terms version and timestamp as proof of consent', async () => {
    const body = { firstName: 'Terms', lastName: 'Player', email: 'terms@example.com', password: 'Password123!', role: 'player', termsVersion: '2026-11-22' };
    const created = await request(app).post('/api/auth/signup').send(body).expect(201);
    const user = await models.users.findById(created.body.data.id);
    assert.equal(user.terms.version, '2026-11-22');
    assert.ok(user.terms.acceptedAt instanceof Date);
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
    await outsider.agent.post(path).send({ inviteeId: String(invitee.user._id) }).expect(403);
    const created = await owner.agent.post(path).send({ inviteeId: String(invitee.user._id) }).expect(201);
    const invitationId = created.body.data._id;
    await owner.agent.post(path).send({ inviteeId: String(invitee.user._id) }).expect(409);
    await outsider.agent.patch(`/api/staff-invitations/${invitationId}`).send({ status: 'accepted' }).expect(403);
    const invited = await models.users.findById(invitee.user._id).lean();
    assert.equal(invited.staff.status, 'invited');
    assert.ok(!invited.roles.includes('staff'));
    await invitee.agent.patch(`/api/staff-invitations/${invitationId}`).send({ status: 'accepted' }).expect(200);
    const accepted = await models.users.findById(invitee.user._id).lean();
    assert.equal(accepted.staff.status, 'active');
    assert.ok(accepted.staff.joinedAt);
    assert.ok(accepted.roles.includes('staff'));
    const listed = await owner.agent.get(path).expect(200);
    assert.equal(listed.body.data.find(item => item._id === invitationId).status, 'accepted');
    await invitee.agent.patch(`/api/staff-invitations/${invitationId}`).send({ status: 'declined' }).expect(409);
    await owner.agent.post(path).send({ inviteeId: String(invitee.user._id) }).expect(409);
    const second = await account();
    const pending = await owner.agent.post(path).send({ inviteeId: String(second.user._id) }).expect(201);
    await second.agent.patch(`/api/staff-invitations/${pending.body.data._id}`).send({ status: 'declined' }).expect(200);
    const retry = await owner.agent.post(path).send({ inviteeId: String(second.user._id) }).expect(201);
    await owner.agent.patch(`/api/staff-invitations/${retry.body.data._id}`).send({ status: 'revoked' }).expect(200);
    const revoked = await models.users.findById(second.user._id).lean();
    assert.equal(revoked.staff.status, 'revoked');
    assert.ok(!revoked.roles.includes('staff'));
  });

  it('lists arena staff with name and email only, and lets the owner change status', async () => {
    const { owner } = await venue();
    const member = await account(['staff']);
    const outsider = await account();
    await models.users.updateOne({ _id: member.user._id }, { $set: { staff: { status: 'active', joinedAt: new Date() } } });
    await outsider.agent.get('/api/staff').expect(403);
    const { body } = await owner.agent.get('/api/staff').expect(200);
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].user.email, member.user.email);
    assert.equal(body.data[0].user.profile.firstName, 'Test');
    assert.equal(body.data[0].user.passwordHash, undefined);
    assert.equal(body.data[0].user.roles, undefined);
    await member.agent.patch(`/api/facility-staff/${member.user._id}`).send({ status: 'inactive' }).expect(403);
    await owner.agent.patch(`/api/facility-staff/${outsider.user._id}`).send({ status: 'active' }).expect(404);
    await owner.agent.patch(`/api/facility-staff/${member.user._id}`).send({ status: 'inactive' }).expect(200);
    const updated = await models.users.findById(member.user._id).lean();
    assert.equal(updated.staff.status, 'inactive');
    // Inactive staff lose the role; a staff-only account falls back to player.
    assert.deepEqual(updated.roles, ['player']);
    await owner.agent.patch(`/api/facility-staff/${member.user._id}`).send({ status: 'active' }).expect(200);
    assert.deepEqual((await models.users.findById(member.user._id).lean()).roles, ['player', 'staff']);
    await models.users.updateOne({ _id: outsider.user._id }, { $set: { staff: { status: 'invited', inviteExpiresAt: new Date(Date.now() + 86400000) } } });
    await owner.agent.patch(`/api/facility-staff/${outsider.user._id}`).send({ status: 'active' }).expect(409);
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
    for (const combo of [['player', 'court_owner'], ['staff', 'player'], ['tournament_organizer'], ['court_owner', 'tournament_organizer']]) {
      await admin.agent.patch(`/api/admin/users/${target.user.id}`).send({ roles: combo, reason: 'Invalid role mix' }).expect(400);
    }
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
  it('lists admin tournaments by sport with organizer names and counts only live users', async () => {
    const admin = await account(['superadmin']);
    const organizer = await account(['player', 'tournament_organizer']);
    const name = `Sport ${new mongoose.Types.ObjectId()}`;
    await models.tournaments.create([
      { organizerId: organizer.user._id, name, status: 'draft' },
      { organizerId: organizer.user._id, name, status: 'draft', sport: 'pickleball' },
    ]);
    const mine = response => response.body.data.filter(item => item.name === name);
    const badminton = mine(await admin.agent.get('/api/admin/tournaments?sport=badminton&limit=100').expect(200));
    assert.equal(badminton.length, 1);
    assert.equal(badminton[0].organizer.email, organizer.user.email);
    assert.equal(mine(await admin.agent.get('/api/admin/tournaments?sport=pickleball&limit=100').expect(200))[0].sport, 'pickleball');
    await admin.agent.get('/api/admin/tournaments?sport=chess').expect(400);
    const live = await models.users.countDocuments({ status: { $ne: 'deleted' } });
    await models.users.updateOne({ _id: organizer.user._id }, { $set: { status: 'deleted' } });
    assert.equal((await admin.agent.get('/api/admin/overview').expect(200)).body.data.users, live - 1);
  });

  it('hard deletes an account behind a reason and second factor and keeps only the audit record', async () => {
    const admin = await account(['superadmin']);
    const target = await account();
    const reason = { reason: 'Account closure request' };
    await models.notifications.create({ userId: target.user._id, type: 'system', title: 'Hi', message: 'Hello' });
    const ownAction = await models.admin_audit.create({ actorId: target.user._id, targetId: target.user._id, targetType: 'user', action: 'profile_updated', reason: 'Changed own name' });
    const assignment = await models.umpire_assignments.create({
      tournamentId: new mongoose.Types.ObjectId(), tournamentCourtId: new mongoose.Types.ObjectId(), day: '2030-01-01', playerId: target.user._id,
      invitedBy: admin.user._id, status: 'invited', codeHash: 'hash', codeSalt: 'salt', codeExpiresAt: new Date('2030-01-02'), wrongAttempts: 0,
    });
    const recovery = await models.account_recovery_requests.create({
      requesterId: target.user._id, newEmail: target.user.email, firstName: 'Test', lastName: 'User', birthdate: new Date('2000-01-01'),
      idFileId: new mongoose.Types.ObjectId(), status: 'approved_hold',
    });
    const court = await models.courts.create({ name: `Delete ${new mongoose.Types.ObjectId()}`, courtNumber: 'D1', status: 'available' });
    const slot = { courtId: court._id, startAt: new Date('2030-01-01T02:00:00Z'), endAt: new Date('2030-01-01T03:00:00Z') };
    const booking = await models.bookings.create({ ...slot, playerId: target.user._id, status: 'cancelled', cancellationReason: 'Rain', paymentStatus: 'refunded' });
    const payment = await models.payments.create({ userId: target.user._id, type: 'booking', bookingId: booking._id, amount: 450, currency: 'PHP', method: 'cash', status: 'paid' });
    await models.refunds.create({ type: 'booking', bookingId: booking._id, paymentId: payment._id, amount: 450, currency: 'PHP', source: 'booking_cancelled', status: 'processed' });
    await models.court_reviews.create({ courtId: court._id, playerId: target.user._id, bookingId: booking._id, rating: 5 });
    await models.reports.create({ requestedBy: target.user._id, type: 'booking', status: 'ready' });
    await models.issue_reports.create({ reportedBy: target.user._id, title: 'Net', description: 'Net damaged', priority: 'high', status: 'open' });
    const othersBooking = await models.bookings.create({ ...slot, playerId: admin.user._id, status: 'completed', paymentStatus: 'paid' });
    await target.agent.delete(`/api/admin/users/${admin.user.id}`).send(reason).expect(403);
    await admin.agent.delete(`/api/admin/users/${target.user.id}`).send({}).expect(400);
    await admin.agent.delete(`/api/admin/users/${target.user.id}`).send(reason).expect(403)
      .expect(res => assert.equal(res.body.error.code, 'CONFIRMATION_REQUIRED'));
    await admin.agent.delete(`/api/admin/users/${admin.user.id}`).send(reason).expect(403)
      .expect(res => assert.equal(res.body.error.code, 'FORBIDDEN'));
    await confirmIntegration(admin.agent);
    await admin.agent.delete(`/api/admin/users/${target.user.id}`).send(reason).expect(204);
    assert.equal(await models.users.findById(target.user._id).lean(), null);
    assert.equal(await models.notifications.countDocuments({ userId: target.user._id }), 0);
    // Court history goes with the account; someone else's booking on the same court stays.
    assert.equal(await models.bookings.countDocuments({ playerId: target.user._id }), 0);
    assert.equal(await models.payments.countDocuments({ bookingId: booking._id }), 0);
    assert.equal(await models.refunds.countDocuments({ bookingId: booking._id }), 0);
    assert.equal(await models.court_reviews.countDocuments({ playerId: target.user._id }), 0);
    assert.equal(await models.reports.countDocuments({ requestedBy: target.user._id }), 0);
    assert.equal(await models.issue_reports.countDocuments({ reportedBy: target.user._id }), 0);
    assert.equal(await connection.db.collection('booking_cancellations').countDocuments({ bookingId: booking._id }), 0);
    assert.ok(await models.bookings.findById(othersBooking._id).lean());
    assert.equal((await models.umpire_assignments.findById(assignment._id).lean()).status, 'revoked');
    assert.equal((await models.account_recovery_requests.findById(recovery._id).lean()).status, 'cancelled');
    const audit = await models.admin_audit.findOne({ targetId: target.user._id, action: 'account_deleted' }).lean();
    assert.equal(JSON.parse(audit.before).email, target.user.email);
    // The deleted user's own actions still show in their role's audit column.
    const playerColumn = await admin.agent.get('/api/admin/audit?actorRole=player&limit=100').expect(200);
    assert.ok(playerColumn.body.data.some(entry => entry._id === String(ownAction._id) && entry.actorUser === null));
    await target.agent.get('/api/auth/me').expect(401);
    await admin.agent.patch(`/api/admin/users/${admin.user.id}`).send({ status: 'deleted', reason: 'Soft delete is gone' }).expect(400);
    await confirmIntegration(admin.agent);
    await admin.agent.delete(`/api/admin/users/${target.user.id}`).send(reason).expect(404);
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
  it('grants staff after email-code and PIN confirmation, one approval per grant', async () => {
    const admin = await account(['superadmin']);
    await venue();
    const newStaff = await account();
    const other = await account();
    const body = { roles: ['staff'], reason: 'Hire front desk' };
    await admin.agent.patch(`/api/admin/users/${newStaff.user.id}`).send(body).expect(403)
      .expect(res => assert.equal(res.body.error.code, 'CONFIRMATION_REQUIRED'));
    await confirmIntegration(admin.agent);
    await admin.agent.patch(`/api/admin/users/${newStaff.user.id}`).send(body).expect(200);
    const granted = await models.users.findById(newStaff.user._id).lean();
    assert.equal(granted.staff.status, 'active');
    assert.ok(granted.roles.includes('staff'));
    assert.equal(granted.staff.invitedAt, undefined);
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
  it('restricts staff oversight and routes problems to staff or superadmin, retaining action history', async () => {
    const admin = await account(['superadmin']);
    const outsider = await account();
    const { owner } = await venue();
    await models.users.updateOne({ _id: outsider.user._id }, { $set: { staff: { status: 'active', joinedAt: new Date() } } });
    await outsider.agent.get('/api/admin/staff').expect(403);
    const staffList = await admin.agent.get('/api/admin/staff').expect(200);
    assert.equal(staffList.body.data[0].user.email, outsider.user.email);
    const inactive = { status: 'inactive', reason: 'Reviewed records' };
    await outsider.agent.patch(`/api/admin/staff/${outsider.user.id}/status`).send(inactive).expect(403);
    await admin.agent.patch(`/api/admin/staff/${owner.user.id}/status`).send(inactive).expect(404);
    await admin.agent.patch(`/api/admin/staff/${outsider.user.id}/status`).send({ status: 'inactive' }).expect(400);
    await admin.agent.patch(`/api/admin/staff/${outsider.user.id}/status`).send({ ...inactive, status: 'invited' }).expect(400);
    const changed = await admin.agent.patch(`/api/admin/staff/${outsider.user.id}/status`).send(inactive).expect(200);
    assert.equal(changed.body.data.status, 'inactive');
    assert.ok(!(await models.users.findById(outsider.user._id).lean()).roles.includes('staff'));
    await admin.agent.patch(`/api/admin/staff/${outsider.user.id}/status`).send(inactive).expect(409);
    const staff = await account(['staff']);
    const net = await models.issue_reports.create({ reportedBy: owner.user._id, title: 'Damaged net', description: 'Net damaged', priority: 'high', status: 'open' });
    const bug = (await staff.agent.post('/api/issues').send({ title: 'Login loop', description: 'Login page reloads forever', priority: 'medium', category: 'system' }).expect(201)).body.data;
    await staff.agent.post('/api/issues').send({ title: 'No category', description: 'Missing category', priority: 'low' }).expect(400);
    await outsider.agent.get('/api/problems').expect(403);
    // Uncategorized issues count as facility problems: staff see them, superadmins only see system ones.
    const titles = response => response.body.data.filter(item => item.kind === 'issue').map(item => item.title);
    const staffQueue = titles(await staff.agent.get('/api/problems').expect(200));
    assert.ok(staffQueue.includes('Damaged net') && !staffQueue.includes('Login loop'));
    const adminQueue = await admin.agent.get('/api/problems').expect(200);
    assert.ok(adminQueue.body.data.every(item => item.kind === 'issue' && item.category === 'system'));
    assert.ok(titles(adminQueue).includes('Login loop'));
    await admin.agent.patch(`/api/problems/issue/${net.id}`).send({ status: 'resolved', reason: 'Replacement ordered' }).expect(404);
    await staff.agent.patch(`/api/problems/issue/${bug._id}`).send({ status: 'resolved', reason: 'Fixed the redirect' }).expect(404);
    await staff.agent.patch(`/api/problems/issue/${net.id}`).send({ status: 'resolved', reason: 'Replacement ordered' }).expect(200);
    await admin.agent.patch(`/api/problems/issue/${bug._id}`).send({ status: 'in_progress', reason: 'Looking into it' }).expect(200);
    assert.equal((await models.issue_reports.findById(net.id)).status, 'resolved');
    assert.equal((await models.issue_reports.findById(bug._id)).status, 'in_progress');
    assert.equal(await models.admin_audit.countDocuments({ actorId: admin.user._id, action: { $ne: 'signed_in' } }), 2);
    assert.equal(await models.notifications.countDocuments({ userId: owner.user._id }), 1);
  });
  it('invites a new staff member by email with a one-time set-password link', async () => {
    const admin = await account(['superadmin']);
    const outsider = await account();
    const original = { apiKey: config.BREVO_API_KEY, fromEmail: config.BREVO_FROM_EMAIL };
    const originalFetch = globalThis.fetch;
    let emailRequest;
    globalThis.fetch = async (_url, options) => { emailRequest = JSON.parse(options.body); return Response.json({ id: 'email-id' }); };
    try {
      await outsider.agent.post('/api/admin/staff/invite').send({ email: 'new.staff@example.com' }).expect(403);
      await admin.agent.post('/api/admin/staff/invite').send({ email: 'not-an-email' }).expect(400);
      await admin.agent.post('/api/admin/staff/invite').send({ email: 'x@example.com', roles: ['superadmin'] }).expect(400);
      await admin.agent.post('/api/admin/staff/invite').send({ email: outsider.user.email }).expect(409);
      config.BREVO_API_KEY = '';
      config.BREVO_FROM_EMAIL = '';
      const unavailable = await admin.agent.post('/api/admin/staff/invite').send({ email: 'new.staff@example.com' }).expect(503);
      assert.equal(unavailable.body.error.code, 'INTEGRATION_UNAVAILABLE');
      assert.equal(await models.users.countDocuments({ email: 'new.staff@example.com' }), 0);
      config.BREVO_API_KEY = 'xkeysib-test-key';
      config.BREVO_FROM_EMAIL = 'noreply@example.com';
      const invited = await admin.agent.post('/api/admin/staff/invite').send({ email: 'New.Staff@Example.com' }).expect(201);
      assert.equal(invited.body.data.status, 'active');
      assert.equal(invited.body.data.user.email, 'new.staff@example.com');
      assert.deepEqual(invited.body.data.user.roles, ['staff']);
      assert.doesNotMatch(JSON.stringify(invited.body), /token|tokenHash|passwordHash/);
      assert.equal(await models.admin_audit.countDocuments({ actorId: admin.user._id, action: 'staff_invited' }), 1);
      assert.equal(emailRequest.to[0].email, 'new.staff@example.com');
      assert.match(emailRequest.textContent, /reset-password\?token=[a-f\d]{64}/);
      const listed = await admin.agent.get('/api/admin/staff').expect(200);
      assert.equal(listed.body.data.find(item => item.user.email === 'new.staff@example.com').awaitingSetup, true);
      // Inviting an unused invite again sends a fresh link and voids the old one.
      await admin.agent.post('/api/admin/staff/invite').send({ email: 'new.staff@example.com' }).expect(201);
      assert.equal(await models.users.countDocuments({ email: 'new.staff@example.com' }), 1);
      assert.equal(await models.admin_audit.countDocuments({ actorId: admin.user._id, action: 'staff_invite_resent' }), 1);
      const staffUser = await models.users.findOne({ email: 'new.staff@example.com' }).lean();
      assert.equal(await models.password_resets.countDocuments({ userId: staffUser._id }), 1);
      const freshToken = emailRequest.textContent.match(/reset-password\?token=([a-f\d]{64})/)[1];
      await request(app).post('/api/auth/reset-password').send({ token: freshToken, password: 'NewPassword123!' }).expect(200);
      await admin.agent.post('/api/admin/staff/invite').send({ email: 'new.staff@example.com' }).expect(409);
      const login = await request(app).post('/api/auth/login').send({ email: 'new.staff@example.com', password: 'NewPassword123!' }).expect(200);
      assert.ok(login.body.data.roles.includes('staff'));
      await request(app).post('/api/auth/reset-password').send({ token: freshToken, password: 'AnotherPassword123!' }).expect(400);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = original.apiKey;
      config.BREVO_FROM_EMAIL = original.fromEmail;
    }
  });
  it('invites, lists and oversees court owners separately from staff', async () => {
    const admin = await account(['superadmin']);
    const owner = await account(['court_owner']);
    const player = await account();
    const original = { apiKey: config.BREVO_API_KEY, fromEmail: config.BREVO_FROM_EMAIL };
    const originalFetch = globalThis.fetch;
    let emailRequest;
    let status = 200;
    globalThis.fetch = async (_url, options) => { emailRequest = JSON.parse(options.body); return Response.json({ id: 'email-id' }, { status }); };
    config.BREVO_API_KEY = 'xkeysib-test-key';
    config.BREVO_FROM_EMAIL = 'noreply@example.com';
    // A fresh app: the suite's shared one spends its sign-in rate limit in other tests.
    const freshApp = await createApp({ connection, models, config });
    const invite = (path, email) => admin.agent.post(`/api/admin/${path}/invite`).send({ email });
    try {
      await owner.agent.get('/api/admin/owners').expect(403);
      await owner.agent.post('/api/admin/owners/invite').send({ email: 'new.owner@example.com' }).expect(403);
      await admin.agent.post('/api/admin/owners/invite').send({ email: 'x@example.com', roles: ['superadmin'] }).expect(400);
      await invite('owners', player.user.email).expect(409);
      const invited = await invite('owners', 'New.Owner@Example.com').expect(201);
      assert.deepEqual(invited.body.data.user.roles, ['court_owner']);
      assert.doesNotMatch(JSON.stringify(invited.body), /token|passwordHash/);
      assert.match(emailRequest.subject, /court owner/);
      const oldToken = emailRequest.textContent.match(/token=([a-f\d]{64})/)[1];
      // A pending invite belongs to its own role.
      await invite('staff', 'new.owner@example.com').expect(409);
      await invite('owners', 'new.owner@example.com').expect(201);
      const token = emailRequest.textContent.match(/token=([a-f\d]{64})/)[1];
      await request(freshApp).post('/api/auth/reset-password').send({ token: oldToken, password: 'NewPassword123!' }).expect(400);
      const pending = (await admin.agent.get('/api/admin/owners').expect(200)).body.data;
      assert.equal(pending.find(item => item.user.email === 'new.owner@example.com').awaitingSetup, true);
      assert.equal(pending.find(item => item.user.email === owner.user.email).awaitingSetup, false);
      assert.ok(!pending.some(item => item.user.email === player.user.email));
      assert.doesNotMatch(JSON.stringify(pending), /passwordHash|ownerInvite/);
      assert.ok(!(await admin.agent.get('/api/admin/staff').expect(200)).body.data.some(item => item.user.email === 'new.owner@example.com'));
      await request(freshApp).post('/api/auth/reset-password').send({ token, password: 'NewPassword123!' }).expect(200);
      const login = await request(freshApp).post('/api/auth/login').send({ email: 'new.owner@example.com', password: 'NewPassword123!' }).expect(200);
      assert.deepEqual(login.body.data.roles, ['court_owner']);
      await invite('owners', 'new.owner@example.com').expect(409);
      status = 400;
      assert.equal((await invite('owners', 'unsent.owner@example.com').expect(503)).body.error.code, 'DELIVERY_FAILED');
      assert.equal(await models.users.countDocuments({ email: 'unsent.owner@example.com' }), 0);
      assert.deepEqual((await models.admin_audit.find({ action: /^owner_invite/ }).sort({ createdAt: 1 }).lean()).map(row => row.action), ['owner_invited', 'owner_invite_resent']);
      const body = { status: 'inactive', reason: 'Late refunds' };
      const setStatus = (userId, input) => admin.agent.patch(`/api/admin/owners/${userId}/status`).send(input);
      await owner.agent.patch(`/api/admin/owners/${owner.user.id}/status`).send(body).expect(403);
      await setStatus(player.user.id, body).expect(404);
      await setStatus('bad-id', body).expect(400);
      assert.equal((await setStatus(owner.user.id, body).expect(200)).body.data.status, 'inactive');
      await owner.agent.get('/api/auth/me').expect(401);
      await setStatus(owner.user.id, body).expect(409);
      assert.equal((await setStatus(owner.user.id, { ...body, status: 'active' }).expect(200)).body.data.status, 'active');
      assert.equal((await models.users.findById(owner.user._id).lean()).status, 'active');
      assert.deepEqual((await models.admin_audit.find({ targetId: owner.user._id, action: 'owner_status_updated' }).sort({ _id: 1 }).lean()).map(row => row.after), ['inactive', 'active']);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = original.apiKey;
      config.BREVO_FROM_EMAIL = original.fromEmail;
    }
  });
  it('removes the invited account when Brevo rejects the invitation email', async () => {
    const admin = await account(['superadmin']);
    const original = { apiKey: config.BREVO_API_KEY, fromEmail: config.BREVO_FROM_EMAIL };
    const originalFetch = globalThis.fetch;
    config.BREVO_API_KEY = 'xkeysib-test-key';
    config.BREVO_FROM_EMAIL = 'noreply@example.com';
    globalThis.fetch = async () => new Response('rejected', { status: 400 });
    try {
      const failed = await admin.agent.post('/api/admin/staff/invite').send({ email: 'unsent@example.com' }).expect(503);
      assert.equal(failed.body.error.code, 'DELIVERY_FAILED');
      assert.equal(await models.users.countDocuments({ email: 'unsent@example.com' }), 0);
      assert.equal(await models.password_resets.countDocuments(), 0);
      assert.equal(await models.admin_audit.countDocuments({ action: 'staff_invited' }), 0);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = original.apiKey;
      config.BREVO_FROM_EMAIL = original.fromEmail;
    }
  });
});

describe('HTTP and authentication', () => {
  it('uses every source collection with database-level validation', async () => {
    assert.equal(Object.keys(models).length, 30);
    await assert.rejects(connection.db.collection('users').insertOne({ email: 'invalid@example.com' }), error => error.code === 121);
    await request(app).get('/api/health').expect(200);
    await request(app).get('/api/missing').expect(404);
    await request(app).get('/api/admin/missing').expect(404, { error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
    await request(app).get('/api/admin/users').expect(401);
    await request(app).post('/api/bookings').type('text').send('invalid').expect(415).expect('Cache-Control', 'no-store');
  });
  it('requires sign-in for match listings', async () => {
    await request(app).get('/api/matches').expect(401);
    const player = await account();
    await player.agent.get('/api/matches').expect(200);
  });
  it('limits player matches to published schedule fields and organizers to managed tournaments', async () => {
    const organizer = await account(['player', 'tournament_organizer']);
    const player = await account();
    const outsider = await account(['player', 'tournament_organizer']);
    const court = await models.courts.create({ name: `Schedule ${new mongoose.Types.ObjectId()}`, courtNumber: 'S1', status: 'available' });
    const tournament = await models.tournaments.create({
      organizerId: organizer.user._id, name: 'Schedule Test', status: 'open',
    });
    await models.tournament_organizers.create({
      tournamentId: tournament._id, userId: organizer.user._id, role: 'main', status: 'active',
    });
    const category = await models.tournament_categories.create({
      tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 0,
      slotLimit: 4, format: 'single_elimination', drawStatus: 'locked',
    });
    const entry = await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id, playerIds: [player.user._id],
      registeredBy: player.user._id, status: 'active', paymentStatus: 'paid',
      teamName: 'Smash Club', entryCode: 'ENT-TEST01',
    });
    await settle(models, entry);
    await models.matches.create({
      tournamentId: tournament._id, categoryId: category._id, stage: 'group',
      groupKey: 'A', round: 'Group A · Round 1', matchNumber: 'A-1-1', entryA: entry._id, entryB: null,
      registrationIds: [entry._id], courtId: court._id, scheduledAt: new Date(Date.now() + 86400000),
      status: 'scheduled',
    });
    const hidden = await player.agent.get('/api/matches').expect(200);
    assert.equal(hidden.body.data.length, 0);
    await models.tournaments.updateOne({ _id: tournament._id }, { $set: { schedulePublishedAt: new Date() } });
    const visible = await player.agent.get('/api/matches').expect(200);
    assert.deepEqual(Object.keys(visible.body.data[0]).sort(), ['court', 'scheduledAt', 'sides']);
    assert.equal(visible.body.data[0].sides[0].team, 'Smash Club');
    assert.equal(visible.body.data[0].sides[0].names[0], 'Test User');
    assert.equal(visible.body.data[0].sides[0].entryCode, undefined);

    const list = await organizer.agent.get(`/api/organizer/players?tournamentId=${tournament._id}`).expect(200);
    assert.equal(list.body.data[0].entryCode, 'ENT-TEST01');
    assert.equal(list.body.data[0].group, 'Bracket A');
    assert.equal(list.body.data[0].team, 'Smash Club');
    assert.equal(list.body.data[0].email, undefined);
    await outsider.agent.get(`/api/organizer/players?tournamentId=${tournament._id}`).expect(403);
  });
  it('signs up only public roles, hides hashes, rotates sessions and logs out', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/signup').send({ firstName: 'A', lastName: 'B', email: 'a@example.com', password: 'Password123!', role: 'superadmin' }).expect(422);
    assert.equal((await agent.post('/api/auth/email-available').send({ email: 'A@example.com' }).expect(200)).body.data.available, true);
    for (const weak of ['password123', 'PASSWORD123!', 'Password!!!', 'Pass12!']) assert.equal(password.safeParse(weak).success, false);
    const created = await agent.post('/api/auth/signup').send({ firstName: 'A', lastName: 'B', suffix: 'Sr.', email: 'a@example.com', password: 'Password123!', role: 'player' }).expect(201);
    assert.equal(created.body.data.passwordHash, undefined);
    assert.equal(created.body.data.label, 'A B Sr.');
    assert.equal((await agent.post('/api/auth/email-available').send({ email: 'A@example.com' }).expect(200)).body.data.available, false);
    await agent.post('/api/auth/email-available').send({ email: { $ne: '' } }).expect(400);
    await agent.get('/api/auth/me').expect(401);
    const first = await agent.post('/api/auth/login').send({ email: 'a@example.com', password: 'Password123!' }).expect(200);
    const second = await agent.post('/api/auth/login').send({ email: 'a@example.com', password: 'Password123!' }).expect(200);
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

      const signupAgain = request.agent(app);
      const signupAgainStart = await signupAgain.get('/api/auth/google?role=player').expect(302);
      const signupAgainState = new URL(signupAgainStart.headers.location).searchParams.get('state');
      await signupAgain.get(`/api/auth/google/callback?code=auth-code&state=${signupAgainState}`).expect(302)
        .expect('Location', 'http://localhost:5173/auth/signup?error=google_signup_exists');
      await signupAgain.get('/api/auth/me').expect(401);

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
  it('sends a new Google identity to verification and password setup before creating an account', async () => {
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
      // Login with an unknown Google account starts a player sign-up but creates nothing yet.
      await agent.get('/api/auth/google/pending').expect(200)
        .expect(res => assert.equal(res.body.data.role, 'player'));
      assert.equal(await models.users.countDocuments({ email: 'new-google@example.com' }), 0);
      const signup = await agent.get('/api/auth/google?role=player').expect(302);
      const signupState = new URL(signup.headers.location).searchParams.get('state');
      await agent.get(`/api/auth/google/callback?code=auth-code&state=${signupState}`).expect(302)
        .expect('Location', 'http://localhost:5173/auth/signup?google=complete');
      assert.equal(await models.users.countDocuments({ email: 'new-google@example.com' }), 0);
      await agent.get('/api/auth/me').expect(401);
      const pending = await agent.get('/api/auth/google/pending').expect(200);
      assert.deepEqual(pending.body.data, { email: 'new-google@example.com', role: 'player', codeRequired: false });
      await agent.post('/api/auth/google/complete').send({ role: 'superadmin', password: 'GooglePassword123!' }).expect(400);
      const created = await agent.post('/api/auth/google/complete').send({ role: 'player', password: 'GooglePassword123!', suffix: 'V' }).expect(201);
      assert.equal(created.body.data.profile.suffix, 'V');
      assert.deepEqual(created.body.data.roles, ['player']);
      assert.equal((await models.users.findOne({ email: 'new-google@example.com' })).googleId, 'new-google-sub');
      await agent.get('/api/auth/me').expect(200);
      await agent.get('/api/auth/google/pending').expect(200).expect(res => assert.equal(res.body.data, null));
      await agent.post('/api/auth/google/complete').send({ role: 'player', password: 'GooglePassword123!' }).expect(400);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
  it('requires the emailed code before a Google sign-up may set a password', async () => {
    const original = { apiKey: config.BREVO_API_KEY, fromEmail: config.BREVO_FROM_EMAIL };
    config.BREVO_API_KEY = 'xkeysib-test-key';
    config.BREVO_FROM_EMAIL = 'noreply@example.com';
    const originalFetch = globalThis.fetch;
    let emailRequest;
    globalThis.fetch = async (url, options) => {
      if (String(url).includes('/token')) return Response.json({ access_token: 'verified-google-token' });
      if (String(url).includes('openidconnect')) return Response.json({ sub: 'otp-google-sub', email: 'otp-google@example.com', email_verified: true, given_name: 'Otp', family_name: 'Player' });
      emailRequest = JSON.parse(options.body);
      return Response.json({ id: 'email-id' });
    };
    try {
      const agent = request.agent(app);
      await agent.post('/api/auth/google/request-code').send({}).expect(400);
      const start = await agent.get('/api/auth/google?role=player').expect(302);
      const state = new URL(start.headers.location).searchParams.get('state');
      await agent.get(`/api/auth/google/callback?code=auth-code&state=${state}`).expect(302);
      assert.equal((await agent.get('/api/auth/google/pending').expect(200)).body.data.codeRequired, true);
      const body = { role: 'player', password: 'GooglePassword123!' };
      // No code yet: password creation is refused.
      assert.equal((await agent.post('/api/auth/google/complete').send(body).expect(400)).body.error.code, 'CODE_REQUIRED');
      await agent.post('/api/auth/google/request-code').send({}).expect(200);
      assert.equal(emailRequest.to[0].email, 'otp-google@example.com');
      const code = emailRequest.textContent.match(/\b\d{6}\b/)[0];
      const wrong = code === '000000' ? '111111' : '000000';
      assert.equal((await agent.post('/api/auth/google/verify-code').send({ code: wrong }).expect(400)).body.error.code, 'INVALID_CODE');
      await agent.post('/api/auth/google/complete').send(body).expect(400);
      assert.equal(await models.users.countDocuments({ email: 'otp-google@example.com' }), 0);
      await agent.post('/api/auth/google/verify-code').send({ code }).expect(200);
      assert.equal((await agent.get('/api/auth/google/pending').expect(200)).body.data.codeRequired, false);
      await agent.post('/api/auth/google/complete').send(body).expect(201);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = original.apiKey;
      config.BREVO_FROM_EMAIL = original.fromEmail;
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
    const gone = await models.users.create({ email: 'gone@example.com', passwordHash: hash, profile: { firstName: 'Gone', lastName: 'User' }, roles: ['player'], status: 'deleted' });
    const notices = (userId, title) => models.notifications.countDocuments({ userId, title });
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { enabled: false }, 409);
    assert.equal(await notices(player.user._id, 'Google sign-in is unavailable'), 0);
    await models.users.updateOne({ googleId: 'legacy-sub' }, { $set: { passwordSetAt: new Date() } });
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { enabled: false });
    assert.equal(await notices(player.user._id, 'Google sign-in is unavailable'), 1);
    assert.equal(await notices(gone._id, 'Google sign-in is unavailable'), 0);
    await request(app).get('/api/auth/google/status').expect(200).expect(res => assert.equal(res.body.data.enabled, false));
    await request(app).get('/api/auth/google').expect(302)
      .expect('Location', 'http://localhost:5173/auth/login?error=google_unavailable');
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { enabled: true });
    await request(app).get('/api/auth/google/status').expect(200).expect(res => assert.equal(res.body.data.enabled, true));
    assert.equal(await notices(player.user._id, 'Google sign-in is available'), 1);
  });
  it('counts unread notifications per user and sends one ending-soon notice per booking', async () => {
    const { court } = await venue();
    const player = await account();
    const other = await account();
    const admin = await account(['superadmin']);
    const now = Date.now();
    const booking = await models.bookings.create({ courtId: court._id, playerId: player.user._id, startAt: new Date(now - 50 * 60000), endAt: new Date(now + 5 * 60000), status: 'checked_in', paymentStatus: 'paid' });
    await models.bookings.create({ courtId: court._id, playerId: player.user._id, startAt: new Date(now + 3600000), endAt: new Date(now + 7200000), status: 'confirmed', paymentStatus: 'paid' });
    const first = await player.agent.get('/api/notifications/unread-count').expect(200);
    const second = await player.agent.get('/api/notifications/unread-count').expect(200);
    assert.equal(first.body.data.count, 1);
    assert.equal(second.body.data.count, 1);
    const [notice] = await models.notifications.find({ userId: player.user._id }).lean();
    assert.equal(notice.title, 'Court time ending soon');
    assert.equal(String(notice.related.bookingId), String(booking._id));
    assert.equal((await other.agent.get('/api/notifications/unread-count').expect(200)).body.data.count, 0);
    await player.agent.patch(`/api/notifications/${notice._id}`).send({ read: true }).expect(200);
    // A second click on the same notice is harmless; another user cannot touch it.
    await player.agent.patch(`/api/notifications/${notice._id}`).send({ read: true }).expect(200);
    await other.agent.patch(`/api/notifications/${notice._id}`).send({ read: true }).expect(404);
    assert.equal((await player.agent.get('/api/notifications/unread-count').expect(200)).body.data.count, 0);
    // Superadmin account changes stay private: nobody else is notified.
    await admin.agent.patch(`/api/admin/users/${other.user._id}`).send({ status: 'suspended', reason: 'Policy review' }).expect(200);
    assert.equal(await models.notifications.countDocuments({ userId: { $ne: other.user._id } }), 1);
  });
  it('words the confirmation email for the action being confirmed', async () => {
    const admin = await account(['superadmin']);
    const original = { apiKey: config.BREVO_API_KEY, fromEmail: config.BREVO_FROM_EMAIL };
    const originalFetch = globalThis.fetch;
    config.BREVO_API_KEY = 'xkeysib-confirmation-test';
    config.BREVO_FROM_EMAIL = 'security@example.com';
    let email;
    globalThis.fetch = async (_url, options) => { email = JSON.parse(options.body); return Response.json({ id: 'confirmation-email' }); };
    try {
      await admin.agent.post('/api/auth/integrations/request-otp').send({ purpose: 'anything' }).expect(400);
      await admin.agent.post('/api/auth/integrations/request-otp').send({ purpose: 'account_deletion' }).expect(200);
      assert.equal(email.subject, 'Confirm Shuddle Arena account deletion');
      assert.match(email.htmlContent, /Use this code to confirm deleting a user account in Shuddle Arena\./);
      assert.doesNotMatch(email.htmlContent, /integration/);
      await admin.agent.post('/api/auth/integrations/request-otp').send({ force: true }).expect(200);
      assert.match(email.htmlContent, /reset the integration settings to the server defaults/);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = original.apiKey;
      config.BREVO_FROM_EMAIL = original.fromEmail;
    }
  });
  it('unlocks with one emailed code, then needs only the admin PIN per integration change', async () => {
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
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(403);
      await admin.agent.post('/api/auth/integrations/request-otp').send({}).expect(200);
      assert.equal(email.to[0].email, admin.user.email);
      const code = email.textContent.match(/\b\d{6}\b/)[0];
      assert.match(email.htmlContent, /Confirm this change/);
      assert.ok(email.htmlContent.includes(code));
      const wrongCode = String((Number(code) + 1) % 1000000).padStart(6, '0');
      await admin.agent.post('/api/auth/integrations/verify-otp').send({ code: wrongCode }).expect(400);
      await admin.agent.post('/api/auth/integrations/verify-otp').send({ code }).expect(200);
      await admin.agent.post('/api/auth/integrations/verify-otp').send({ code }).expect(400);
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: '000000' }).expect(403)
        .expect(res => assert.equal(res.body.error.code, 'INVALID_PIN'));
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(200);
      await admin.agent.patch('/api/auth/integrations/leaflet').send({ enabled: false }).expect(200);
      await admin.agent.patch('/api/auth/integrations/leaflet').send({ enabled: true }).expect(403);
      email = null;
      await admin.agent.post('/api/auth/integrations/request-otp').send({}).expect(200)
        .expect(res => assert.equal(res.body.data.unlocked, true));
      assert.equal(email, null);
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(200);
      await admin.agent.patch('/api/auth/integrations/leaflet').send({ enabled: true }).expect(200);
      for (let attempt = 1; attempt < 5; attempt += 1) {
        await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: '000000' }).expect(403)
          .expect(res => assert.equal(res.body.error.code, 'INVALID_PIN'));
      }
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: '000000' }).expect(429)
        .expect(res => assert.equal(res.body.error.code, 'ADMIN_PIN_LOCKED'));
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(403)
        .expect(res => assert.equal(res.body.error.code, 'CONFIRMATION_REQUIRED'));
      assert.ok(await models.admin_audit.exists({ targetId: admin.user._id, action: 'admin_pin_locked' }));
      // The lock lives on the account: a fresh sign-in and email code do not lift it.
      const fresh = request.agent(app);
      await fresh.post('/api/auth/login').send({ email: admin.user.email, password: 'test-password-123' }).expect(200);
      await fresh.post('/api/auth/integrations/request-otp').send({}).expect(200);
      await fresh.post('/api/auth/integrations/verify-otp').send({ code: email.textContent.match(/\b\d{6}\b/)[0] }).expect(200);
      await fresh.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(429)
        .expect(res => assert.equal(res.body.error.code, 'ADMIN_PIN_LOCKED'));
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = originalApiKey;
      config.BREVO_FROM_EMAIL = originalFromEmail;
    }
  });
  it('lets each superadmin create their own PIN after an emailed code and never returns it', async () => {
    const original = { apiKey: config.BREVO_API_KEY, fromEmail: config.BREVO_FROM_EMAIL, fetch: globalThis.fetch };
    config.BREVO_API_KEY = 'xkeysib-confirmation-test';
    config.BREVO_FROM_EMAIL = 'security@example.com';
    let email;
    globalThis.fetch = async (_url, options) => { email = JSON.parse(options.body); return Response.json({ id: 'pin-email' }); };
    const codeFor = async agent => {
      await agent.post('/api/auth/integrations/request-otp').send({ purpose: 'admin_pin' }).expect(200);
      await agent.post('/api/auth/integrations/verify-otp').send({ code: email.textContent.match(/\b\d{6}\b/)[0] }).expect(200);
    };
    try {
      const first = await account(['superadmin']);
      const second = await account(['superadmin']);
      await models.users.updateMany({ _id: { $in: [first.user._id, second.user._id] } }, { $unset: { adminPin: 1 } });
      await first.agent.get('/api/auth/me').expect(res => assert.equal(res.body.data.adminPinConfigured, false));
      // Without a PIN, protected changes cannot be confirmed.
      await first.agent.post('/api/auth/integrations/request-otp').send({}).expect(200);
      await first.agent.post('/api/auth/integrations/verify-otp').send({ code: email.textContent.match(/\b\d{6}\b/)[0] }).expect(200);
      await first.agent.post('/api/auth/integrations/verify-pin').send({ pin: '246813' }).expect(409)
        .expect(res => assert.equal(res.body.error.code, 'ADMIN_PIN_NOT_SET'));
      // Creating a PIN needs a code sent to the admin's own inbox, with its own wording.
      await first.agent.put('/api/auth/admin-pin').send({ pin: '480271' }).expect(403);
      await codeFor(first.agent);
      assert.equal(email.to[0].email, first.user.email);
      assert.equal(email.subject, 'Set your Shuddle Arena admin PIN');
      for (const pin of ['000000', '123456', '987654', '121212', '12345']) {
        await first.agent.put('/api/auth/admin-pin').send({ pin }).expect(400);
      }
      await first.agent.put('/api/auth/admin-pin').send({ pin: '480271' }).expect(200);
      await first.agent.put('/api/auth/admin-pin').send({ pin: '480272' }).expect(403);
      await codeFor(second.agent);
      await second.agent.put('/api/auth/admin-pin').send({ pin: '935170' }).expect(200);
      // Each admin's PIN works only for that admin.
      await first.agent.post('/api/auth/integrations/verify-pin').send({ pin: '935170' }).expect(403);
      await first.agent.post('/api/auth/integrations/verify-pin').send({ pin: '480271' }).expect(200);
      await first.agent.get('/api/auth/me').expect(res => {
        assert.equal(res.body.data.adminPinConfigured, true);
        assert.doesNotMatch(JSON.stringify(res.body), /adminPin"|\$2[aby]\$/);
      });
      await first.agent.get('/api/auth/admin-pin').expect(res => assert.deepEqual(Object.keys(res.body.data).sort(), ['configured', 'setAt']));
      await first.agent.get('/api/admin/users').expect(200).expect(res => assert.doesNotMatch(JSON.stringify(res.body), /adminPin|\$2[aby]\$/));
      // Resetting an existing PIN also needs the account password.
      await codeFor(first.agent);
      await first.agent.put('/api/auth/admin-pin').send({ pin: '602918' }).expect(400)
        .expect(res => assert.equal(res.body.error.code, 'INVALID_PASSWORD'));
      await first.agent.put('/api/auth/admin-pin').send({ pin: '480271', password: 'test-password-123' }).expect(400)
        .expect(res => assert.equal(res.body.error.code, 'SAME_PIN'));
      await first.agent.put('/api/auth/admin-pin').send({ pin: '602918', password: 'test-password-123' }).expect(200);
      assert.deepEqual((await models.admin_audit.find({ targetId: first.user._id, action: /^admin_pin/ }).lean()).map(row => row.action).sort(),
        ['admin_pin_created', 'admin_pin_reset']);
      // Other roles have no PIN endpoints or flag.
      const player = await account(['player']);
      await player.agent.put('/api/auth/admin-pin').send({ pin: '480271' }).expect(403);
      await player.agent.get('/api/auth/me').expect(res => assert.equal('adminPinConfigured' in res.body.data, false));
    } finally {
      globalThis.fetch = original.fetch;
      config.BREVO_API_KEY = original.apiKey;
      config.BREVO_FROM_EMAIL = original.fromEmail;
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
    await confirmedPatch(admin.agent, '/api/auth/integrations/recaptcha', { siteKey: SITE_KEY, secretKey: 'override-secret', verificationToken: 'valid-token' });
    await request(app).get('/api/auth/recaptcha').expect(200)
      .expect(res => { assert.equal(res.body.data.enabled, true); assert.equal(res.body.data.siteKey, SITE_KEY); });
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
    const withDefaults = await createApp({ connection, models, config: { ...config, COURT_LAT: 0, COURT_LNG: 125 } });
    await request(withDefaults).get('/api/auth/leaflet').expect(200)
      .expect(res => assert.deepEqual(res.body.data, { enabled: true, latitude: 0, longitude: 125 }));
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
    await confirmedPatch(agent, '/api/auth/integrations/google', { clientId: '123-override.apps.googleusercontent.com', clientSecret: 'override-secret' }, 200, emptyConfig);
    await request(emptyApp).get('/api/auth/integrations/status').expect(200)
      .expect(res => assert.equal(res.body.data.google, true));
  });
  it('lets superadmins override Google credentials and falls back to server defaults', async () => {
    const admin = await account(['superadmin']);
    const player = await account();
    await player.agent.patch('/api/auth/integrations/google').send({ clientId: 'player-client' }).expect(403);
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { clientId: '123-custom.apps.googleusercontent.com', clientSecret: 'custom-secret' });
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.google.clientId.value, '123-custom.apps.googleusercontent.com');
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
    assert.equal(new URL(start.headers.location).searchParams.get('client_id'), '123-custom.apps.googleusercontent.com');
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
      { apiKey: 'must-not-be-plaintext', fromEmail: 'custom@example.com' }, 503, unkeyedConfig);
    assert.equal(response.body.error.code, 'INTEGRATION_SECRET_ENCRYPTION_UNAVAILABLE');
    assert.equal(await models.integration_settings.countDocuments({ key: 'resend' }), 0);
  });
  it('lets superadmins override Brevo credentials and uses them for recovery mail', async () => {
    const admin = await account(['superadmin']);
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { apiKey: 'xkeysib-custom', fromEmail: 'custom@example.com' });
    const listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.resend.apiKey.overridden, true);
    assert.equal(listed.body.data.resend.apiKey.masked, 'xke•••••••••••');
    assert.equal(listed.body.data.resend.fromEmail.value, 'custom@example.com');
    assert.equal(listed.body.data.resend.configured, true);
    const stored = await models.integration_settings.findOne({ key: 'resend' }).lean();
    assert.match(stored.resendApiKey, /^enc:v1:/);
    assert.equal(decryptIntegrationSecret(stored.resendApiKey, config, 'resend', 'resendApiKey'), 'xkeysib-custom');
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
      assert.deepEqual(sent, { from: 'custom@example.com', apiKey: 'xkeysib-custom' });
    } finally {
      globalThis.fetch = originalFetch;
    }
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { apiKey: null, fromEmail: null });
    await request(app).post('/api/auth/forgot-password').send({ email: user.email }).expect(503);
  });
  it('rejects fake, mismatched or incomplete credentials', async () => {
    const admin = await account(['superadmin']);
    const rejected = async (path, body, code = 'INVALID_CREDENTIALS') => {
      const response = await confirmedPatch(admin.agent, path, body, 422);
      assert.equal(response.body.error.code, code);
    };
    await rejected('/api/auth/integrations/google', { clientId: 'not-a-client-id', clientSecret: 'secret' });
    await rejected('/api/auth/integrations/google', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'bad-secret' });
    await rejected('/api/auth/integrations/recaptcha', { siteKey: 'short', secretKey: 'secret', verificationToken: 'valid-token' });
    await rejected('/api/auth/integrations/recaptcha', { siteKey: SITE_KEY, secretKey: 'secret' });
    await rejected('/api/auth/integrations/recaptcha', { siteKey: SITE_KEY, secretKey: 'secret', verificationToken: 'stale-token' });
    await rejected('/api/auth/integrations/recaptcha', { siteKey: SITE_KEY, secretKey: 'bad-secret', verificationToken: 'valid-token' });
    await rejected('/api/auth/integrations/resend', { apiKey: 'bad-key', fromEmail: 'custom@example.com' });
    await rejected('/api/auth/integrations/resend', { apiKey: 'xkeysib-real', fromEmail: 'stranger@unverified.example' });
    await rejected('/api/auth/integrations/resend', { apiKey: 'xkeysib-real' }, 'INCOMPLETE_CREDENTIALS');
    assert.equal(await models.integration_settings.countDocuments({ key: { $in: ['google_auth', 'recaptcha', 'resend'] } }), 0);
  });

  it('checks changed credentials against saved values and resets overrides to the server defaults', async () => {
    const admin = await account(['superadmin']);
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { apiKey: 'xkeysib-first', fromEmail: 'custom@example.com' });
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { apiKey: 'xkeysib-second' });
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { fromEmail: 'news@verified.example' });
    let stored = await models.integration_settings.findOne({ key: 'resend' }).lean();
    assert.equal(decryptIntegrationSecret(stored.resendApiKey, config, 'resend', 'resendApiKey'), 'xkeysib-second');
    assert.equal(stored.resendFromEmail, 'news@verified.example');

    let listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.google.defaultsConfigured, true);
    assert.equal(listed.body.data.resend.defaultsConfigured, false);
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { apiKey: null, fromEmail: null });
    stored = await models.integration_settings.findOne({ key: 'resend' }).lean();
    assert.equal(stored.resendApiKey, undefined);
    assert.equal(stored.resendFromEmail, undefined);
    listed = await admin.agent.get('/api/auth/integrations').expect(200);
    assert.equal(listed.body.data.resend.apiKey.overridden, false);
  });
  it('resets custom credentials and the map location only with a fresh reset OTP and the PIN', async () => {
    const admin = await account(['superadmin']);
    await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: '12345' }).expect(400);
    await confirmedPatch(admin.agent, '/api/auth/integrations/resend', { apiKey: 'xkeysib-custom', fromEmail: 'custom@example.com' });
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { clientId: '123-custom.apps.googleusercontent.com', clientSecret: 'custom-secret' });
    await confirmedPatch(admin.agent, '/api/auth/integrations/leaflet', { latitude: 8.1575, longitude: 125.1278 });
    // An unlocked session plus the PIN is not enough for a reset.
    await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(200);
    await admin.agent.post('/api/auth/integrations/reset-defaults').send({}).expect(403);

    const originalFetch = globalThis.fetch;
    const originalApiKey = config.BREVO_API_KEY;
    const originalFromEmail = config.BREVO_FROM_EMAIL;
    config.BREVO_API_KEY = 'xkeysib-confirmation-test';
    config.BREVO_FROM_EMAIL = 'security@example.com';
    let code;
    globalThis.fetch = async (_url, options) => {
      code = JSON.parse(options.body).textContent.match(/\b\d{6}\b/)[0];
      return Response.json({ id: 'confirmation-email' });
    };
    try {
      await admin.agent.post('/api/auth/integrations/request-otp').send({ force: true }).expect(200)
        .expect(res => assert.equal(res.body.data.sent, true));
      await admin.agent.post('/api/auth/integrations/verify-otp').send({ code }).expect(200);
      await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(200);
    } finally {
      globalThis.fetch = originalFetch;
      config.BREVO_API_KEY = originalApiKey;
      config.BREVO_FROM_EMAIL = originalFromEmail;
    }
    const reset = await admin.agent.post('/api/auth/integrations/reset-defaults').send({}).expect(200);
    assert.deepEqual(reset.body.data.reset.sort(), ['google', 'leaflet', 'resend']);
    const google = await models.integration_settings.findOne({ key: 'google_auth' }).lean();
    const resend = await models.integration_settings.findOne({ key: 'resend' }).lean();
    const leaflet = await models.integration_settings.findOne({ key: 'leaflet' }).lean();
    assert.equal(google.googleClientId, undefined);
    assert.equal(google.googleClientSecret, undefined);
    assert.equal(resend.resendApiKey, undefined);
    assert.equal(leaflet.leafletLatitude, undefined);
    assert.equal(leaflet.enabled, true);
    // The reset approval is single-use, and the next PIN approval is an ordinary one.
    await admin.agent.post('/api/auth/integrations/verify-pin').send({ pin: ADMIN_PIN }).expect(200);
    await admin.agent.post('/api/auth/integrations/reset-defaults').send({}).expect(403);
  });
  it('blocks a reset that would turn off Google sign-in while Google-only accounts exist', async () => {
    const admin = await account(['superadmin']);
    await confirmedPatch(admin.agent, '/api/auth/integrations/google', { clientId: '123-custom.apps.googleusercontent.com', clientSecret: 'custom-secret' });
    await models.users.create({ email: 'reset-google-only@example.com', googleId: 'reset-google-only', passwordHash: hash,
      profile: { firstName: 'Reset', lastName: 'Google' }, roles: ['player'], status: 'active' });
    const originalId = config.GOOGLE_CLIENT_ID;
    config.GOOGLE_CLIENT_ID = '';
    try {
      await admin.agent.post('/api/auth/integrations/reset-defaults').send({}).expect(409)
        .expect(res => assert.equal(res.body.error.code, 'ACCESS_AT_RISK'));
    } finally {
      config.GOOGLE_CLIENT_ID = originalId;
    }
    const google = await models.integration_settings.findOne({ key: 'google_auth' }).lean();
    assert.equal(google.googleClientId, '123-custom.apps.googleusercontent.com');
  });
  it('allows adding a court and signing in after the read limit is reached', async () => {
    const { agent, user } = await account(['court_owner']);
    for (let i = 0; i < 120; i++) await agent.get('/api/health').expect(200);
    await agent.get('/api/health').expect(429);
    await agent.post('/api/courts/auto-number').send({}).expect(201);
    await request(app).post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  });
  it('validates integration fields before requiring confirmation for a change', async () => {
    const { agent } = await account(['superadmin']);
    await agent.patch('/api/auth/integrations/drive').send({ apiKey: 'unsupported' })
      .expect(400, { error: { code: 'VALIDATION_ERROR', message: 'This integration has no credentials to configure.' } });
    await agent.patch('/api/auth/integrations/recaptcha').send({ verificationToken: 'token' })
      .expect(400).expect(res => assert.equal(res.body.error.code, 'VALIDATION_ERROR'));
    await agent.patch('/api/auth/integrations/drive').send({ enabled: false })
      .expect(403).expect(res => assert.equal(res.body.error.code, 'CONFIRMATION_REQUIRED'));
  });
  it('returns the integration error for unknown keys and shares the documented request limit', async () => {
    const { agent } = await account(['superadmin']);
    await agent.patch('/api/auth/integrations/missing').send({ enabled: true })
      .expect(404, { error: { code: 'NOT_FOUND', message: 'Unknown integration.' } });
    for (let i = 1; i < 30; i++) await agent.get('/api/auth/integrations/history').expect(200);
    await agent.get('/api/auth/integrations/status').expect(429).expect('Cache-Control', 'no-store');
    await agent.get('/api/auth/me').expect(200);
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
  it('reports the saved Drive folder link only to its owner', async () => {
    const owner = await account();
    const other = await account();
    await owner.agent.get('/api/drive/status').expect(200)
      .expect(res => assert.deepEqual([res.body.data.connected, res.body.data.folderUrl], [false, null]));
    await models.drive_connections.create({ userId: owner.user._id, refreshTokenEncrypted: 'enc:v1:test', connectedAt: new Date(),
      folderUrl: 'https://drive.google.com/drive/folders/reports-folder' });
    await owner.agent.get('/api/drive/status').expect(200)
      .expect(res => assert.deepEqual([res.body.data.connected, res.body.data.folderUrl], [true, 'https://drive.google.com/drive/folders/reports-folder']));
    await other.agent.get('/api/drive/status').expect(200)
      .expect(res => assert.equal(res.body.data.folderUrl, null));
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
  it('reserves two courts at once and rolls back the whole request on conflict', async () => {
    const { court } = await venue();
    const second = await models.courts.create({ name: 'Second', courtNumber: '2', status: 'available', hourlyRate: 600 });
    const player = await account();
    const slots = [slot(court), slot(second)];
    await player.agent.post('/api/bookings').send(slots[1]).expect(201);
    const conflict = await player.agent.post('/api/bookings').send({ slots });
    assert.equal(conflict.status, 409, JSON.stringify(conflict.body));
    assert.equal(await models.bookings.countDocuments({ courtId: court._id }), 0);
    const later = slots.map(input => ({ ...input, startAt: input.endAt, endAt: new Date(Date.parse(input.endAt) + 3600000).toISOString() }));
    const result = await player.agent.post('/api/bookings').send({ slots: later }).expect(201);
    assert.deepEqual(result.body.data.map(row => row.amount).sort(), [450, 600]);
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
    const mine = await winner.agent.get('/api/bookings').expect(200);
    assert.ok(mine.body.data.every(row => row.courtName === court.name));
    const mineCancelled = await winner.agent.get('/api/bookings?status=cancelled').expect(200);
    assert.equal(mineCancelled.body.meta.total, 1);
    assert.equal((await loser.agent.get('/api/bookings?status=cancelled').expect(200)).body.meta.total, 0);
    await winner.agent.get('/api/bookings?status=unknown').expect(400);
    const staff = await account(['staff']);
    const cancelled = await staff.agent.get('/api/bookings?status=cancelled').expect(200);
    assert.equal(cancelled.body.meta.total, 1);
    assert.equal(cancelled.body.data[0].cancellationReason, 'Changed plans');
    await staff.agent.get('/api/bookings?status=unknown').expect(400);
    await winner.agent.patch(`/api/bookings/${booking._id}/cancel`).send({ reason: 'Again' }).expect(409);
  });
  it('enforces ordered check-in/out, and one review per completed booking', async () => {
    const { court } = await venue();
    const player = await account();
    const staff = await account(['staff']);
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
    // Players hear about a real rate change once; saving the same rate again says nothing.
    await staff.agent.patch(`/api/courts/${court._id}/rate`).send({ hourlyRate: 600 }).expect(200);
    assert.equal(await models.notifications.countDocuments({ userId: player.user._id, title: 'Court rate updated' }), 1);
    assert.equal(await models.notifications.countDocuments({ userId: staff.user._id }), 0);
  });
  it('gives superadmin, owner and staff the same courts, and shows changes to players', async () => {
    const { owner, court } = await venue();
    const admin = await account(['superadmin']);
    const staff = await account(['staff']);
    const player = await account();
    const added = (await admin.agent.post('/api/courts').send({ name: 'Admin court', courtNumber: '9', type: 'standard', hourlyRate: 300 }).expect(201)).body.data;
    for (const { agent } of [admin, owner, staff]) {
      assert.ok((await agent.get('/api/courts/all').expect(200)).body.data.some(item => item._id === added._id));
    }
    const tomorrow = new Date(Date.now() + 32 * 3600000).toISOString().slice(0, 10);
    const visible = async () => (await player.agent.get(`/api/bookings/availability?date=${tomorrow}`).expect(200)).body.data.find(item => item._id === added._id);
    const publicCourt = async () => (await player.agent.get('/api/courts').expect(200)).body.data.find(item => item._id === added._id);
    assert.equal((await publicCourt()).hourlyRate, 300);
    await admin.agent.patch(`/api/courts/${added._id}`).send({ hourlyRate: 350, openTime: '09:00', closeTime: '20:00' }).expect(200);
    assert.deepEqual([(await publicCourt()).hourlyRate, (await publicCourt()).openTime], [350, '09:00']);
    const calendar = await visible();
    assert.deepEqual([calendar.hourlyRate, calendar.slots[8].state, calendar.slots[9].state], [350, 'closed', 'open']);
    assert.equal(await models.notifications.countDocuments({ userId: player.user._id, title: 'Court rate updated' }), 1);
    await player.agent.patch('/api/courts/rates').send({ hourlyRate: 400 }).expect(403);
    await staff.agent.patch('/api/courts/rates').send({ hourlyRate: -1 }).expect(400);
    const bulk = await admin.agent.patch('/api/courts/rates').send({ hourlyRate: 400 }).expect(200);
    assert.ok(bulk.body.data.updated >= 1);
    assert.equal((await models.courts.findById(court._id).lean()).hourlyRate, 400);
    assert.equal(await models.notifications.countDocuments({ userId: player.user._id, title: 'Court rate updated' }), 2);
    assert.equal((await staff.agent.patch('/api/courts/rates').send({ hourlyRate: 400 }).expect(200)).body.data.updated, 0);
    assert.equal(await models.notifications.countDocuments({ userId: player.user._id, title: 'Court rate updated' }), 2);
    await admin.agent.patch(`/api/courts/${added._id}/status`).send({ status: 'maintenance', statusNote: 'Net repair' }).expect(200);
    assert.equal(await publicCourt(), undefined);
    assert.equal(await visible(), undefined);
    await admin.agent.get('/api/admin/courts').expect(404);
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
    await staff.agent.patch(`/api/courts/${court._id}`).send({ status: 'maintenance', statusNote: 'Net repair' }).expect(200);
    const reopened = await staff.agent.patch(`/api/courts/${court._id}`).send({ status: 'available', description: '' }).expect(200);
    assert.equal(reopened.body.data.statusNote, '');
    assert.equal(reopened.body.data.description, '');
  });
  it('blocks staff from moving online bookings but allows walk-in moves', async () => {
    const { court } = await venue();
    const player = await account();
    const staff = await account(['staff']);
    const move = input => ({ courtId: input.courtId, startAt: input.endAt, endAt: new Date(new Date(input.endAt).getTime() + 3600000).toISOString() });
    const online = await player.agent.post('/api/bookings').send(slot(court)).expect(201);
    await staff.agent.patch(`/api/bookings/${online.body.data._id}`).send(move(slot(court))).expect(403);
    assert.equal((await models.bookings.findById(online.body.data._id).lean()).status, 'pending');
    const manual = await staff.agent.post('/api/bookings/walk-in').send({ ...move(slot(court)), guestName: 'Move Me' }).expect(201);
    await staff.agent.patch(`/api/bookings/${manual.body.data._id}`).send(move(move(slot(court)))).expect(200);
  });
  it('shows listed tournaments with court blocks as ongoing in the calendar', async () => {
    const { court } = await venue();
    const player = await account();
    const organizer = await account();
    const input = slot(court);
    const tournament = await models.tournaments.create({ organizerId: organizer.user._id, name: 'Listed Cup', status: 'open' });
    await models.court_blocks.create({ tournamentId: tournament._id, courtId: court._id, startAt: new Date(input.startAt), endAt: new Date(input.endAt), status: 'active' });
    const date = new Date(new Date(input.startAt).getTime() + 8 * 3600000).toISOString().slice(0, 10);
    const res = await player.agent.get(`/api/bookings/availability?date=${date}`).expect(200);
    assert.ok(res.body.ongoingTournaments.some(event => event.name === 'Listed Cup'));
    assert.ok(res.body.data.flatMap(court => court.slots).some(slot => slot.state === 'tournament' && String(slot.tournamentId) === String(tournament._id)));
  });
  it('lets staff tag bookings with player colors', async () => {    const { court } = await venue();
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
  it('pages the owner booking directory newest first', async () => {
    const { owner, court } = await venue();
    const base = Date.parse(slot(court).startAt);
    await models.bookings.insertMany(Array.from({ length: 12 }, (_, index) => ({
      courtId: court._id, guestName: `Guest ${index}`, startAt: new Date(base + index * 3600000), endAt: new Date(base + (index + 1) * 3600000),
      durationMinutes: 60, amount: 450, status: 'confirmed', paymentStatus: 'unpaid', createdAt: new Date(), updatedAt: new Date(),
    })));
    const first = await owner.agent.get('/api/bookings?page=1&limit=10').expect(200);
    assert.equal(first.body.meta.total, 12);
    assert.equal(first.body.data.length, 10);
    assert.equal(first.body.data[0].playerName, 'Guest 11');
    const second = await owner.agent.get('/api/bookings?page=2&limit=10').expect(200);
    assert.deepEqual(second.body.data.map(item => item.playerName), ['Guest 1', 'Guest 0']);
  });
  it('sums owner revenue by day and payment status, skipping unpaid cancellations', async () => {
    const { owner, court } = await venue();
    const player = await account();
    const at = (day, hour) => new Date(`2030-03-${day}T${hour}:00:00+08:00`);
    const row = (day, hour, amount, status, paymentStatus) => ({
      courtId: court._id, guestName: 'Guest', startAt: at(day, hour), endAt: new Date(at(day, hour).getTime() + 3600000), durationMinutes: 60,
      amount, status, paymentStatus, createdAt: new Date(), updatedAt: new Date(),
    });
    const bookings = await models.bookings.insertMany([
      row('01', 10, 500, 'completed', 'paid'),
      row('01', 12, 300, 'confirmed', 'paid'),
      row('02', 10, 450, 'confirmed', 'unpaid'),
      row('02', 12, 200, 'cancelled', 'refunded'),
      row('03', 10, 999, 'cancelled', 'unpaid'),
      row('31', 23, 700, 'confirmed', 'paid'), // 2030-04-01 in UTC, still March in Manila
      { ...row('01', 10, 800, 'confirmed', 'paid'), startAt: new Date('2030-04-01T00:00:00+08:00'), endAt: new Date('2030-04-01T01:00:00+08:00') },
    ]);
    await settle(models, bookings);
    const { body } = await owner.agent.get('/api/bookings/revenue?month=2030-03').expect(200);
    assert.equal(body.data.collected, 1500);
    assert.equal(body.data.outstanding, 450);
    assert.equal(body.data.refunded, 200);
    assert.deepEqual(body.data.days, [
      { date: '2030-03-01', revenue: 800, bookings: 2 },
      { date: '2030-03-31', revenue: 700, bookings: 1 },
    ]);
    assert.deepEqual(body.data.payments.find(item => item.status === 'unpaid'), { status: 'unpaid', count: 1, amount: 450 });
    await owner.agent.get('/api/bookings/revenue?month=2030-13').expect(400);
    await player.agent.get('/api/bookings/revenue?month=2030-03').expect(403);
  });
  it('keeps court owners read-only on bookings; staff own every change', async () => {
    const { owner, court } = await venue();
    const staff = await account(['staff']);
    const input = slot(court);
    await owner.agent.post('/api/bookings/walk-in').send({ ...input, guestName: 'Owner Guest' }).expect(403);
    const created = await staff.agent.post('/api/bookings/walk-in').send({ ...input, guestName: 'Staff Guest' }).expect(201);
    const bookingPath = `/api/bookings/${created.body.data._id}`;
    await owner.agent.patch(bookingPath).send(input).expect(403);
    await owner.agent.patch(`${bookingPath}/color`).send({ color: 'blue' }).expect(403);
    await owner.agent.patch(`${bookingPath}/check-in`).send({}).expect(403);
    await owner.agent.patch(`${bookingPath}/cancel`).send({ reason: 'Owner cancel' }).expect(403);
    await staff.agent.patch(`${bookingPath}/color`).send({ color: 'blue' }).expect(200);
    await owner.agent.get('/api/bookings').expect(200);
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
    await models.users.updateOne({ _id: player.user._id }, { $set: { 'profile.verificationStatus': 'verified' } });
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
    await models.users.updateOne({ _id: first.user._id }, { $set: { 'profile.verificationStatus': 'verified' } });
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

  it('records cash as paid and confirms pending booking payments at check-in', async () => {
    const { court } = await venue();
    const staff = await account(['staff']);
    const player = await account();
    const booking = await player.agent.post('/api/bookings').send(slot(court)).expect(201);
    const path = `/api/bookings/${booking.body.data._id}/payment/confirm`;

    await player.agent.post(path).send({}).expect(403);
    const cash = await staff.agent.post(path).send({}).expect(201);
    assert.equal(cash.body.data.status, 'paid');
    assert.equal(cash.body.data.method, 'cash');
    assert.equal((await models.bookings.findById(booking.body.data._id).lean()).paymentStatus, 'paid');
    await staff.agent.post(path).send({}).expect(409);

    const anotherStart = new Date(new Date(booking.body.data.startAt).getTime() + 2 * 86400000);
    const another = await player.agent.post('/api/bookings').send({
      courtId: String(court._id), startAt: anotherStart.toISOString(), endAt: new Date(anotherStart.getTime() + 3600000).toISOString(),
    }).expect(201);
    await staff.agent.post('/api/payments').send({
      type: 'booking', bookingId: another.body.data._id, method: 'gcash', provider: 'GCash',
    }).expect(201);
    const confirmed = await staff.agent.post(`/api/bookings/${another.body.data._id}/payment/confirm`).send({}).expect(201);
    assert.equal(confirmed.body.data.method, 'gcash');
    assert.equal(confirmed.body.data.status, 'paid');
    assert.equal((await models.bookings.findById(another.body.data._id).lean()).paymentStatus, 'paid');
  });

  it('records, confirms, exposes, and processes a linked booking refund', async () => {
    const { owner, court } = await venue();
    const staff = await account(['staff']);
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
      description: 'Season opener for all levels',
      rules: 'Standard tournament rules apply',
      posterUrl: 'https://example.com/poster.png',
      startsAt: new Date(base + 86400000 * 10).toISOString(),
      endsAt:   new Date(base + 86400000 * 12).toISOString(),
      registrationOpensAt:  new Date(base).toISOString(),
      registrationClosesAt: new Date(base + 86400000 * 8).toISOString(),
      contactPerson: { name: 'Coach Dela Cruz', phone: '+63 917 000 0000', email: 'coach@example.com' },
      payment: {
        gcashQrUrl: 'https://example.com/qr.png', bankDetails: 'BDO 0012 3456 789',
        paymentDeadline: new Date(base + 86400000 * 9).toISOString(), refundPolicyText: 'Refunds only before the withdrawal cutoff',
      },
    };
  }

  it('organizer can create a draft tournament', async () => {
    const { agent } = await organizer();
    const res = await agent.post('/api/tournaments').send(minTournament).expect(201);
    assert.equal(res.body.data.status, 'draft');
    assert.equal(res.body.data.name, 'Test Cup 2026');
  });

  const anyCategory = { type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 32, format: 'single_elimination' };

  async function pickleballOrganizer() {
    const created = await organizer();
    await models.users.updateOne({ _id: created.user._id }, { $set: { organizerSport: 'pickleball' } });
    return created;
  }

  it('lets an organizer without a saved sport choose it once', async () => {
    const { agent, user } = await organizer();
    const before = (await agent.get('/api/auth/me').expect(200)).body.data;
    assert.equal(before.organizerSport, 'badminton');
    assert.equal(before.organizerSportChosen, false);

    await agent.patch('/api/organizer/sport').send({ sport: 'tennis' }).expect(400);
    const chosen = await agent.patch('/api/organizer/sport').send({ sport: 'pickleball' }).expect(200);
    assert.equal(chosen.body.data.organizerSport, 'pickleball');
    const after = (await agent.get('/api/auth/me').expect(200)).body.data;
    assert.equal(after.organizerSport, 'pickleball');
    assert.equal(after.organizerSportChosen, true);
    assert.equal((await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data.sport, 'pickleball');

    // Locked once saved: switching goes through staff/admin.
    await agent.patch('/api/organizer/sport').send({ sport: 'badminton' }).expect(409);
    assert.equal((await models.users.findById(user._id).lean()).organizerSport, 'pickleball');

    const player = await account(['player']);
    await player.agent.patch('/api/organizer/sport').send({ sport: 'pickleball' }).expect(403);
  });

  it('creates tournaments only in the organizer sport and filters public lists by sport', async () => {
    const { agent, user } = await organizer();
    assert.equal((await agent.get('/api/auth/me').expect(200)).body.data.organizerSport, 'badminton');
    const badminton = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    assert.equal(badminton.sport, 'badminton');
    await agent.post('/api/tournaments').send({ ...minTournament, sport: 'pickleball' }).expect(403);
    await agent.post('/api/tournaments').send({ ...minTournament, sport: 'tennis' }).expect(400);
    await agent.patch(`/api/tournaments/${badminton._id}`).send({ sport: 'pickleball' }).expect(400);

    const pickleballAgent = (await pickleballOrganizer()).agent;
    assert.equal((await pickleballAgent.get('/api/auth/me').expect(200)).body.data.organizerSport, 'pickleball');
    const pickleball = (await pickleballAgent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    assert.equal(pickleball.sport, 'pickleball');
    await pickleballAgent.post('/api/tournaments').send({ ...minTournament, sport: 'badminton' }).expect(403);

    await models.tournaments.updateMany({ _id: { $in: [badminton._id, pickleball._id] } }, { $set: { status: 'open' } });
    const legacy = await models.tournaments.create({ organizerId: user._id, name: 'Legacy Cup', status: 'open' });

    const pickleballList = await agent.get('/api/tournaments?sport=pickleball').expect(200);
    assert.deepEqual(pickleballList.body.data.map(row => String(row._id)), [String(pickleball._id)]);
    const badmintonIds = (await agent.get('/api/tournaments?sport=badminton').expect(200)).body.data.map(row => String(row._id));
    assert.ok(badmintonIds.includes(String(badminton._id)));
    assert.ok(badmintonIds.includes(String(legacy._id)), 'documents without a sport count as badminton');
    assert.ok(!badmintonIds.includes(String(pickleball._id)));
  });

  it('gives pickleball categories 11-point defaults and only accepts 11, 15 or 21 point games', async () => {
    const { agent } = await pickleballOrganizer();
    const tournament = (await agent.post('/api/tournaments').send({ ...minTournament, sport: 'pickleball' }).expect(201)).body.data;
    // Pickleball is no longer scored live, so the old live rules (rally scoring, timeouts) are unknown fields.
    await agent.post('/api/tournaments').send({ ...minTournament, pickleballRules: { rallyScoring: true } }).expect(400);

    const base = { type: 'doubles', gender: 'mixed', entryFee: 500, slotLimit: 8, format: 'single_elimination' };
    const category = (await agent.post(`/api/tournaments/${tournament._id}/categories`).send(base).expect(201)).body.data;
    assert.equal(category.stageFormats.knockout.pointsPerGame, 11);
    assert.equal(category.stageFormats.knockout.gamesPerMatch, 1);

    const format = points => ({ pointsPerGame: points, winBy: 2, cap: 99, gamesPerMatch: 3, slotMinutes: 45 });
    await agent.post(`/api/tournaments/${tournament._id}/categories`)
      .send({ ...base, stageFormats: { bracket: format(21), knockout: format(21) } }).expect(201);
    await agent.post(`/api/tournaments/${tournament._id}/categories`)
      .send({ ...base, stageFormats: { bracket: format(31), knockout: format(31) } }).expect(422);
    await agent.patch(`/api/tournaments/${tournament._id}/categories/${category._id}`)
      .send({ stageFormats: { bracket: format(15), knockout: format(12) } }).expect(422);
    const bestOfFive = { ...format(11), gamesPerMatch: 5, slotMinutes: 75 };
    await agent.post(`/api/tournaments/${tournament._id}/categories`)
      .send({ ...base, stageFormats: { bracket: bestOfFive, knockout: bestOfFive } }).expect(201);

    await agent.post(`/api/tournaments/${tournament._id}/categories`).send({ ...base, format: 'double_elimination' }).expect(201);
    const badmintonAgent = (await organizer()).agent;
    const badminton = (await badmintonAgent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    await badmintonAgent.post(`/api/tournaments/${badminton._id}/categories`).send({ ...base, format: 'double_elimination' }).expect(422);
    const badmintonFive = { pointsPerGame: 21, winBy: 2, cap: 30, gamesPerMatch: 5, slotMinutes: 60 };
    await badmintonAgent.post(`/api/tournaments/${badminton._id}/categories`)
      .send({ ...base, stageFormats: { bracket: badmintonFive, knockout: badmintonFive } }).expect(422);
  });

  it('gives organizers the sport from their approved request or the superadmin grant', async () => {
    const { agent: playerAgent, user: player } = await account(['player']);
    await playerAgent.post('/api/organizer-requests')
      .send({ message: 'I run the local pickleball league', sport: 'pickleball' }).expect(403);
    await models.users.updateOne({ _id: player._id }, { $set: { 'profile.verificationStatus': 'verified' } });
    const request = (await playerAgent.post('/api/organizer-requests')
      .send({ message: 'I run the local pickleball league', sport: 'pickleball' }).expect(201)).body.data;
    assert.equal(request.sport, 'pickleball');
    const { agent: staffAgent } = await account(['staff']);
    await staffAgent.patch(`/api/organizer-requests/${request._id}`).send({ status: 'approved' }).expect(200);
    const approved = await models.users.findById(player._id).lean();
    assert.ok(approved.roles.includes('tournament_organizer'));
    assert.equal(approved.organizerSport, 'pickleball');
    const notice = await models.notifications.findOne({ userId: player._id, title: 'Organizer request approved' }).lean();
    assert.equal(notice.actionUrl, '/player/organizer');
    assert.match(notice.message, /pickleball organizer/);
    assert.equal((await playerAgent.post('/api/tournaments').send(minTournament).expect(201)).body.data.sport, 'pickleball');

    const { agent: otherAgent, user: otherUser } = await account(['player']);
    await models.users.updateOne({ _id: otherUser._id }, { $set: { 'profile.verificationStatus': 'verified' } });
    const plain = (await otherAgent.post('/api/organizer-requests').send({ message: 'Badminton club captain' }).expect(201)).body.data;
    assert.equal(plain.sport, 'badminton', 'requests without a sport are for badminton');
    await otherAgent.post('/api/organizer-requests').send({ message: 'Tennis please', sport: 'tennis' }).expect(400);
    const rejected = (await staffAgent.patch(`/api/organizer-requests/${plain._id}`)
      .send({ status: 'rejected', reason: 'Please add your club details' }).expect(200)).body.data;
    assert.equal(rejected.rejectionReason, 'Please add your club details');
    const rejectedUser = await models.users.findById(plain.playerId).lean();
    assert.ok(!rejectedUser.roles.includes('tournament_organizer'), 'rejection grants no role');
    const rejectNotice = await models.notifications.findOne({ userId: plain.playerId, title: 'Organizer request not approved' }).lean();
    assert.match(rejectNotice.message, /Reason: Please add your club details/);
    assert.equal(rejectNotice.actionUrl, '/player/organizer');

    const admin = await account(['superadmin']);
    const granted = await account(['player']);
    const grant = await admin.agent.patch(`/api/admin/users/${granted.user._id}`)
      .send({ roles: ['player', 'tournament_organizer'], organizerSport: 'pickleball', reason: 'Runs the pickleball league' }).expect(200);
    assert.equal(grant.body.data.organizerSport, 'pickleball');
    assert.equal((await models.organizer_requests.findOne({ playerId: granted.user._id }).lean()).sport, 'pickleball');
    await admin.agent.patch(`/api/admin/users/${granted.user._id}`)
      .send({ organizerSport: 'badminton', reason: 'Moved to the badminton events' }).expect(200);
    assert.equal((await granted.agent.post('/api/tournaments').send(minTournament).expect(201)).body.data.sport, 'badminton');
  });

  it('accepts blank contact and payment objects from the create form', async () => {
    const { agent } = await organizer();
    const res = await agent.post('/api/tournaments')
      .send({ ...minTournament, contactPerson: {}, payment: {} }).expect(201);
    assert.equal(res.body.data.contactPerson, undefined);
    assert.equal(res.body.data.payment, undefined);

    const phoneOnly = await agent.post('/api/tournaments')
      .send({ name: 'Phone Only Cup', contactPerson: { phone: '+63 917 000 0000' } }).expect(201);
    assert.equal(phoneOnly.body.data.contactPerson.phone, '+63 917 000 0000');
  });

  it('organizer can list registrations across their tournaments with player names', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const player = await account(['player']);
    const category = await models.tournament_categories.create({ tournamentId: created._id, type: 'singles', gender: 'mens', entryFee: 0, slotLimit: 4, format: 'single_elimination' });
    await models.tournament_registrations.create({
      tournamentId: created._id, categoryId: category._id,
      playerIds: [player.user._id],
      registeredBy: player.user._id,
      submittedBy: player.user._id,
      status: 'under_review',
      paymentStatus: 'unpaid',
      submittedAt: new Date(),
      createdAt: new Date(),
    });

    const res = await agent.get('/api/organizer/registrations').expect(200);
    assert.equal(res.body.meta.total, 1);
    assert.equal(res.body.data[0].tournament.name, 'Test Cup 2026');
    assert.equal(res.body.data[0].players[0].name, 'Test User');

    const filtered = await agent.get(`/api/organizer/registrations?tournamentId=${created._id}`).expect(200);
    assert.equal(filtered.body.data.length, 1);

    const outsider = await account(['tournament_organizer']);
    await outsider.agent.get(`/api/organizer/registrations?tournamentId=${created._id}`).expect(403);
  });

  it('organizer approves under-review entries with a unique code and locks the decision', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const category = (await agent.post(`/api/tournaments/${created._id}/categories`)
      .send({ type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 2, format: 'single_elimination' })
      .expect(201)).body.data;
    const player = await account(['player']);
    const entryFields = {
      tournamentId: created._id, categoryId: category._id,
      playerIds: [player.user._id], registeredBy: player.user._id, submittedBy: player.user._id,
      status: 'under_review', paymentStatus: 'unpaid', submittedAt: new Date(), createdAt: new Date(),
    };
    const entry = await models.tournament_registrations.create(entryFields);

    const approved = await agent.patch(`/api/organizer/registrations/${entry._id}`)
      .send({ action: 'approve' }).expect(200);
    assert.equal(approved.body.data.status, 'approved');
    assert.match(approved.body.data.entryCode, /^ENT-[A-Z2-9]{6}$/);
    assert.equal(approved.body.data.players[0].name, 'Test User');
    assert.equal((await models.users.findById(player.user._id)).profile.idStatus, 'unverified');

    await agent.patch(`/api/organizer/registrations/${entry._id}`).send({ action: 'approve' }).expect(409);
    await agent.patch(`/api/organizer/registrations/${entry._id}`)
      .send({ action: 'reject', rejectionReason: 'other', note: 'Too late' }).expect(409);

    await agent.patch(`/api/organizer/registrations/${(await models.tournament_registrations.create(entryFields))._id}`)
      .send({ action: 'approve' }).expect(200);
    const third = await models.tournament_registrations.create(entryFields);
    const full = await agent.patch(`/api/organizer/registrations/${third._id}`)
      .send({ action: 'approve' }).expect(409);
    assert.equal(full.body.error.code, 'CATEGORY_FULL');

    const outsider = await account(['tournament_organizer']);
    await outsider.agent.patch(`/api/organizer/registrations/${third._id}`)
      .send({ action: 'reject', rejectionReason: 'other', note: 'Not mine' }).expect(403);
  });

  it('player (non-organizer) cannot create a tournament', async () => {
    const { agent } = await account(['player']);
    await agent.post('/api/tournaments').send(minTournament).expect(403);
  });

  it('unauthenticated request cannot create a tournament', async () => {
    await request(app).post('/api/tournaments').send(minTournament).expect(401);
  });

  it('guest tournament list needs no session, validates sport and hides drafts', async () => {
    const { agent } = await organizer();
    await agent.post('/api/tournaments').send(minTournament).expect(201);
    await request(app).get('/api/public/tournaments?sport=tennis').expect(400);
    const listed = (await request(app).get('/api/public/tournaments?sport=badminton').expect(200)).body.data;
    // A fresh tournament is a draft, so guests do not see it.
    assert.deepEqual(listed, []);
  });

  it('organizer can edit a draft tournament', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ venue: 'Eastwood Arena' }).expect(200);
    assert.equal(res.body.data.venue, 'Eastwood Arena');
  });

  it('organizer cannot edit fields on a published (open) tournament', async () => {
    const { agent } = await organizer();
    const fan = await account();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    assert.equal(await models.notifications.countDocuments({ userId: fan.user._id, title: 'New tournament', 'related.tournamentId': created._id }), 1);
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ venue: 'Changed Venue' }).expect(409);
    assert.ok(res.body.error.message.toLowerCase().includes('draft'));
  });

  it('draft->open fails when required fields are missing', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const res = await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(422);
    assert.ok(res.body.error.message.includes('venue'));
  });

  it('refuses to publish a pickleball tournament with no categories, but not a badminton one', async () => {
    const { agent } = await pickleballOrganizer();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    const empty = await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(422);
    assert.equal(empty.body.error.message, 'Add at least one category before publishing');
    assert.equal((await models.tournaments.findById(created._id).lean()).status, 'draft');

    await agent.post(`/api/tournaments/${created._id}/categories`).send(anyCategory).expect(201);
    await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    const { agent: player } = await account(['player']);
    const visible = (await player.get(`/api/tournaments/${created._id}`).expect(200)).body.data;
    assert.equal(visible.sport, 'pickleball');
    assert.equal(visible.categories.length, 1);

    const { agent: badmintonAgent } = await organizer();
    const badminton = (await badmintonAgent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    await badmintonAgent.patch(`/api/tournaments/${badminton._id}`).send({ status: 'open' }).expect(200);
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

  it('published category settings stay editable without invalidating existing entries', async () => {
    const { agent, user } = await organizer();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    const catBody = { type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 4, format: 'round_robin' };
    const cat = (await agent.post(`/api/tournaments/${created._id}/categories`).send(catBody).expect(201)).body.data;
    await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    const path = `/api/tournaments/${created._id}/categories/${cat._id}`;

    // No entries yet: eligibility rules can still change.
    await agent.patch(path).send({ gender: 'mixed' }).expect(200);
    await agent.patch(path).send({ gender: 'mens' }).expect(200);

    await models.tournament_registrations.create([0, 1, 2].map(() => ({
      tournamentId: created._id, categoryId: cat._id, playerIds: [user._id], registeredBy: user._id,
      status: 'active', paymentStatus: 'paid', amount: 500, createdAt: new Date(),
    })));

    const fee = await agent.patch(path).send({ entryFee: 650, levelLabel: 'Open' }).expect(200);
    assert.equal(fee.body.data.entryFee, 650);
    assert.deepEqual(fee.body.meta.changed.sort(), ['entryFee', 'levelLabel']);
    assert.ok(await models.admin_audit.exists({ targetId: cat._id, action: 'category_settings_changed' }));

    // The edit form resends every field; unchanged values and unset-vs-false flags are not changes.
    await agent.patch(path).send({ ...catBody, entryFee: 650, requiresBirthCert: false, citySeparation: false }).expect(200);

    const gender = await agent.patch(path).send({ gender: 'womens' }).expect(409);
    assert.equal(gender.body.error.code, 'CATEGORY_HAS_ENTRIES');
    await agent.patch(path).send({ slotLimit: 2 }).expect(409);
    assert.equal((await agent.patch(path).send({ slotLimit: 8 }).expect(200)).body.data.slotLimit, 8);

    await models.tournament_categories.updateOne({ _id: cat._id }, { $set: { drawStatus: 'locked' } });
    await agent.patch(path).send({ entryFee: 700 }).expect(409);
  });

  it('uploads poster and GCash QR images and saves a payment deadline time', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    const png = await sharp({ create: { width: 64, height: 32, channels: 3, background: 'blue' } }).png().toBuffer();
    const poster = await agent.post(`/api/tournaments/${created._id}/poster`)
      .attach('file', png, { filename: 'poster.png', contentType: 'image/png' }).expect(201);
    assert.equal(poster.body.data.posterUrl, `/api/tournaments/${created._id}/poster/content`);
    await agent.post(`/api/tournaments/${created._id}/poster`)
      .attach('file', png, 'first.png').attach('poster', png, 'second.png')
      .expect(400, { error: { code: 'VALIDATION_ERROR', message: 'Upload one file under the "file" field' } });
    const served = await agent.get(`/api/tournaments/${created._id}/poster/content`).expect(200);
    assert.equal(served.headers['content-type'], 'image/png');
    assert.ok(Buffer.compare(served.body, png) === 0);
    await agent.post(`/api/tournaments/${created._id}/poster`)
      .attach('poster', Buffer.from('not an image'), { filename: 'x.txt', contentType: 'text/plain' }).expect(422);
    const qr = await agent.post(`/api/tournaments/${created._id}/payment-qr`)
      .attach('qr', png, { filename: 'qr.png', contentType: 'image/png' }).expect(201);
    assert.equal(qr.body.data.payment.gcashQrUrl, `/api/tournaments/${created._id}/payment-qr/content`);
    await agent.get(`/api/tournaments/${created._id}/payment-qr/content`).expect(200)
      .expect('Content-Type', 'image/png');
    const deadline = new Date('2026-12-05T15:30:00+08:00').toISOString();
    const patched = await agent.patch(`/api/tournaments/${created._id}`)
      .send({ payment: { paymentDeadline: deadline } }).expect(200);
    assert.equal(new Date(patched.body.data.payment.paymentDeadline).toISOString(), deadline);
  });

  it('archives cancelled or completed tournaments and hides them from default lists', async () => {
    const { agent, user } = await organizer();
    const draft = (await agent.post('/api/tournaments').send(minTournament).expect(201)).body.data;
    await agent.patch(`/api/tournaments/${draft._id}/archive`).send({ archived: true }).expect(409);
    const finished = await models.tournaments.create({
      organizerId: user._id, name: 'Old Cup 2026', status: 'completed',
      startsAt: new Date(), endsAt: new Date(),
    });
    await models.tournament_organizers.create({ tournamentId: finished._id, userId: user._id, role: 'main', status: 'active' });
    const archived = await agent.patch(`/api/tournaments/${finished._id}/archive`).send({ archived: true }).expect(200);
    assert.ok(archived.body.data.archivedAt);
    await agent.patch(`/api/tournaments/${finished._id}/archive`).send({ archived: true }).expect(409);
    assert.equal((await agent.get('/api/tournaments/mine').expect(200)).body.data.map(t => String(t._id)).includes(String(finished._id)), false);
    assert.equal((await agent.get('/api/tournaments/mine?archived=true').expect(200)).body.data.map(t => String(t._id)).includes(String(finished._id)), true);
    const player = await account(['player']);
    assert.equal((await player.agent.get('/api/tournaments').expect(200)).body.data.map(t => String(t._id)).includes(String(finished._id)), false);
    await agent.patch(`/api/tournaments/${finished._id}/archive`).send({ archived: false }).expect(200);
    assert.equal((await player.agent.get('/api/tournaments').expect(200)).body.data.map(t => String(t._id)).includes(String(finished._id)), true);
  });

  it('lets organizers cancel a published category with refunds for paid entries', async () => {
    const { agent } = await organizer();
    const created = (await agent.post('/api/tournaments').send(fullTournament()).expect(201)).body.data;
    const cat = (await agent.post(`/api/tournaments/${created._id}/categories`).send(anyCategory).expect(201)).body.data;
    const cancelPath = `/api/tournaments/${created._id}/categories/${cat._id}/cancel`;
    await agent.patch(cancelPath).send({ reason: 'Too few entries', confirm: true }).expect(409);

    await agent.patch(`/api/tournaments/${created._id}`).send({ status: 'open' }).expect(200);
    const paidUser = await models.users.create({
      email: `paid${Date.now()}@example.com`, passwordHash: hash,
      profile: { firstName: 'Paid', lastName: 'Player', verificationStatus: 'verified' }, roles: ['player'], status: 'active',
    });
    const paid = await models.tournament_registrations.create({
      tournamentId: created._id, categoryId: cat._id, playerIds: [paidUser._id],
      registeredBy: paidUser._id, submittedBy: paidUser._id, status: 'active', paymentStatus: 'paid',
      amount: 500, currency: 'PHP', entryCode: `ENT-CC${Date.now()}`, approvedAt: new Date(),
      paymentDeadline: new Date(Date.now() + 86400000), submittedAt: new Date(), createdAt: new Date(),
    });
    await models.payments.create({
      userId: paidUser._id, type: 'tournament', registrationId: paid._id, amount: 500, currency: 'PHP',
      method: 'gcash', status: 'paid', paidAt: new Date(), createdAt: new Date(),
    });
    const unpaidUser = await models.users.create({
      email: `unpaid${Date.now()}@example.com`, passwordHash: hash,
      profile: { firstName: 'Unpaid', lastName: 'Player', verificationStatus: 'verified' }, roles: ['player'], status: 'active',
    });
    const unpaid = await models.tournament_registrations.create({
      tournamentId: created._id, categoryId: cat._id, playerIds: [unpaidUser._id],
      registeredBy: unpaidUser._id, submittedBy: unpaidUser._id, status: 'approved', paymentStatus: 'unpaid',
      amount: 500, currency: 'PHP', entryCode: `ENT-CU${Date.now()}`, approvedAt: new Date(),
      paymentDeadline: new Date(Date.now() + 86400000), submittedAt: new Date(), createdAt: new Date(),
    });

    const first = await agent.patch(cancelPath).send({ reason: 'Insufficient entries' }).expect(409);
    assert.equal(first.body.error.code, 'CONFIRMATION_REQUIRED');
    assert.equal(first.body.error.details.paidEntries, 1);
    const done = await agent.patch(cancelPath).send({ reason: 'Insufficient entries', confirm: true }).expect(200);
    assert.equal(done.body.data.category.status, 'cancelled');
    assert.equal(done.body.data.cancelledEntries, 2);
    assert.equal(done.body.data.refunds, 1);
    assert.equal((await models.refunds.findOne({ registrationId: paid._id }).lean()).source, 'category_cancelled');
    assert.equal((await models.tournament_registrations.findById(unpaid._id).lean()).status, 'cancelled');
    await agent.patch(cancelPath).send({ reason: 'Again', confirm: true }).expect(409);

    const { agent: playerAgent, user: playerUser } = await account(['player']);
    await models.users.updateOne({ _id: playerUser._id }, { $set: { 'profile.verificationStatus': 'verified' } });
    await models.tournaments.updateOne({ _id: created._id }, { $set: {
      registrationOpensAt: new Date(Date.now() - 86400000), registrationClosesAt: new Date(Date.now() + 86400000),
    } });
    const blocked = await playerAgent.post(`/api/tournaments/${created._id}/entries`).send({ categoryId: String(cat._id) }).expect(409);
    assert.match(blocked.body.error.message, /cancelled/);
  });

  it('main organizer can add a player as co-manager', async () => {
    const { agent } = await organizer();
    const player = await models.users.create({
      email: `coplayer${Date.now()}@example.com`, passwordHash: hash,
      profile: { firstName: 'Co', lastName: 'Player', verificationStatus: 'verified' }, roles: ['player'], status: 'active',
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

  it('filters scheduled tournaments by their ongoing badge while the event is running', async () => {
    const { agent, user } = await account(['player']);
    const now = Date.now();
    const startsAt = new Date(now - 3600_000);
    const endsAt = new Date(now + 3600_000);
    await models.tournaments.create([
      { organizerId: user._id, name: 'Running Cup', status: 'open', startsAt, endsAt },
      { organizerId: user._id, name: 'Running Closed Cup', status: 'closed', startsAt, endsAt },
      { organizerId: user._id, name: 'Upcoming Cup', status: 'open', startsAt: endsAt },
      { organizerId: user._id, name: 'Completed Cup', status: 'completed', startsAt, endsAt },
    ]);

    const ongoing = await agent.get('/api/tournaments?status=ongoing').expect(200);
    assert.deepEqual(new Set(ongoing.body.data.map(item => item.name)), new Set(['Running Cup', 'Running Closed Cup']));
    const open = await agent.get('/api/tournaments?status=open').expect(200);
    assert.deepEqual(open.body.data.map(item => item.name), ['Upcoming Cup']);
    const closed = await agent.get('/api/tournaments?status=closed').expect(200);
    assert.equal(closed.body.meta.total, 0);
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

describe('tournament module — slice 2', () => {
  const DAY = 86400000;

  async function readyPlayer(options = {}) {
    const acct = await account(['player']);
    const birthdate = options.birthdate ?? '1995-05-15';
    const body = {
      firstName: options.firstName ?? 'Test',
      lastName: options.lastName ?? 'Player',
      suffix: options.suffix,
      birthdate,
      sex: options.sex ?? 'male',
      team: options.team ?? 'Smash Club',
      address: COMPLETE_ADDRESS,
    };
    const res = await acct.agent.patch('/api/profile').send(body).expect(200);
    const pdfFile = { filename: 'id.pdf', contentType: 'application/pdf' };
    await acct.agent.post('/api/profile/documents/valid_id')
      .attach('file', Buffer.from('%PDF-1.4 id'), pdfFile).expect(201);
    await acct.agent.post('/api/profile/documents/birth_certificate')
      .attach('file', Buffer.from('%PDF-1.4 birth'), { filename: 'birth.pdf', contentType: 'application/pdf' }).expect(201);
    if (new Date(`${birthdate}T00:00:00.000Z`).getTime() > Date.now() - 18 * 365.25 * 86400000) {
      await acct.agent.post('/api/profile/documents/guardian_id')
        .attach('file', Buffer.from('%PDF-1.4 guardian'), { filename: 'guardian.pdf', contentType: 'application/pdf' }).expect(201);
    }
    await acct.agent.post('/api/profile/verification').send({
      firstName: body.firstName, lastName: body.lastName, middleName: '', suffix: body.suffix ?? '',
      birthdate, sex: body.sex, address: COMPLETE_ADDRESS, phone: '09171234567', team: body.team,
      birthdateConfirmed: true,
    }).expect(201);
    // Approve verification directly: the approval flow itself is covered in verification-queue.test.js.
    // (One admin login per readyPlayer trips the auth rate limiter in tests with several players.)
    const key = identityKey({ firstName: body.firstName, lastName: body.lastName, birthdate: new Date(`${birthdate}T00:00:00.000Z`) });
    await models.users.updateOne({ _id: acct.user._id }, { $set: {
      'profile.verificationStatus': 'verified',
      'profile.tournamentPlayerId': `TP-${new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase()}`,
      'profile.identityKey': key,
      'profile.verificationSubmittedAt': new Date(),
      'profile.verificationDecidedAt': new Date(),
    } });
    acct.profile = res.body.data;
    acct.user = await models.users.findById(acct.user._id);
    return acct;
  }

  async function openTournament(overrides = {}) {
    const organizer = await account(['player', 'tournament_organizer']);
    const now = Date.now();
    const tournament = await models.tournaments.create({
      organizerId: organizer.user._id,
      name: `Open Cup ${new mongoose.Types.ObjectId()}`,
      status: 'open',
      registrationOpensAt: new Date(now - DAY),
      registrationClosesAt: new Date(now + DAY * 8),
      startsAt: new Date(now + DAY * 10),
      endsAt: new Date(now + DAY * 12),
    });
    const category = await models.tournament_categories.create({
      tournamentId: tournament._id,
      type: 'singles',
      gender: 'mens',
      entryFee: 500,
      slotLimit: 16,
      format: 'single_elimination',
      ...overrides,
    });
    return { organizer, tournament, category };
  }

  function entryPath(tournament) {
    return `/api/tournaments/${tournament._id}/entries`;
  }

  it('cascades PSGC address options and stores canonical names only', async () => {
    const { agent } = await account(['player']);
    const regions = await agent.get('/api/profile/address/regions').expect(200);
    assert.ok(regions.body.data.some(region => region.code === '13'));

    const provinces = await agent.get('/api/profile/address/provinces?regionCode=13').expect(200);
    const makatiProvince = provinces.body.data.find(province => province.code === '803');
    assert.equal(makatiProvince.name, 'City of Makati');

    const cities = await agent.get('/api/profile/address/cities?provinceCode=803').expect(200);
    const makatiCity = cities.body.data.find(city => city.code === '80300');
    assert.equal(makatiCity.name, 'City of Makati');

    const barangays = await agent.get('/api/profile/address/barangays?cityCode=80300').expect(200);
    assert.ok(barangays.body.data.some(barangay => barangay.code === '80300001'));

    const res = await agent.patch('/api/profile').send({
      firstName: 'Ana',
      lastName: 'Cruz',
      middleInitial: 'B.',
      birthdate: '2000-01-02',
      sex: 'female',
      phone: '09171234567',
      team: 'Makati Smashers',
      address: {
        regionCode: '13',
        provinceCode: '803',
        cityCode: '80300',
        barangayCode: '80300001',
        regionName: 'Not the official name',
      },
    }).expect(200);
    assert.equal(res.body.data.address.regionName, 'National Capital Region (NCR)');
    assert.equal(res.body.data.address.cityName, 'City of Makati');
    assert.equal(res.body.data.address.barangayName, 'Bangkal');
    assert.equal(res.body.data.idStatus, 'unverified');
    assert.equal(res.body.data.duplicateFlag, false);
    assert.equal(res.body.data.middleInitial, 'B');
    await agent.patch('/api/profile').send({ suffix: 'Junior' }).expect(400);
    await agent.patch('/api/profile').send({ suffix: 'Sr.' }).expect(200);
    const cleared = await agent.patch('/api/profile').send({ suffix: '' }).expect(200);
    assert.equal(cleared.body.data.suffix, '');
    const cleaned = await agent.patch('/api/profile').send({ firstName: '  Ana   Maria ', phone: '+63 917-123-4567', team: '   ' }).expect(200);
    assert.equal(cleaned.body.data.firstName, 'Ana Maria');
    assert.equal(cleaned.body.data.phone, '639171234567');
    assert.equal(cleaned.body.data.team, '');

    const invalid = await agent.patch('/api/profile').send({
      address: { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '99999999' },
    }).expect(422);
    assert.equal(invalid.body.error.code, 'INVALID_ADDRESS');
  });

  it('flags a profile only when a different live player account shares every identity detail', async () => {
    const lastName = `Dup${new mongoose.Types.ObjectId()}`;
    const owner = await account();
    const first = await owner.agent.patch('/api/profile').send({ firstName: 'Rica', lastName, birthdate: '1999-05-06' }).expect(200);
    assert.equal(first.body.data.duplicateFlag, false, 'the account never matches itself');
    // A second device is a new session on the same account, so saving again (unchanged or re-spaced) stays clean.
    const again = await owner.agent.patch('/api/profile').send({ firstName: ' rica ', lastName: lastName.toUpperCase() }).expect(200);
    assert.equal(again.body.data.duplicateFlag, false);

    // The same person's admin account is not a second player identity (#130), in either direction.
    const admin = await account(['superadmin']);
    const adminSave = await admin.agent.patch('/api/profile').send({ firstName: 'Rica', lastName, birthdate: '1999-05-06' }).expect(200);
    assert.equal(adminSave.body.data.duplicateFlag, false);
    const besideAdmin = await owner.agent.patch('/api/profile').send({ firstName: 'Rica' }).expect(200);
    assert.equal(besideAdmin.body.data.duplicateFlag, false, 'an admin account with the same details does not flag a player');
    // Only player-only accounts are compared, so a player who is also staff neither flags nor is flagged.
    const staffPlayer = await account(['player', 'staff']);
    const staffSave = await staffPlayer.agent.patch('/api/profile').send({ firstName: 'Rica', lastName, birthdate: '1999-05-06' }).expect(200);
    assert.equal(staffSave.body.data.duplicateFlag, false);
    const besideStaff = await owner.agent.patch('/api/profile').send({ firstName: 'Rica' }).expect(200);
    assert.equal(besideStaff.body.data.duplicateFlag, false, 'a player+staff account with the same details does not flag a player');

    const other = await account();
    const twin = await other.agent.patch('/api/profile').send({ firstName: 'RICA', lastName, birthdate: '1999-05-06' }).expect(200);
    assert.equal(twin.body.data.duplicateFlag, true, 'a different account with the same details is flagged');

    await models.users.updateOne({ _id: other.user._id }, { $set: { status: 'deleted' } });
    const cleared = await owner.agent.patch('/api/profile').send({ firstName: 'Rica' }).expect(200);
    assert.equal(cleared.body.data.duplicateFlag, false, 'a deleted account is not a duplicate');

    // Every identity field must match: people can share a name and birthday.
    const third = await account();
    const otherInitial = await third.agent.patch('/api/profile').send({ firstName: 'Rica', lastName, middleInitial: 'q', birthdate: '1999-05-06' }).expect(200);
    assert.equal(otherInitial.body.data.duplicateFlag, false, 'a different middle initial is a different person');
    const blankInitial = await third.agent.patch('/api/profile').send({ middleInitial: '', birthdate: '1999-05-06' }).expect(200);
    assert.equal(blankInitial.body.data.duplicateFlag, true, 'a cleared initial compares as blank, and resending the stored birthdate is allowed');
    const otherSuffix = await owner.agent.patch('/api/profile').send({ suffix: 'Jr.' }).expect(200);
    assert.equal(otherSuffix.body.data.duplicateFlag, false, 'a different suffix is a different person');
    const sameSuffix = await owner.agent.patch('/api/profile').send({ suffix: '' }).expect(200);
    assert.equal(sameSuffix.body.data.duplicateFlag, true);
    const otherSex = await third.agent.patch('/api/profile').send({ sex: 'male' }).expect(200);
    assert.equal(otherSex.body.data.duplicateFlag, false, 'a different sex is a different person');
  });

  it('blocks a second verified identity with the same name and birthdate', async () => {
    const first = await readyPlayer({ firstName: 'Jamie', lastName: 'Reyes', birthdate: '1998-03-04' });
    assert.equal(first.user.profile.verificationStatus, 'verified');
    const second = await account(['player']);
    await second.agent.patch('/api/profile').send({
      firstName: 'Jamie', lastName: 'Reyes', birthdate: '1998-03-04', sex: 'female', address: COMPLETE_ADDRESS,
    }).expect(200);
    await second.agent.post('/api/profile/documents/valid_id')
      .attach('file', Buffer.from('%PDF-1.4 id'), { filename: 'id.pdf', contentType: 'application/pdf' }).expect(201);
    await second.agent.post('/api/profile/documents/birth_certificate')
      .attach('file', Buffer.from('%PDF-1.4 birth'), { filename: 'birth.pdf', contentType: 'application/pdf' }).expect(201);
    // Same normalized name and birthdate as a verified player: blocked without revealing the other account.
    // Middle names and suffixes are ignored by the identity key.
    const clash = await second.agent.post('/api/profile/verification').send({
      firstName: 'jamie', lastName: 'Reyes', middleName: 'Different', suffix: 'Jr.', birthdate: '1998-03-04',
      sex: 'female', address: COMPLETE_ADDRESS, phone: '09171234567', birthdateConfirmed: true,
    }).expect(409);
    assert.equal(clash.body.error.code, 'IDENTITY_TAKEN');
    assert.match(clash.body.error.message, /Log in/i);

    const refreshed = await second.agent.get('/api/profile').expect(200);
    assert.equal(refreshed.body.data.profile.verificationStatus, 'none');
  });

  it('keeps uploaded player documents private and only serves signed owner links', async () => {
    const owner = await account(['player']);
    const other = await account(['player']);

    const uploaded = await owner.agent.post('/api/profile/documents/valid_id')
      .attach('file', Buffer.from('%PDF-1.4 test document'), { filename: 'valid-id.pdf', contentType: 'application/pdf' })
      .expect(201);
    assert.equal(uploaded.body.data.kind, 'valid_id');
    assert.equal(uploaded.body.data.fileId, undefined);

    const listed = await owner.agent.get('/api/profile/documents').expect(200);
    assert.equal(listed.body.data.length, 1);
    assert.equal(listed.body.data[0].kind, 'valid_id');
    assert.equal(listed.body.data[0].fileId, undefined);

    const signed = await owner.agent.get('/api/profile/documents/valid_id/url').expect(200);
    assert.match(signed.body.data.url, /\/content\?token=/);
    await owner.agent.get(signed.body.data.url).expect(200);
    await other.agent.get(signed.body.data.url).expect(404);

    await owner.agent.post('/api/profile/documents/guardian_id')
      .attach('file', Buffer.from('not allowed'), { filename: 'note.txt', contentType: 'text/plain' })
      .expect(422);
  });

  it('submits a singles entry, sends it to review, and exposes category slots', async () => {
    const { tournament, category } = await openTournament({ slotLimit: 1 });
    const player = await readyPlayer();
    const created = await player.agent.post(entryPath(tournament))
      .send({ categoryId: String(category._id), teamName: 'Team Alpha' }).expect(201);
    assert.equal(created.body.data.status, 'under_review');
    assert.equal(created.body.data.partner, null);
    assert.equal(created.body.data.teamName, 'Team Alpha');
    assert.equal(created.body.data.amount, 500);

    const detail = await player.agent.get(`/api/tournaments/${tournament._id}`).expect(200);
    assert.equal(detail.body.data.registrationOpen, true);
    assert.equal(detail.body.data.categories[0].entryCount, 0);
    assert.equal(detail.body.data.categories[0].slotsRemaining, 1);

    const filler = await readyPlayer({ firstName: 'Filler' });
    const heldSlot = await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id,
      playerIds: [filler.user._id], registeredBy: filler.user._id,
      submittedBy: filler.user._id, status: 'approved', paymentStatus: 'unpaid',
    });
    const fullDetail = await player.agent.get(`/api/tournaments/${tournament._id}`).expect(200);
    assert.equal(fullDetail.body.data.registrationOpen, false);
    assert.equal(fullDetail.body.data.categories[0].entryCount, 1);
    assert.equal(fullDetail.body.data.categories[0].slotsRemaining, 0);

    const late = await readyPlayer({ firstName: 'Late' });
    const full = await late.agent.post(entryPath(tournament)).send({ categoryId: String(category._id) }).expect(409);
    assert.equal(full.body.error.code, 'CATEGORY_FULL');

    await models.tournament_registrations.updateOne({ _id: heldSlot._id }, { $set: { paymentDeadline: new Date(Date.now() - 1000) } });
    const available = await late.agent.get(`/api/tournaments/${tournament._id}`).expect(200);
    assert.equal(available.body.data.registrationOpen, true);
    assert.equal(available.body.data.categories[0].slotsRemaining, 1);
    const next = await late.agent.post(entryPath(tournament)).send({ categoryId: String(category._id) }).expect(201);
    assert.equal(next.body.data.status, 'under_review');
  });

  it('blocks unverified accounts and duplicate entries', async () => {
    const { tournament, category } = await openTournament();
    const incomplete = await account(['player']);
    const verificationBlock = await incomplete.agent.post(entryPath(tournament)).send({ categoryId: String(category._id) }).expect(403);
    assert.equal(verificationBlock.body.error.code, 'VERIFICATION_REQUIRED');

    const player = await readyPlayer();
    await player.agent.post(entryPath(tournament)).send({ categoryId: String(category._id) }).expect(201);
    const duplicate = await player.agent.post(entryPath(tournament)).send({ categoryId: String(category._id) }).expect(409);
    assert.equal(duplicate.body.error.code, 'DUPLICATE_ENTRY');
  });

  it('requires verification (with address and documents) before entering', async () => {
    const basics = { firstName: 'Gap', lastName: 'Profile', birthdate: '1995-05-15', sex: 'male' };

    const noAddress = await account(['player']);
    await noAddress.agent.patch('/api/profile').send(basics).expect(200);
    await noAddress.agent.post('/api/profile/verification').send({
      ...basics, middleName: '', suffix: '', phone: '09171234567', team: '', birthdateConfirmed: true,
    }).expect(400);

    const noId = await account(['player']);
    await noId.agent.patch('/api/profile').send({ ...basics, address: COMPLETE_ADDRESS }).expect(200);
    const idBlock = await noId.agent.post('/api/profile/verification').send({
      ...basics, middleName: '', suffix: '', address: COMPLETE_ADDRESS, phone: '09171234567', team: '', birthdateConfirmed: true,
    }).expect(422);
    assert.equal(idBlock.body.error.code, 'MISSING_DOCUMENT');
    assert.match(idBlock.body.error.message, /valid_id/);

    await noId.agent.post('/api/profile/documents/valid_id').attach('file', Buffer.from('%PDF-1.4 id'), { filename: 'id.pdf', contentType: 'application/pdf' }).expect(201);
    await noId.agent.post('/api/profile/documents/birth_certificate').attach('file', Buffer.from('%PDF-1.4 birth'), { filename: 'birth.pdf', contentType: 'application/pdf' }).expect(201);
    const { tournament, category } = await openTournament();
    const gated = await noId.agent.post(entryPath(tournament)).send({ categoryId: String(category._id) }).expect(403);
    assert.equal(gated.body.error.code, 'VERIFICATION_REQUIRED');
    await noId.agent.post('/api/profile/verification').send({
      ...basics, middleName: '', suffix: '', address: COMPLETE_ADDRESS, phone: '09171234567', team: '', birthdateConfirmed: true,
    }).expect(201);
    const admin = await account(['superadmin']);
    const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    const target = queue.body.data.find(item => item.email === noId.user.email);
    await admin.agent.post(`/api/staff/verifications/${target.id}/decision`).send({ action: 'approve' }).expect(200);
    const noTeam = await noId.agent.post(entryPath(tournament)).send({ categoryId: String(category._id) }).expect(201);
    assert.equal(noTeam.body.data.teamName, 'None');
  });

  it('enforces sex and age-group eligibility', async () => {
    const { tournament: womens, category: womensCategory } = await openTournament({ gender: 'womens' });
    const male = await readyPlayer({ sex: 'male' });
    const sexBlock = await male.agent.post(entryPath(womens)).send({ categoryId: String(womensCategory._id) }).expect(409);
    assert.equal(sexBlock.body.error.code, 'INELIGIBLE');

    const { tournament: juniors, category: juniorCategory } = await openTournament({ ageGroup: 'U-18' });
    const adult = await readyPlayer({ birthdate: '1990-01-01' });
    const ageBlock = await adult.agent.post(entryPath(juniors)).send({ categoryId: String(juniorCategory._id) }).expect(409);
    assert.equal(ageBlock.body.error.code, 'INELIGIBLE');
  });

  it('rejects entries after registration closes', async () => {
    const closed = await openTournament();
    await models.tournaments.updateOne({ _id: closed.tournament._id }, { $set: { registrationClosesAt: new Date(Date.now() - DAY) } });
    const player = await readyPlayer();
    const closedBlock = await player.agent.post(entryPath(closed.tournament))
      .send({ categoryId: String(closed.category._id) }).expect(409);
    assert.equal(closedBlock.body.error.code, 'REGISTRATION_CLOSED');
  });

  it('requires guardian ID and birth certificate for under-age verification', async () => {
    const { tournament, category } = await openTournament({ ageGroup: 'U-18', requiresBirthCert: true });
    const minor = await account(['player']);
    await minor.agent.patch('/api/profile').send({
      firstName: 'Young', lastName: 'Player', birthdate: '2012-05-10', sex: 'male', address: COMPLETE_ADDRESS,
    }).expect(200);
    await minor.agent.post('/api/profile/documents/valid_id')
      .attach('file', Buffer.from('%PDF-1.4 id'), { filename: 'id.pdf', contentType: 'application/pdf' }).expect(201);
    await minor.agent.post('/api/profile/documents/birth_certificate')
      .attach('file', Buffer.from('%PDF-1.4 birth'), { filename: 'birth.pdf', contentType: 'application/pdf' }).expect(201);
    const missingGuardian = await minor.agent.post('/api/profile/verification').send({
      firstName: 'Young', lastName: 'Player', birthdate: '2012-05-10', sex: 'male',
      address: COMPLETE_ADDRESS, phone: '09171234567', birthdateConfirmed: true,
    }).expect(422);
    assert.match(missingGuardian.body.error.message, /guardian_id/);

    await minor.agent.post('/api/profile/documents/guardian_id')
      .attach('file', Buffer.from('%PDF-1.4 guardian'), { filename: 'guardian.pdf', contentType: 'application/pdf' })
      .expect(201);
    await minor.agent.post('/api/profile/verification').send({
      firstName: 'Young', lastName: 'Player', birthdate: '2012-05-10', sex: 'male',
      address: COMPLETE_ADDRESS, phone: '09171234567', birthdateConfirmed: true,
    }).expect(201);
    const admin = await account(['superadmin']);
    const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    const target = queue.body.data.find(item => item.email === minor.user.email);
    await admin.agent.post(`/api/staff/verifications/${target.id}/decision`).send({ action: 'approve' }).expect(200);
    const created = await minor.agent.post(entryPath(tournament)).send({ categoryId: String(category._id) }).expect(201);
    assert.equal(created.body.data.status, 'under_review');
  });

  it('invites a partner, lets them accept, and only the submitter can cancel', async () => {
    const { tournament, category } = await openTournament({ type: 'doubles', gender: 'mixed', slotLimit: 8 });
    const submitter = await readyPlayer({ firstName: 'Mika', suffix: 'III', sex: 'female' });
    const partner = await readyPlayer({ firstName: 'Paolo', sex: 'male' });

    const self = await submitter.agent.post(entryPath(tournament))
      .send({ categoryId: String(category._id), partnerId: String(submitter.user._id) }).expect(409);
    assert.equal(self.body.error.code, 'ENTRY_BLOCKED');

    const created = await submitter.agent.post(entryPath(tournament))
      .send({ categoryId: String(category._id), partnerId: String(partner.user._id) }).expect(201);
    assert.equal(created.body.data.status, 'pending_partner');
    assert.equal(created.body.data.partner.status, 'pending');
    assert.equal(await models.notifications.countDocuments({ userId: partner.user._id, type: 'tournament', title: 'Doubles partner invite' }), 1);

    const notices = await partner.agent.get('/api/notifications').expect(200);
    const notice = notices.body.data.find(item => item.title === 'Doubles partner invite');
    assert.match(notice.message, /Mika Player III/);
    assert.equal(notice.actionUrl, '/player/entries');
    assert.equal(notice.related.registrationId, created.body.data._id);
    const invite = await partner.agent.get('/api/entries/mine').query({ entryId: notice.related.registrationId }).expect(200);
    const missing = await partner.agent.get('/api/entries/mine').query({ entryId: '000000000000000000000000' }).expect(200);
    assert.deepEqual(missing.body.data, []);
    const pending = invite.body.data.find(entry => entry._id === created.body.data._id);
    assert.ok(pending.players.some(p => p.name === 'Mika Player III'));
    assert.equal(pending.canRespond, true);
    assert.equal(pending.canCancel, false);

    const accepted = await partner.agent.patch(`/api/entries/${created.body.data._id}/partner`)
      .send({ action: 'accept' }).expect(200);
    assert.equal(accepted.body.data.status, 'under_review');
    assert.equal(accepted.body.data.partner.status, 'accepted');
    // Doubles partners can also cancel or withdraw an entry, not just the submitter.
    const partnerCancelled = await partner.agent.patch(`/api/entries/${created.body.data._id}/cancel`)
      .send({ reason: 'cannot_attend' }).expect(200);
    assert.equal(partnerCancelled.body.data.status, 'cancelled');

    const retry = await submitter.agent.post(entryPath(tournament))
      .send({ categoryId: String(category._id), partnerId: String(partner.user._id) }).expect(201);
    await partner.agent.patch(`/api/entries/${retry.body.data._id}/partner`).send({ action: 'accept' }).expect(200);

    await submitter.agent.patch(`/api/entries/${retry.body.data._id}/cancel`).send({ reason: 'other' }).expect(400);
    const cancelled = await submitter.agent.patch(`/api/entries/${retry.body.data._id}/cancel`)
      .send({ reason: 'schedule_conflict' }).expect(200);
    assert.equal(cancelled.body.data.canCancel, false);
    assert.equal(cancelled.body.data.status, 'cancelled');
    assert.equal(await models.notifications.countDocuments({ userId: submitter.user._id, type: 'tournament', title: /Partner invite accepted/ }), 2);
  });

  it('cancels a doubles entry when the invite is declined or expires', async () => {
    const { tournament, category } = await openTournament({ type: 'doubles', gender: 'mixed', slotLimit: 8 });
    const submitter = await readyPlayer({ firstName: 'Lia', sex: 'female' });
    const partner = await readyPlayer({ firstName: 'Noel', sex: 'male' });
    const created = await submitter.agent.post(entryPath(tournament))
      .send({ categoryId: String(category._id), partnerId: String(partner.user._id) }).expect(201);
    const declined = await partner.agent.patch(`/api/entries/${created.body.data._id}/partner`)
      .send({ action: 'decline' }).expect(200);
    assert.equal(declined.body.data.status, 'cancelled');
    assert.equal(declined.body.data.partner.status, 'declined');

    const secondPartner = await readyPlayer({ firstName: 'Rina', sex: 'female' });
    const secondSubmitter = await readyPlayer({ firstName: 'Tomas', sex: 'male' });
    const expiring = await secondSubmitter.agent.post(entryPath(tournament))
      .send({ categoryId: String(category._id), partnerId: String(secondPartner.user._id) }).expect(201);
    await models.tournament_registrations.updateOne(
      { _id: expiring.body.data._id },
      { $set: { partnerExpiresAt: new Date(Date.now() - 60000) } },
    );
    const afterExpiry = await secondPartner.agent.get('/api/entries/mine').expect(200);
    const expired = afterExpiry.body.data.find(entry => entry._id === expiring.body.data._id);
    assert.equal(expired.status, 'cancelled');
    assert.equal(expired.partner.status, 'expired');
    assert.equal(await models.notifications.countDocuments({ userId: secondSubmitter.user._id, title: /expired/ }), 1);
  });

  it('supports singles and doubles categories in the same tournament', async () => {
    const { tournament, category: singles } = await openTournament({ type: 'singles', gender: 'mens' });
    const doubles = await models.tournament_categories.create({
      tournamentId: tournament._id, type: 'doubles', gender: 'mixed',
      entryFee: 800, slotLimit: 8, format: 'single_elimination',
    });
    const player = await readyPlayer({ firstName: 'Both', sex: 'male' });
    const partner = await readyPlayer({ firstName: 'Events', sex: 'female' });

    const singlesEntry = await player.agent.post(entryPath(tournament))
      .send({ categoryId: String(singles._id) }).expect(201);
    assert.equal(singlesEntry.body.data.categoryId, String(singles._id));

    const doublesEntry = await player.agent.post(entryPath(tournament))
      .send({ categoryId: String(doubles._id), partnerId: String(partner.user._id) }).expect(201);
    assert.equal(doublesEntry.body.data.categoryId, String(doubles._id));
    assert.equal(doublesEntry.body.data.status, 'pending_partner');

    const detail = await player.agent.get(`/api/tournaments/${tournament._id}`).expect(200);
    assert.deepEqual(detail.body.data.categories.map(category => category.type).sort(), ['doubles', 'singles']);
  });

  it('searches partner accounts and hides the current player', async () => {
    const searcher = await readyPlayer({ firstName: 'Search', lastName: 'Me' });
    const found = await readyPlayer({ firstName: 'Searchable', lastName: 'Partner', suffix: 'Jr.' });
    const exact = await searcher.agent.get('/api/players/partner-search').query({ q: 'Searchable Partner Jr.' }).expect(200);
    assert.deepEqual(exact.body.data.map(player => player.name), ['Searchable Partner Jr.']);
    const res = await searcher.agent.get('/api/players/partner-search?q=Search').expect(200);
    assert.ok(res.body.data.some(player => player.id === String(found.user._id)));
    assert.ok(res.body.data.every(player => player.id !== String(searcher.user._id)));
  });
});

describe('tournament module — slice 3 (review, documents, cancellation)', () => {
  const DAY = 86400000;

  async function readyPlayer(options = {}) {
    const acct = await account(['player']);
    const birthdate = options.birthdate ?? '1995-05-15';
    const res = await acct.agent.patch('/api/profile').send({
      firstName: options.firstName ?? 'Review', lastName: options.lastName ?? 'Player',
      suffix: options.suffix,
      birthdate, sex: options.sex ?? 'male', team: 'Smash Club',
      address: COMPLETE_ADDRESS,
    }).expect(200);
    await acct.agent.post('/api/profile/documents/valid_id')
      .attach('file', Buffer.from('%PDF-1.4 id'), { filename: 'id.pdf', contentType: 'application/pdf' }).expect(201);
    await acct.agent.post('/api/profile/documents/birth_certificate')
      .attach('file', Buffer.from('%PDF-1.4 birth'), { filename: 'birth.pdf', contentType: 'application/pdf' }).expect(201);
    if (new Date(`${birthdate}T00:00:00.000Z`).getTime() > Date.now() - 18 * 365.25 * 86400000) {
      await acct.agent.post('/api/profile/documents/guardian_id')
        .attach('file', Buffer.from('%PDF-1.4 guardian'), { filename: 'guardian.pdf', contentType: 'application/pdf' }).expect(201);
    }
    await acct.agent.post('/api/profile/verification').send({
      firstName: options.firstName ?? 'Review', lastName: options.lastName ?? 'Player',
      middleName: '', suffix: options.suffix ?? '', birthdate, sex: options.sex ?? 'male',
      address: COMPLETE_ADDRESS, phone: '09171234567', team: 'Smash Club', birthdateConfirmed: true,
    }).expect(201);
    // Approve verification directly: the approval flow itself is covered in verification-queue.test.js.
    const key = identityKey({ firstName: options.firstName ?? 'Review', lastName: options.lastName ?? 'Player', birthdate: new Date(`${birthdate}T00:00:00.000Z`) });
    await models.users.updateOne({ _id: acct.user._id }, { $set: {
      'profile.verificationStatus': 'verified',
      'profile.tournamentPlayerId': `TP-${new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase()}`,
      'profile.identityKey': key,
      'profile.verificationSubmittedAt': new Date(),
      'profile.verificationDecidedAt': new Date(),
    } });
    acct.profile = res.body.data;
    acct.user = await models.users.findById(acct.user._id);
    return acct;
  }

  /** Open tournament managed by `organizer` (linked as main organizer), with one under-review entry. */
  async function reviewFixture(options = {}) {
    const organizer = await account(['player', 'tournament_organizer']);
    const now = Date.now();
    const tournament = await models.tournaments.create({
      organizerId: organizer.user._id, name: `Review Cup ${new mongoose.Types.ObjectId()}`,
      status: 'open', registrationOpensAt: new Date(now - DAY), registrationClosesAt: new Date(now + DAY * 8),
      startsAt: new Date(now + DAY * 10), endsAt: new Date(now + DAY * 12),
      perPlayerCategoryLimit: 2,
      payment: {
        gcashQrUrl: 'https://example.com/gcash.png', bankDetails: 'BDO 0012 3456 789',
        paymentDeadline: new Date(now + DAY * 9), refundPolicyText: 'Refunds only before the withdrawal cutoff.',
      },
      contactPerson: { name: 'Coach Dela Cruz', phone: '+63 917 000 0000', email: 'coach@example.com' },
    });
    await models.tournament_organizers.create({
      tournamentId: tournament._id, userId: organizer.user._id, role: 'main', status: 'active',
    });
    const category = await models.tournament_categories.create({
      tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 500,
      slotLimit: 16, format: 'single_elimination',
    });
    const player = await readyPlayer(options.player ?? {});
    const entry = await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id,
      playerIds: [player.user._id], registeredBy: player.user._id, submittedBy: player.user._id,
      status: 'under_review', paymentStatus: 'unpaid', amount: 500, currency: 'PHP',
      teamName: 'Smash Club', submittedAt: new Date(), createdAt: new Date(),
    });
    return { organizer, tournament, category, player, entry };
  }

  it('limits private picture links to the viewer and current registration access and audits reads', async () => {
    const { organizer, player, entry, tournament } = await reviewFixture({ player: { suffix: 'III' } });
    const stranger = await account(['player', 'tournament_organizer']);
    const admin = await account(['superadmin']);
    const base = `/api/profile/pictures/${player.user._id}`;
    const picture = await sharp({ create: { width: 100, height: 50, channels: 3, background: 'red' } })
      .jpeg().withExif({ IFD0: { Artist: 'Private Artist' }, IFD3: { GPSLatitudeRef: 'N' } }).toBuffer();
    assert.ok((await sharp(picture).metadata()).exif);
    assert.equal((await player.agent.get(base + '/url').expect(200)).body.data, null);
    await player.agent.post(base).attach('file', picture, 'private.jpg').expect(200, { data: { hasPicture: true } });
    const own = (await player.agent.get(base + '/url?size=full').expect(200)).body.data;
    assert.ok(new Date(own.expiresAt) - Date.now() <= 300000);
    const storedPicture = await models.users.findById(player.user._id).select('+profilePicture').lean();
    const expired = signedDocumentToken(config, {
      userId: `picture:${player.user._id}:${player.user._id}::full`, documentId: storedPicture.profilePicture.full, ttlSeconds: -1,
    });
    await player.agent.get(base + '/content?size=full&token=' + expired.token).expect(403);
    const image = await player.agent.get('/api' + own.path).expect(200).expect('Cache-Control', 'private, no-store');
    const meta = await sharp(image.body).metadata();
    assert.deepEqual([meta.width, meta.height, meta.format, meta.exif, meta.xmp], [512, 512, 'jpeg', undefined, undefined]);
    const review = base + '/url?entryId=' + entry._id;
    await stranger.agent.get(review).expect(403);
    await models.tournament_registrations.updateOne({ _id: entry._id }, { $set: { partnerId: player.user._id, partnerStatus: 'pending' } });
    await organizer.agent.get(review).expect(403);
    await models.tournament_registrations.updateOne({ _id: entry._id }, { $unset: { partnerId: 1, partnerStatus: 1 } });
    await stranger.agent.get('/api' + own.path).expect(403);
    await organizer.agent.get(base + '/url').expect(403);
    const link = (await organizer.agent.get(review).expect(200)).body.data.path;
    await organizer.agent.get('/api' + link.replace('size=thumb', 'size=full')).expect(403);
    await organizer.agent.get('/api' + link.replace('token=', 'token=0.')).expect(403);
    await admin.agent.get('/api' + link).expect(403);
    const thumb = await organizer.agent.get('/api' + link).expect(200);
    assert.equal((await sharp(thumb.body).metadata()).width, 96);
    // A thumbnail in a list is not audited; opening the full picture is.
    assert.equal(await models.admin_audit.countDocuments({ action: 'profile_picture_viewed', actorId: organizer.user._id, targetId: player.user._id }), 0);
    const fullLink = (await organizer.agent.get(base + '/url?size=full&entryId=' + entry._id).expect(200)).body.data.path;
    await organizer.agent.get('/api' + fullLink).expect(200);
    assert.equal(await models.admin_audit.countDocuments({ action: 'profile_picture_viewed', actorId: organizer.user._id, targetId: player.user._id }), 1);
    const adminLink = (await admin.agent.get(base + '/url').expect(200)).body.data.path;
    await admin.agent.get('/api' + adminLink).expect(200);
    await admin.agent.delete(base).send({}).expect(403);
    const details = await organizer.agent.get(`/api/organizer/registrations/${entry._id}`).expect(200);
    assert.equal(details.body.data.players[0].name, 'Review Player III');
    assert.equal(details.body.data.players[0].verificationStatus, 'verified');
    assert.match(details.body.data.players[0].tournamentPlayerId, /^TP-/);
    const results = await stranger.agent.get('/api/players/partner-search?q=Review').expect(200);
    assert.doesNotMatch(JSON.stringify(results.body), /profilePicture|pictureUrl|avatarUrl|\/content\?|private\.jpg/i);
    await models.tournament_organizers.updateOne({ tournamentId: tournament._id, userId: organizer.user._id }, { $set: { status: 'revoked' } });
    await organizer.agent.get('/api' + link).expect(403);
    await player.agent.delete(base).send({}).expect(200, { data: { hasPicture: false } });
    await player.agent.get('/api' + own.path).expect(403);
  });

  it('approve issues a code, snapshots the deadline, and emails the letter; reject needs a preset reason', async () => {
    const { organizer, entry, player, tournament } = await reviewFixture({ player: { suffix: 'IV' } });
    devOutbox.length = 0;

    const approved = await organizer.agent.patch(`/api/organizer/registrations/${entry._id}`)
      .send({ action: 'approve' }).expect(200);
    assert.match(approved.body.data.entryCode, /^ENT-[A-Z2-9]{6}$/);
    assert.equal(new Date(approved.body.data.paymentDeadline).getTime(), tournament.payment.paymentDeadline.getTime());

    const letter = devOutbox.find(mail => mail.to === player.user.email);
    assert.ok(letter, 'approval letter should be queued in dev mode');
    assert.match(letter.subject, /Entry approved/);
    assert.match(letter.textContent, /Review Player IV/);
    assert.doesNotMatch(JSON.stringify(letter), /profile.pictures|avatarUrl|data:image/i);
    assert.match(letter.textContent, new RegExp(approved.body.data.entryCode));
    assert.match(letter.textContent, /GCash QR: available in My entries/);
    assert.match(letter.textContent, /Sign in to ShuddleArena to proceed/);
    assert.doesNotMatch(letter.textContent, /https?:\/\/|\/player\//);
    assert.match(letter.textContent, /Refund policy: Refunds only before the withdrawal cutoff/);
    assert.match(letter.textContent, /Contact person: Coach Dela Cruz/);
    assert.doesNotMatch(letter.textContent, /\/documents\//);

    const second = await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: entry.categoryId, playerIds: [(await readyPlayer({ firstName: 'Second' })).user._id],
      registeredBy: player.user._id, submittedBy: player.user._id, status: 'under_review',
      paymentStatus: 'unpaid', submittedAt: new Date(), createdAt: new Date(),
    });
    await organizer.agent.patch(`/api/organizer/registrations/${second._id}`)
      .send({ action: 'reject' }).expect(400);
    await organizer.agent.patch(`/api/organizer/registrations/${second._id}`)
      .send({ action: 'reject', rejectionReason: 'id_unclear' }).expect(400);
    await organizer.agent.patch(`/api/organizer/registrations/${second._id}`)
      .send({ action: 'reject', rejectionReason: 'other' }).expect(400);
    const stillUnderReview = await models.tournament_registrations.findById(second._id).lean();
    assert.equal(stillUnderReview.status, 'under_review');
  });

  it('rejects ID document reasons for verified players and keeps eligibility reasons', async () => {
    const { organizer, entry, player } = await reviewFixture();
    const other = await readyPlayer({ firstName: 'Other' });
    await models.tournament_registrations.updateOne({ _id: entry._id }, {
      $set: { playerIds: [player.user._id, other.user._id], partnerId: other.user._id, partnerStatus: 'accepted' },
    });
    const stranger = await readyPlayer({ firstName: 'Stranger' });

    await organizer.agent.patch(`/api/organizer/registrations/${entry._id}`)
      .send({ action: 'reject', rejectionReason: 'id_unclear', playerId: String(stranger.user._id) }).expect(422);

    // Verified Tournament Players can no longer be rejected for ID documents.
    const verifiedDocReject = await organizer.agent.patch(`/api/organizer/registrations/${entry._id}`)
      .send({ action: 'reject', rejectionReason: 'id_unclear', playerId: String(player.user._id), note: 'Photo is blurry' })
      .expect(422);
    assert.equal(verifiedDocReject.body.error.code, 'DOCUMENT_VERIFIED');

    // Eligibility reasons still work.
    const rejected = await organizer.agent.patch(`/api/organizer/registrations/${entry._id}`)
      .send({ action: 'reject', rejectionReason: 'level_too_high', note: 'Level too high for this category' })
      .expect(200);
    assert.equal(rejected.body.data.status, 'rejected');
    assert.equal(rejected.body.data.entryCode, undefined);

    const rejectedUser = await models.users.findById(player.user._id).lean();
    const untouched = await models.users.findById(other.user._id).lean();
    assert.equal(rejectedUser.profile.idStatus, 'unverified');
    assert.equal(untouched.profile.idStatus, 'unverified');
    assert.equal(rejectedUser.profile.verificationStatus, 'verified');

    const letter = devOutbox.find(mail => mail.to === player.user.email);
    assert.match(letter.textContent, /Reason: Level too high/);

    await organizer.agent.patch(`/api/organizer/registrations/${entry._id}`)
      .send({ action: 'approve' }).expect(409);
  });

  it('shows the review payload with flags, documents, and read-only decisions', async () => {
    const { organizer, entry } = await reviewFixture();

    const detail = await organizer.agent.get(`/api/organizer/registrations/${entry._id}`).expect(200);
    const [reviewed] = detail.body.data.players;
    assert.equal(reviewed.documents.length, 2);
    assert.deepEqual(reviewed.documents.map(document => document.kind).sort(), ['birth_certificate', 'valid_id']);
    assert.equal(reviewed.documents[0].id === undefined, false);
    assert.equal(reviewed.documents[0].fileId, undefined);
    assert.deepEqual(reviewed.missingDocuments, []);
    assert.equal(detail.body.data.flags.previousWins, undefined);
    assert.equal(detail.body.data.flags.partnerConfirmed, true);

    await organizer.agent.patch(`/api/organizer/registrations/${entry._id}`).send({ action: 'approve' }).expect(200);
    const locked = await organizer.agent.get(`/api/organizer/registrations/${entry._id}`).expect(200);
    assert.equal(locked.body.data.decision.status, 'approved');
    assert.match(locked.body.data.decision.entryCode, /^ENT-/);
    assert.equal(locked.body.data.decision.by.id, String(organizer.user._id));
  });

  it('serves private documents only to managers of that entry, with a manager-scoped audited link', async () => {
    const { organizer, entry, player } = await reviewFixture();
    const uploaded = await models.player_documents.findOne({ userId: player.user._id, kind: 'valid_id' }).lean();
    assert.equal(uploaded.kind, 'valid_id');
    const documentId = (await models.player_documents.findOne({ userId: player.user._id }).lean())._id;

    const signed = await organizer.agent.get(`/api/organizer/registrations/${entry._id}/documents/${documentId}/url`).expect(200);
    assert.match(signed.body.data.url, /\/content\?token=/);
    await organizer.agent.get(signed.body.data.url).expect(200);

    const outsider = await account(['tournament_organizer']);
    await outsider.agent.get(`/api/organizer/registrations/${entry._id}/documents/${documentId}/url`).expect(403);
    await outsider.agent.get(signed.body.data.url).expect(403);

    const ownerLink = await player.agent.get('/api/profile/documents/valid_id/url').expect(200);
    await organizer.agent.get(`/api/organizer/registrations/${entry._id}/documents/${documentId}/content?token=${encodeURIComponent(ownerLink.body.data.url.split('token=')[1])}`)
      .expect(403);

    await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(await models.admin_audit.countDocuments({ action: 'document_viewed', actorId: organizer.user._id }) >= 1);
  });

  it('keeps pending partner invites out of the review list but counts them', async () => {
    const { organizer, tournament, category } = await reviewFixture();
    const submitter = await readyPlayer({ firstName: 'Sub' });
    const partner = await readyPlayer({ firstName: 'Par' });
    await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id,
      playerIds: [submitter.user._id, partner.user._id], registeredBy: submitter.user._id,
      submittedBy: submitter.user._id, partnerId: partner.user._id, partnerStatus: 'pending',
      partnerExpiresAt: new Date(Date.now() + DAY), status: 'pending_partner',
      paymentStatus: 'unpaid', submittedAt: new Date(), createdAt: new Date(),
    });
    const list = await organizer.agent.get('/api/organizer/registrations').expect(200);
    assert.equal(list.body.data.some(entry => entry.status === 'pending_partner'), false);
    assert.equal(list.body.meta.pendingPartnerCount, 1);
  });

  it('lets a player cancel an unpaid approved entry, notifies managers, and blocks paid cancellations', async () => {
    const { organizer, entry, player } = await reviewFixture();
    await organizer.agent.patch(`/api/organizer/registrations/${entry._id}`).send({ action: 'approve' }).expect(200);

    const cancelled = await player.agent.patch(`/api/entries/${entry._id}/cancel`)
      .send({ reason: 'injury_illness' }).expect(200);
    assert.equal(cancelled.body.data.status, 'cancelled');
    assert.equal(cancelled.body.data.cancelReason, 'Injury or illness');
    const reviewedCancel = await organizer.agent.get(`/api/organizer/registrations/${entry._id}`).expect(200);
    assert.equal(reviewedCancel.body.data.cancellation.reason, 'Injury or illness');
    assert.ok(reviewedCancel.body.data.cancellation.at);
    assert.equal(await models.notifications.countDocuments({
      userId: organizer.user._id, type: 'tournament', title: 'Entry cancelled',
    }), 1);

    const paid = await reviewFixture({ player: { firstName: 'Paid' } });
    await paid.organizer.agent.patch(`/api/organizer/registrations/${paid.entry._id}`).send({ action: 'approve' }).expect(200);
    await settle(models, Object.assign(paid.entry.toObject(), { paymentStatus: 'paid' }));
    const blocked = await paid.player.agent.patch(`/api/entries/${paid.entry._id}/cancel`)
      .send({ reason: 'cannot_attend' }).expect(409);
    assert.equal(blocked.body.error.code, 'CANCELLATION_NOT_ALLOWED');
    assert.match(blocked.body.error.message, /Refunds only before the withdrawal cutoff/);
  });

  it('keeps NODE_ENV in the parsed config so production mail is not treated as dev', () => {
    const production = readConfig({
      NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(40), MONGODB_URI: 'mongodb://127.0.0.1:27017/app', COOKIE_SECURE: 'true',
    });
    assert.equal(production.NODE_ENV, 'production');
    assert.equal(readConfig({ SESSION_SECRET: 'x'.repeat(40), MONGODB_URI: 'mongodb://127.0.0.1:27017/app' }).NODE_ENV, 'development');
  });

  it('requires a note when the cancellation reason is Other', async () => {
    const { entry, player } = await reviewFixture();
    await player.agent.patch(`/api/entries/${entry._id}/cancel`).send({ reason: 'other' }).expect(400);
    await player.agent.patch(`/api/entries/${entry._id}/cancel`).send({ reason: 'other', note: 'Family emergency' }).expect(200);
  });
});

describe('tournament draws', () => {
  const DAY = 86400000;

  async function fixture({ entryCount = 2, status = 'open', format = 'single_elimination', categorySettings = {} } = {}) {
    const organizer = await account(['player', 'tournament_organizer']);
    const coManager = await account(['player', 'tournament_organizer']);
    const outsider = await account(['player', 'tournament_organizer']);
    const tournament = await models.tournaments.create({
      organizerId: organizer.user._id,
      name: `Draw Cup ${new mongoose.Types.ObjectId()}`,
      status,
      registrationOpensAt: new Date(Date.now() - DAY),
      registrationClosesAt: new Date(Date.now() + DAY),
      startsAt: new Date(Date.now() + DAY * 2),
      endsAt: new Date(Date.now() + DAY * 3),
    });
    await models.tournament_organizers.create({
      tournamentId: tournament._id, userId: organizer.user._id, role: 'main', status: 'active',
    });
    await models.tournament_organizers.create({
      tournamentId: tournament._id, userId: coManager.user._id, role: 'co', status: 'active',
    });
    const category = await models.tournament_categories.create({
      tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 100,
      slotLimit: 16, format, ...categorySettings,
    });
    const players = [];
    for (let index = 0; index < entryCount; index += 1) {
      const player = index === 0
        ? await account(['player'])
        : { user: await models.users.create({
          email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
          profile: { firstName: `Draw${index}`, lastName: 'Player' }, roles: ['player'], status: 'active',
        }) };
      players.push(player);
      await models.tournament_registrations.create({
        tournamentId: tournament._id, categoryId: category._id, playerIds: [player.user._id],
        registeredBy: player.user._id, submittedBy: player.user._id,
        status: 'active', paymentStatus: 'paid', amount: 100, currency: 'PHP',
        teamName: index % 2 ? 'Smash B' : 'Smash A', createdAt: new Date(),
      });
    }
    return { organizer, coManager, outsider, tournament, category, players };
  }

  it('generates active-only draws, gates co-manager access, and hides player draw until lock', async () => {
    const { organizer, coManager, outsider, tournament, category, players } = await fixture();
    await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id, playerIds: [outsider.user._id],
      registeredBy: outsider.user._id, status: 'approved', paymentStatus: 'unpaid', createdAt: new Date(),
    });
    await outsider.agent.get(`/api/tournaments/${tournament._id}/categories/${category._id}/draw`).expect(403);
    await coManager.agent.get(`/api/tournaments/${tournament._id}/categories/${category._id}/draw`).expect(200);
    await players[0].agent.get(`/api/tournaments/${tournament._id}/draw?categoryId=${category._id}`).expect(404);

    const generated = await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/generate`)
      .send({ drawRevision: 0 }).expect(200);
    assert.equal(generated.body.data.drawRevision, 1);
    const managerView = await organizer.agent.get(`/api/tournaments/${tournament._id}/categories/${category._id}/draw`).expect(200);
    assert.equal(managerView.body.data.entries.length, 2);
    assert.equal(managerView.body.data.matches.length, 1);
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/lock`)
      .send({ drawRevision: 1 }).expect(409);
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/lock`)
      .send({ drawRevision: 1, confirm: true }).expect(200);

    const playerView = await players[0].agent.get(`/api/tournaments/${tournament._id}/draw?categoryId=${category._id}`).expect(200);
    assert.equal(playerView.body.data.category._id, undefined);
    assert.equal(playerView.body.data.matches[0].entryA, undefined);
    assert.equal(playerView.body.data.matches[0].labelA.length > 0, true);
    assert.equal(JSON.stringify(playerView.body.data).includes(String(players[0].user._id)), false);
    assert.equal(JSON.stringify(playerView.body.data).includes('email'), false);
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/regenerate`)
      .send({ drawRevision: 1, confirm: true }).expect(409);
    await new Promise(resolve => setTimeout(resolve, 30));
    const drawActions = await models.admin_audit.distinct('action', { targetId: category._id });
    assert.ok(drawActions.includes('draw_generated'));
    assert.ok(drawActions.includes('draw_locked'));
  });

  it('requires revision matches, and explicit confirmation before clearing scheduled data', async () => {
    const { organizer, tournament, category } = await fixture();
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/generate`)
      .send({ drawRevision: 0 }).expect(200);
    const matches = await models.matches.find({ categoryId: category._id }).lean();
    await models.matches.updateOne({ _id: matches[0]._id }, { $set: { scheduledAt: new Date() } });
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/reset`)
      .send({ drawRevision: 1 }).expect(409);
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/reset`)
      .send({ drawRevision: 1, confirm: true }).expect(200);
    assert.equal(await models.matches.countDocuments({ categoryId: category._id }), 0);
    const categoryAfter = await models.tournament_categories.findById(category._id).lean();
    assert.equal(categoryAfter.drawStatus, null);
  });

  it('allows one concurrent lock and rejects stale move revisions', async () => {
    const { organizer, tournament, category } = await fixture({ entryCount: 3 });
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/generate`)
      .send({ drawRevision: 0 }).expect(200);
    const view = await organizer.agent.get(`/api/tournaments/${tournament._id}/categories/${category._id}/draw`).expect(200);
    const [first, second] = view.body.data.entries;
    const moved = await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/move`)
      .send({ drawRevision: 1, entryA: first.id, entryB: second.id }).expect(200);
    assert.equal(moved.body.data.drawRevision, 2);
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/move`)
      .send({ drawRevision: 1, entryA: first.id, entryB: second.id }).expect(409);
    const lockPath = `/api/tournaments/${tournament._id}/categories/${category._id}/draw/lock`;
    const locks = await Promise.all([
      organizer.agent.post(lockPath).send({ drawRevision: 2, confirm: true }),
      organizer.agent.post(lockPath).send({ drawRevision: 2, confirm: true }),
    ]);
    assert.deepEqual(locks.map(response => response.status).sort(), [200, 409]);
  });

  it('allows one concurrent reset and rejects the stale transaction', async () => {
    const { organizer, tournament, category } = await fixture();
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/generate`)
      .send({ drawRevision: 0 }).expect(200);
    const resetPath = `/api/tournaments/${tournament._id}/categories/${category._id}/draw/reset`;
    const resets = await Promise.all([
      organizer.agent.post(resetPath).send({ drawRevision: 1, confirm: true }),
      organizer.agent.post(resetPath).send({ drawRevision: 1, confirm: true }),
    ]);
    assert.deepEqual(resets.map(response => response.status).sort(), [200, 409]);
  });

  it('enforces unique seeds and requires regeneration to apply seed changes', async () => {
    const { organizer, tournament, category } = await fixture();
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/generate`)
      .send({ drawRevision: 0 }).expect(200);
    const view = await organizer.agent.get(`/api/tournaments/${tournament._id}/categories/${category._id}/draw`).expect(200);
    const [first, second] = view.body.data.entries;
    const seeded = await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/seed`)
      .send({ drawRevision: 1, entryId: first.id, seed: 1 }).expect(200);
    assert.equal(seeded.body.data.regenerateRequired, true);
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/seed`)
      .send({ drawRevision: 2, entryId: second.id, seed: 1 }).expect(409);
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/reset`)
      .send({ drawRevision: 2 }).expect(200);
    const stillSeeded = await models.tournament_registrations.findById(first.id).lean();
    assert.equal(stillSeeded.seed, 1);
  });

  it('draws 12 active entries into three brackets of four and gives six qualifiers knockout slots', async () => {
    const { organizer, tournament, category } = await fixture({
      entryCount: 12,
      format: 'group_then_knockout',
      categorySettings: { slotLimit: 20, numGroups: 4, groupSize: 5, qualifyPerGroup: 2 },
    });
    await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/generate`)
      .send({ drawRevision: 0 }).expect(200);
    const view = await organizer.agent.get(`/api/tournaments/${tournament._id}/categories/${category._id}/draw`).expect(200);
    const groupMatches = view.body.data.matches.filter(match => match.stage === 'group');
    const knockout = view.body.data.matches.filter(match => match.stage === 'knockout');
    assert.equal(groupMatches.length, 18);
    assert.equal(new Set(groupMatches.map(match => match.groupKey)).size, 3);
    assert.equal(knockout.length, 7);
    assert.equal(knockout.filter(match => match.roundNo === 1 && match.status === 'bye').length, 2);
    const slots = knockout.filter(match => match.roundNo === 1)
      .flatMap(match => [match.sourceQualifierA, match.sourceQualifierB]).filter(Boolean).sort();
    assert.deepEqual(slots, [1, 2, 3, 4, 5, 6]);
    assert.ok(knockout.some(match => match.roundNo === 2 && (match.sourceQualifierA || match.sourceQualifierB)));
  });

  it('leaves the draw untouched when the active entries cannot fill brackets of four or five', async () => {
    const { organizer, tournament, category } = await fixture({ entryCount: 6, format: 'group_then_knockout' });
    const response = await organizer.agent.post(`/api/tournaments/${tournament._id}/categories/${category._id}/draw/generate`)
      .send({ drawRevision: 0 }).expect(422);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    assert.match(response.body.error.message, /6 active entries cannot form brackets of 4 to 5/);
    assert.equal(await models.matches.countDocuments({ categoryId: category._id }), 0);
  });
});

describe.skip('managed player profiles', () => {
  const managedBody = (overrides = {}) => ({
    firstName: 'Mia', lastName: 'Cruz', birthdate: '2012-04-09', sex: 'female',
    address: COMPLETE_ADDRESS, team: 'Smash Club', relationship: 'parent', consent: true,
    ...overrides,
  });

  async function representative() {
    const rep = await account(['player']);
    await rep.agent.patch('/api/profile').send({
      firstName: 'Rita', lastName: 'Cruz', birthdate: '1990-02-02', sex: 'female', address: COMPLETE_ADDRESS,
    }).expect(200);
    return rep;
  }

  it('lets only the representative manage the picture and deletes replaced and removed GridFS bytes', async () => {
    const rep = await representative();
    const other = await representative();
    const { body } = await rep.agent.post('/api/profile/players').send(managedBody()).expect(201);
    const base = '/api/profile/pictures/' + body.data.id;
    const files = connection.db.collection('profile_pictures.files');
    const chunks = connection.db.collection('profile_pictures.chunks');
    const filter = { 'metadata.subjectId': body.data.id };
    const source = sharp({ create: { width: 150, height: 70, channels: 3, background: 'blue' } });
    const png = await source.png().toBuffer();
    await other.agent.post(base).attach('file', png, 'p.png').expect(403);
    await rep.agent.post(base).attach('file', Buffer.from('%PDF-1.7'), 'fake.jpg').expect(422);
    await rep.agent.post(base).attach('file', png.subarray(0, 24), 'truncated.png').expect(422);
    await rep.agent.post(base).attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), 'large.jpg').expect(413);
    await rep.agent.post(base).attach('file', png, 'p.png').expect(204);
    const original = await files.find(filter).toArray();
    assert.equal(original.length, 2);
    assert.ok(original.every(file => String(file.metadata.uploadedBy) === String(rep.user._id)));
    const link = (await rep.agent.get(base + '/url').expect(200)).body.data.path;
    await rep.agent.get('/api' + link).expect(200);
    await other.agent.get('/api' + link).expect(403);
    await other.agent.delete(base).send({}).expect(403);
    await rep.agent.post(base).attach('file', await source.webp().toBuffer(), 'p.webp').expect(204);
    await rep.agent.get('/api' + link).expect(403);
    assert.equal(await files.countDocuments(filter), 2);
    assert.equal(await chunks.countDocuments({ files_id: { $in: original.map(f => f._id) } }), 0);
    const replacement = await files.find(filter).toArray();
    await rep.agent.delete(base).send({}).expect(204);
    assert.equal(await files.countDocuments(filter), 0);
    assert.equal(await chunks.countDocuments({ files_id: { $in: replacement.map(f => f._id) } }), 0);
    assert.equal((await rep.agent.get(base + '/url').expect(200)).body.data, null);
    assert.equal(await models.player_documents.countDocuments({ userId: body.data.id }), 0);
  });

  it('creates, lists and removes a managed player owned by the representative', async () => {
    const rep = await representative();
    const created = await rep.agent.post('/api/profile/players').send(managedBody()).expect(201);
    assert.equal(created.body.data.managed, true);
    assert.equal(created.body.data.relationship, 'parent');
    assert.ok(created.body.data.consent.acceptedAt);
    assert.equal(created.body.data.profile.firstName, 'Mia');
    assert.equal(created.body.data.profile.suffix, '');
    const edited = await rep.agent.patch(`/api/profile/players/${created.body.data.id}`).send({ suffix: 'IV' }).expect(200);
    assert.equal(edited.body.data.profile.suffix, 'IV');

    const listed = await rep.agent.get('/api/profile/players').expect(200);
    assert.deepEqual(listed.body.data.map(player => player.id), [created.body.data.id]);
    const stored = await models.users.findById(created.body.data.id).lean();
    assert.equal(stored.managed, true);
    assert.equal(String(stored.managedBy), String(rep.user._id));
    assert.equal(stored.passwordHash, undefined);
    assert.match(stored.email, /@players\.invalid$/);

    await rep.agent.delete(`/api/profile/players/${created.body.data.id}`).send({}).expect(204);
    assert.deepEqual((await rep.agent.get('/api/profile/players').expect(200)).body.data, []);
  });

  it('rejects duplicates across accounts and requires consent', async () => {
    const first = await representative();
    const second = await representative();
    await first.agent.post('/api/profile/players').send(managedBody()).expect(201);

    const duplicate = await second.agent.post('/api/profile/players').send(managedBody({ suffix: 'III' })).expect(409);
    assert.equal(duplicate.body.error.code, 'DUPLICATE_PLAYER');

    const noConsent = await second.agent.post('/api/profile/players').send({ ...managedBody(), consent: false }).expect(400);
    assert.equal(noConsent.body.error.code, 'VALIDATION_ERROR');
    const underageRep = await first.agent.patch('/api/profile').send({ birthdate: '2015-01-01' }).expect(200);
    assert.ok(underageRep);
    await first.agent.post('/api/profile/players').send(managedBody({ firstName: 'Other' })).expect(403);
  });

  it('blocks removing a managed player that still has an active entry', async () => {
    const rep = await representative();
    const created = await rep.agent.post('/api/profile/players').send(managedBody()).expect(201);
    const tournament = await models.tournaments.create({
      organizerId: rep.user._id, name: 'TEST DATA - Managed entries', status: 'ongoing',
    });
    await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: new mongoose.Types.ObjectId(),
      playerIds: [created.body.data.id], registeredBy: rep.user._id, submittedBy: rep.user._id,
      status: 'active', paymentStatus: 'paid', entryCode: 'ENT-MGD01', amount: 500,
    });
    const blocked = await rep.agent.delete(`/api/profile/players/${created.body.data.id}`).send({}).expect(409);
    assert.equal(blocked.body.error.code, 'PLAYER_HAS_ENTRIES');
  });
});

describe('current tournament per organizer', () => {
  async function organizerWithTournaments() {
    const organizer = await account(['player', 'tournament_organizer']);
    const create = name => models.tournaments.create({ organizerId: organizer.user._id, name, status: 'open' });
    const [first, second] = [await create('TEST DATA - First Cup'), await create('TEST DATA - Second Cup')];
    await models.tournament_organizers.create([
      { tournamentId: first._id, userId: organizer.user._id, role: 'main', status: 'active' },
      { tournamentId: second._id, userId: organizer.user._id, role: 'main', status: 'active' },
    ]);
    return { organizer, first, second };
  }

  it('auto-selects a managed tournament, persists a switch, and rejects a deep link it does not manage', async () => {
    const { organizer, first, second } = await organizerWithTournaments();
    const initial = await organizer.agent.get('/api/organizer/current-tournament').expect(200);
    assert.equal(initial.body.data.tournaments.length, 2);
    assert.ok(initial.body.data.tournament);
    const stored = await models.users.findById(organizer.user._id).lean();
    assert.equal(String(stored.currentTournamentId), initial.body.data.tournament.id);

    const switched = await organizer.agent.patch('/api/organizer/current-tournament').send({ tournamentId: String(second._id) }).expect(200);
    assert.equal(switched.body.data.tournament.id, String(second._id));
    assert.equal((await organizer.agent.get('/api/organizer/current-tournament').expect(200)).body.data.tournament.id, String(second._id));

    const linked = await organizer.agent.get(`/api/organizer/current-tournament?tournament=${first._id}`).expect(200);
    assert.equal(linked.body.data.tournament.id, String(first._id));

    const outsider = await account(['player', 'tournament_organizer']);
    const forbidden = await outsider.agent.get(`/api/organizer/current-tournament?tournament=${first._id}`).expect(403);
    assert.equal(forbidden.body.error.code, 'FORBIDDEN');
    await outsider.agent.patch('/api/organizer/current-tournament').send({ tournamentId: String(first._id) }).expect(403);
  });

  it('keeps the selected tournament when it closes or is archived', async () => {
    const { organizer, first, second } = await organizerWithTournaments();
    const selectedId = String(first._id);
    const currentUrl = '/api/organizer/current-tournament';
    await organizer.agent.patch(currentUrl).send({ tournamentId: selectedId }).expect(200);

    await models.tournaments.updateOne({ _id: first._id }, { $set: { status: 'closed' } });
    const closed = await organizer.agent.get(currentUrl).expect(200);
    assert.equal(closed.body.data.tournament.id, selectedId);
    assert.equal(closed.body.data.tournament.status, 'closed');

    await models.tournaments.updateOne({ _id: first._id }, { $set: { status: 'completed' } });
    await organizer.agent.patch(`/api/tournaments/${selectedId}/archive`).send({ archived: true }).expect(200);
    const archived = await organizer.agent.get(currentUrl).expect(200);
    assert.equal(archived.body.data.tournament.id, selectedId);
    assert.ok(archived.body.data.tournaments.some(tournament => tournament._id === selectedId));

    await organizer.agent.patch(currentUrl).send({ tournamentId: String(second._id) }).expect(200);
    const switched = await organizer.agent.get(currentUrl).expect(200);
    assert.equal(switched.body.data.tournament.id, String(second._id));
    assert.ok(!switched.body.data.tournaments.some(tournament => tournament._id === selectedId));

    const linked = await organizer.agent.get(`${currentUrl}?tournament=${selectedId}`).expect(200);
    assert.equal(linked.body.data.tournament.id, selectedId);
  });
});
