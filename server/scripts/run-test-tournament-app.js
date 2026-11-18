import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { createModels, setupDatabase } from '../src/models/index.js';
import { normalizeAddress } from '../src/services/psgc.js';
import { storePlayerDocument } from '../src/services/documents.js';
import { recordManualCashPayment } from '../src/services/tournament-payments.js';

const PORT = 4010;
const DAY = 86400000;
const PASSWORD = 'TEST-DATA-password-123';
const COMPLETE_ADDRESS = normalizeAddress({
  regionCode: '13', provinceCode: '803', cityCode: '80300', barangayCode: '80300001',
});
const TEST_PDF = Buffer.from('%PDF-1.4 TEST DATA - not a real identity document');
const config = {
  NODE_ENV: 'test',
  SESSION_SECRET: 'isolated-test-app-session-secret-123456',
  SESSION_MAX_AGE_MS: DAY,
  CORS_ORIGIN: 'http://localhost:5174',
  COOKIE_SECURE: false,
  TRUST_PROXY: 0,
  BCRYPT_ROUNDS: 10,
  DOCUMENT_MAX_BYTES: 5 * 1024 * 1024,
  DOCUMENT_URL_TTL_SECONDS: 300,
};

const replica = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  binary: process.env.MONGOMS_SYSTEM_BINARY ? { systemBinary: process.env.MONGOMS_SYSTEM_BINARY } : undefined,
});
const connection = await mongoose.createConnection(replica.getUri('shuddle_tournament_demo_test'), { autoIndex: false }).asPromise();

async function shutdown() {
  await connection.close();
  await replica.stop();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  await setupDatabase(connection);
  const models = createModels(connection);
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const now = new Date();
  const [organizer] = await models.users.create([{
    email: 'organizer@shuddle.local', passwordHash, roles: ['player', 'tournament_organizer'],
    status: 'active', profile: { firstName: 'Test', lastName: 'Organizer' },
  }]);

  const startAt = new Date(+now + 10 * DAY);
  const endAt = new Date(+now + 11 * DAY);
  const tournament = await models.tournaments.create({
    organizerId: organizer._id,
    name: 'TEST DATA - Test Tournament',
    venue: 'EastWood Sport Complex',
    status: 'open',
    startsAt: startAt,
    endsAt: endAt,
    registrationOpensAt: new Date(+now - DAY),
    registrationClosesAt: new Date(+now + 5 * DAY),
    payment: {
      paymentDeadline: new Date(+now + 6 * DAY),
      refundPolicyText: 'TEST DATA - test-only policy',
    },
    contactPerson: { name: 'Test Organizer', email: organizer.email },
  });
  await models.tournament_organizers.create({
    tournamentId: tournament._id, userId: organizer._id, role: 'main', status: 'active',
  });
  const [womensDoubles, mensSingles] = await models.tournament_categories.create([
    {
      tournamentId: tournament._id, type: 'doubles', gender: 'womens',
      entryFee: 1000, slotLimit: 20, format: 'group_then_knockout',
      numGroups: 4, groupSize: 5, qualifyPerGroup: 2,
      knockoutStartAt: 'quarterfinals', levelLabel: 'Open',
    },
    {
      tournamentId: tournament._id, type: 'singles', gender: 'mens',
      ageGroup: 'U-18', levelLabel: 'Open', entryFee: 500,
      slotLimit: 12, format: 'single_elimination', requiresBirthCert: true,
    },
  ]);

  async function addPlayer({ email, firstName, sex, birthdate, team, minor = false }) {
    const [user] = await models.users.create([{
      email, passwordHash, roles: ['player'], status: 'active',
      profile: {
        firstName, lastName: 'TEST DATA', birthdate: new Date(`${birthdate}T00:00:00Z`), sex,
        phone: '+639170000000', team, address: COMPLETE_ADDRESS, idStatus: 'unverified',
      },
    }]);
    const kinds = ['valid_id', ...(minor ? ['guardian_id', 'birth_certificate'] : [])];
    for (const kind of kinds) {
      await storePlayerDocument({
        models, connection, userId: user._id, kind,
        file: {
          originalname: `TEST-DATA-${kind}.pdf`, mimetype: 'application/pdf',
          size: TEST_PDF.length, buffer: TEST_PDF,
        },
      });
    }
    return user;
  }

  const doublesPlayers = [];
  for (let index = 0; index < 24; index += 1) {
    doublesPlayers.push(await addPlayer({
      email: index === 0 ? 'player@shuddle.local'
        : index === 1 ? 'player2@shuddle.local'
          : `test-doubles-${String(index + 1).padStart(2, '0')}@example.test`,
      firstName: index === 0 ? 'Player' : index === 1 ? 'Player Two' : `Doubles ${index + 1}`,
      sex: 'female', birthdate: '1998-04-12', team: `TEST Doubles Club ${index + 1}`,
    }));
  }
  const singlesPlayers = [];
  for (let index = 0; index < 12; index += 1) {
    singlesPlayers.push(await addPlayer({
      email: `test-singles-${String(index + 1).padStart(2, '0')}@example.test`,
      firstName: `Singles ${index + 1}`, sex: 'male', birthdate: '2012-04-12',
      team: `TEST School ${index + 1}`, minor: true,
    }));
  }

  const entries = [];
  for (let index = 0; index < 12; index += 1) {
    const players = doublesPlayers.slice(index * 2, index * 2 + 2);
    entries.push({
      tournamentId: tournament._id, categoryId: womensDoubles._id,
      playerIds: players.map(player => player._id), registeredBy: players[0]._id,
      submittedBy: players[0]._id, partnerId: players[1]._id, partnerStatus: 'accepted',
      amount: womensDoubles.entryFee, currency: 'PHP',
      teamName: `TEST Doubles ${index + 1}`, submittedAt: now, createdAt: now,
    });
  }
  for (let index = 0; index < 12; index += 1) {
    const player = singlesPlayers[index];
    entries.push({
      tournamentId: tournament._id, categoryId: mensSingles._id,
      playerIds: [player._id], registeredBy: player._id, submittedBy: player._id,
      amount: mensSingles.entryFee, currency: 'PHP',
      teamName: `TEST School ${index + 1}`, submittedAt: now, createdAt: now,
    });
  }
  const approved = await models.tournament_registrations.insertMany(entries.map((entry, index) => ({
    ...entry, status: 'approved', decision: 'approved', decidedBy: organizer._id,
    approvedAt: now, decidedAt: now, paymentDeadline: tournament.payment.paymentDeadline,
    entryCode: `ENT-${String(index + 1).padStart(6, '0')}`, paymentStatus: 'unpaid',
  })));
  for (const entry of approved) {
    await recordManualCashPayment({ models, connection, config, entry, actor: organizer, now });
  }

  const app = await createApp({ connection, models, config });
  const server = app.listen(PORT, '127.0.0.1', () => {
    console.log('Isolated TEST DATA app ready at http://localhost:5174');
    console.log(`Organizer: ${organizer.email}`);
    console.log(`Test-only password: ${PASSWORD}`);
    console.log('Ready for draws: 12 paid women’s doubles pairs and 12 paid men’s singles entries.');
    console.log('Memory database only. Stop with Ctrl+C; all data then disappears.');
  });
  server.on('close', shutdown);
} catch (error) {
  console.error('Isolated tournament test app failed:', error.message);
  await connection.close();
  await replica.stop();
  process.exitCode = 1;
}
