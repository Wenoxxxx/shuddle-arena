import { fail } from '../utils/http.js';
import { recordActivity } from './activity.js';

const refundableStatuses = ['approved', 'processed'];

async function sumRefunds(models, paymentId, session, excludeId) {
  const [result] = await models.refund_requests.aggregate([
    { $match: { paymentId, status: { $in: refundableStatuses }, ...(excludeId ? { _id: { $ne: excludeId } } : {}) } },
    { $group: { _id: null, amount: { $sum: '$amount' } } },
  ]).session(session);
  return result?.amount ?? 0;
}

async function paymentTarget(models, payment, session) {
  if (payment.type === 'booking') {
    const booking = await models.bookings.findById(payment.bookingId).session(session);
    if (!booking) fail(409, 'CONFLICT', 'The payment booking no longer exists');
    return { booking };
  }
  const registration = await models.tournament_registrations.findById(payment.registrationId).session(session);
  if (!registration) fail(409, 'CONFLICT', 'The payment registration no longer exists');
  return { registration };
}

/** Queue a refund against the paid ledger entry for a cancelled booking. */
export async function queueBookingRefund(models, booking, requestedBy, session) {
  const payment = await models.payments.findOne({ bookingId: booking._id, status: 'paid' }).session(session);
  if (!payment) fail(409, 'CONFLICT', 'A paid booking must have a paid ledger entry before cancellation');
  const refunded = await sumRefunds(models, payment._id, session);
  const amount = Math.round((payment.amount - refunded) * 100) / 100;
  if (amount <= 0) fail(409, 'CONFLICT', 'This payment has no refundable balance');
  const [refund] = await models.refund_requests.create([{
    bookingId: booking._id, paymentId: payment._id, requestedBy, amount,
    reason: booking.cancellationReason, status: 'pending',
  }], { session });
  recordActivity(models, { actorId: requestedBy, targetId: refund._id, targetType: 'refund', action: 'refund_requested' });
  return refund;
}

/** Create a pending manual payment while deriving payer, amount, and currency from its target. */
export async function createManualPayment(models, connection, input) {
  return connection.transaction(async session => {
    let userId;
    let amount;
    if (input.type === 'booking') {
      const booking = await models.bookings.findOneAndUpdate(
        { _id: input.bookingId, status: { $ne: 'cancelled' }, paymentStatus: 'unpaid' },
        { $set: { paymentStatus: 'pending' } },
        { new: true, session },
      );
      if (!booking) fail(409, 'CONFLICT', 'This booking cannot accept payment');
      userId = booking.playerId;
      amount = booking.amount;
    } else {
      const registration = await models.tournament_registrations.findOneAndUpdate(
        { _id: input.registrationId, status: { $ne: 'withdrawn' }, paymentStatus: 'unpaid' },
        { $set: { paymentStatus: 'pending' } },
        { new: true, session },
      );
      if (!registration) fail(409, 'CONFLICT', 'This registration cannot accept payment');
      userId = registration.playerIds[0];
      amount = registration.amount;
    }
    if (amount == null) fail(409, 'CONFLICT', 'The payment target has no amount snapshot');
    const targetFilter = input.type === 'booking' ? { bookingId: input.bookingId } : { registrationId: input.registrationId };
    if (await models.payments.exists({ ...targetFilter, status: { $in: ['pending', 'paid'] } }).session(session)) {
      fail(409, 'CONFLICT', 'This payment target already has an active payment');
    }
    const [payment] = await models.payments.create([{
      userId, type: input.type, ...targetFilter, amount: Math.round(amount * 100) / 100,
      currency: 'PHP', method: input.method, provider: input.provider,
      ...(input.providerReference ? { providerReference: input.providerReference } : {}),
      status: 'pending',
    }], { session });
    return payment;
  });
}

/** Confirm or fail one pending manual payment and synchronize its target status. */
export async function transitionPayment(models, connection, paymentId, status) {
  return connection.transaction(async session => {
    const payment = await models.payments.findOneAndUpdate(
      { _id: paymentId, status: 'pending' },
      { $set: { status, ...(status === 'paid' ? { paidAt: new Date() } : {}) } },
      { new: true, session },
    );
    if (!payment) fail(409, 'CONFLICT', 'Only pending payments can be confirmed or failed');
    const { booking, registration } = await paymentTarget(models, payment, session);
    if (booking) {
      if (booking.status === 'cancelled') fail(409, 'CONFLICT', 'A cancelled booking cannot be paid');
      await models.bookings.updateOne({ _id: booking._id }, { $set: { paymentStatus: status === 'paid' ? 'paid' : 'unpaid' } }, { session });
    } else {
      if (registration.status === 'withdrawn') fail(409, 'CONFLICT', 'A withdrawn registration cannot be paid');
      await models.tournament_registrations.updateOne({ _id: registration._id }, { $set: { paymentStatus: status === 'paid' ? 'paid' : 'unpaid' } }, { session });
    }
    return payment;
  });
}

/** Approve, reject, or process a refund with a transactionally bounded balance. */
export async function transitionRefund(models, connection, refundId, status, reviewerId) {
  return connection.transaction(async session => {
    const refund = await models.refund_requests.findById(refundId).session(session);
    if (!refund) fail(404, 'NOT_FOUND', 'Refund request not found');
    if (status === 'approved' || status === 'rejected') {
      if (refund.status !== 'pending') fail(409, 'CONFLICT', 'Only pending refunds can be reviewed');
      if (status === 'approved') {
        if (!refund.paymentId) fail(409, 'CONFLICT', 'Refund is not linked to a payment');
        const payment = await models.payments.findOne({ _id: refund.paymentId, status: 'paid' }).session(session);
        if (!payment || refund.amount > Math.round((payment.amount - await sumRefunds(models, payment._id, session)) * 100) / 100) {
          fail(409, 'CONFLICT', 'Refund exceeds the payment balance');
        }
      }
      refund.status = status;
      refund.reviewedBy = reviewerId;
      refund.resolvedAt = new Date();
      await refund.save({ session });
      return refund;
    }
    if (refund.status !== 'approved' || !refund.paymentId) fail(409, 'CONFLICT', 'Only approved linked refunds can be processed');
    const payment = await models.payments.findOne({ _id: refund.paymentId, status: { $in: ['paid', 'partially_refunded'] } }).session(session);
    if (!payment) fail(409, 'CONFLICT', 'The payment is not refundable');
    const processedTotal = Math.round((await sumRefunds(models, payment._id, session, refund._id) + refund.amount) * 100) / 100;
    const paymentStatus = processedTotal >= payment.amount ? 'refunded' : 'partially_refunded';
    const updatedPayment = await models.payments.findOneAndUpdate(
      { _id: payment._id, status: { $in: ['paid', 'partially_refunded'] } },
      { $set: { status: paymentStatus } },
      { new: true, session },
    );
    if (!updatedPayment) fail(409, 'CONFLICT', 'Payment changed; retry the refund');
    const { booking, registration } = await paymentTarget(models, payment, session);
    const targetStatus = paymentStatus === 'refunded' ? 'refunded' : 'partially_refunded';
    if (booking) await models.bookings.updateOne({ _id: booking._id }, { $set: { paymentStatus: targetStatus } }, { session });
    else await models.tournament_registrations.updateOne({ _id: registration._id }, { $set: { paymentStatus: paymentStatus === 'refunded' ? 'refunded' : 'paid' } }, { session });
    refund.status = 'processed';
    refund.reviewedBy = reviewerId;
    refund.resolvedAt = new Date();
    await refund.save({ session });
    return refund;
  });
}
