import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { id } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { facilityAccess } from '../middleware/authorization.js';
import { isAdmin } from '../utils/http.js';
import { recordActivity } from '../services/activity.js';
import { invitationView, inviteStaff, respondToInvite } from '../services/staff.js';

// Invitations live on users.staff, so an invitation id is the invitee's user id.
export function staffInvitationRouter(models, connection, auth) {
  const router = Router();

  router.get('/staff-invitations', auth, async (req, res) => {
    const { page, limit } = z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(req.query);
    const manager = req.user.roles.includes('court_owner') || isAdmin(req.user);
    const filter = manager ? { 'staff.invitedAt': { $ne: null }, status: { $ne: 'deleted' } } : { _id: req.user._id, 'staff.invitedAt': { $ne: null } };
    const [users, total] = await Promise.all([
      models.users.find(filter).select('staff').sort({ 'staff.invitedAt': -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      models.users.countDocuments(filter),
    ]);
    res.json({ data: users.map(invitationView), meta: { page, limit, total } });
  });

  router.post('/staff-invitations', auth, roles('court_owner'),
    validate(z.object({ inviteeId: id }).strict()), async (req, res) => {
      await facilityAccess(models, req.user);
      const invitee = await inviteStaff(models, connection, req.user, req.input.inviteeId);
      res.status(201).json({ data: invitationView(invitee) });
      recordActivity(models, { actorId: req.user._id, targetId: invitee._id, targetType: 'user', action: 'staff_invited' });
    });

  router.patch('/staff-invitations/:id', auth,
    validate(z.object({ status: z.enum(['accepted', 'declined', 'revoked']) }).strict()), async (req, res) => {
      const inviteeId = id.parse(req.params.id);
      if (req.input.status === 'revoked') await facilityAccess(models, req.user);
      const invitee = await respondToInvite(models, connection, req.user, inviteeId, req.input.status);
      res.json({ data: invitationView(invitee) });
      recordActivity(models, { actorId: req.user._id, targetId: invitee._id, targetType: 'user', action: `staff_invite_${req.input.status}` });
    });

  return router;
}
