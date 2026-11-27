import { fail, get, isAdmin, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { facilityAccess, tournamentAccess } from '../middleware/authorization.js';
import { confirmBookingPayment, createManualPayment, transitionPayment, transitionRefund } from '../services/payments.js';
import { recordActivity } from '../services/activity.js';
import { syncEndingSoon } from '../services/notifications.js';
import { LISTED_STAFF, setStaffStatus, staffRow } from '../services/staff.js';

async function authorizePaymentFacility(models, user, payment) {
  if (payment.type === 'booking') {
    await get(models.bookings, String(payment.bookingId));
    await facilityAccess(models, user);
    return;
  }
  const registration = await get(models.tournament_registrations, String(payment.registrationId));
  await tournamentAccess(models, user, registration.tournamentId);
}

/** Request handlers for resources; dependencies are injected for testing. */
export function createResourcesController(models, connection) {
  async function withCourtNames(rows) {
    const courts = await models.courts.find({ _id: { $in: rows.map(row => row.courtId) } }).select('name').lean();
    const names = new Map(courts.map(court => [String(court._id), court.name]));
    return rows.map(row => ({ ...row, courtName: names.get(String(row.courtId)) ?? null }));
  }

  return {
    getReviews: (req, res) => list(models.court_reviews, req.query.courtId ? { courtId: id.parse(req.query.courtId) } : {}, req, res),
    getMyReviews: (req, res) => list(models.court_reviews, { playerId: req.user._id }, req, res, undefined, undefined, withCourtNames),
    getReviewableBookings: async (req, res) => {
      const playerId = req.user._id;
      const reviewed = await models.court_reviews.distinct('bookingId', { playerId });
      return list(models.bookings, { playerId, status: 'completed', _id: { $nin: reviewed } }, req, res,
        'courtId startAt', { startAt: -1, _id: -1 }, withCourtNames);
    },
    postReviews: async (req, res) => {
      const booking = await get(models.bookings, req.input.bookingId);
      if (!sameId(booking.playerId, req.user._id)) fail(403, 'FORBIDDEN', 'You can only review your own booking');
      if (booking.status !== 'completed') fail(409, 'CONFLICT', 'Complete the booking before reviewing it');
      const review = await models.court_reviews.create({ ...req.input, courtId: booking.courtId, playerId: req.user._id, helpfulVotes: 0 });
      recordActivity(models, { actorId: req.user._id, targetId: review._id, targetType: 'booking', action: 'review_created', reason: `Rated ${req.input.rating}/5` });
      res.status(201).json({ data: review });
    },
    updateReview: async (req, res) => {
      const review = await models.court_reviews.findOneAndUpdate(
        { _id: id.parse(req.params.id), playerId: req.user._id },
        { $set: { rating: req.input.rating, comment: req.input.comment ?? '' } },
        { new: true, runValidators: true },
      );
      if (!review) fail(404, 'NOT_FOUND', 'Review not found');
      recordActivity(models, { actorId: req.user._id, targetId: review._id, targetType: 'booking', action: 'review_updated', reason: `Rated ${review.rating}/5` });
      res.json({ data: review });
    },
    getNotifications: (req, res) => list(models.notifications, { userId: req.user._id }, req, res),
    getUnreadNotificationCount: async (req, res) => {
      // shortcut: ending-soon notices are created when the player polls, add a scheduler if they must arrive while offline.
      if (req.user.roles.includes('player')) await syncEndingSoon(models, req.user._id);
      res.json({ data: { count: await models.notifications.countDocuments({ userId: req.user._id, readAt: null }) } });
    },
    patchNotificationsById: async (req, res) => {
      const notification = await models.notifications.findOneAndUpdate({ _id: id.parse(req.params.id), userId: req.user._id }, { $set: { readAt: new Date() } }, { new: true });
      if (!notification) fail(404, 'NOT_FOUND', 'Notification not found');
      res.json({ data: notification });
    },
    getPayments: async (req, res) => {
      if (isAdmin(req.user) || req.user.roles.includes('court_owner') || req.user.roles.includes('staff')) {
        return list(models.payments, {}, req, res);
      }
      return list(models.payments, { userId: req.user._id }, req, res);
    },
    postPayments: async (req, res) => {
      if (req.input.type === 'booking') {
        await get(models.bookings, req.input.bookingId);
        await facilityAccess(models, req.user);
      } else {
        fail(409, 'USE_ENTRY_PAYMENT', 'Tournament entry payments are sent by players and confirmed on the Payments page');
      }
      const payment = await createManualPayment(models, connection, req.input);
      recordActivity(models, { actorId: req.user._id, targetId: payment._id, targetType: 'payment', action: 'payment_recorded' });
      res.status(201).json({ data: payment });
    },
    postBookingPaymentConfirmation: async (req, res) => {
      const booking = await get(models.bookings, req.params.id);
      await facilityAccess(models, req.user);
      const payment = await confirmBookingPayment(models, connection, booking._id, req.user);
      recordActivity(models, { actorId: req.user._id, targetId: payment._id, targetType: 'payment', action: 'payment_paid', reason: payment.method === 'cash' ? 'Cash payment received in person' : 'Booking payment confirmed by staff' });
      res.status(201).json({ data: payment });
    },
    patchPaymentsById: async (req, res) => {
      const payment = await get(models.payments, req.params.id);
      await authorizePaymentFacility(models, req.user, payment);
      const updated = await transitionPayment(models, connection, payment._id, req.input.status);
      recordActivity(models, { actorId: req.user._id, targetId: updated._id, targetType: 'payment', action: `payment_${req.input.status}` });
      res.json({ data: updated });
    },
    getRefunds: async (req, res) => {
      if (isAdmin(req.user) || req.user.roles.includes('court_owner') || req.user.roles.includes('staff')) {
        return list(models.refunds, { type: 'booking' }, req, res);
      }
      const bookingIds = await models.bookings.find({ playerId: req.user._id }).distinct('_id');
      return list(models.refunds, { type: 'booking', bookingId: { $in: bookingIds } }, req, res);
    },
    patchRefundsById: async (req, res) => {
      const refund = await get(models.refunds, req.params.id);
      if (refund.type !== 'booking') fail(404, 'NOT_FOUND', 'Resource not found');
      await get(models.bookings, String(refund.bookingId));
      await facilityAccess(models, req.user);
      const updated = await transitionRefund(models, connection, refund._id, req.input.status, req.user._id);
      recordActivity(models, { actorId: req.user._id, targetId: updated._id, targetType: 'refund', action: `refund_${req.input.status}` });
      res.json({ data: updated });
    },
    listOwnedRecords: (_path, collection, ownerField) => (req, res) => list(models[collection], { [ownerField]: req.user._id }, req, res),
    getIssues: async (req, res) => {
      await facilityAccess(models, req.user);
      await list(models.issue_reports, {}, req, res);
    },
    postIssues: async (req, res) => {
      await facilityAccess(models, req.user);
      const issue = await models.issue_reports.create({ ...req.input, reportedBy: req.user._id, status: 'open' });
      recordActivity(models, { actorId: req.user._id, targetId: issue._id, targetType: 'issue', action: 'issue_reported', reason: req.input.title });
      res.status(201).json({ data: issue });
    },
    patchFacilityStaffById: async (req, res) => {
      // The staff id is the user id: assignments live on users.staff.
      const user = await get(models.users, req.params.id);
      if (!user.staff) fail(404, 'NOT_FOUND', 'Resource not found');
      await facilityAccess(models, req.user);
      // Pending or closed invites change only through the invitee's answer, so nobody becomes staff without consent.
      if (!['active', 'inactive'].includes(user.staff.status)) fail(409, 'CONFLICT', 'Only active or inactive staff can be changed here');
      setStaffStatus(user, req.input.status);
      await user.save();
      recordActivity(models, { actorId: req.user._id, targetId: user._id, targetType: 'staff', action: 'staff_updated' });
      res.json({ data: staffRow(user) });
    },
    getStaff: async (req, res) => {
      await facilityAccess(models, req.user);
      // shortcut: newest 100 staff only, add paging once an arena outgrows that
      const users = await models.users.find({ 'staff.status': { $in: LISTED_STAFF }, status: { $ne: 'deleted' } })
        .select('email status profile.firstName profile.lastName profile.suffix staff createdAt').sort({ 'staff.joinedAt': -1, _id: -1 }).limit(100).lean();
      res.json({ data: users.map(user => staffRow(user)) });
    },
    postStaff: async (req, res) => {
      await facilityAccess(models, req.user);
      const user = await get(models.users, req.input.userId);
      if (!user.roles.includes('staff') && !isAdmin(user)) fail(409, 'CONFLICT', 'An administrator must provision the staff account first');
      if (user.staff?.status === 'active') fail(409, 'CONFLICT', 'User is already staff');
      setStaffStatus(user, 'active');
      await user.save();
      recordActivity(models, { actorId: req.user._id, targetId: user._id, targetType: 'staff', action: 'staff_assigned' });
      res.status(201).json({ data: staffRow(user) });
    }
  };
}
