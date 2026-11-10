import bcrypt from 'bcrypt';
import { z } from 'zod';
import { readConfig } from '../src/config/env.js';
import { connectDatabase, isLocalMongoUri } from '../src/config/db.js';
import { createModels, setupDatabase } from '../src/models/index.js';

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

  await models.facility_staff.findOneAndUpdate(
    { userId: staff._id },
    { $set: { userId: staff._id, status: 'active', permissions: ['bookings', 'check_ins', 'reports', 'issues', 'refunds'] } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );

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

  console.log('Local seed complete.');
  console.log('Database:', connection.name);
  console.log('Users: superadmin@shuddle.local, owner@shuddle.local, staff@shuddle.local, player@shuddle.local');
  console.log('Password: the value supplied in SEED_PASSWORD');
  console.log('Courts: Local Court 1');
} finally {
  await connection.close();
}
