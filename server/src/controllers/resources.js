import { fail, get, isAdmin, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { facilityAccess } from '../middleware/authorization.js';

/** Request handlers for resources; dependencies are injected for testing. */
export function createResourcesController(models) {

  return {
    getRankings: (req, res) => list(models.player_rankings, typeof req.query.category === 'string' ? { category: req.query.category } : {}, req, res),
    getReviews: (req, res) => list(models.court_reviews, req.query.courtId ? { courtId: id.parse(req.query.courtId) } : {}, req, res),
    postReviews: async (req, res) => {
      const booking = await get(models.bookings, req.input.bookingId);
      if (!sameId(booking.playerId, req.user._id)) fail(403, 'FORBIDDEN', 'You can only review your own booking');
      if (booking.status !== 'completed') fail(409, 'CONFLICT', 'Complete the booking before reviewing it');
      res.status(201).json({ data: await models.court_reviews.create({ ...req.input, courtId: booking.courtId, facilityId: booking.facilityId, playerId: req.user._id, helpfulVotes: 0 }) });
    },
    getNotifications: (req, res) => list(models.notifications, { userId: req.user._id }, req, res),
    patchNotificationsById: async (req, res) => {
      const notification = await models.notifications.findOneAndUpdate({ _id: id.parse(req.params.id), userId: req.user._id }, { $set: { readAt: new Date() } }, { new: true });
      if (!notification) fail(404, 'NOT_FOUND', 'Notification not found');
      res.json({ data: notification });
    },
    listOwnedRecords: (_path, collection, ownerField) => (req, res) => list(models[collection], { [ownerField]: req.user._id }, req, res),
    getIssues: async (req, res) => {
      const facilityId = id.parse(req.query.facilityId);
      await facilityAccess(models, req.user, facilityId, 'issues');
      await list(models.issue_reports, { facilityId }, req, res);
    },
    postIssues: async (req, res) => {
      await facilityAccess(models, req.user, req.input.facilityId, 'issues');
      res.status(201).json({ data: await models.issue_reports.create({ ...req.input, reportedBy: req.user._id, status: 'open' }) });
    },
    getUsers: (req, res) => list(models.users, {}, req, res, '-passwordHash'),
    patchUsersById: async (req, res) => {
      if (sameId(req.user._id, req.params.id)) fail(403, 'FORBIDDEN', 'Administrators cannot change their own roles or status');
      const user = await get(models.users, req.params.id);
      Object.assign(user, req.input);
      await user.save();
      res.json({ data: user });
    },
    getFacilitiesByIdStaff: async (req, res) => {
      await facilityAccess(models, req.user, req.params.id, null, true);
      await list(models.facility_staff, { facilityId: req.params.id }, req, res);
    },
    postFacilitiesByIdStaff: async (req, res) => {
      await facilityAccess(models, req.user, req.params.id, null, true);
      const user = await get(models.users, req.input.userId);
      if (!user.roles.includes('staff') && !isAdmin(user)) fail(409, 'CONFLICT', 'An administrator must provision the staff account first');
      res.status(201).json({ data: await models.facility_staff.create({ ...req.input, facilityId: req.params.id, status: 'active' }) });
    }
  };
}
