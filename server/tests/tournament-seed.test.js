import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createModels, setupDatabase } from '../src/models/index.js';
import { generateTournamentPlayerId, identityKey } from '../src/services/verification.js';

const config = {
  SESSION_SECRET: 'test-only-tournament-seed-secret-123456',
  SESSION_MAX_AGE_MS: 3600000,
  CORS_ORIGIN: 'http://localhost:5173',
  COOKIE_SECURE: false,
  TRUST_PROXY: 1,
  BCRYPT_ROUNDS: 10,
};
const DAY = 86400000;
const ADDRESS = { regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001' };
const PDF = { filename: 'TEST-DATA-document.pdf', contentType: 'application/pdf' };
const DOC = Buffer.from('%PDF-1.4 TEST DATA');

let replica;
let connection;
let models;
let app;
let passwordHash;

before(async () => {
  replica = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
  });
  connection = await mongoose.createConnection(replica.getUri('shuddle_tournament_seed_test'), { autoIndex: false }).asPromise();
  models = createModels(connection);
  await setupDatabase(connection);
  passwordHash = await bcrypt.hash('TEST-DATA-password-123', 10);
}, { timeout: 180000 });

beforeEach(async () => {
  for (const model of Object.values(models)) await model.deleteMany({});
  app = await createApp({ connection, models, config });
});

after(async () => {
  await connection?.close();
  await replica?.stop();
});

let loginNumber = 0;
async function account(email, firstName, lastName, role = 'player') {
  const user = await models.users.create({
    email, passwordHash, roles: role === 'organizer' ? ['player', 'tournament_organizer'] : ['player'],
    status: 'active', profile: { firstName, lastName },
  });
  const agent = request.agent(app);
  const loginIp = `192.0.2.${loginNumber += 1}`;
  await agent.post('/api/auth/login').set('X-Forwarded-For', loginIp)
    .send({ email, password: 'TEST-DATA-password-123' }).expect(200);
  return { user, agent };
}

async function readyPlayer(email, firstName, sex, birthdate, team, under18 = false) {
  const player = await account(email, firstName, 'TEST DATA');
  await player.agent.patch('/api/profile').send({
    firstName, lastName: 'TEST DATA', birthdate, sex, team, address: ADDRESS,
  }).expect(200);
  for (const kind of ['valid_id', ...(under18 ? ['guardian_id', 'birth_certificate'] : [])]) {
    await player.agent.post(`/api/profile/documents/${kind}`).attach('file', DOC, PDF).expect(201);
  }
  // Entries require verified Tournament Players (Part 1); approve via direct DB write like other tests.
  await models.users.updateOne({ _id: player.user._id }, { $set: {
    'profile.verificationStatus': 'verified',
    'profile.tournamentPlayerId': generateTournamentPlayerId(),
    'profile.identityKey': identityKey({ firstName, lastName: 'TEST DATA', birthdate: new Date(`${birthdate}T00:00:00.000Z`) }),
    'profile.verificationSubmittedAt': new Date(),
    'profile.verificationDecidedAt': new Date(),
  } });
  player.user = await models.users.findById(player.user._id);
  return player;
}

