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
const DAY = 86400000;
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_guests'), { autoIndex: false }).asPromise();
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
async function verified(agent, overrides = {}) {
  for (const kind of ['valid_id', 'birth_certificate']) {
    const file = pdf(kind);
    await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
  }
  const birthdate = overrides.birthdate ?? '1995-06-15';
  const firstName = overrides.firstName ?? 'Host';
  const lastName = overrides.lastName ?? 'Player';
  await agent.post('/api/profile/verification').send({
    firstName, lastName, middleName: '', suffix: '', birthdate, sex: overrides.sex ?? 'male', address: ADDRESS,
    phone: '09171234567', team: 'Host Club', birthdateConfirmed: true,
  }).expect(201);
  const me = (await agent.get('/api/profile').expect(200)).body.data;
  await models.users.updateOne({ email: me.email }, { $set: {
    'profile.verificationStatus': 'verified',
    'profile.tournamentPlayerId': generateTournamentPlayerId(),
    'profile.identityKey': identityKey({ firstName, lastName, birthdate: new Date(`${birthdate}T00:00:00.000Z`) }),
    'profile.verificationSubmittedAt': new Date(),
    'profile.verificationDecidedAt': new Date(),
  } });
}

async function openTournament() {
  const organizer = await account(['player', 'tournament_organizer']);
  const now = Date.now();
  const tournament = await models.tournaments.create({
    organizerId: organizer.user._id, name: `Guest Cup ${new mongoose.Types.ObjectId()}`,
    status: 'open', registrationOpensAt: new Date(now - DAY), registrationClosesAt: new Date(now + DAY * 8),
    startsAt: new Date(now + DAY * 10), endsAt: new Date(now + DAY * 12),
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: organizer.user._id, role: 'main', status: 'active' });
  const singles = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 16, format: 'single_elimination',
  });
  const juniors = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', ageGroup: 'U-18', requiresBirthCert: true, entryFee: 500, slotLimit: 16, format: 'single_elimination',
  });
  return { organizer, tournament, singles, juniors };
}

const guestBody = (overrides = {}) => ({
  firstName: 'Guest', lastName: 'Player', middleName: '', suffix: '', birthdate: '1998-04-04', sex: 'male',
  cityCode: '80300', cityName: 'City of Makati', team: 'Guest Team',
  relationship: null, consent: true, warningAcknowledged: true, ...overrides,
});

