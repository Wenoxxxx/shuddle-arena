import { readConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { createModels } from '../src/models/index.js';
import { runDuePaymentJobs } from '../src/services/tournament-payments.js';

/**
 * Scheduled job: expires overdue approved entries and sends payment reminders.
 * Safe to run repeatedly (every change is conditional). Run it every 15 minutes with an
 * OS scheduler, e.g. Windows Task Scheduler or the host's cron.
 */
const config = readConfig();
const connection = await connectDatabase(config.MONGODB_URI);
try {
  const models = createModels(connection);
  const result = await runDuePaymentJobs({ models, config });
  console.log(`Payment jobs: ${result.expired} expired, ${result.reminders} reminders sent`);
} finally {
  await connection.close();
}
