// Seed regions, provinces, cities and barangays from the pinned PSGC dataset (src/services/psgc.js).
// Idempotent: rows are upserted by their PSGC code (_id). Writes made by the API also add places lazily,
// so this is for a fresh normalized database or a full refresh.
import { pathToFileURL } from 'node:url';
import { allPlaces } from '../src/services/psgc.js';

export async function seedPlaces(db) {
  const byCollection = {};
  for (const [collection, row] of allPlaces()) (byCollection[collection] ??= []).push(row);
  for (const [collection, rows] of Object.entries(byCollection)) {
    for (let index = 0; index < rows.length; index += 2000) {
      const writes = rows.slice(index, index + 2000).map(({ _id, ...fields }) => ({ updateOne: { filter: { _id }, update: { $set: fields }, upsert: true } }));
      await db.collection(collection).bulkWrite(writes, { ordered: false });
    }
  }
  return Object.fromEntries(Object.entries(byCollection).map(([collection, rows]) => [collection, rows.length]));
}

async function main() {
  const [{ readConfig }, { connectDatabase, isLocalMongoUri }] = await Promise.all([import('../src/config/env.js'), import('../src/config/db.js')]);
  const config = readConfig();
  if (!isLocalMongoUri(config.MONGODB_URI) && !process.argv.includes('--allow-remote-target')) {
    throw new Error('db:places only writes a localhost database; pass --allow-remote-target for another one');
  }
  const connection = await connectDatabase(config.MONGODB_URI);
  try {
    console.log(JSON.stringify(await seedPlaces(connection.db)));
  } finally {
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
