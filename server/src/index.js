import { readConfig } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { createModels } from './models/index.js';
import { createApp } from './app.js';

function firstIssue(error) {
  const issue = error?.issues?.[0];
  if (issue) return `${issue.path.join('.') || 'config'}: ${issue.message}`;
  return error?.message || String(error);
}

let config;
try {
  config = readConfig();
} catch (error) {
  console.error(`[shuddle] Invalid server configuration: ${firstIssue(error)}`);
  console.error('[shuddle] Fix: copy server/.env.example to server/.env, then set SESSION_SECRET to 32+ random chars (node -e "console.log(require(\'node:crypto\').randomBytes(48).toString(\'hex\'))") and MONGODB_URI to your replica-set URI.');
  process.exit(1);
}
if (!config.CONFIG_ENCRYPTION_KEY_HEX) {
  console.warn('[shuddle] CONFIG_ENCRYPTION_KEY_HEX is unset — custom integration secret writes are disabled; legacy plaintext overrides remain readable until migrated.');
}

let connection;
try {
  connection = await connectDatabase(config.MONGODB_URI);
} catch (error) {
  console.error(`[shuddle] Cannot reach MongoDB: ${error.message}`);
  const serverErrors = [...(error.reason?.servers?.values() ?? [])]
    .map(server => server.error?.message)
    .filter(Boolean);
  if (serverErrors.length) console.error(`[shuddle] Server detail: ${serverErrors[0]}`);
  console.error('[shuddle] Check Atlas Network Access for your current public IP and cluster status; verify the database URI in server/.env. For local development, see context/LOCAL_SETUP.md.');
  process.exit(1);
}

const models = createModels(connection);
const app = await createApp({ connection, models, config });
const server = app.listen(config.PORT, () => console.log(`Shuddle Arena API listening on port ${config.PORT}`));
server.on('error', (error) => {
  if (error?.code === 'EADDRINUSE') {
    console.error(`[shuddle] Port ${config.PORT} is already in use — stop the other API process or set PORT in server/.env.`);
    process.exit(1);
  }
  throw error;
});
server.requestTimeout = 30000;
server.headersTimeout = 35000;
// Outlive the host proxy's idle connections; Node's 5s default causes intermittent 502s on Render.
server.keepAliveTimeout = 120000;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => {
      await connection.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
}
