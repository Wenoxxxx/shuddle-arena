import mongoose from 'mongoose';

/** Connect only to a replica set or mongos: booking and role changes require transactions. */
export async function connectDatabase(uri) {
  const connection = await mongoose.createConnection(uri, { autoIndex: false, serverSelectionTimeoutMS: 10000 }).asPromise();
  const topology = await connection.db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== 'isdbgrid') {
    await connection.close();
    throw new Error('MongoDB must be a replica set (local rs0 or Atlas) to support transactions. See api.md.');
  }
  return connection;
}
