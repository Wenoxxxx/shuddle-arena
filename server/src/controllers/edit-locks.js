import { z } from 'zod';
import { id } from '../validators/common.js';
import { LOCKABLE, createEditLocks } from '../services/edit-locks.js';

const resource = z.enum(Object.keys(LOCKABLE));

/** Request handlers for edit locks; dependencies are injected for testing. */
export function createEditLocksController(models, config) {
  const locks = createEditLocks(models, config.EDIT_LOCK_TTL_SECONDS ?? 300);
  return {
    acquire: async (req, res) => {
      res.json({ data: await locks.acquire(resource.parse(req.params.resource), id.parse(req.params.id), req.user) });
    },
    release: async (req, res) => {
      await locks.release(resource.parse(req.params.resource), id.parse(req.params.id), req.user);
      res.status(204).end();
    },
  };
}
