import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createModels, setupDatabase } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import { identityKey, generateTournamentPlayerId } from '../src/services/verification.js';
import { runDuePaymentJobs } from '../src/services/tournament-payments.js';
import { devOutbox } from '../src/services/tournament-mail.js';

let replica, connection, models, app, hash;
const config = {
  SESSION_SECRET: 'test-only-session-secret-at-least-32-characters', SESSION_MAX_AGE_MS: 3600000,
  CORS_ORIGIN: 'http://localhost:5173', COOKIE_SECURE: false, TRUST_PROXY: 0, BCRYPT_ROUNDS: 10,
  GOOGLE_CLIENT_ID: 'google-client-id', GOOGLE_CLIENT_SECRET: 'google-client-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/auth/google/callback', SU_PIN: '246810',
  SU_EMAIL: 'security@example.com', CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4),
};
const DAY = 86400000;
const HOUR = 3600000;
const COMPLETE_ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };
const PDF = { filename: 'receipt.pdf', contentType: 'application/pdf' };

before(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined });
  connection = await mongoose.createConnection(replica.getUri('shuddle_payments_test'), { autoIndex: false }).asPromise();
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
  const user = await models.users.create({
    email: `${new mongoose.Types.ObjectId()}@example.com`, passwordHash: hash,
    profile: { firstName: 'Test', lastName: 'User' }, roles, status: 'active',
  });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email: user.email, password: 'test-password-123' }).expect(200);
  return { user, agent };
}

async function readyPlayer(options = {}) {
  const acct = await account(['player']);
  const firstName = options.firstName ?? 'Pay';
  const lastName = options.lastName ?? 'Player';
  const suffix = options.suffix ?? '';
  await acct.agent.patch('/api/profile').send({
    firstName, lastName, suffix,
    birthdate: '1995-05-15', sex: 'male', team: options.team ?? 'Smash Club', address: COMPLETE_ADDRESS,
  }).expect(200);
  await acct.agent.post('/api/profile/documents/valid_id')
    .attach('file', Buffer.from('%PDF-1.4 id'), { filename: 'id.pdf', contentType: 'application/pdf' }).expect(201);
  await acct.agent.post('/api/profile/documents/birth_certificate')
    .attach('file', Buffer.from('%PDF-1.4 birth'), { filename: 'birth.pdf', contentType: 'application/pdf' }).expect(201);
  await acct.agent.post('/api/profile/verification').send({
    firstName, lastName, suffix, birthdate: '1995-05-15', sex: 'male', address: COMPLETE_ADDRESS,
    phone: '09171234567', team: options.team ?? 'Smash Club', birthdateConfirmed: true,
  }).expect(201);
  // Approve directly: the approval flow itself is covered in verification-queue.test.js.
  await models.users.updateOne({ _id: acct.user._id }, { $set: {
    'profile.verificationStatus': 'verified',
    'profile.tournamentPlayerId': generateTournamentPlayerId(),
    'profile.identityKey': identityKey({ firstName, lastName: options.lastName ?? 'Player', birthdate: new Date('1995-05-15T00:00:00.000Z') }),
    'profile.verificationSubmittedAt': new Date(),
    'profile.verificationDecidedAt': new Date(),
  } });
  acct.user = await models.users.findById(acct.user._id);
  return acct;
}

/** Open tournament managed by a linked main organizer, with one singles category. */async function openTournament(overrides = {}) {
  const organizer = await account(['player', 'tournament_organizer']);
  const now = Date.now();
  const tournament = await models.tournaments.create({
    organizerId: organizer.user._id, name: `Pay Cup ${new mongoose.Types.ObjectId()}`, status: 'open',
    registrationOpensAt: new Date(now - DAY), registrationClosesAt: new Date(now + DAY * 8),
    startsAt: new Date(now + DAY * 10), endsAt: new Date(now + DAY * 12),
    jerseyOption: false,
    payment: {
      gcashQrUrl: 'https://example.com/qr.png', bankDetails: 'BDO 0012 3456 789',
      paymentDeadline: new Date(now + DAY * 2), reminderLeadHours: 24,
      refundPolicyText: 'Refunds only before the withdrawal cutoff.',
    },
    contactPerson: { name: 'Coach Dela Cruz', email: 'coach@example.com' },
    ...overrides,
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: organizer.user._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'singles', gender: 'mens', entryFee: 500,
    slotLimit: 8, format: 'single_elimination',
  });
  return { organizer, tournament, category };
}

