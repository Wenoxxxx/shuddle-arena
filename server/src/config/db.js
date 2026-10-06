import mongoose from 'mongoose';

function localReplicaUri(uri) {
  const parsed = new URL(uri);
  const localHost = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname);
  if (localHost && parsed.searchParams.has('replicaSet') && !parsed.searchParams.has('directConnection')) {
    // Local development uses one replica-set member; avoid stale advertised ports from older setups.
    parsed.searchParams.set('directConnection', 'true');
  }
  return parsed.toString();
}

/** Connect only to a replica set or mongos: booking and role changes require transactions. */
export async function connectDatabase(uri) {
  const connection = await mongoose.createConnection(localReplicaUri(uri), { autoIndex: false, serverSelectionTimeoutMS: 10000 }).asPromise();
  const topology = await connection.db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== 'isdbgrid') {
    await connection.close();
    throw new Error('MongoDB must be a replica set (local rs0 or Atlas) to support transactions. See api.md.');
  }
  return connection;
}
