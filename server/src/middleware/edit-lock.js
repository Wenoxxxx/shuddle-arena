import { id } from '../validators/common.js';
import { sameId } from '../utils/http.js';
import { LOCKABLE, createEditLocks, liveLock } from '../services/edit-locks.js';

/**
 * Block a write while another user holds a live edit lock on the record; release the caller's own lock after a successful write.
 * `resource` is a LOCKABLE key or a function of the request (for routes that serve several collections).
 */
export function respectLock(models, resource, param = 'id') {
  const locks = createEditLocks(models);
  return async (req, res, next) => {
    const name = typeof resource === 'function' ? resource(req) : resource;
    const recordId = id.safeParse(req.params[param]);
    // Unknown resource or malformed id: the controller's own validation answers.
    if (!LOCKABLE[name] || !recordId.success) return next();
    const now = new Date();
    // shortcut: check-then-write is not atomic, so a lock taken in the same millisecond slips through; move the lock filter into each update if that ever matters.
    const doc = await models[LOCKABLE[name].model].findOne({ _id: recordId.data, ...liveLock(now) }).select('lockedBy lockExpiresAt').lean();
    if (doc && !sameId(doc.lockedBy, req.user._id)) await locks.throwLocked(doc, now);
    if (doc) {
      res.on('finish', () => {
        if (res.statusCode < 400) locks.release(name, recordId.data, req.user).catch(() => {});
      });
    }
    next();
  };
}