let entrySeq = 0;
/** Insert an entry directly in a given status (approval itself is covered by the review tests). */
async function entryWith({ tournament, category, players, status = 'approved', deadline, amount = 500, type = 'singles', teamName = 'Smash Club' }) {
  entrySeq += 1;
  return models.tournament_registrations.create({
    tournamentId: tournament._id, categoryId: category._id,
    playerIds: players.map(player => player.user._id),
    registeredBy: players[0].user._id, submittedBy: players[0].user._id,
    ...(type === 'doubles' ? { partnerId: players[1].user._id, partnerStatus: 'accepted' } : {}),
    status, paymentStatus: status === 'active' ? 'paid' : 'unpaid', amount, currency: 'PHP',
    teamName, entryCode: `ENT-PAY${String(entrySeq).padStart(3, '0')}`,
    approvedAt: new Date(), paymentDeadline: deadline ?? tournament.payment.paymentDeadline,
    submittedAt: new Date(), createdAt: new Date(),
  });
}

function submitProof(agent, entry, overrides = {}) {
  let req = agent.post(`/api/entries/${entry._id}/payment`)
    .field('reference', overrides.reference ?? 'GC-REF-0001')
    .field('method', overrides.method ?? 'gcash')
    .field('amountPaid', String(overrides.amountPaid ?? 500))
    .field('confirmed', overrides.confirmed ?? 'true');
  if (overrides.jerseySizes !== undefined) req = req.field('jerseySizes', JSON.stringify(overrides.jerseySizes));
  if (overrides.file !== false) req = req.attach('proof', Buffer.from('%PDF-1.4 receipt'), PDF);
  return req;
}

