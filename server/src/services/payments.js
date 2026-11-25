import { fail } from '../utils/http.js';
import { recordActivity } from './activity.js';

const refundableStatuses = ['approved', 'processed'];
// Money that reached the arena; a later refund changes the payment status but not the fact it was received.
export const RECEIVED = ['paid', 'refunded', 'partially_refunded'];
const cents = value => Math.round(Number(value ?? 0) * 100);

/**
 * Pure rule behind paymentStatus. Entries have no partial state: any recorded refund marks the entry refunded,
 * because a refunded entry is always a withdrawn one.
 */
export function derivePaymentStatus(payments, refunds, { entry = false } = {}) {
  const received = payments.filter(payment => RECEIVED.includes(payment.status)).reduce((sum, payment) => sum + cents(payment.amount), 0);
  const refunded = refunds.reduce((sum, refund) => sum + cents(refund.status === 'processed' ? refund.amount : refund.status === 'refunded' ? refund.refundedAmount : 0), 0);
  if (received > 0 && refunded > 0) return refunded >= received || entry ? 'refunded' : 'partially_refunded';
  if (received > 0) return 'paid';
  if (payments.some(payment => payment.status === 'pending')) return 'pending';
  return 'unpaid';
}

/** Recompute and store paymentStatus for one booking or entry inside the caller's transaction; the only writer of that field. */
export async function syncPaymentStatus(models, target, session) {
  const field = target.bookingId ? 'bookingId' : 'registrationId';
  const key = target[field];
  const [payments, refunds] = await Promise.all([
    models.payments.find({ [field]: key }).select('amount status').session(session ?? null).lean(),
    models.refunds.find({ [field]: key, status: { $in: ['processed', 'refunded'] } }).select('amount refundedAmount status').session(session ?? null).lean(),
  ]);
  const status = derivePaymentStatus(payments, refunds, { entry: field === 'registrationId' });
  const model = field === 'bookingId' ? models.bookings : models.tournament_registrations;
  await model.updateOne({ _id: key }, { $set: { paymentStatus: status } }, { session });
  return status;
}

async function sumRefunds(models, paymentId, session, excludeId) {
  const [result] = await models.refunds.aggregate([
    { $match: { type: 'booking', paymentId, status: { $in: refundableStatuses }, ...(excludeId ? { _id: { $ne: excludeId } } : {}) } },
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
  const [refund] = await models.refunds.create([{
    type: 'booking', bookingId: booking._id, paymentId: payment._id, requestedBy, amount, currency: payment.currency ?? 'PHP',
    source: 'booking_cancelled', reason: booking.cancellationReason ?? '', status: 'pending',
  }], { session });
  recordActivity(models, { actorId: requestedBy, targetId: refund._id, targetType: 'refund', action: 'refund_requested' });
  return refund;
}

/** Create a pending manual payment while deriving payer, amount, and currency from its target. */
export async function createManualPayment(models, connection, input) {
  return connection.transaction(async session => {
    let userId;
    let amount;
    // paymentStatus is still the guard here: only an unpaid target accepts a new payment.
    if (input.type === 'booking') {
      const booking = await models.bookings.findOne({ _id: input.bookingId, status: { $ne: 'cancelled' }, paymentStatus: 'unpaid' }).session(session);
      if (!booking) fail(409, 'CONFLICT', 'This booking cannot accept payment');
      userId = booking.playerId ?? null;
      amount = booking.amount;
    } else {
      const registration = await models.tournament_registrations.findOne({ _id: input.registrationId, status: { $ne: 'withdrawn' }, paymentStatus: 'unpaid' }).session(session);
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
    await syncPaymentStatus(models, targetFilter, session);
    return payment;
  });
}

/** Confirm a pending booking payment or record cash for an unpaid booking atomically. */
export async function confirmBookingPayment(models, connection, bookingId, actor) {
  const now = new Date();
  return connection.transaction(async session => {
    const current = await models.bookings.findOne({ _id: bookingId, status: { $ne: 'cancelled' } }).session(session);
    if (!current) fail(409, 'CONFLICT', 'This booking cannot accept payment');
    let payment;
    if (current.paymentStatus === 'pending') {
      payment = await models.payments.findOneAndUpdate(
        { bookingId: current._id, status: 'pending' },
        { $set: { status: 'paid', paidAt: now, confirmedBy: actor._id, confirmedAt: now } },
        { new: true, session },
      );
      if (!payment) fail(409, 'CONFLICT', 'No pending payment remains to confirm');
    } else if (current.paymentStatus === 'unpaid') {
      const booking = await models.bookings.findOneAndUpdate(
        { _id: current._id, status: { $ne: 'cancelled' }, paymentStatus: 'unpaid' },
        { $set: { paymentStatus: 'pending' } },
        { new: true, session },
      );
      if (!booking) fail(409, 'CONFLICT', 'This booking payment has already changed');
      if (booking.amount == null) fail(409, 'CONFLICT', 'The booking has no amount snapshot');
      [payment] = await models.payments.create([{
        userId: booking.playerId ?? null, type: 'booking', bookingId: booking._id,
        amount: Math.round(Number(booking.amount) * 100) / 100, currency: 'PHP',
        method: 'cash', provider: 'Cash / in person', status: 'paid', paidAt: now,
        confirmedBy: actor._id, confirmedAt: now,
      }], { session });
    } else {
      fail(409, 'CONFLICT', 'This booking payment cannot be changed');
    }
    await syncPaymentStatus(models, { bookingId: current._id }, session);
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
      if (status === 'paid' && booking.status === 'cancelled') fail(409, 'CONFLICT', 'A cancelled booking cannot be paid');
      await syncPaymentStatus(models, { bookingId: booking._id }, session);
    } else {
      if (status === 'paid' && registration.status === 'withdrawn') fail(409, 'CONFLICT', 'A withdrawn registration cannot be paid');
      await syncPaymentStatus(models, { registrationId: registration._id }, session);
    }
    return payment;
  });
}

/** Approve, reject, or process a refund with a transactionally bounded balance. */
export async function transitionRefund(models, connection, refundId, status, reviewerId) {
  return connection.transaction(async session => {
    const refund = await models.refunds.findOne({ _id: refundId, type: 'booking' }).session(session);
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
      refund.decidedBy = reviewerId;
      refund.decidedAt = new Date();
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
    refund.status = 'processed';
    refund.decidedBy = reviewerId;
    refund.decidedAt = new Date();
    await refund.save({ session });
    await syncPaymentStatus(models, booking ? { bookingId: booking._id } : { registrationId: registration._id }, session);
    return refund;
  });
}
