// Choose the stored spelling of a team. Spellings that share a normalized key are one teams row
// (teams.teamKey is unique), so merging two spellings sets that row's name; every profile, entry and
// guest on the team then shows it. Dry run by default; applies only with --confirm. Writes an audit entry.
// Usage: npm run teams:merge -- --keep "Smash Club" --remove "smash club" [--confirm]
import { pathToFileURL } from 'node:url';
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
    const team = await db.collection('teams').findOne({ teamKey: keepKey });
    const [profileMatches, entryMatches] = team ? await Promise.all([
      db.collection('player_profiles').countDocuments({ teamId: team._id }),
      db.collection('tournament_registrations').countDocuments({ teamId: team._id }),
    ]) : [0, 0];
    const plan = {
      keep: keep.trim(), remove: remove.trim(), key: keepKey, stored: team?.name ?? null,
      profileMatches, entryMatches, mode: confirm ? 'apply' : 'dry-run',
    };
    if (!confirm || !team) {
      console.log(JSON.stringify(plan, null, 2));
      if (!confirm) console.log('\nDry run only. Re-run with --confirm to store the kept spelling.');
      return;
    }
    const session = connection.getClient().startSession();
    try {
      await session.withTransaction(async () => {
        await db.collection('teams').updateOne({ _id: team._id }, { $set: { name: keep.trim() } }, { session });
        await db.collection('admin_audit').insertOne({
          actorId: null, targetId: team._id, targetType: 'team', action: 'team_merged',
          reason: `Merged "${remove.trim()}" into "${keep.trim()}" (key ${keepKey}): ${profileMatches} profiles, ${entryMatches} entries use it`,
          before: JSON.stringify({ name: team.name, key: keepKey }), after: JSON.stringify({ name: keep.trim(), key: keepKey }),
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
