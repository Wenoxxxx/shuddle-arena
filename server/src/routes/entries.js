import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { roles } from '../middleware/require-role.js';
import { entryInput, partnerResponse, cancelInput } from '../validators/entries.js';
import { createEntriesController } from '../controllers/entries.js';

export function entryRouter(models, connection, config, auth) {
  const router = Router();
  const controller = createEntriesController(models, connection, config);

  router.get('/entries/mine', auth, roles('player'), controller.myEntries);
  router.post('/tournaments/:id/entries', auth, roles('player'), validate(entryInput), controller.createEntry);
  router.patch('/entries/:id/partner', auth, roles('player'), validate(partnerResponse), controller.respondPartner);
  router.patch('/entries/:id/cancel', auth, roles('player'), validate(cancelInput), controller.cancelEntry);
  router.get('/players/partner-search', auth, roles('player'), controller.partnerSearch);

  return router;
}
