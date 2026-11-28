import { changed } from '../core.js';
import { ensureStoredFile, putRoot } from '../rows.js';
import { fileMeta, lookup, pick, plainSpec, present, shapeFields, unset, want, when } from './helpers.js';

// Same rule as derivePaymentStatus in services/payments.js, evaluated inside the read pipeline.
const RECEIVED = ['paid', 'refunded', 'partially_refunded'];
const cents = expression => ({ $round: [{ $multiply: [{ $toDouble: { $ifNull: [expression, 0] } }, 100] }, 0] });

/** paymentStatus of a booking (entry: false) or a tournament entry (entry: true) from its payments and refunds. */
export function paymentStatusExpression(paymentsPath, refundsPath, { entry }) {
  return { $let: {
    vars: {
      received: { $sum: { $map: {
        input: { $filter: { input: paymentsPath, as: 'payment', cond: { $in: ['$$payment.status', RECEIVED] } } },
        as: 'payment', in: cents('$$payment.amount'),
      } } },
      refunded: { $sum: { $map: { input: refundsPath, as: 'refund', in: { $switch: {
        branches: [
          { case: { $eq: ['$$refund.status', 'processed'] }, then: cents('$$refund.amount') },
          { case: { $eq: ['$$refund.status', 'refunded'] }, then: cents('$$refund.refundedAmount') },
        ],
        default: 0,
      } } } } },
      pending: { $in: ['pending', { $map: { input: paymentsPath, as: 'payment', in: '$$payment.status' } }] },
    },
    in: { $switch: {
      branches: [
        {
          case: { $and: [{ $gt: ['$$received', 0] }, { $gt: ['$$refunded', 0] }] },
          then: entry ? 'refunded' : { $cond: [{ $gte: ['$$refunded', '$$received'] }, 'refunded', 'partially_refunded'] },
        },
        { case: { $gt: ['$$received', 0] }, then: 'paid' },
        { case: '$$pending', then: 'pending' },
      ],
      default: 'unpaid',
    } },
  } };
}

/** Payments of a booking or entry, and the refunds recorded against them (or against the target directly, D6). */
export function paymentLookups(targetField, paymentsAs, refundsAs) {
  return [
    lookup('payments', '_id', targetField, paymentsAs, [{ $project: { amount: 1, status: 1 } }]),
    { $lookup: {
      from: 'refunds', as: refundsAs,
      let: { paymentIds: `$${paymentsAs}._id`, targetId: '$_id' },
      pipeline: [
        { $match: { status: { $in: ['processed', 'refunded', 'pending', 'denied'] } } },
        { $match: { $expr: { $or: [{ $in: ['$paymentId', '$$paymentIds'] }, { $eq: [`$${targetField}`, '$$targetId'] }] } } },
        { $project: { amount: 1, refundedAmount: 1, status: 1, createdAt: 1 } },
      ],
    } },
  ];
}

const settled = refundsPath => ({ $filter: { input: refundsPath, as: 'refund', cond: { $in: ['$$refund.status', ['processed', 'refunded']] } } });

const BOOKING_ROOT = shapeFields('bookings').filter(field => !['durationMinutes', 'paymentStatus'].includes(field));
export const bookings = {
  ...plainSpec('bookings', { drop: ['durationMinutes', 'paymentStatus'] }),
  read(need) {
    const stages = [{ $addFields: {
      durationMinutes: { $toInt: { $round: [{ $divide: [{ $subtract: ['$endAt', '$startAt'] }, 60000] }, 0] } },
    } }];
    if (want(need, 'paymentStatus')) {
      stages.push(...paymentLookups('bookingId', '__payments', '__refunds'),
        { $addFields: { paymentStatus: paymentStatusExpression('$__payments', settled('$__refunds'), { entry: false }) } },
        ...unset('__payments', '__refunds'));
    }
    return stages;
  },
  async write(ctx, doc, previous) {
    await putRoot(ctx, 'bookings', { _id: doc._id, ...pick(doc, BOOKING_ROOT) }, { insert: !previous });
  },
};

const PAYMENT_ROOT = shapeFields('payments').filter(field => !['userId', 'type', 'proofContentType', 'proofSize', 'proofOriginalName', 'jerseySizes'].includes(field));
export const payments = {
  ...plainSpec('payments', { drop: ['type', 'proofContentType', 'proofSize', 'proofOriginalName', 'jerseySizes'] }),
  renames: { userId: 'payerId' },
  rootFields: new Set(PAYMENT_ROOT),
  async rewrite(filter) {
    if (filter.type === 'booking') return { bookingId: { $type: 'objectId' } };
    if (filter.type === 'tournament') return { bookingId: null };
    return null;
  },
  read(need) {
    const stages = [{ $addFields: { userId: '$payerId', type: { $cond: [{ $ifNull: ['$bookingId', false] }, 'booking', 'tournament'] } } }, ...unset('payerId')];
    if (want(need, 'proofContentType', 'proofSize', 'proofOriginalName')) {
      stages.push(...fileMeta('proofFileId', '__proof', { contentType: 'proofContentType', size: 'proofSize', originalName: 'proofOriginalName' }));
    }
    if (want(need, 'jerseySizes')) {
      stages.push(lookup('registration_players', 'registrationId', 'registrationId', '__players', [
        { $match: { jerseySize: { $type: 'string' } } }, { $sort: { _id: 1 } },
      ]), { $addFields: {
        jerseySizes: when(present('$__players'), { $map: { input: '$__players', as: 'row', in: { playerId: '$$row.playerId', size: '$$row.jerseySize' } } }),
      } }, ...unset('__players'));
    }
    return stages;
  },
  async write(ctx, doc, previous) {
    if (doc.proofFileId && changed(previous, doc, ['proofFileId', 'proofContentType', 'proofSize', 'proofOriginalName'])) {
      await ensureStoredFile(ctx, 'payment_proofs', doc.proofFileId, {
        contentType: doc.proofContentType, size: doc.proofSize, originalName: doc.proofOriginalName,
        uploadedAt: doc.submittedAt ?? doc.createdAt, uploadedBy: doc.submittedBy ?? doc.userId,
      });
    }
    await putRoot(ctx, 'payments', { _id: doc._id, ...pick(doc, PAYMENT_ROOT), payerId: doc.userId ?? null }, { insert: !previous });
    // Jersey sizes belong to the entry players (one size per player), not to one payment attempt.
    if (doc.registrationId && changed(previous, doc, ['jerseySizes'])) {
      for (const item of doc.jerseySizes ?? []) {
        await ctx.table('registration_players').updateOne(
          { registrationId: doc.registrationId, playerId: item.playerId },
          { $set: { jerseySize: item.size ?? null } }, { session: ctx.session },
        );
      }
    }
  },
};

