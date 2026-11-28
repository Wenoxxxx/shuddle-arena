// paymentStatus of bookings and entries is derived from payments and refunds (db/dbschema.js), so a
// fixture that wants a "paid" booking or entry records the payment (and refund) behind that status.

/** Record the payments and refunds that make each fixture's `paymentStatus` true; returns the payments. */
export async function settle(models, docs, { method = 'cash' } = {}) {
  const payments = [];
  for (const item of [].concat(docs)) {
    const doc = typeof item.toObject === 'function' ? item.toObject() : item;
    const status = doc.paymentStatus;
    if (!status || status === 'unpaid') continue;
    const booking = Boolean(doc.courtId);
    const amount = Number(doc.amount ?? 0) || 1;
    const target = booking ? { bookingId: doc._id } : { registrationId: doc._id };
    const payer = booking ? doc.playerId ?? null : doc.playerIds?.[0] ?? doc.registeredBy ?? null;
    const paymentStatus = status === 'partially_refunded' ? 'partially_refunded' : status;
    const [payment] = await models.payments.create([{
      userId: payer, type: booking ? 'booking' : 'tournament', ...target, amount, currency: 'PHP', method, provider: 'Fixture',
      status: paymentStatus, ...(status === 'pending' ? {} : { paidAt: doc.createdAt ?? new Date(), confirmedAt: doc.createdAt ?? new Date() }),
    }]);
    payments.push(payment);
    if (status === 'refunded' || status === 'partially_refunded') {
      const refunded = status === 'refunded' ? amount : amount / 2;
      await models.refunds.create([{
        type: booking ? 'booking' : 'tournament', ...target, paymentId: payment._id, amount: refunded, refundedAmount: booking ? null : refunded,
        currency: 'PHP', source: booking ? 'booking_cancelled' : 'withdrawal', reason: 'Fixture', status: booking ? 'processed' : 'refunded',
        decidedAt: new Date(),
      }]);
    }
  }
  return payments;
}
