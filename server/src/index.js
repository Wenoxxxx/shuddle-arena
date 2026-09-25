import { readConfig } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { createModels } from './models/index.js';
import { createApp } from './app.js';

const config = readConfig();
const connection = await connectDatabase(config.MONGODB_URI);
const models = createModels(connection);
const app = await createApp({ connection, models, config });
const server = app.listen(config.PORT, () => console.log(`Shuddle Arena API listening on port ${config.PORT}`));
server.requestTimeout = 30000;
server.headersTimeout = 35000;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => {
      await connection.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
}