describe('isolated Test Tournament pending-entry seed', () => {
  it('creates 12 complete unreviewed entries per screenshot category', async () => {
    const manager = await account('organizer@shuddle.local', 'Test', 'Organizer', 'organizer');
    const now = Date.now();
    const startsAt = new Date(now + 10 * DAY);
    const endsAt = new Date(now + 11 * DAY);
    const created = await manager.agent.post('/api/tournaments').send({
      name: 'TEST DATA - Test Tournament',
      venue: 'EastWood Sport Complex',
      description: 'TEST DATA - tournament description',
      rules: 'TEST DATA - tournament rules',
      posterUrl: 'https://example.com/test-poster.png',
      startsAt,
      endsAt,
      registrationOpensAt: new Date(now - DAY),
      registrationClosesAt: new Date(now + 5 * DAY),
      contactPerson: { name: 'TEST DATA Coach', phone: '+63 917 000 0000', email: 'coach@example.test' },
      payment: {
        gcashQrUrl: 'https://example.com/test-qr.png',
        bankDetails: 'TEST DATA Bank 0000',
        paymentDeadline: new Date(now + 6 * DAY),
        refundPolicyText: 'TEST DATA - test-only policy',
      },
    }).expect(201);
    const tournamentId = created.body.data._id;

    const womens = (await manager.agent.post(`/api/tournaments/${tournamentId}/categories`).send({
      type: 'doubles', gender: 'womens', entryFee: 1000, slotLimit: 20,
      format: 'group_then_knockout', numGroups: 4, groupSize: 5,
      qualifyPerGroup: 2, knockoutStartAt: 'quarterfinals', levelLabel: 'Open',
    }).expect(201)).body.data;
    const mens = (await manager.agent.post(`/api/tournaments/${tournamentId}/categories`).send({
      type: 'singles', gender: 'mens', ageGroup: 'U-18', levelLabel: 'Open',
      entryFee: 500, slotLimit: 10, format: 'single_elimination',
    }).expect(201)).body.data;
    await manager.agent.patch(`/api/tournaments/${tournamentId}`).send({ status: 'open' }).expect(200);

    const womenPlayers = [];
    for (let index = 0; index < 24; index += 1) {
      const email = index === 0 ? 'player@shuddle.local'
        : index === 1 ? 'player2@shuddle.local'
          : `test-doubles-${String(index + 1).padStart(2, '0')}@example.test`;
      womenPlayers.push(await readyPlayer(
        email, `Doubles Player ${index + 1}`, 'female', '1998-04-12', `TEST Club ${index + 1}`,
      ));
    }
    for (let index = 0; index < 12; index += 1) {
      const first = womenPlayers[index * 2];
      const partner = womenPlayers[index * 2 + 1];
      const createdEntry = await first.agent.post(`/api/tournaments/${tournamentId}/entries`).send({
        categoryId: String(womens._id), partnerId: String(partner.user._id), teamName: `TEST Doubles ${index + 1}`,
      }).expect(201);
      assert.equal(createdEntry.body.data.status, 'pending_partner');
      await partner.agent.patch(`/api/entries/${createdEntry.body.data._id}/partner`).send({ action: 'accept' }).expect(200);
    }

    const singlesPlayers = [];
    for (let index = 0; index < 12; index += 1) {
      singlesPlayers.push(await readyPlayer(
        `test-singles-${String(index + 1).padStart(2, '0')}@example.test`,
        `Singles Player ${index + 1}`, 'male', '2012-04-12', `TEST School ${index + 1}`, true,
      ));
    }
    for (let index = 0; index < singlesPlayers.length; index += 1) {
      const player = singlesPlayers[index];
      await player.agent.post(`/api/tournaments/${tournamentId}/entries`).send({
        categoryId: String(mens._id), teamName: `TEST School ${index + 1}`,
      }).expect(201);
    }

    const entries = await models.tournament_registrations.find({ tournamentId }).lean();
    assert.equal(entries.length, 24);
    assert.equal(entries.filter(entry => String(entry.categoryId) === String(womens._id) && entry.status === 'under_review').length, 12);
    assert.equal(entries.filter(entry => String(entry.categoryId) === String(mens._id) && entry.status === 'under_review').length, 12);
    assert.equal(await models.player_documents.countDocuments({}), 60);
    assert.equal(await models.tournament_registrations.countDocuments({
      categoryId: mens._id, status: { $in: ['active', 'approved', 'payment_submitted', 'confirmed'] },
    }), 0);
    assert.deepEqual(
      entries.find(entry => String(entry.categoryId) === String(womens._id)).playerIds.map(String),
      [String(womenPlayers[0].user._id), String(womenPlayers[1].user._id)],
    );
    assert.equal(await models.player_documents.countDocuments({ userId: { $in: singlesPlayers.map(player => player.user._id) } }), 36);
    assert.equal((await manager.agent.get('/api/organizer/dashboard').expect(200)).body.data.counts.registrationsAwaiting, 24);
    assert.equal((await manager.agent.get(`/api/organizer/registrations?tournamentId=${tournamentId}`).expect(200)).body.meta.total, 24);
    assert.equal((await models.tournaments.findById(tournamentId).lean()).status, 'open');
    assert.equal(womens.slotLimit, 20);
    assert.equal(mens.slotLimit, 10);
  });
});
