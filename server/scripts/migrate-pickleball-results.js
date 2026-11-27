import { pathToFileURL } from 'node:url';

/**
 * Moves pickleball data off the retired live scoring: drops the tournament live rules and every match's live
 * scoreState, and puts matches left "live" without a result back to scheduled so a final result can be entered.
 * Completed results (score.sets, winner, stats) are kept as they are. A dry run (default) only reports.
 */
export async function migratePickleballResults(connection, { apply = false } = {}) {
  const db = connection.db;
  const tournamentIds = await db.collection('tournaments').distinct('_id', { sport: 'pickleball' });
  const inPickleball = { tournamentId: { $in: tournamentIds } };
  const legacyRules = { _id: { $in: tournamentIds }, pickleballRules: { $exists: true } };
  const unfinished = { ...inPickleball, status: 'live' };
  const liveState = { ...inPickleball, scoreState: { $exists: true } };
  const report = {
    mode: apply ? 'apply' : 'dry-run',
    pickleballTournaments: tournamentIds.length,
    tournamentRulesRemoved: await db.collection('tournaments').countDocuments(legacyRules),
    unfinishedLiveMatches: await db.collection('matches').countDocuments(unfinished),
    liveStatesRemoved: await db.collection('matches').countDocuments(liveState),
  };
  if (!apply || !tournamentIds.length) return report;

  const session = connection.getClient().startSession();
  try {
    await session.withTransaction(async () => {
      await db.collection('tournaments').updateMany(legacyRules, { $unset: { pickleballRules: '' } }, { session });
      // Points scored live never became a result, so they are cleared with the match state.
      await db.collection('matches').updateMany(unfinished, {
        $set: { status: 'scheduled', 'score.sets': [], updatedAt: new Date() },
        $unset: { activeUmpireAssignmentId: '', liveUpdatedAt: '' },
      }, { session });
      await db.collection('matches').updateMany(liveState, { $unset: { scoreState: '' } }, { session });
    });
  } finally {
    await session.endSession();
  }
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
