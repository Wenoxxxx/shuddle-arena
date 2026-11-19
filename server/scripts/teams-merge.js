// Merge two spellings of the same team: repoint entries and profiles to the kept
// spelling. Dry run by default; applies only with --confirm. Writes an audit entry.
// Usage: npm run teams:merge -- --keep "Smash Club" --remove "smash club" [--confirm]
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { normalizeTeamKey } from '../src/services/teams.js';

function arg(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1] ?? null;
}

async function main() {
  const keep = arg('--keep');
  const remove = arg('--remove');
  const confirm = process.argv.includes('--confirm');
  if (!keep || !remove) throw new Error('Usage: npm run teams:merge -- --keep "<team>" --remove "<team>" [--confirm]');
  const keepKey = normalizeTeamKey(keep);
  const removeKey = normalizeTeamKey(remove);
  if (!keepKey || !removeKey) throw new Error('Both teams must have a usable name ("None" is never a team).');
  if (keepKey !== removeKey) throw new Error(`"${keep}" and "${remove}" do not share a team key; refusing to merge.`);

  const [{ readConfig }, { connectDatabase }] = await Promise.all([import('../src/config/env.js'), import('../src/config/db.js')]);
  const config = readConfig();
  if (!confirm && process.env.NODE_ENV === 'production') throw new Error('Refusing to run a merge dry run in production; use a backup host.');
  const connection = await connectDatabase(config.MONGODB_URI);
  try {
    const db = connection.db;
    const [profileMatches, entryMatches] = await Promise.all([
      db.collection('users').countDocuments({ 'profile.teamKey': removeKey }),
      db.collection('tournament_registrations').countDocuments({ teamKey: removeKey }),
    ]);
    const plan = { keep: keep.trim(), remove: remove.trim(), key: keepKey, profileMatches, entryMatches, mode: confirm ? 'apply' : 'dry-run' };
    if (!confirm) {
      console.log(JSON.stringify(plan, null, 2));
      console.log('\nDry run only. Re-run with --confirm to repoint entries and profiles.');
      return;
    }
    const session = connection.getClient().startSession();
    try {
      await session.withTransaction(async () => {
        if (profileMatches) {
          await db.collection('users').updateMany(
            { 'profile.teamKey': removeKey },
            { $set: { 'profile.team': keep.trim(), 'profile.teamKey': keepKey } },
            { session },
          );
        }
        if (entryMatches) {
          await db.collection('tournament_registrations').updateMany(
            { teamKey: removeKey },
            { $set: { teamName: keep.trim(), teamKey: keepKey } },
            { session },
          );
        }
        await db.collection('admin_audit').insertOne({
          actorId: null,
          targetId: new mongoose.Types.ObjectId(),
          targetType: 'team',
          action: 'team_merged',
          reason: `Merged "${remove.trim()}" into "${keep.trim()}" (key ${keepKey}): ${profileMatches} profiles, ${entryMatches} entries repointed`,
          before: JSON.stringify({ remove: remove.trim(), key: removeKey }),
          after: JSON.stringify({ keep: keep.trim(), key: keepKey }),
          createdAt: new Date(),
        }, { session });
      });
    } finally {
      await session.endSession();
    }
    console.log(JSON.stringify({ ...plan, merged: true }, null, 2));
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