describe('tournament payments — proof, amount, jerseys', () => {
  it('accepts a proof only at the exact amount and rejects jersey sizes when the option is off', async () => {
    const { tournament, category } = await openTournament();
    const player = await readyPlayer();
    const entry = await entryWith({ tournament, category, players: [player] });

    const short = await submitProof(player.agent, entry, { amountPaid: 450 }).expect(422);
    assert.equal(short.body.error.code, 'AMOUNT_MISMATCH');
    const jerseys = await submitProof(player.agent, entry, { jerseySizes: [{ playerId: String(player.user._id), size: 'M' }] }).expect(422);
    assert.equal(jerseys.body.error.code, 'JERSEY_NOT_OFFERED');

    const submitted = await submitProof(player.agent, entry).expect(201);
    assert.equal(submitted.body.data.status, 'pending');
    assert.equal(submitted.body.data.reference, 'GC-REF-0001');
    const after = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(after.status, 'payment_submitted');
    assert.equal(after.paymentStatus, 'pending');

    const second = await submitProof(player.agent, entry, { reference: 'GC-REF-0002' }).expect(409);
    assert.equal(second.body.error.code, 'PAYMENT_PENDING');
  });

  it('requires one jersey size per player when the option is on', async () => {
    const { tournament, category } = await openTournament({ jerseyOption: true });
    const first = await readyPlayer({ firstName: 'Ana' });
    const second = await readyPlayer({ firstName: 'Ben' });
    const entry = await entryWith({ tournament, category, players: [first, second], type: 'doubles', amount: 1000 });
    const firstId = String(first.user._id);
    const secondId = String(second.user._id);

    await submitProof(first.agent, entry, { amountPaid: 1000 }).expect(422);
    await submitProof(first.agent, entry, { amountPaid: 1000, jerseySizes: [{ playerId: firstId, size: 'M' }] }).expect(422);
    await submitProof(first.agent, entry, { amountPaid: 1000, jerseySizes: [{ playerId: firstId, size: 'XXS' }, { playerId: secondId, size: 'L' }] }).expect(400);

    const ok = await submitProof(first.agent, entry, {
      amountPaid: 1000,
      jerseySizes: [{ playerId: firstId, size: 'M' }, { playerId: secondId, size: 'L' }],
    }).expect(201);
    assert.equal(ok.body.data.reference, 'GC-REF-0001');
    const stored = await models.payments.findOne({ registrationId: entry._id, type: 'tournament' }).lean();
    assert.equal(stored.jerseySizes.length, 2);
  });

  it('lets only the entry submitter pay, and shows the partner a read-only notice', async () => {
    const { tournament, category } = await openTournament();
    const first = await readyPlayer({ firstName: 'Ana' });
    const partner = await readyPlayer({ firstName: 'Ben' });
    const stranger = await readyPlayer({ firstName: 'Cy' });
    const entry = await entryWith({ tournament, category, players: [first, partner], type: 'doubles', amount: 500 });

    const details = await partner.agent.get(`/api/entries/${entry._id}/payment`).expect(200);
    assert.equal(details.body.data.canSubmit, false);
    assert.equal(details.body.data.readOnly, true);
    assert.equal(details.body.data.entry.handledBy, 'Ana Player');
    assert.equal(details.body.data.payment.gcashQrUrl, 'https://example.com/qr.png');
    assert.equal(details.body.data.payment.refundPolicyText, 'Refunds only before the withdrawal cutoff.');
    assert.equal(details.body.data.jerseyOption, false);

    await submitProof(partner.agent, entry, { reference: 'GC-PARTNER-1' }).expect(403);

    const own = await first.agent.get(`/api/entries/${entry._id}/payment`).expect(200);
    assert.equal(own.body.data.canSubmit, true);
    await submitProof(first.agent, entry, { reference: 'GC-SUBMITTER-1' }).expect(201);
    const view = await first.agent.get(`/api/entries/${entry._id}/payment`).expect(200);
    assert.equal(view.body.data.submissions[0].submittedBy, 'Ana Player');

    await stranger.agent.get(`/api/entries/${entry._id}/payment`).expect(404);
    await submitProof(stranger.agent, entry, { reference: 'GC-STRANGER' }).expect(404);
  });
});

describe('tournament payments — deadlines, expiry, reminders', () => {
  it('blocks payment after the deadline and expires the overdue entry', async () => {
    const { tournament, category } = await openTournament();
    const player = await readyPlayer();
    const entry = await entryWith({ tournament, category, players: [player], deadline: new Date(Date.now() - HOUR) });

    const blocked = await submitProof(player.agent, entry).expect(409);
    assert.equal(blocked.body.error.code, 'PAYMENT_CLOSED');
    const expired = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(expired.status, 'expired');
    assert.ok(expired.expiredAt);
  });

  it('releases the slot of an expired entry so a new entry can take it', async () => {
    const { tournament, category } = await openTournament();
    await models.tournament_categories.updateOne({ _id: category._id }, { $set: { slotLimit: 1 } });
    const holder = await readyPlayer({ firstName: 'Holder' });
    await entryWith({ tournament, category, players: [holder], deadline: new Date(Date.now() - HOUR) });

    const next = await readyPlayer({ firstName: 'Next' });
    const full = await next.agent.post(`/api/tournaments/${tournament._id}/entries`).send({ categoryId: String(category._id) });
    assert.equal(full.status, 201, 'expiry runs first, so the expired entry no longer holds the only slot');
  });

  it('expires only approved entries past their deadline; a proof waiting is never expired by the job', async () => {
    const { tournament, category } = await openTournament();
    const player = await readyPlayer();
    const waiting = await entryWith({ tournament, category, players: [player], status: 'payment_submitted', deadline: new Date(Date.now() - HOUR) });
    const overdue = await entryWith({ tournament, category, players: [await readyPlayer({ firstName: 'Late' })], deadline: new Date(Date.now() - HOUR) });

    const result = await runDuePaymentJobs({ models, config });
    assert.equal(result.expired, 1);
    assert.equal((await models.tournament_registrations.findById(waiting._id).lean()).status, 'payment_submitted');
    assert.equal((await models.tournament_registrations.findById(overdue._id).lean()).status, 'expired');
  });

  it('sends one payment reminder inside the lead window and none outside it', async () => {
    const { tournament, category } = await openTournament();
    const player = await readyPlayer({ firstName: 'Remind' });
    const soon = await entryWith({ tournament, category, players: [player], deadline: new Date(Date.now() + 12 * HOUR) });
    const later = await entryWith({ tournament, category, players: [await readyPlayer({ firstName: 'Later' })], deadline: new Date(Date.now() + 3 * DAY) });

    assert.equal(await runDuePaymentJobs({ models, config }).then(result => result.reminders), 1);
    assert.equal(await runDuePaymentJobs({ models, config }).then(result => result.reminders), 0, 'a reminder goes out only once');
    assert.ok((await models.tournament_registrations.findById(soon._id).lean()).paymentReminderSentAt);
    assert.ok(!(await models.tournament_registrations.findById(later._id).lean()).paymentReminderSentAt);
    assert.equal(await models.notifications.countDocuments({ userId: player.user._id, title: 'Payment due soon' }), 1);
    assert.ok(devOutbox.some(mail => mail.subject.startsWith('Payment due soon')));
  });
});

