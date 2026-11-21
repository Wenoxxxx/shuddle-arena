import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import { z } from 'zod';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import { fail, get, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { email } from '../validators/auth.js';
import { courtInput } from '../validators/facilities.js';
import { consumeApproval } from '../services/integration-confirmation.js';
import { integrationEnabled } from '../services/integrations.js';
import { LISTED_STAFF, inviteStaffByEmail, setStaffStatus, staffRow } from '../services/staff.js';
import { SPORTS, organizerSportOf } from '../services/sports.js';
import { verificationDecision } from '../validators/verification.js';
import { recoveryDecision } from '../validators/recovery.js';
import { createAdminVerificationController } from '../controllers/admin-verifications.js';
import { createAdminRecoveryController } from '../controllers/admin-recovery.js';

const reason = z.string().trim().min(5).max(1000);
const role = z.enum(['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin']);
const ROLE_SETS = ['player', 'player,tournament_organizer', 'court_owner', 'staff', 'superadmin'];
const accountUpdate = z.object({
  status: z.enum(['active', 'suspended', 'deleted']).optional(),
  // Organizer needs a player account; every other role stands alone.
  roles: z.array(role).min(1)
    .refine(list => ROLE_SETS.includes([...new Set(list)].sort().join(',')), 'Only player can be combined, with tournament_organizer')
    .optional(),
  organizerSport: z.enum(SPORTS).optional(),
  reason,
}).strict().refine(value => value.status !== undefined || value.roles !== undefined || value.organizerSport !== undefined);

export function adminRouter(models, connection, config, auth) {
  const router = Router();
  router.use(auth, roles('superadmin'));
  const verifications = createAdminVerificationController(models, connection, config);
  const recovery = createAdminRecoveryController(models, connection, config);

  router.get('/users', (req, res) => {
    // Deleted accounts are listed separately so the main directory only shows live accounts.
    const { deleted } = z.object({ deleted: z.enum(['true', 'false']).default('false') }).parse(req.query);
    return list(models.users, { status: deleted === 'true' ? 'deleted' : { $ne: 'deleted' } }, req, res, '-passwordHash');
  });
  router.get('/users/stats', async (_req, res) => {
    const live = { status: { $ne: 'deleted' } };
    const [total, owners, players, staff, organizers, deleted] = await Promise.all([
      models.users.countDocuments(live),
      models.users.countDocuments({ ...live, roles: 'court_owner' }),
      models.users.countDocuments({ ...live, roles: 'player' }),
      models.users.countDocuments({ ...live, roles: 'staff' }),
      models.users.countDocuments({ ...live, roles: 'tournament_organizer' }),
      models.users.countDocuments({ status: 'deleted' }),
    ]);
    res.json({ data: { total, owners, players, staff, organizers, deleted } });
  });
  router.patch('/users/:id', validate(accountUpdate), respectLock(models, 'user'), async (req, res) => {
    const targetId = id.parse(req.params.id);
    if (sameId(req.user._id, targetId)) fail(403, 'FORBIDDEN', 'You cannot change your own account');
    const current = await models.users.findById(targetId).select('roles').lean();
    const grantsSuperadmin = req.input.roles?.includes('superadmin');
    const grantsStaff = req.input.roles?.includes('staff') && !current?.roles.includes('staff');
    if (grantsSuperadmin || grantsStaff) consumeApproval(req);
    const session = await connection.startSession();
    try {
      let updated;
      await session.withTransaction(async () => {
        const user = await get(models.users, targetId, session);
        if (user.roles.includes('superadmin')) fail(403, 'FORBIDDEN', 'Superadmin accounts must be provisioned separately');
        // Organizer access is granted through an approved request, as the staff approval path does.
        if (req.input.roles?.includes('tournament_organizer') && !user.roles.includes('tournament_organizer')) {
          await models.organizer_requests.create([{
            playerId: targetId, message: req.input.reason, sport: req.input.organizerSport ?? 'badminton',
            status: 'approved', reviewedBy: req.user._id, resolvedAt: new Date(),
          }], { session });
        }
        const before = { status: user.status, roles: [...user.roles], organizerSport: organizerSportOf(user) };
        if (req.input.status !== undefined) user.status = req.input.status;
        if (req.input.organizerSport !== undefined) user.organizerSport = req.input.organizerSport;
        if (req.input.roles !== undefined) {
          user.roles = req.input.roles;
          // Granting or removing the staff role moves users.staff with it.
          if (user.roles.includes('staff')) setStaffStatus(user, 'active');
          else if (user.staff?.status === 'active') setStaffStatus(user, 'inactive');
        }
        await user.save({ session });
        const after = { status: user.status, roles: user.roles, organizerSport: organizerSportOf(user) };
        await models.admin_audit.create([{ actorId: req.user._id, targetId, targetType: 'user', action: 'account_updated', reason: req.input.reason, before: JSON.stringify(before), after: JSON.stringify(after) }], { session });
        updated = { _id: user._id, email: user.email, profile: user.profile, status: user.status, roles: user.roles, organizerSport: user.organizerSport };
      });
      res.json({ data: updated });
    } finally { await session.endSession(); }
  });
  router.delete('/users/:id', validate(z.object({ reason }).strict()), respectLock(models, 'user'), async (req, res) => {
    const targetId = id.parse(req.params.id);
    if (sameId(req.user._id, targetId)) fail(403, 'FORBIDDEN', 'You cannot delete your own account');
    consumeApproval(req);
    const session = await connection.startSession();
    try {
      await session.withTransaction(async () => {
        const user = await get(models.users, targetId, session);
        if (user.roles.includes('superadmin')) fail(403, 'FORBIDDEN', 'Superadmin accounts must be provisioned separately');
        if (user.status === 'deleted') fail(409, 'CONFLICT', 'Account is already deleted');
        const before = { status: user.status, email: user.email, roles: [...user.roles] };
        // Bookings and payments reference the user, so anonymize instead of removing the row, as recovery does.
        user.status = 'deleted';
        user.email = `removed+${user._id}@removed.invalid`;
        user.passwordHash = undefined;
        user.passwordSetAt = undefined;
        user.googleId = undefined;
        if (user.staff?.status === 'active') setStaffStatus(user, 'inactive');
        await user.save({ session });
        await connection.db.collection('sessions').deleteMany({ session: { $regex: `"userId":"${String(user._id)}"` } }, { session });
        const after = { status: user.status, email: user.email, roles: user.roles };
        await models.admin_audit.create([{ actorId: req.user._id, targetId, targetType: 'user', action: 'account_deleted', reason: req.input.reason, before: JSON.stringify(before), after: JSON.stringify(after) }], { session });
      });
      res.status(204).end();
    } finally { await session.endSession(); }
  });

  router.get('/audit', async (req, res) => {
    const { page, limit, actorRole } = z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      actorRole: z.enum(['superadmin', 'court_owner', 'staff', 'player']).optional(),
    }).parse(req.query);
    const actorFilter = {};
    if (actorRole) {
      const actorIds = await models.users.find({ roles: actorRole }).select('_id').lean();
      actorFilter.actorId = { $in: actorIds.map(user => user._id) };
    }
    const [records, total] = await Promise.all([
      models.admin_audit.find(actorFilter).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      models.admin_audit.countDocuments(actorFilter),
    ]);
    // Staff targets are user ids since staff moved onto users.staff.
    const userIds = records.flatMap(record => [
      record.actorId,
      ['user', 'staff'].includes(record.targetType) ? record.targetId : null,
    ]).filter(Boolean);
    const users = userIds.length
      ? await models.users.find({ _id: { $in: userIds } }).select('email roles profile.firstName profile.lastName profile.suffix').lean()
      : [];
    const usersById = new Map(users.map(user => [String(user._id), user]));
    res.json({ data: records.map(record => ({
      ...record,
      targetUser: ['user', 'staff'].includes(record.targetType) ? usersById.get(String(record.targetId)) ?? null : null,
      actorUser: usersById.get(String(record.actorId)) ?? null,
    })), meta: { page, limit, total } });
  });
  router.get('/staff', async (_req, res) => {
    const users = await models.users.find({ 'staff.status': { $in: LISTED_STAFF } })
      .select('email status roles profile staff createdAt').sort({ 'staff.joinedAt': -1, _id: -1 }).limit(100).lean();
    res.json({ data: users.map(user => staffRow(user, { roles: user.roles, profile: user.profile })) });
  });
  router.post('/staff/invite', validate(z.object({ email }).strict()), async (req, res) => {
    const user = await inviteStaffByEmail(models, connection, config, req.user, req.input.email);
    res.status(201).json({ data: staffRow(user, { roles: user.roles, profile: user.profile }) });
  });
  router.post('/staff/:id/oversight', validate(z.object({ action: z.enum(['investigated', 'warning_issued', 'referred']), reason }).strict()), async (req, res) => {
    const user = await get(models.users, req.params.id);
    if (!user.staff) fail(404, 'NOT_FOUND', 'Resource not found');
    const record = await models.admin_audit.create({ actorId: req.user._id, targetId: user._id, targetType: 'staff', action: req.input.action, reason: req.input.reason, before: user.staff.status, after: user.staff.status });
    res.status(201).json({ data: record });
  });
  router.get('/disputes', async (_req, res) => {
    const [refunds, issues] = await Promise.all([
      models.refunds.find({ type: 'booking' }).sort({ createdAt: -1 }).limit(100).lean(),
      models.issue_reports.find().sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    res.json({ data: [
      ...refunds.map(item => ({ ...item, kind: 'refund' })),
      ...issues.map(item => ({ ...item, kind: 'issue' })),
    ].sort((a, b) => b.createdAt - a.createdAt) });
  });
  router.patch('/disputes/:kind/:id', validate(z.object({ status: z.string(), reason }).strict()), respectLock(models, req => ({ refund: 'refund', issue: 'issue' })[req.params.kind]), async (req, res) => {
    const kind = z.enum(['refund', 'issue']).parse(req.params.kind);
    const status = (kind === 'refund' ? z.enum(['approved', 'rejected']) : z.enum(['in_progress', 'resolved', 'closed'])).parse(req.input.status);
    const model = kind === 'refund' ? models.refunds : models.issue_reports;
    const session = await connection.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        const record = await get(model, req.params.id, session);
        if (kind === 'refund' && record.type !== 'booking') fail(404, 'NOT_FOUND', 'Resource not found');
        if (!['pending', 'open', 'in_progress'].includes(record.status)) fail(409, 'CONFLICT', 'Dispute cannot be changed from its current status');
        const before = record.status;
        record.status = status;
        if (kind === 'refund') { record.decidedBy = req.user._id; record.note = req.input.reason; record.decidedAt = new Date(); }
        if (kind === 'issue' && ['resolved', 'closed'].includes(status)) record.resolvedAt = new Date();
        await record.save({ session });
        await models.admin_audit.create([{ actorId: req.user._id, targetId: record._id, targetType: kind, action: 'dispute_' + status, reason: req.input.reason, before, after: status }], { session });
        await models.notifications.create([{ userId: kind === 'refund' ? record.requestedBy : record.reportedBy, type: 'system', title: 'Dispute update', message: `Your ${kind} case is ${status.replace('_', ' ')}. ${req.input.reason}` }], { session });
        result = record;
      });
      res.json({ data: result });
    } finally { await session.endSession(); }
  });
  router.get('/courts', async (_req, res) => {
    const courts = await models.courts.find({}).sort({ courtNumber: 1 }).lean();
    res.json({ data: { courts } });
  });
  router.post('/courts', validate(courtInput), async (req, res) => {
    const court = await models.courts.create({ ...req.input, status: 'available' });
    res.status(201).json({ data: court });
  });
  router.patch('/courts/rates', validate(z.object({ hourlyRate: z.number().min(0).max(1000000) }).strict()), async (req, res) => {
    const result = await models.courts.updateMany({}, { $set: { hourlyRate: req.input.hourlyRate } });
    res.json({ data: { updated: result.matchedCount } });
  });
  router.patch('/courts/:id/rate', validate(z.object({ hourlyRate: z.number().min(0).max(1000000) }).strict()), respectLock(models, 'court'), async (req, res) => {
    const court = await get(models.courts, id.parse(req.params.id));
    court.hourlyRate = req.input.hourlyRate;
    await court.save();
    res.json({ data: court });
  });
  router.patch('/courts/:id/status', validate(z.object({ status: z.enum(['available', 'maintenance', 'inactive']), statusNote: z.string().trim().max(1000).optional() }).strict()), respectLock(models, 'court'), async (req, res) => {
    const court = await get(models.courts, id.parse(req.params.id));
    if (req.input.status !== 'available' && !req.input.statusNote?.trim()) fail(400, 'VALIDATION_ERROR', 'Taking a court offline requires a reason');
    court.status = req.input.status;
    court.statusNote = req.input.status === 'available' ? '' : req.input.statusNote;
    await court.save();
    res.json({ data: court });
  });
  router.get('/tournaments', (req, res) => list(models.tournaments, {}, req, res));

  router.get('/overview', async (_req, res) => {
    const [users, courts, bookings, tournaments, paymentTotals, recent] = await Promise.all([
      models.users.countDocuments(), models.courts.countDocuments(),
      models.bookings.countDocuments(), models.tournaments.countDocuments(),
      models.payments.aggregate([{ $match: { status: 'paid' } }, { $group: { _id: '$currency', amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
      models.admin_audit.find().sort({ createdAt: -1 }).limit(5).lean(),
    ]);
    res.json({ data: { users, courts, bookings, tournaments, paymentTotals, recent } });
  });
  router.get('/reports', async (req, res) => {
    const query = z.object({
      from: z.iso.date().optional(), to: z.iso.date().optional(),
      status: z.enum(['pending', 'paid', 'failed', 'refunded', 'partially_refunded']).optional(),
      format: z.enum(['csv']).optional(),
    }).parse(req.query);
    if (query.from && query.to && query.from > query.to) fail(422, 'INVALID_RANGE', 'Start date must be before end date');
    const dates = {};
    if (query.from) dates.$gte = new Date(`${query.from}T00:00:00.000Z`);
    if (query.to) dates.$lte = new Date(`${query.to}T23:59:59.999Z`);
    const bookingFilter = { ...(Object.keys(dates).length && { createdAt: dates }) };
    const bookings = await models.bookings.find(bookingFilter).select('_id status createdAt').lean();
    const paymentFilter = { ...(Object.keys(dates).length && { createdAt: dates }), ...(query.status && { status: query.status }) };
    const payments = await models.payments.find(paymentFilter).select('amount currency status createdAt bookingId').lean();
    if (query.format === 'csv') {
      if (!await integrationEnabled(models, 'pdf_reports')) fail(503, 'PDF_REPORTS_DISABLED', 'Report exports are disabled.');
      const rows = [['Date', 'Status', 'Amount', 'Currency', 'Booking ID'], ...payments.map(payment => [
        payment.createdAt.toISOString(), payment.status, payment.amount, payment.currency, String(payment.bookingId ?? ''),
      ])];
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', 'attachment; filename="platform-payments.csv"');
      return res.send(rows.map(row => row.map(value => {
        const safe = /^[=+@\-\t\r]/.test(String(value)) ? `'${value}` : String(value);
        return `"${safe.replaceAll('"', '""')}"`;
      }).join(',')).join('\r\n'));
    }
    const paid = payments.filter(payment => payment.status === 'paid');
    const paidByCurrency = Object.groupBy(paid, payment => payment.currency);
    const daily = new Map();
    for (const booking of bookings) {
      const key = booking.createdAt.toISOString().slice(0, 10);
      daily.set(key, { date: key, bookings: (daily.get(key)?.bookings ?? 0) + 1, revenue: daily.get(key)?.revenue ?? 0 });
    }
    for (const payment of paid.filter(item => item.currency === 'PHP')) {
      const key = payment.createdAt.toISOString().slice(0, 10);
      const current = daily.get(key) ?? { date: key, bookings: 0, revenue: 0 };
      daily.set(key, { ...current, revenue: current.revenue + payment.amount });
    }
    res.json({ data: { bookings: bookings.length, paymentCount: payments.length, paidTotals: Object.entries(paidByCurrency).map(([currency, records]) => ({ currency, amount: records.reduce((sum, payment) => sum + payment.amount, 0) })), daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)) } });
  });

  router.get('/verifications', verifications.listVerifications);
  router.post('/verifications/:id/decision', validate(verificationDecision), verifications.decideVerification);
  router.get('/verifications/:id/documents', verifications.listVerificationDocuments);
  router.get('/verifications/:id/documents/:kind/url', verifications.verificationDocumentUrl);
  router.get('/verifications/:id/documents/:docId/content', verifications.verificationDocumentContent);
  router.get('/change-requests', verifications.listChangeRequests);
  router.post('/change-requests/:id/decision', validate(verificationDecision), verifications.decideChangeRequest);
  router.get('/recovery-requests', recovery.listRecoveryRequests);
  router.post('/recovery-requests/:id/decision', validate(recoveryDecision), recovery.decideRecoveryRequest);
  router.get('/recovery-requests/:id/id/url', recovery.recoveryIdUrl);
  router.get('/recovery-requests/:id/id/content', recovery.recoveryIdContent);
  router.get('/recovery-requests/:id/old-documents/:kind/url', recovery.oldDocumentUrl);
  router.get('/recovery-requests/:id/old-documents/:docId/content', recovery.oldDocumentContent);

  return router;
}
