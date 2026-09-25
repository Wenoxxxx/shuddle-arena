import bcrypt from 'bcrypt';
import { z } from 'zod';
import { readConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { createModels } from '../src/models/index.js';

const config = readConfig();
const input = z.object({
  ADMIN_EMAIL: z.email().toLowerCase(),
  ADMIN_PASSWORD: z.string().min(12).refine(value => Buffer.byteLength(value) <= 72),
  ADMIN_FIRST_NAME: z.string().min(1).default('Arena'),
  ADMIN_LAST_NAME: z.string().min(1).default('Admin'),
}).parse(process.env);
const connection = await connectDatabase(config.MONGODB_URI);
try {
  const models = createModels(connection);
  if (await models.users.exists({ email: input.ADMIN_EMAIL })) throw new Error('Account already exists; existing accounts are never overwritten by this command');
  await models.users.create({ email: input.ADMIN_EMAIL, passwordHash: await bcrypt.hash(input.ADMIN_PASSWORD, config.BCRYPT_ROUNDS), roles: ['superadmin'], status: 'active', profile: { firstName: input.ADMIN_FIRST_NAME, lastName: input.ADMIN_LAST_NAME } });
  console.log('Administrator created. Remove ADMIN_PASSWORD from the environment after provisioning.');
} finally {
  await connection.close();
}