describe('tournament payments — manager decisions', () => {
  it('confirms a proof once: the entry becomes active and the payment is recorded as paid', async () => {
    const { organizer, tournament, category } = await openTournament();
    const player = await readyPlayer();
    const entry = await entryWith({ tournament, category, players: [player] });
    const submitted = await submitProof(player.agent, entry).expect(201);
    const paymentId = await models.payments.findOne({ registrationId: entry._id }).distinct('_id').then(ids => String(ids[0]));

    const confirmed = await organizer.agent.patch(`/api/organizer/payments/${paymentId}`).send({ action: 'confirm' }).expect(200);
    assert.equal(confirmed.body.data.status, 'paid');
    assert.equal(confirmed.body.data.decision.by, 'Test User');
    const active = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(active.status, 'active');
    assert.equal(active.paymentStatus, 'paid');
    const payment = await models.payments.findById(paymentId).lean();
    assert.equal(payment.status, 'paid');
    assert.ok(payment.confirmedAt);
    assert.equal(await models.notifications.countDocuments({ userId: player.user._id, title: 'Payment confirmed' }), 1);
    assert.ok(devOutbox.some(mail => mail.subject.startsWith('Payment confirmed, ready to compete')));

    await organizer.agent.patch(`/api/organizer/payments/${paymentId}`).send({ action: 'confirm' }).expect(409);
    await organizer.agent.patch(`/api/organizer/payments/${paymentId}`)
      .send({ action: 'reject', rejectionReason: 'unclear_proof' }).expect(409);
    assert.ok(submitted.body.data.id);
  });

  it('rejects a proof back to approved before the deadline, and to expired after it', async () => {
    const { organizer, tournament, category } = await openTournament();
    const player = await readyPlayer();
    const entry = await entryWith({ tournament, category, players: [player] });
    await submitProof(player.agent, entry, { reference: 'GC-REJ-1' }).expect(201);
    const first = await models.payments.findOne({ registrationId: entry._id }).lean();

    await organizer.agent.patch(`/api/organizer/payments/${first._id}`).send({ action: 'reject' }).expect(400);
    await organizer.agent.patch(`/api/organizer/payments/${first._id}`)
      .send({ action: 'reject', rejectionReason: 'other' }).expect(400);
    const rejected = await organizer.agent.patch(`/api/organizer/payments/${first._id}`)
      .send({ action: 'reject', rejectionReason: 'amount_not_exact' }).expect(200);
    assert.equal(rejected.body.data.status, 'rejected');
    assert.equal(rejected.body.data.decision.reason, 'Amount is not exact');
    const back = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(back.status, 'approved');
    assert.equal(back.paymentStatus, 'unpaid');

    await submitProof(player.agent, entry, { reference: 'GC-REJ-2' }).expect(201);
    const second = await models.payments.findOne({ registrationId: entry._id, status: 'pending' }).lean();
    await models.tournament_registrations.updateOne({ _id: entry._id }, { $set: { paymentDeadline: new Date(Date.now() - HOUR) } });
    await organizer.agent.patch(`/api/organizer/payments/${second._id}`)
      .send({ action: 'reject', rejectionReason: 'unclear_proof' }).expect(200);
    const expired = await models.tournament_registrations.findById(entry._id).lean();
    assert.equal(expired.status, 'expired');
  });

  it('lets the player repay with the same reference after a rejection', async () => {
    const { organizer, tournament, category } = await openTournament();
    const player = await readyPlayer();
    const entry = await entryWith({ tournament, category, players: [player] });
    await submitProof(player.agent, entry, { reference: 'GC-SAME-REF' }).expect(201);
    const first = await models.payments.findOne({ registrationId: entry._id }).lean();
    await organizer.agent.patch(`/api/organizer/payments/${first._id}`)
      .send({ action: 'reject', rejectionReason: 'unclear_proof' }).expect(200);
    assert.equal((await models.tournament_registrations.findById(entry._id).lean()).status, 'approved');
    // The failed proof keeps its reference for the audit trail, but the same
    // reference can be used again for the new proof.
    const repaid = await submitProof(player.agent, entry, { reference: 'GC-SAME-REF' }).expect(201);
    assert.equal(repaid.body.data.status, 'pending');
    assert.equal(await models.payments.countDocuments({ registrationId: entry._id, providerReference: 'GC-SAME-REF' }), 2);
  });

  it('writes audit entries for submission, confirmation, and proof views', async () => {
    const { organizer, tournament, category } = await openTournament();
    const player = await readyPlayer();
    const entry = await entryWith({ tournament, category, players: [player] });
    await submitProof(player.agent, entry, { reference: 'GC-AUD-1' }).expect(201);
    const payment = await models.payments.findOne({ registrationId: entry._id }).lean();
    await organizer.agent.patch(`/api/organizer/payments/${payment._id}`).send({ action: 'confirm' }).expect(200);
    const url = await organizer.agent.get(`/api/organizer/payments/${payment._id}/proof/url`).expect(200);
    await organizer.agent.get(url.body.data.url).expect(200);
    await new Promise(resolve => setTimeout(resolve, 50));
    for (const action of ['payment_submitted', 'payment_confirmed', 'payment_proof_viewed']) {
      assert.ok(await models.admin_audit.countDocuments({ action }) >= 1, `missing audit action ${action}`);
    }
  });
});

