import { fail, get, isAdmin, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { facilityAccess } from '../middleware/authorization.js';
import { createManualPayment, transitionPayment, transitionRefund } from '../services/payments.js';

async function authorizePaymentFacility(models, user, payment, permission) {
  if (payment.type === 'booking') {
    const booking = await get(models.bookings, String(payment.bookingId));
    await facilityAccess(models, user, booking.facilityId, permission);
    return booking;
  }
  const registration = await get(models.tournament_registrations, String(payment.registrationId));
  const tournament = await get(models.tournaments, String(registration.tournamentId));
  if (!tournament.facilityId && !isAdmin(user)) fail(403, 'FORBIDDEN', 'Only administrators may manage this tournament payment');
  if (tournament.facilityId) await facilityAccess(models, user, tournament.facilityId, permission);
  return registration;
}

/** Request handlers for resources; dependencies are injected for testing. */
export function createResourcesController(models, connection) {

  return {
    getRankings: (req, res) => list(models.player_rankings, typeof req.query.category === 'string' ? { category: req.query.category } : {}, req, res, undefined, { rank: 1, _id: 1 }),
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
    getPayments: async (req, res) => {
      if (req.query.facilityId) {
        const facilityId = id.parse(req.query.facilityId);
        await facilityAccess(models, req.user, facilityId, 'bookings');
        const bookingIds = await models.bookings.find({ facilityId }).distinct('_id');
        return list(models.payments, { bookingId: { $in: bookingIds } }, req, res);
      }
      return list(models.payments, { userId: req.user._id }, req, res);
    },
    postPayments: async (req, res) => {
      if (req.input.type === 'booking') {
        const booking = await get(models.bookings, req.input.bookingId);
        await facilityAccess(models, req.user, booking.facilityId, 'bookings');
      } else {
        const registration = await get(models.tournament_registrations, req.input.registrationId);
        const tournament = await get(models.tournaments, registration.tournamentId);
        if (!tournament.facilityId && !isAdmin(req.user)) fail(403, 'FORBIDDEN', 'Only administrators may manage this tournament payment');
        if (tournament.facilityId) await facilityAccess(models, req.user, tournament.facilityId, 'bookings');
      }
      res.status(201).json({ data: await createManualPayment(models, connection, req.input) });
    },
    patchPaymentsById: async (req, res) => {
      const payment = await get(models.payments, req.params.id);
      await authorizePaymentFacility(models, req.user, payment, 'bookings');
      res.json({ data: await transitionPayment(models, connection, payment._id, req.input.status) });
    },
    getRefunds: async (req, res) => {
      if (req.query.facilityId) {
        const facilityId = id.parse(req.query.facilityId);
        await facilityAccess(models, req.user, facilityId, 'refunds');
        const bookingIds = await models.bookings.find({ facilityId }).distinct('_id');
        return list(models.refund_requests, { bookingId: { $in: bookingIds } }, req, res);
      }
      const bookingIds = await models.bookings.find({ playerId: req.user._id }).distinct('_id');
      return list(models.refund_requests, { bookingId: { $in: bookingIds } }, req, res);
    },
    patchRefundsById: async (req, res) => {
      const refund = await get(models.refund_requests, req.params.id);
      const booking = await get(models.bookings, String(refund.bookingId));
      await facilityAccess(models, req.user, booking.facilityId, 'refunds');
      res.json({ data: await transitionRefund(models, connection, refund._id, req.input.status, req.user._id) });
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
    patchFacilityStaffById: async (req, res) => {
      const assignment = await get(models.facility_staff, req.params.id);
      await facilityAccess(models, req.user, assignment.facilityId, null, true);
      if (req.input.status === 'active' && !assignment.userId) {
        fail(409, 'CONFLICT', 'An invited staff assignment needs an account before activation');
      }
      Object.assign(assignment, req.input);
      await assignment.save();
      res.json({ data: assignment });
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
