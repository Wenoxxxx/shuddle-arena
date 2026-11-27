// Read-only audit of teams. teams.teamKey is unique (db/dbschema.js), so a key has exactly one stored
// spelling and duplicate spellings cannot exist any more; this lists each team with its use and the unused ones.
// Usage: npm run teams:duplicates
import { pathToFileURL } from 'node:url';

export async function auditTeams(db) {
  const usage = collection => db.collection(collection).aggregate([
    { $match: { teamId: { $ne: null } } }, { $group: { _id: '$teamId', count: { $sum: 1 } } },
  ]).toArray();
  const [teams, profiles, entries, guests] = await Promise.all([
    db.collection('teams').find().sort({ teamKey: 1 }).toArray(),
    usage('player_profiles'), usage('tournament_registrations'), usage('registration_guests'),
  ]);
  const counts = rows => new Map(rows.map(row => [String(row._id), row.count]));
  const [byProfile, byEntry, byGuest] = [counts(profiles), counts(entries), counts(guests)];
  const rows = teams.map(team => ({
    team: team.name, key: team.teamKey,
    profiles: byProfile.get(String(team._id)) ?? 0, entries: byEntry.get(String(team._id)) ?? 0, guests: byGuest.get(String(team._id)) ?? 0,
  }));
  return {
    teamKeys: teams.length, duplicateKeys: 0, duplicates: [], teams: rows,
    unused: rows.filter(row => !row.profiles && !row.entries && !row.guests).map(row => row.team),
  };
}

async function main() {
  const [{ readConfig }, { connectDatabase }] = await Promise.all([import('../src/config/env.js'), import('../src/config/db.js')]);
  const config = readConfig();
  const connection = await connectDatabase(config.MONGODB_URI);
  try {
    console.log(JSON.stringify(await auditTeams(connection.db), null, 2));
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