describe('tournament payments — proof privacy and the Payments page', () => {
  it('serves proofs only to managers of that tournament, with short-lived signed links', async () => {
    const { organizer, tournament, category } = await openTournament();
    const player = await readyPlayer();
    const entry = await entryWith({ tournament, category, players: [player] });
    await submitProof(player.agent, entry, { reference: 'GC-PRIV-1' }).expect(201);
    const payment = await models.payments.findOne({ registrationId: entry._id }).lean();

    const signed = await organizer.agent.get(`/api/organizer/payments/${payment._id}/proof/url`).expect(200);
    assert.match(signed.body.data.url, /\/proof\/content\?token=/);
    const content = await organizer.agent.get(signed.body.data.url).expect(200);
    assert.equal(content.headers['content-type'], 'application/pdf');
    assert.equal(content.headers['cache-control'], 'private, no-store');

    const outsider = await account(['tournament_organizer']);
    await outsider.agent.get(`/api/organizer/payments/${payment._id}/proof/url`).expect(403);
    await outsider.agent.get(signed.body.data.url).expect(403);
    await player.agent.get(`/api/organizer/payments/${payment._id}`).expect(403);
    await player.agent.get(signed.body.data.url).expect(403);
  });

  it('totals collected, to-verify and unpaid amounts, and filters the list by status', async () => {
    const { organizer, tournament, category } = await openTournament();
    const unpaid = await entryWith({ tournament, category, players: [await readyPlayer({ firstName: 'Un' })], amount: 500 });
    const paidPlayer = await readyPlayer({ firstName: 'Paid' });
    const waitingPlayer = await readyPlayer({ firstName: 'Wait' });
    await entryWith({ tournament, category, players: [paidPlayer], status: 'active', amount: 500 });
    const waiting = await entryWith({ tournament, category, players: [waitingPlayer], amount: 500 });
    await submitProof(waitingPlayer.agent, waiting, { reference: 'GC-TOT-1' }).expect(201);

    const all = await organizer.agent.get(`/api/organizer/payments?tournamentId=${tournament._id}`).expect(200);
    assert.equal(all.body.meta.totals.collected, 500);
    assert.equal(all.body.meta.totals.toVerify, 500);
    assert.equal(all.body.meta.totals.unpaid, 500);
    assert.equal(all.body.meta.totals.paidCount, 1);
    assert.equal(all.body.meta.perCategory[0].collected, 500);

    const toVerify = await organizer.agent.get('/api/organizer/payments?status=to_verify').expect(200);
    assert.equal(toVerify.body.data.length, 1);
    assert.equal(toVerify.body.data[0].reference, 'GC-TOT-1');
    assert.ok(unpaid._id);
  });
});

