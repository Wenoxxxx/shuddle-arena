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
import { signInviteToken } from '../src/services/invites.js';

let replica, connection, models, app;
const config = { SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000, CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback', SU_PIN: '246810', SU_EMAIL: 'security@example.com', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4) };
let hash;
const DAY = 86400000;
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  connection = await mongoose.createConnection(replica.getUri('shuddle_invites'), { autoIndex: false }).asPromise();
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
async function verify(agent, overrides = {}) {
  for (const kind of ['valid_id', 'birth_certificate']) {
    const file = pdf(kind);
    await agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
  }
  const birthdate = overrides.birthdate ?? '1995-06-15';
  const firstName = overrides.firstName ?? 'Invite';
  const lastName = overrides.lastName ?? 'User';
  await agent.post('/api/profile/verification').send({
    firstName, lastName, middleName: overrides.middleName ?? '',
    suffix: overrides.suffix ?? '', birthdate, sex: overrides.sex ?? 'male', address: ADDRESS,
    phone: '09171234567', team: overrides.team ?? '', birthdateConfirmed: true,
  }).expect(201);
  // Approve directly: the approval flow itself is covered in verification-queue.test.js.
  const me = (await agent.get('/api/profile').expect(200)).body.data;
  const key = identityKey({ firstName, lastName, birthdate: new Date(`${birthdate}T00:00:00.000Z`) });
  await models.users.updateOne({ email: me.email }, { $set: {
    'profile.verificationStatus': 'verified',
    'profile.tournamentPlayerId': generateTournamentPlayerId(),
    'profile.identityKey': key,
    'profile.verificationSubmittedAt': new Date(),
    'profile.verificationDecidedAt': new Date(),
  } });
}

async function openTournament() {
  const organizer = await account(['player', 'tournament_organizer']);
  const now = Date.now();
  const tournament = await models.tournaments.create({
    organizerId: organizer.user._id, name: `Invite Cup ${new mongoose.Types.ObjectId()}`,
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

describe('register another player and partner invites', () => {
  it('registers another player for singles; the invitee must accept within 48 hours', async () => {
    const { tournament, singles } = await openTournament();
    const submitter = await account();
    const other = await account();
    for (const acct of [submitter, other]) {
      for (const kind of ['valid_id', 'birth_certificate']) {
        const file = pdf(kind);
        await acct.agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
      }
    }
    await verify(submitter.agent, { firstName: 'Sub', lastName: 'Mitter' });
    await verify(other.agent, { firstName: 'Oth', lastName: 'Er' });
    devOutbox.length = 0;
    const created = await submitter.agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(singles._id), registrantId: String(other.user._id) }).expect(201);
    assert.equal(created.body.data.status, 'pending_invitee');
    assert.equal(created.body.data.registrant.id, String(other.user._id));
    const mail = devOutbox.find(item => item.to === other.user.email);
    assert.ok(mail, 'invitee should get an email');
    assert.match(mail.subject, /entry invite/);
    assert.match(mail.textContent, /Sub Mitter/);
    assert.match(mail.textContent, /pays (the )?full fee/i);
    assert.doesNotMatch(mail.textContent, /birthdate|barangay|valid_id|birth_certificate/i);
    assert.match(mail.textContent, /Sign in to ShuddleArena to proceed\. Open My entries/);
    assert.doesNotMatch(mail.textContent, /https?:\/\/|\/player\/|token=/);
    const accepted = await other.agent.patch(`/api/entries/${created.body.data._id}/invite`).send({ action: 'accept' }).expect(200);
    assert.equal(accepted.body.data.status, 'under_review');
    const submitterNotice = devOutbox.find(item => item.to === submitter.user.email && /accepted/.test(item.subject));
    const inviteeNotice = devOutbox.find(item => item.to === other.user.email && /accepted/.test(item.subject));
    assert.ok(submitterNotice && inviteeNotice, 'both sides get accept notices');
  });

  it('cancels the entry and releases the slot when an invite expires; one-time links cannot be reused', async () => {
    const { tournament, doubles } = await openTournament();
    const submitter = await account();
    const partner = await account();
    for (const acct of [submitter, partner]) {
      for (const kind of ['valid_id', 'birth_certificate']) {
        const file = pdf(kind);
        await acct.agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
      }
    }
    await verify(submitter.agent, { firstName: 'Exp', lastName: 'Iry' });
    await verify(partner.agent, { firstName: 'Part', lastName: 'Ner' });
    devOutbox.length = 0;
    const created = await submitter.agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(doubles._id), partnerId: String(partner.user._id) }).expect(201);
    const mail = devOutbox.find(item => item.to === partner.user.email);
    assert.ok(mail);
    assert.match(mail.textContent, /Sign in to ShuddleArena to proceed\. Open My entries/);
    assert.doesNotMatch(mail.textContent, /https?:\/\/|\/player\/|token=/);
    const entryId = created.body.data._id;
    const entry = await models.tournament_registrations.findById(entryId).lean();
    const token = signInviteToken(config, {
      entryId, userId: String(partner.user._id), action: 'accept',
      nonce: entry.partnerInviteNonce, expiresAt: entry.partnerExpiresAt,
    });
    await request(app).patch(`/api/entries/${entryId}/partner`).send({ action: 'accept', token }).expect(401);
    const first = await partner.agent.patch(`/api/entries/${entryId}/partner`).send({ action: 'accept', token }).expect(200);
    assert.equal(first.body.data.status, 'under_review');
    await partner.agent.patch(`/api/entries/${entryId}/partner`).send({ action: 'accept', token }).expect(409);
    // Expire a second invite by backdating, then reading entries triggers lazy expiry.
    const doubles2 = await models.tournament_categories.create({
      tournamentId: tournament._id, type: 'doubles', gender: 'mens', entryFee: 800, slotLimit: 16, format: 'single_elimination',
    });
    const second = await submitter.agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(doubles2._id), partnerId: String(partner.user._id) }).expect(201);
    await models.tournament_registrations.updateOne({ _id: second.body.data._id }, { $set: { partnerExpiresAt: new Date(Date.now() - 1000) } });
    devOutbox.length = 0;
    await partner.agent.get('/api/entries/mine').expect(200);
    const cancelled = await models.tournament_registrations.findById(second.body.data._id).lean();
    assert.equal(cancelled.status, 'cancelled');
    const expiryMails = devOutbox.filter(item => /expired/.test(item.subject));
    assert.ok(expiryMails.some(item => item.to === submitter.user.email));
    assert.ok(expiryMails.some(item => item.to === partner.user.email));
  });

  it('sends one reminder 24 hours before expiry and lets the doubles partner cancel', async () => {
    const { tournament, doubles } = await openTournament();
    const submitter = await account();
    const partner = await account();
    for (const acct of [submitter, partner]) {
      for (const kind of ['valid_id', 'birth_certificate']) {
        const file = pdf(kind);
        await acct.agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
      }
    }
    await verify(submitter.agent, { firstName: 'Rem', lastName: 'Inder' });
    await verify(partner.agent, { firstName: 'Rem', lastName: 'Partner' });
    const created = await submitter.agent.post(`/api/tournaments/${tournament._id}/entries`)
      .send({ categoryId: String(doubles._id), partnerId: String(partner.user._id) }).expect(201);
    await models.tournament_registrations.updateOne({ _id: created.body.data._id }, { $set: { partnerExpiresAt: new Date(Date.now() + 23 * 3600000) } });
    devOutbox.length = 0;
    await partner.agent.get('/api/entries/mine').expect(200);
    const reminders = devOutbox.filter(item => item.to === partner.user.email);
    assert.equal(reminders.length, 1);
    await partner.agent.get('/api/entries/mine').expect(200);
    assert.equal(devOutbox.filter(item => item.to === partner.user.email).length, 1);
    const cancelled = await partner.agent.patch(`/api/entries/${created.body.data._id}/cancel`).send({ reason: 'cannot_attend' }).expect(200);
    assert.equal(cancelled.body.data.status, 'cancelled');
  });

  it('searches by name, exact TP ID and exact email with safe fields and namesake notices', async () => {
    const searcher = await account();
    for (const kind of ['valid_id', 'birth_certificate']) {
      const file = pdf(kind);
      await searcher.agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
    }
    await verify(searcher.agent, { firstName: 'Searcher', lastName: 'Person' });
    const twinA = await account();
    const twinB = await account();
    for (const acct of [twinA, twinB]) {
      for (const kind of ['valid_id', 'birth_certificate']) {
        const file = pdf(kind);
        await acct.agent.post(`/api/profile/documents/${kind}`).attach('file', file.buffer, { filename: file.filename, contentType: file.type }).expect(201);
      }
    }
    await verify(twinA.agent, { firstName: 'Alex', lastName: 'Santos', middleName: 'Reyes', suffix: 'Jr.' });
    const twinBUser = await models.users.findById(twinB.user._id).lean();
    assert.equal(twinBUser.profile.verificationStatus ?? 'none', 'none');
    await twinB.agent.post('/api/profile/verification').send({
      firstName: 'Alex', lastName: 'Santos', middleName: 'Reyes', suffix: 'Jr.', birthdate: '1992-04-04', sex: 'male', address: ADDRESS,
      phone: '09171234567', birthdateConfirmed: true,
    }).expect(201);
    const admin = await account(['superadmin']);
    const queue = await admin.agent.get('/api/staff/verifications?status=pending').expect(200);
    const target = queue.body.data.find(item => item.email === twinB.user.email);
    await admin.agent.post(`/api/staff/verifications/${target.id}/decision`).send({ action: 'approve' }).expect(200);

    await searcher.agent.get('/api/players/partner-search').query({ q: 'Al' }).expect(422);
    const byName = await searcher.agent.get('/api/players/partner-search').query({ q: 'Alex Santos' }).expect(200);
    assert.ok(byName.body.data.length >= 2);
    assert.ok(byName.body.data.every(player => player.name.includes('Alex')));
    assert.ok(byName.body.meta.notices.some(notice => /2 players share the name/.test(notice)));
    const sample = byName.body.data[0];
    assert.ok(sample.name.includes('Reyes') || sample.name.includes('Jr.'));
    assert.ok(!('birthdate' in sample) && !JSON.stringify(sample).includes('barangay'));
    assert.ok(sample.city !== undefined && sample.team !== undefined);
    const tpId = (await models.users.findById(twinA.user._id).lean()).profile.tournamentPlayerId;
    const byTp = await searcher.agent.get('/api/players/partner-search').query({ q: tpId }).expect(200);
    assert.ok(byTp.body.data.some(player => player.tournamentPlayerId === tpId));
    const byEmail = await searcher.agent.get('/api/players/partner-search').query({ q: twinB.user.email }).expect(200);
    assert.ok(byEmail.body.data.some(player => player.id === String(twinB.user._id)));
  });
});
