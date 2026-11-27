import { readConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { createModels } from '../src/models/index.js';
import { runDuePaymentJobs } from '../src/services/tournament-payments.js';
import { runRecoveryJobs } from '../src/services/account-recovery.js';
import { runScheduleReminderJob } from '../src/services/scheduling.js';
import { runDefaultTimerExpiryJob, runUmpireCodeExpiryJob } from '../src/services/umpires.js';

/**
 * Scheduled job: expires overdue approved entries and sends payment reminders.
 * Safe to run repeatedly (every change is conditional). Run it every 15 minutes with an
 * OS scheduler, e.g. Windows Task Scheduler or the host's cron.
 */
const config = readConfig();
const connection = await connectDatabase(config.MONGODB_URI);
try {
  const models = createModels(connection);
  const payments = await runDuePaymentJobs({ models, config });
  const recovery = await runRecoveryJobs({ models, connection, config });
  const schedule = await runScheduleReminderJob({ models });
  const umpires = await runUmpireCodeExpiryJob({ models });
  const defaults = await runDefaultTimerExpiryJob({ models, connection });
  console.log(`Payment jobs: ${payments.expired} expired, ${payments.reminders} reminders sent`);
  console.log(`Recovery jobs: ${recovery.applied} holds applied`);
  console.log(`Schedule jobs: ${schedule.reminders} next-match reminders sent`);
  console.log(`Umpire jobs: ${umpires.expired} codes expired, ${defaults.expired} default walkovers recorded`);
} finally {
  await connection.close();
}
