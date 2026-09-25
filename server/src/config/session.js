import session from 'express-session';
import MongoStore from 'connect-mongo';

/** Configure opaque, database-backed session cookies for one connected database. */
export function createSessionMiddleware(connection, config) {
  const store = MongoStore.create({
    client: connection.getClient(), dbName: connection.name,
    collectionName: 'sessions', ttl: config.SESSION_MAX_AGE_MS / 1000,
  });
  store.on('error', error => console.error('Session store failure:', error.name));
  return session({
    name: config.COOKIE_SECURE ? '__Host-sid' : 'sid',
    secret: config.SESSION_SECRET, store, resave: false,
    saveUninitialized: false, rolling: true,
    cookie: {
      httpOnly: true, secure: config.COOKIE_SECURE, sameSite: 'lax',
      path: '/', maxAge: config.SESSION_MAX_AGE_MS,
    },
  });
}