describe('guest players', () => {
  it('refuses the guest check on any name and birthdate match, allows new guests', async () => {
    const { tournament } = await openTournament();
    const { agent } = await account();
    await verified(agent);
    const other = await account();
    await verified(other.agent, { firstName: 'Real', lastName: 'Person', birthdate: '1990-01-01' });
    const clash = await agent.post(`/api/tournaments/${tournament._id}/guests/check`)
      .send({ firstName: 'Real', lastName: 'Person', birthdate: '1990-01-01' }).expect(409);
    assert.equal(clash.body.error.code, 'GUEST_MATCHES_ACCOUNT');
    assert.doesNotMatch(clash.body.error.message, new RegExp(other.user.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const ok = await agent.post(`/api/tournaments/${tournament._id}/guests/check`)
      .send({ firstName: 'Brand', lastName: 'New', birthdate: '1998-04-04' }).expect(200);
    assert.equal(ok.body.data.match, false);
  });

  it('registers a guest, requires warning and consent, and blocks account fields', async () => {
    const { tournament, singles, juniors } = await openTournament();
    const { agent } = await account();
    await verified(agent);
    const noWarning = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), guests: [{ ...guestBody(), warningAcknowledged: false }] }).expect(400);
    assert.ok(noWarning);
    const noConsent = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), guests: [{ ...guestBody(), consent: false }] }).expect(400);
    assert.ok(noConsent);
    const mixed = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), registrantId: String((await account()).user._id), guests: [guestBody()] }).expect(400);
    assert.ok(mixed);
    const created = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), guests: [guestBody()] }).expect(201);
    assert.equal(created.body.data.status, 'under_review');
    assert.deepEqual(created.body.data.playerIds, []);
    assert.equal(created.body.data.guests[0].firstName, 'Guest');
    assert.equal(created.body.data.guests[0].warningAcknowledged, true);
    assert.ok(created.body.data.guests[0].consentAt);
    // Same guest cannot enter the same tournament twice.
    const duplicate = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(juniors._id), guests: [guestBody()] }).expect(409);
    assert.equal(duplicate.body.error.code, 'GUEST_ALREADY_ENTERED');
  });

  it('enforces conditional birth certificates and the minor guardian rule at review', async () => {
    const { organizer, tournament, juniors } = await openTournament();
    const { agent } = await account();
    await verified(agent);
    const minor = guestBody({ firstName: 'Young', lastName: 'Guest', birthdate: '2012-05-10', relationship: 'relative' });
    const created = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(juniors._id), guests: [minor] }).expect(201);
    const detail = await organizer.agent.get(`/api/organizer/registrations/${created.body.data._id}`).expect(200);
    assert.equal(detail.body.data.guests.length, 1);
    assert.ok(detail.body.data.guests[0].guest);
    const missing = detail.body.data.guests[0].missingDocuments.map(document => document.kind);
    assert.ok(missing.includes('valid_id') && missing.includes('birth_certificate') && missing.includes('guardian_id'));
    for (const kind of ['valid_id', 'birth_certificate', 'guardian_id']) {
      const file = pdf(`guest-${kind}`);
      await agent.post(`/api/entries/${created.body.data._id}/guests/0/documents/${kind}`)
        .attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    const file = pdf('guest-valid_id');
    await agent.post(`/api/entries/${created.body.data._id}/guests/0/documents/valid_id`)
      .attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    const approved = await organizer.agent.patch(`/api/organizer/registrations/${created.body.data._id}`).send({ action: 'approve' }).expect(200);
    assert.equal(approved.body.data.status, 'approved');
    assert.ok(!approved.body.data.players.length);
  });

  it('lets organizers edit guests until approval, then freezes them with an audit trail', async () => {
    const { organizer, tournament, singles } = await openTournament();
    const { agent } = await account();
    await verified(agent);
    const created = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), guests: [guestBody({ team: 'Old Team' })] }).expect(201);
    for (const kind of ['valid_id']) {
      const file = pdf(`guest-${kind}`);
      await agent.post(`/api/entries/${created.body.data._id}/guests/0/documents/${kind}`)
        .attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    const edited = await organizer.agent.patch(`/api/organizer/registrations/${created.body.data._id}/guests/0`)
      .send({ team: 'New Team' }).expect(200);
    assert.equal(edited.body.data.status, 'under_review');
    const stored = await models.tournament_registrations.findById(created.body.data._id).lean();
    assert.equal(stored.guests[0].teamName, 'New Team');
    assert.ok(await models.admin_audit.countDocuments({ targetId: stored._id, action: 'guest_updated' }) >= 1);
    await organizer.agent.patch(`/api/organizer/registrations/${created.body.data._id}`).send({ action: 'approve' }).expect(200);
    await organizer.agent.patch(`/api/organizer/registrations/${created.body.data._id}/guests/0`)
      .send({ team: 'Late Team' }).expect(409);
  });

  it('rejects guest documents with guest reasons and limits document access', async () => {
    const { organizer, tournament, singles } = await openTournament();
    const { agent } = await account();
    await verified(agent);
    const stranger = await account(['tournament_organizer']);
    const created = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), guests: [guestBody()] }).expect(201);
    // Guest reasons require the guest index.
    await organizer.agent.patch(`/api/organizer/registrations/${created.body.data._id}`)
      .send({ action: 'reject', rejectionReason: 'guest_id_unclear' }).expect(400);
    const file = pdf('guest-valid_id');
    await agent.post(`/api/entries/${created.body.data._id}/guests/0/documents/valid_id`)
      .attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    const docs = await organizer.agent.get(`/api/entries/${created.body.data._id}/guests/documents`).expect(200);
    assert.equal(docs.body.data.length, 1);
    const link = await organizer.agent.get(`/api/guest-documents/${docs.body.data[0].id}/url`).expect(200);
    await organizer.agent.get(`/api${link.body.data.url.split('/api')[1]}`).expect(200);
    // Submitter sees metadata but not file contents; outsiders see nothing.
    await agent.get(`/api/entries/${created.body.data._id}/guests/documents`).expect(200);
    await agent.get(`/api${link.body.data.url.split('/api')[1]}`).expect(403);
    await stranger.agent.get(`/api/guest-documents/${docs.body.data[0].id}/url`).expect(403);
    const rejected = await organizer.agent.patch(`/api/organizer/registrations/${created.body.data._id}`)
      .send({ action: 'reject', rejectionReason: 'guest_id_unclear', guestIndex: 0, note: 'Photo is blurry' }).expect(200);
    assert.equal(rejected.body.data.status, 'rejected');
    const views = await models.admin_audit.countDocuments({ targetType: 'registration', action: 'document_viewed' });
    assert.ok(views >= 1);
  });

  it('deletes guest documents 30 days after completion and keeps guest names', async () => {
    const { organizer, tournament, singles } = await openTournament();
    const { agent } = await account();
    await verified(agent);
    const created = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), guests: [guestBody()] }).expect(201);
    const file = pdf('guest-valid_id');
    await agent.post(`/api/entries/${created.body.data._id}/guests/0/documents/valid_id`)
      .attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    assert.equal(await models.guest_documents.countDocuments({ entryId: created.body.data._id }), 1);
    await models.tournaments.updateOne({ _id: tournament._id }, { $set: { status: 'completed', completedAt: new Date(Date.now() - 31 * DAY) } });
    const { runGuestRetentionJobs } = await import('../src/services/guest-documents.js');
    const report = await runGuestRetentionJobs({ models, connection, config, now: new Date() });
    assert.equal(report.documents, 1);
    assert.equal(await models.guest_documents.countDocuments({ entryId: created.body.data._id }), 0);
    const entry = await models.tournament_registrations.findById(created.body.data._id).lean();
    assert.equal(entry.guests[0].firstName, 'Guest');
    void organizer;
  });

  it('keeps guests out of accounts, search, history and seeding', async () => {
    const { tournament, singles } = await openTournament();
    const { agent } = await account();
    await verified(agent);
    const created = await agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), guests: [guestBody({ firstName: 'Ghost', lastName: 'Player' })] }).expect(201);
    const search = await agent.get('/api/players/partner-search').query({ q: 'Ghost Player' }).expect(200);
    assert.ok(!search.body.data.some(player => player.name === 'Ghost Player'));
    assert.equal(await models.users.countDocuments({ 'profile.firstName': 'Ghost' }), 0);
    const mine = await agent.get('/api/entries/mine').expect(200);
    assert.ok(mine.body.data.some(entry => String(entry._id) === String(created.body.data._id)));
    // Guest entries carry no account ids, so defending-champion seeding can never match them.
    const stored = await models.tournament_registrations.findById(created.body.data._id).lean();
    assert.deepEqual(stored.playerIds, []);
  });
});
