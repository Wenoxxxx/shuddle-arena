import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { id } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { facilityAccess } from '../middleware/authorization.js';
import { fail, get, isAdmin, list, sameId } from '../utils/http.js';
import { recordActivity } from '../services/activity.js';

const permissions = z.array(z.enum(['bookings', 'check_ins', 'reports', 'issues', 'refunds'])).min(1);

export function staffInvitationRouter(models, connection, auth) {
  const router = Router();

  router.get('/staff-invitations', auth, async (req, res) => {
    if (req.user.roles.includes('court_owner') || isAdmin(req.user)) {
      return list(models.staff_invitations, {}, req, res);
    }
    return list(models.staff_invitations, { inviteeId: req.user._id }, req, res);
  });

  router.post('/staff-invitations', auth, roles('court_owner'),
    validate(z.object({ inviteeId: id, permissions }).strict()), async (req, res) => {
      await facilityAccess(models, req.user);
      const invitee = await get(models.users, req.input.inviteeId);
      if (invitee.status !== 'active') fail(409, 'CONFLICT', 'Invitee account must be active');
      if (sameId(invitee._id, req.user._id)) fail(409, 'CONFLICT', 'Cannot invite yourself');
      const created = await connection.transaction(async session => {
        const now = new Date();
        await models.staff_invitations.updateMany({ inviteeId: invitee._id, status: 'pending', expiresAt: { $lte: now } },
          { $set: { status: 'expired' } }, { session });
        if (await models.staff_invitations.exists({ inviteeId: invitee._id, status: 'pending' }).session(session)) {
          fail(409, 'CONFLICT', 'Invitation already pending');
        }
        if (await models.facility_staff.exists({ userId: invitee._id, status: 'active' }).session(session)) {
          fail(409, 'CONFLICT', 'User is already staff');
        }
        const [invitation] = await models.staff_invitations.create([{
          inviteeId: invitee._id, invitedBy: req.user._id,
          permissions: req.input.permissions, status: 'pending', expiresAt: new Date(now.getTime() + 7 * 86400000),
        }], { session });
        return invitation;
      });
      res.status(201).json({ data: created });
      recordActivity(models, { actorId: req.user._id, targetId: invitee._id, targetType: 'user', action: 'staff_invited' });
    });

  router.patch('/staff-invitations/:id', auth,
    validate(z.object({ status: z.enum(['accepted', 'declined', 'revoked']) }).strict()), async (req, res) => {
      const invitationId = id.parse(req.params.id);
      const updated = await connection.transaction(async session => {
        const invitation = await models.staff_invitations.findById(invitationId).session(session);
        if (!invitation) fail(404, 'NOT_FOUND', 'Invitation not found');
        if (req.input.status === 'revoked') {
          await facilityAccess(models, req.user);
        } else if (!sameId(invitation.inviteeId, req.user._id)) fail(403, 'FORBIDDEN', 'Only invitee can respond');
        if (invitation.status !== 'pending') fail(409, 'CONFLICT', 'Invitation is no longer pending');
        const now = new Date();
        if (invitation.expiresAt <= now) {
          fail(409, 'CONFLICT', 'Invitation expired');
        }
        if (req.input.status === 'accepted') {
          const invitee = await models.users.findById(invitation.inviteeId).session(session);
          if (!invitee || invitee.status !== 'active') fail(409, 'CONFLICT', 'Invitee account is not active');
          await models.facility_staff.findOneAndUpdate(
            { userId: invitation.inviteeId },
            { $set: { status: 'active', permissions: invitation.permissions } },
            { upsert: true, new: true, session, runValidators: true }
          );
          await models.users.updateOne({ _id: invitation.inviteeId }, { $addToSet: { roles: 'staff' } }, { session });
        }
        const result = await models.staff_invitations.findOneAndUpdate({ _id: invitationId, status: 'pending' },
          { $set: { status: req.input.status, ...(req.input.status === 'revoked' ? { revokedAt: now } : { respondedAt: now }) } },
          { new: true, session });
        if (!result) fail(409, 'CONFLICT', 'Invitation changed; retry');
        return result;
      });
      res.json({ data: updated });
      recordActivity(models, { actorId: req.user._id, targetId: updated.inviteeId, targetType: 'user', action: `staff_invite_${req.input.status}` });
    });

  return router;
}
