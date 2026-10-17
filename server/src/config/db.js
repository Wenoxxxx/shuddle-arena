import mongoose from 'mongoose';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Parse a single-host URI so its query can be tuned. Multi-host seed lists
 * (`host1:27017,host2:27017,...`, the atlas "standard connection string" shape)
 * are not valid URLs and are never local, so they pass through untouched.
 */
function parseSingleHostUri(uri) {
  if (uri.includes(',')) return null;
  try {
    return new URL(uri);
  } catch {
    return null;
  }
}

/** True only for a single-host URI that points at the local machine. */
export function isLocalMongoUri(uri) {
  const parsed = parseSingleHostUri(uri);
  return parsed ? LOCAL_HOSTS.has(parsed.hostname) : false;
}

export function localReplicaUri(uri) {
  const parsed = parseSingleHostUri(uri);
  if (!parsed || !LOCAL_HOSTS.has(parsed.hostname)) return uri;
  if (parsed.searchParams.has('replicaSet') && !parsed.searchParams.has('directConnection')) {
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
