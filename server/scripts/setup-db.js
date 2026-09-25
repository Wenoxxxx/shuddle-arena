import { readConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { setupDatabase } from '../src/models/index.js';

const config = readConfig();
const connection = await connectDatabase(config.MONGODB_URI);
try {
  await setupDatabase(connection);
  console.log(`Database validators and indexes ready: ${connection.name}`);
} finally {
  await connection.close();
}
