import { playerName } from '../../../shared/player-name.mjs';
import { facilityAccess, tournamentAccess } from '../middleware/authorization.js';
import { fail, get, isAdmin } from '../utils/http.js';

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
  issue: { model: 'issue_reports', authorize: adminOnly },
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

const OPEN = { locking: 0, lockedBy: null, lockedAt: null, lockExpiresAt: null };

/** Filter for a lock that is still live at `now`; an expired lock counts as open. */
export const liveLock = now => ({ locking: 1, lockExpiresAt: { $gt: now } });

/** Edit-lock operations; lock writes pass timestamps: false so taking a lock never changes updatedAt. */
export function createEditLocks(models, ttlSeconds = 300) {
  async function throwLocked(doc, now) {
    const holder = await models.users.findById(doc.lockedBy).select('profile.firstName profile.lastName profile.suffix').lean();
    // Display name only: never send the holder's email or other profile data.
    const name = playerName(holder?.profile) || 'Another user';
    fail(409, 'RECORD_LOCKED', `${name} is editing this record`, {
      lockedBy: { id: String(doc.lockedBy), name },
      expiresAt: doc.lockExpiresAt,
      serverNow: now,
      remainingSeconds: Math.max(1, Math.ceil((doc.lockExpiresAt - now) / 1000)),
    });
  }

  return {
    throwLocked,
    /** Take or renew the lock; exactly one of two simultaneous callers wins because the update is atomic. */
    async acquire(resource, recordId, user) {
      const { model, authorize } = LOCKABLE[resource];
      const doc = await get(models[model], recordId);
      await authorize(models, user, doc);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
      const held = await models[model].findOneAndUpdate(
        { _id: doc._id, $or: [{ locking: { $ne: 1 } }, { lockExpiresAt: { $lte: now } }, { lockExpiresAt: null }, { lockedBy: user._id }] },
        { $set: { locking: 1, lockedBy: user._id, lockedAt: now, lockExpiresAt: expiresAt } },
        { new: true, timestamps: false, projection: { updatedAt: 1 } },
      ).lean();
      if (!held) {
        const current = await models[model].findById(doc._id).select('lockedBy lockExpiresAt').lean();
        await throwLocked(current, now);
      }
      return { expiresAt, serverNow: now, ttlSeconds, updatedAt: held.updatedAt ?? null };
    },
    /** Release only when the caller holds the lock; anyone else's call changes nothing. */
    async release(resource, recordId, user) {
      await models[LOCKABLE[resource].model].updateOne({ _id: recordId, lockedBy: user._id }, { $set: OPEN }, { timestamps: false });
    },
  };
}
