// Read helpers named in context/NORMALIZATION_IMPLEMENTATION_BRIEF.md section 5.2. Every model read is
// already rebuilt from the normalized collections by one aggregation (src/data/specs), so these helpers
// only fix the field lists and give new code one place to ask for a joined view.
import { RECEIVED, derivePaymentStatus } from './payments.js';

export { derivePaymentStatus };

const REFUND_STATUS = Object.freeze({ pending: 'refund_pending', refunded: 'refunded', denied: 'refund_denied' });

/** Entry refundStatus: the status of the latest refund on its payments, or null when it has none. */
export function deriveRefundStatus(refunds) {
  const latest = [...(refunds ?? [])].sort((left, right) => new Date(left.createdAt ?? 0) - new Date(right.createdAt ?? 0)).at(-1);
  return REFUND_STATUS[latest?.status] ?? null;
}

/** Booking length in minutes, rounded to the nearest minute. */
export const durationMinutes = booking => Math.round((new Date(booking.endAt) - new Date(booking.startAt)) / 60000);

/** True when money for a payment reached the arena (a later refund does not undo that fact). */
export const wasReceived = payment => RECEIVED.includes(payment?.status);

const query = (model, filter, select, session) => model.find(filter).select(select).session(session ?? null).lean();

/** Account with roles, profile and staff membership; the auth middleware's view of a user. */
export const userWithAccess = (models, userId, { session } = {}) => models.users.findById(userId)
  .select('email status roles profile staff organizerSport currentTournamentId googleId lastLoginAt createdAt updatedAt').session(session ?? null).lean();

/** Profile with its place names, team and middle initial. */
export const profileView = async (models, userId, { session } = {}) => (await models.users.findById(userId).select('profile').session(session ?? null).lean())?.profile ?? null;

export const registrationView = (models, filter, { session, select = '' } = {}) => query(models.tournament_registrations, filter, select, session);
export const matchView = (models, filter, { session, select = '' } = {}) => query(models.matches, filter, select, session);
export const bookingView = (models, filter, { session, select = '' } = {}) => query(models.bookings, filter, select, session);
export const paymentView = (models, filter, { session, select = '' } = {}) => query(models.payments, filter, select, session);
export const refundView = (models, filter, { session, select = '' } = {}) => query(models.refunds, filter, select, session);
export const tournamentView = (models, filter, { session, select = '' } = {}) => query(models.tournaments, filter, select, session);
export const categoryView = (models, filter, { session, select = '' } = {}) => query(models.tournament_categories, filter, select, session);
export const tournamentCourtView = (models, filter, { session, select = '' } = {}) => query(models.tournament_courts, filter, select, session);
export const umpireAssignmentView = (models, filter, { session, select = '' } = {}) => query(models.umpire_assignments, filter, select, session);

/** Ids of a tournament's categories; filter matches, entries or guest documents with { categoryId: { $in } }. */
export const categoryIdsOf = (models, tournamentId, { session } = {}) => models.tournament_categories.find({ tournamentId }).session(session ?? null).distinct('_id');

/** Ids of a tournament's courts; filter umpire assignments or matches with { tournamentCourtId: { $in } }. */
export const tournamentCourtIdsOf = (models, tournamentId, { session } = {}) => models.tournament_courts.find({ tournamentId }).session(session ?? null).distinct('_id');

/** stored_files metadata of one GridFS file (contentType, sizeBytes, filename, uploadedAt). */
export const fileMeta = (connection, fileId, { session } = {}) => connection.db.collection('stored_files').findOne({ _id: fileId }, { session });
