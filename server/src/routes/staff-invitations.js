import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { id } from '../validators/common.js';
import { roles } from '../middleware/require-role.js';
import { facilityAccess } from '../middleware/authorization.js';
import { fail, get, list, sameId } from '../utils/http.js';

const permissions = z.array(z.enum(['bookings', 'check_ins', 'reports', 'issues', 'refunds'])).min(1);

export function staffInvitationRouter(models, connection, auth) {
  const router = Router();

  router.get('/staff-invitations', auth, (req, res) =>
    list(models.staff_invitations, { inviteeId: req.user._id }, req, res));

  router.get('/facilities/:id/staff-invitations', auth, roles('court_owner'), async (req, res) => {
    await facilityAccess(models, req.user, req.params.id, null, true);
    await list(models.staff_invitations, { facilityId: id.parse(req.params.id) }, req, res);
  });

  router.post('/facilities/:id/staff-invitations', auth, roles('court_owner'),
    validate(z.object({ inviteeId: id, permissions }).strict()), async (req, res) => {
      const facility = await facilityAccess(models, req.user, req.params.id, null, true);
      const invitee = await get(models.users, req.input.inviteeId);
      if (invitee.status !== 'active') fail(409, 'CONFLICT', 'Invitee account must be active');
      if (sameId(invitee._id, req.user._id)) fail(409, 'CONFLICT', 'Cannot invite yourself');
      const created = await connection.transaction(async session => {
        await models.facilities.updateOne({ _id: facility._id }, { $inc: { invitationRevision: 1 } }, { session });
        const now = new Date();
        await models.staff_invitations.updateMany({ facilityId: facility._id, inviteeId: invitee._id, status: 'pending', expiresAt: { $lte: now } },
          { $set: { status: 'expired' } }, { session });
        if (await models.staff_invitations.exists({ facilityId: facility._id, inviteeId: invitee._id, status: 'pending' }).session(session)) {
          fail(409, 'CONFLICT', 'Invitation already pending');
        }
        if (await models.facility_staff.exists({ facilityId: facility._id, userId: invitee._id, status: 'active' }).session(session)) {
          fail(409, 'CONFLICT', 'User is already assigned to this facility');
        }
        const [invitation] = await models.staff_invitations.create([{
          facilityId: facility._id, inviteeId: invitee._id, invitedBy: req.user._id,
          permissions: req.input.permissions, status: 'pending', expiresAt: new Date(now.getTime() + 7 * 86400000),
        }], { session });
        return invitation;
      });
      res.status(201).json({ data: created });
    });

  router.patch('/staff-invitations/:id', auth,
    validate(z.object({ status: z.enum(['accepted', 'declined', 'revoked']) }).strict()), async (req, res) => {
      const invitationId = id.parse(req.params.id);
      const updated = await connection.transaction(async session => {
        const invitation = await models.staff_invitations.findById(invitationId).session(session);
        if (!invitation) fail(404, 'NOT_FOUND', 'Invitation not found');
        if (req.input.status === 'revoked') {
          await facilityAccess(models, req.user, invitation.facilityId, null, true);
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
            { facilityId: invitation.facilityId, userId: invitation.inviteeId },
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
    });

  return router;
}
