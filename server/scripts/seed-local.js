import bcrypt from 'bcrypt';
import { z } from 'zod';
import { readConfig } from '../src/config/env.js';
import { connectDatabase, isLocalMongoUri } from '../src/config/db.js';
import { createModels, setupDatabase } from '../src/models/index.js';
import { PICKLEBALL_RULE_DEFAULTS, defaultStageFormats } from '../src/services/sports.js';

const config = readConfig();
const seedInput = z.object({
  SEED_PASSWORD: z.string().min(12).refine(value => Buffer.byteLength(value) <= 72),
}).parse(process.env);

if (process.env.NODE_ENV === 'production') throw new Error('The local seed refuses to run in production');
if (!isLocalMongoUri(config.MONGODB_URI)) {
  throw new Error('The local seed only accepts a localhost MongoDB URI');
}

const now = new Date();
const passwordHash = await bcrypt.hash(seedInput.SEED_PASSWORD, config.BCRYPT_ROUNDS);
const connection = await connectDatabase(config.MONGODB_URI);

async function upsertUser(models, email, profile, roles) {
  return models.users.findOneAndUpdate(
    { email },
    { $set: { email, passwordHash, profile, roles, status: 'active', emailVerifiedAt: now, updatedAt: now } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
}

const DAY = 86400000;
const PICKLEBALL_NAME = 'Local Pickleball Open';
const PICKLEBALL_ROSTER = [
  ['Paolo', 'Marquez'], ['Adrian', 'Garcia'], ['Rafael', 'Uy'], ['Gabriel', 'Tolentino'],
  ['Enzo', 'Velasco'], ['Joaquin', 'Rivera'], ['Carlo', 'Morales'], ['Nathan', 'Reyes'],
  ['Diego', 'Padilla'], ['Marco', 'Alonzo'], ['Elias', 'Dumlao'], ['Luis', 'Santos'],
  ['Miguel', 'Torres'], ['Jose', 'Navarro'], ['Andres', 'Lim'], ['Tomas', 'Cruz'],
];

// Draw-ready pickleball tournament: open, one double-elimination category, 8 paid pairs.
// Entries are written as already paid instead of going through recordManualCashPayment,
// which would email the seed addresses.
async function seedPickleballTournament(models) {
  if (await models.tournaments.exists({ name: PICKLEBALL_NAME })) return { created: false };

  const organizer = await upsertUser(models, 'organizer@shuddle.local',
    { firstName: 'Local', lastName: 'Organizer' }, ['player', 'tournament_organizer']);
  await models.users.updateOne({ _id: organizer._id }, { $set: { organizerSport: 'pickleball' } });
  const players = [];
  for (const [index, [firstName, lastName]] of PICKLEBALL_ROSTER.entries()) {
    players.push(await upsertUser(models, `pickleball-${String(index + 1).padStart(2, '0')}@shuddle.local`, {
      firstName, lastName, sex: 'male', birthdate: new Date('1995-06-15T00:00:00Z'),
      team: index % 4 < 2 ? 'Malaybalay Dinkers' : 'Valencia Paddle Club',
    }, ['player']));
  }

  const tournament = await models.tournaments.create({
    organizerId: organizer._id,
    name: PICKLEBALL_NAME,
    sport: 'pickleball',
    pickleballRules: PICKLEBALL_RULE_DEFAULTS,
    venue: 'Local Court 1',
    status: 'open',
    startsAt: new Date(+now + 10 * DAY),
    endsAt: new Date(+now + 11 * DAY),
    registrationOpensAt: new Date(+now - DAY),
    registrationClosesAt: new Date(+now + 5 * DAY),
    payment: { paymentDeadline: new Date(+now + 6 * DAY), refundPolicyText: 'Local seed policy' },
    contactPerson: { name: 'Local Organizer', email: organizer.email },
  });
  await models.tournament_organizers.create({ tournamentId: tournament._id, userId: organizer._id, role: 'main', status: 'active' });
  const category = await models.tournament_categories.create({
    tournamentId: tournament._id, type: 'doubles', gender: 'mens', levelLabel: 'Open',
    entryFee: 800, slotLimit: 16, format: 'double_elimination',
    stageFormats: defaultStageFormats(tournament),
  });

  for (let index = 0; index < players.length / 2; index += 1) {
    const [first, second] = players.slice(index * 2, index * 2 + 2);
    const entry = await models.tournament_registrations.create({
      tournamentId: tournament._id, categoryId: category._id,
      playerIds: [first._id, second._id], registeredBy: first._id, submittedBy: first._id,
      partnerId: second._id, partnerStatus: 'accepted', teamName: first.profile.team,
      amount: category.entryFee, currency: 'PHP', submittedAt: now, createdAt: now,
      status: 'active', decision: 'approved', decidedBy: organizer._id, approvedAt: now, decidedAt: now,
      paymentDeadline: tournament.payment.paymentDeadline, paymentStatus: 'paid',
      entryCode: `PKL-${String(index + 1).padStart(6, '0')}`,
    });
    await models.payments.create({
      userId: first._id, type: 'tournament', registrationId: entry._id,
      amount: entry.amount, currency: 'PHP', method: 'cash', provider: 'Cash / in person',
      status: 'paid', createdAt: now, paidAt: now, confirmedBy: organizer._id, confirmedAt: now,
    });
  }
  return { created: true };
}

try {
  await setupDatabase(connection);
  const models = createModels(connection);
  const [, , staff, player] = await Promise.all([
    upsertUser(models, 'superadmin@shuddle.local', { firstName: 'Local', lastName: 'Superadmin' }, ['superadmin']),
    upsertUser(models, 'owner@shuddle.local', { firstName: 'Local', lastName: 'Court Owner' }, ['court_owner']),
    upsertUser(models, 'staff@shuddle.local', { firstName: 'Local', lastName: 'Staff' }, ['staff']),
    upsertUser(models, 'player@shuddle.local', { firstName: 'Local', lastName: 'Player' }, ['player']),
  ]);

  const court = await models.courts.findOneAndUpdate(
    { name: 'Local Court 1' },
    {
      $set: {
        name: 'Local Court 1',
        courtNumber: '1',
        type: 'standard',
        hourlyRate: 450,
        status: 'available',
      },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );

  // Staff role and users.staff move together (services/staff.js).
  await models.users.updateOne({ _id: staff._id, 'staff.status': { $ne: 'active' } }, { $set: { staff: { status: 'active', joinedAt: now } } });

  const startAt = new Date(Date.now() + 86400000);
  const endAt = new Date(startAt.getTime() + 3600000);
  await models.bookings.findOneAndUpdate(
    { courtId: court._id, playerId: player._id, notes: 'Local seed booking' },
    {
      $set: {
        courtId: court._id,
        playerId: player._id,
        startAt,
        endAt,
        durationMinutes: 60,
        amount: 450,
        status: 'pending',
        paymentStatus: 'unpaid',
        source: 'online',
        notes: 'Local seed booking',
      },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );

  const pickleball = await seedPickleballTournament(models);

  console.log('Local seed complete.');
  console.log('Database:', connection.name);
  console.log('Users: superadmin@shuddle.local, owner@shuddle.local, staff@shuddle.local, player@shuddle.local');
  console.log('Password: the value supplied in SEED_PASSWORD');
  console.log('Courts: Local Court 1');
  console.log(pickleball.created
    ? `Pickleball: "${PICKLEBALL_NAME}" by organizer@shuddle.local, 8 paid men's doubles pairs ready for a double-elimination draw`
    : `Pickleball: "${PICKLEBALL_NAME}" already exists, left unchanged`);
} finally {
  await connection.close();
}