describe('tournament payments — official players list', () => {
  it('stays hidden until the organizer time, then shows only names, category and team', async () => {
    const { organizer, tournament, category } = await openTournament();
    const viewer = await readyPlayer({ firstName: 'Viewer' });
    const alpha = await readyPlayer({ firstName: 'Alpha', lastName: 'Zulu', suffix: 'Jr.', team: '' });
    await entryWith({ tournament, category, players: [alpha], amount: 500, teamName: '' });
    await entryWith({ tournament, category, players: [await readyPlayer({ firstName: 'Beta' })], status: 'active', amount: 500 });

    const hidden = await viewer.agent.get(`/api/tournaments/${tournament._id}/official-players`).expect(200);
    assert.deepEqual(hidden.body.data, []);
    assert.equal(hidden.body.meta.visible, false);
    assert.equal(hidden.body.meta.visibleFrom, null);

    const future = new Date(Date.now() + DAY).toISOString();
    await organizer.agent.patch(`/api/tournaments/${tournament._id}`).send({ officialPlayersFrom: future }).expect(200);
    const stillHidden = await viewer.agent.get(`/api/tournaments/${tournament._id}/official-players`).expect(200);
    assert.equal(stillHidden.body.meta.visible, false);

    await organizer.agent.patch(`/api/tournaments/${tournament._id}`)
      .send({ officialPlayersFrom: new Date(Date.now() - HOUR).toISOString() }).expect(200);
    const shown = await viewer.agent.get(`/api/tournaments/${tournament._id}/official-players`).expect(200);
    assert.equal(shown.body.meta.visible, true);
    assert.equal(shown.body.data.length, 2);
    for (const row of shown.body.data) {
      assert.deepEqual(Object.keys(row).sort(), ['category', 'hasGuests', 'names', 'players', 'team']);
    }
    assert.deepEqual(shown.body.data.map(row => row.names), ['Beta Player', 'Alpha Zulu Jr.']);
    assert.equal(shown.body.data[1].players[0].suffix, 'Jr.');
    const serialized = JSON.stringify(shown.body);
    assert.doesNotMatch(serialized, /@example\.com|ENT-|GC-|_id|passwordHash/);

    const paid = await viewer.agent.get(`/api/tournaments/${tournament._id}/official-players?paid=true`).expect(200);
    assert.equal(paid.body.data.length, 1);
    assert.equal(paid.body.data[0].names, 'Beta Player');

    const searched = await viewer.agent.get(`/api/tournaments/${tournament._id}/official-players?q=none`).expect(200);
    assert.equal(searched.body.data.length, 1);
  });

  it('lets organizers edit only the official players time on an open tournament', async () => {
    const { organizer, tournament } = await openTournament();
    await organizer.agent.patch(`/api/tournaments/${tournament._id}`).send({ name: 'Renamed' }).expect(409);
    await organizer.agent.patch(`/api/tournaments/${tournament._id}`).send({ officialPlayersFrom: null }).expect(200);
  });
});