const REFUND_ROOT = shapeFields('refunds').filter(field => !['type', 'bookingId', 'registrationId', 'currency', 'proofContentType', 'proofSize', 'proofOriginalName'].includes(field));
export const refunds = {
  ...plainSpec('refunds', { drop: ['type', 'bookingId', 'registrationId', 'currency', 'proofContentType', 'proofSize', 'proofOriginalName'] }),
  rootFields: new Set(REFUND_ROOT),
  async rewrite(filter, ctx) {
    // Refunds reach their booking or entry through the payment (or directly while unpaid, D6).
    for (const field of ['registrationId', 'bookingId']) {
      const value = filter[field];
      if (value == null || (typeof value === 'object' && !value.$in && !value._bsontype)) continue;
      const ids = value.$in ?? [value];
      const paymentIds = await ctx.table('payments').distinct('_id', { [field]: { $in: ids } }, { session: ctx.session });
      return { $or: [{ paymentId: { $in: paymentIds } }, { [field]: { $in: ids } }] };
    }
    return null;
  },
  read(need) {
    const stages = [
      lookup('payments', 'paymentId', '_id', '__payment', [{ $project: { bookingId: 1, registrationId: 1, currency: 1 } }]),
      { $addFields: {
        bookingId: { $ifNull: [{ $first: '$__payment.bookingId' }, { $ifNull: ['$bookingId', null] }] },
        registrationId: { $ifNull: [{ $first: '$__payment.registrationId' }, { $ifNull: ['$registrationId', null] }] },
        currency: { $ifNull: [{ $first: '$__payment.currency' }, 'PHP'] },
      } },
      { $addFields: { type: { $cond: [{ $ifNull: ['$bookingId', false] }, 'booking', 'tournament'] } } },
      ...unset('__payment'),
    ];
    if (want(need, 'proofContentType', 'proofSize', 'proofOriginalName')) {
      stages.push(...fileMeta('proofFileId', '__proof', { contentType: 'proofContentType', size: 'proofSize', originalName: 'proofOriginalName' }));
    }
    return stages;
  },
  async write(ctx, doc, previous) {
    if (doc.proofFileId && changed(previous, doc, ['proofFileId', 'proofContentType', 'proofSize', 'proofOriginalName'])) {
      await ensureStoredFile(ctx, 'refund_proofs', doc.proofFileId, {
        contentType: doc.proofContentType, size: doc.proofSize, originalName: doc.proofOriginalName,
        uploadedAt: doc.decidedAt ?? doc.updatedAt, uploadedBy: doc.decidedBy,
      });
    }
    await putRoot(ctx, 'refunds', {
      _id: doc._id, ...pick(doc, REFUND_ROOT),
      ...(doc.paymentId ? {} : { bookingId: doc.bookingId ?? null, registrationId: doc.registrationId ?? null }),
    }, { insert: !previous });
  },
};

export const court_reviews = {
  ...plainSpec('court_reviews', { drop: ['courtId', 'playerId', 'categoryRatings'] }),
  read: need => [
    ...(want(need, 'courtId', 'playerId') ? [
      lookup('bookings', 'bookingId', '_id', '__booking', [{ $project: { courtId: 1, playerId: 1 } }]),
      { $addFields: { courtId: { $first: '$__booking.courtId' }, playerId: { $first: '$__booking.playerId' } } },
      ...unset('__booking'),
    ] : []),
    { $addFields: { categoryRatings: { court: '$courtScore', lighting: '$lightingScore', facilities: '$facilitiesScore' } } },
    ...unset('courtScore', 'lightingScore', 'facilitiesScore'),
  ],
  async write(ctx, doc, previous) {
    await putRoot(ctx, 'court_reviews', {
      _id: doc._id, ...pick(doc, ['bookingId', 'rating', 'comment', 'helpfulVotes', 'createdAt', 'updatedAt']),
      courtScore: doc.categoryRatings?.court ?? null, lightingScore: doc.categoryRatings?.lighting ?? null,
      facilitiesScore: doc.categoryRatings?.facilities ?? null,
    }, { insert: !previous });
  },
};

export const courts = plainSpec('courts');
