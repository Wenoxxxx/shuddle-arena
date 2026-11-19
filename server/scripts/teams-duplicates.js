// Read-only audit: list existing teams that share a normalized key.
// Usage: npm run teams:duplicates
import { pathToFileURL } from 'node:url';
import { normalizeTeamKey } from '../src/services/teams.js';

async function main() {
  const [{ readConfig }, { connectDatabase }] = await Promise.all([import('../src/config/env.js'), import('../src/config/db.js')]);
  const config = readConfig();
  const connection = await connectDatabase(config.MONGODB_URI);
  try {
    const db = connection.db;
    const [profileTeams, entryTeams] = await Promise.all([
      db.collection('users').aggregate([
        { $match: { 'profile.team': { $nin: [null, ''] } } },
        { $group: { _id: '$profile.team', count: { $sum: 1 } } },
      ]).toArray(),
      db.collection('tournament_registrations').aggregate([
        { $match: { teamName: { $nin: [null, '', 'None'] } } },
        { $group: { _id: '$teamName', count: { $sum: 1 } } },
      ]).toArray(),
    ]);
    const byKey = new Map();
    for (const [rows, source] of [[profileTeams, 'profiles'], [entryTeams, 'entries']]) {
      for (const row of rows) {
        const key = normalizeTeamKey(row._id);
        if (!key) continue;
        if (!byKey.has(key)) byKey.set(key, { key, spellings: [] });
        byKey.get(key).spellings.push({ team: row._id, count: row.count, source });
      }
    }
    const duplicates = [...byKey.values()]
      .map(group => ({ ...group, spellings: group.spellings.sort((a, b) => b.count - a.count) }))
      .filter(group => new Set(group.spellings.map(item => item.team)).size > 1)
      .sort((a, b) => b.spellings.reduce((n, s) => n + s.count, 0) - a.spellings.reduce((n, s) => n + s.count, 0));
    console.log(JSON.stringify({
      teamKeys: byKey.size,
      duplicateKeys: duplicates.length,
      duplicates,
    }, null, 2));
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
