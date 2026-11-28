import { pathToFileURL } from 'node:url';
import { createModels } from '../src/models/index.js';

/**
 * Moves pickleball data off the retired live scoring: clears the tournament live rules (rally scoring and
 * timeouts in tournament_scoring_settings) and every match's live score state, and puts matches left "live"
 * without a result back to scheduled so a final result can be entered. Completed results (games, winner)
 * are kept as they are. A dry run (default) only reports.
 */
export async function migratePickleballResults(connection, { apply = false } = {}) {
  const models = createModels(connection);
  const settings = connection.db.collection('tournament_scoring_settings');
  const tournamentIds = await models.tournaments.distinct('_id', { sport: 'pickleball' });
  const inPickleball = { tournamentId: { $in: tournamentIds } };
  const legacyRules = { tournamentId: { $in: tournamentIds }, $or: [{ rallyScoring: { $ne: null } }, { timeoutsPerGame: { $ne: null } }] };
  const unfinished = { ...inPickleball, status: 'live' };
  const liveState = { ...inPickleball, scoreState: { $exists: true } };
  const report = {
    mode: apply ? 'apply' : 'dry-run',
    pickleballTournaments: tournamentIds.length,
    tournamentRulesRemoved: await settings.countDocuments(legacyRules),
    unfinishedLiveMatches: await models.matches.countDocuments(unfinished),
    liveStatesRemoved: await models.matches.countDocuments(liveState),
  };
  if (!apply || !tournamentIds.length) return report;

  await connection.transaction(async session => {
    await settings.updateMany(legacyRules, { $unset: { rallyScoring: '', timeoutsPerGame: '' } }, { session });
    // Points scored live never became a result, so they are cleared with the match state.
    await models.matches.updateMany(unfinished, {
      $set: { status: 'scheduled', 'score.sets': [] },
      $unset: { activeUmpireAssignmentId: '', liveUpdatedAt: '' },
    }, { session });
    await models.matches.updateMany(liveState, { $unset: { scoreState: '' } }, { session });
  });
  return report;
}

async function main() {
  const [{ readConfig }, { connectDatabase, isLocalMongoUri }] = await Promise.all([import('../src/config/env.js'), import('../src/config/db.js')]);
  const config = readConfig();
  const apply = process.argv.includes('--apply');
  if (process.env.NODE_ENV === 'production') throw new Error('db:migrate:pickleball refuses to run in production');
  if (!isLocalMongoUri(config.MONGODB_URI) && !process.argv.includes('--i-have-a-backup')) {
    throw new Error('db:migrate:pickleball only accepts a localhost MongoDB URI; pass --i-have-a-backup for another target after taking a mongodump');
  }
  const connection = await connectDatabase(config.MONGODB_URI);
  try {
    console.log(JSON.stringify(await migratePickleballResults(connection, { apply }), null, 2));
    if (!apply) console.log('\nDry run only. Take a backup (mongodump), then run with --apply.');
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
