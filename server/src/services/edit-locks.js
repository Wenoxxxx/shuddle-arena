import { playerName } from '../../../shared/player-name.mjs';
import { facilityAccess, tournamentAccess } from '../middleware/authorization.js';
import { fail, get, isAdmin } from '../utils/http.js';
import { assertProblemScope } from './problems.js';

const facility = (models, user) => facilityAccess(models, user);
const ofTournament = field => (models, user, doc) => tournamentAccess(models, user, doc[field]);
const adminOnly = (_models, user) => {
  if (!isAdmin(user)) fail(403, 'FORBIDDEN', 'This account cannot perform that action');
};

/** Lockable resources: the API name maps to its collection and to the same scope check its edit routes use. */
export const LOCKABLE = {
  court: { model: 'courts', authorize: facility },
  booking: { model: 'bookings', authorize: facility },
  tournament: { model: 'tournaments', authorize: ofTournament('_id') },
  category: { model: 'tournament_categories', authorize: ofTournament('tournamentId') },
  match: { model: 'matches', authorize: ofTournament('tournamentId') },
  registration: { model: 'tournament_registrations', authorize: ofTournament('tournamentId') },
  payment: {
    model: 'payments',
    authorize: async (models, user, doc) => {
      if (doc.type === 'booking') return facilityAccess(models, user);
      const entry = await get(models.tournament_registrations, String(doc.registrationId));
      return tournamentAccess(models, user, entry.tournamentId);
    },
  },
  // Both refund kinds live in `refunds`; each lock name only accepts its own kind.
  refund: {
    model: 'refunds',
    authorize: (models, user, doc) => {
      if (doc.type !== 'booking') fail(404, 'NOT_FOUND', 'Resource not found');
      return facilityAccess(models, user);
    },
  },
  tournament_refund: {
    model: 'refunds',
    authorize: async (models, user, doc) => {
      if (doc.type !== 'tournament') fail(404, 'NOT_FOUND', 'Resource not found');
      const entry = await get(models.tournament_registrations, String(doc.registrationId));
      return tournamentAccess(models, user, entry.tournamentId);
    },
  },
  user: { model: 'users', authorize: adminOnly },
  issue: { model: 'issue_reports', authorize: (_models, user, doc) => assertProblemScope(user, 'issue', doc) },
  staff: {
    model: 'users',
    // Only accounts with a staff record are staff locks; otherwise an owner could lock any account.
    authorize: (models, user, doc) => {
      if (!doc.staff) fail(404, 'NOT_FOUND', 'Resource not found');
      return facilityAccess(models, user);
    },
  },
  organizer_request: {
    model: 'organizer_requests',
    authorize: (_models, user) => {
      if (!isAdmin(user) && !user.roles.includes('staff')) fail(403, 'FORBIDDEN', 'This account cannot perform that action');
    },
  },
};

/** `locks` row key for one record; resources sharing a collection share the lock, so `staff` and `user` cannot both edit one account. */
export const lockKey = (resource, recordId) => `${LOCKABLE[resource].model}:${recordId}`;

/** Edit-lock operations backed by the `locks` collection; locked records themselves are never written, so updatedAt stays put. */
export function createEditLocks(models, ttlSeconds = 300) {
  async function throwLocked(lock, now) {
    const holder = await models.users.findById(lock.owner).select('profile.firstName profile.lastName profile.suffix').lean();
    // Display name only: never send the holder's email or other profile data.
    const name = playerName(holder?.profile) || 'Another user';
    fail(409, 'RECORD_LOCKED', `${name} is editing this record`, {
      lockedBy: { id: lock.owner, name },
      expiresAt: lock.expiresAt,
      serverNow: now,
      remainingSeconds: Math.max(1, Math.ceil((lock.expiresAt - now) / 1000)),
    });
  }

  const api = {
    throwLocked,
    /** Live lock on the record at `now`, or null; an expired row the TTL monitor has not deleted yet counts as open. */
    live: (resource, recordId, now) => models.locks.findOne({ key: lockKey(resource, recordId), expiresAt: { $gt: now } }).lean(),
    /** Take or renew the lock; the unique key makes exactly one of two simultaneous callers win. */
    async acquire(resource, recordId, user) {
      const { model, authorize } = LOCKABLE[resource];
      const doc = await get(models[model], recordId);
      await authorize(models, user, doc);
      const key = lockKey(resource, doc._id);
      const owner = String(user._id);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
      try {
        // Matches only an expired lock or the caller's own; a live lock held by someone else falls through to the upsert, which hits the unique key.
        await models.locks.updateOne(
          { key, $or: [{ owner }, { expiresAt: { $lte: now } }] },
          { $set: { owner, expiresAt } },
          { upsert: true },
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
        const current = await models.locks.findOne({ key }).lean();
        // The holder released between the failed write and this read, so the lock is free: try again.
        if (!current) return api.acquire(resource, recordId, user);
        await throwLocked(current, now);
      }
      return { expiresAt, serverNow: now, ttlSeconds, updatedAt: doc.updatedAt ?? null };
    },
    /** Release only when the caller holds the lock; anyone else's call changes nothing. */
    async release(resource, recordId, user) {
      await models.locks.deleteOne({ key: lockKey(resource, recordId), owner: String(user._id) });
    },
  };
  return api;
}
