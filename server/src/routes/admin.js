import { Router } from 'express';
import { z } from 'zod';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import { fail, get, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { courtInput } from '../validators/facilities.js';
import { adminPinMatches, consumeApproval, consumeRoleApproval } from '../services/integration-confirmation.js';
import { sessionCall } from '../services/auth.js';

const reason = z.string().trim().min(5).max(1000);
const role = z.enum(['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin']);
const staffPermission = z.enum(['bookings', 'check_ins', 'reports', 'issues', 'refunds']);
const accountUpdate = z.object({
  status: z.enum(['active', 'suspended', 'deleted']).optional(),
  roles: z.array(role).min(1).optional(),
  staffAssignment: z.object({ facilityId: id, permissions: z.array(staffPermission).min(1) }).strict().optional(),
  reason,
}).strict().refine(value => value.status !== undefined || value.roles !== undefined);
const review = z.object({ decision: z.enum(['approved', 'rejected', 'corrections_requested']), reason }).strict();

export function adminRouter(models, connection, auth, config) {
  const router = Router();
  router.use(auth, roles('superadmin'));

  router.post('/users/confirm-pin', validate(z.object({ pin: z.string().trim().min(1).max(200) }).strict()), async (req, res) => {
    if (!adminPinMatches(config, req.input.pin)) fail(403, 'INVALID_PIN', 'The admin PIN is incorrect.');
    req.session.roleApproval = { userId: String(req.user._id), expiresAt: Date.now() + 5 * 60000 };
    await sessionCall(req.session, 'save');
    res.json({ data: { confirmed: true } });
  });

  router.get('/users', (req, res) => list(models.users, {}, req, res, '-passwordHash'));
  router.get('/users/stats', async (_req, res) => {
    const [total, owners, players, staff, organizers] = await Promise.all([
      models.users.countDocuments(),
      models.users.countDocuments({ roles: 'court_owner' }),
      models.users.countDocuments({ roles: 'player' }),
      models.users.countDocuments({ roles: 'staff' }),
      models.users.countDocuments({ roles: 'tournament_organizer' }),
    ]);
    res.json({ data: { total, owners, players, staff, organizers } });
  });
  router.patch('/users/:id', validate(accountUpdate), async (req, res) => {
    const targetId = id.parse(req.params.id);
    if (sameId(req.user._id, targetId)) fail(403, 'FORBIDDEN', 'You cannot change your own account');
    const current = await models.users.findById(targetId).select('roles').lean();
    const grantsSuperadmin = req.input.roles?.includes('superadmin');
    const grantsStaff = req.input.roles?.includes('staff') && !current?.roles.includes('staff');
    // The OTP+PIN approval also covers a staff grant in the same request.
    if (grantsSuperadmin) consumeApproval(req);
    else if (grantsStaff) consumeRoleApproval(req);
    const session = await connection.startSession();
    try {
      let updated;
      await session.withTransaction(async () => {
        const user = await get(models.users, targetId, session);
        if (user.roles.includes('superadmin')) fail(403, 'FORBIDDEN', 'Superadmin accounts must be provisioned separately');
        if (grantsStaff) {
          const assignment = req.input.staffAssignment;
          if (!assignment) fail(409, 'CONFLICT', 'Choose a facility and permissions for this staff account');
          const facility = await models.facilities.findOne({ _id: assignment.facilityId, status: 'active' }).session(session);
          if (!facility) fail(409, 'CONFLICT', 'Choose an active facility');
          await models.facility_staff.findOneAndUpdate(
            { facilityId: facility._id, userId: targetId },
            { $set: { status: 'active', permissions: assignment.permissions }, $setOnInsert: { createdAt: new Date() } },
            { upsert: true, session },
          );
        }
        // Organizer access is granted through an approved request, as the staff approval path does.
        if (req.input.roles?.includes('tournament_organizer') && !user.roles.includes('tournament_organizer')) {
          await models.organizer_requests.create([{
            playerId: targetId, message: req.input.reason, status: 'approved', reviewedBy: req.user._id, resolvedAt: new Date(),
          }], { session });
        }
        const before = { status: user.status, roles: [...user.roles] };
        if (req.input.status !== undefined) user.status = req.input.status;
        if (req.input.roles !== undefined) user.roles = req.input.roles;
        await user.save({ session });
        const after = { status: user.status, roles: user.roles };
        await models.admin_audit.create([{ actorId: req.user._id, targetId, targetType: 'user', action: 'account_updated', reason: req.input.reason, before: JSON.stringify(before), after: JSON.stringify(after) }], { session });
        updated = { _id: user._id, email: user.email, profile: user.profile, status: user.status, roles: user.roles };
      });
      res.json({ data: updated });
    } finally { await session.endSession(); }
  });

  router.get('/audit', async (req, res) => {
    const { page, limit } = z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(req.query);
    const [records, total] = await Promise.all([
      models.admin_audit.find().sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      models.admin_audit.countDocuments(),
    ]);
    const staffIds = records.filter(record => record.targetType === 'staff').map(record => record.targetId);
    const assignments = staffIds.length
      ? await models.facility_staff.find({ _id: { $in: staffIds } }).select('userId').lean()
      : [];
    const staffUsers = new Map(assignments.map(item => [String(item._id), item.userId]));
    const userIds = records.flatMap(record => [
      record.actorId,
      record.targetType === 'user' ? record.targetId : staffUsers.get(String(record.targetId)),
    ]).filter(Boolean);
    const users = userIds.length
      ? await models.users.find({ _id: { $in: userIds } }).select('email profile.firstName profile.lastName').lean()
      : [];
    const usersById = new Map(users.map(user => [String(user._id), user]));
    res.json({ data: records.map(record => ({
      ...record,
      targetUser: usersById.get(String(record.targetType === 'staff' ? staffUsers.get(String(record.targetId)) : record.targetType === 'user' ? record.targetId : '')) ?? null,
      actorUser: usersById.get(String(record.actorId)) ?? null,
    })), meta: { page, limit, total } });
  });
  router.get('/staff', async (_req, res) => {
    const assignments = await models.facility_staff.find().sort({ createdAt: -1 }).limit(100).lean();
    const [facilities, users] = await Promise.all([
      models.facilities.find({ _id: { $in: assignments.map(item => item.facilityId) } }).select('name ownerId').lean(),
      models.users.find({ _id: { $in: assignments.map(item => item.userId).filter(Boolean) } }).select('profile email status roles').lean(),
    ]);
    const facilityById = new Map(facilities.map(item => [String(item._id), item]));
    const userById = new Map(users.map(item => [String(item._id), item]));
    res.json({ data: assignments.map(item => ({ ...item, facility: facilityById.get(String(item.facilityId)), user: userById.get(String(item.userId)) })) });
  });
  router.post('/staff/:id/oversight', validate(z.object({ action: z.enum(['investigated', 'warning_issued', 'referred']), reason }).strict()), async (req, res) => {
    const assignment = await get(models.facility_staff, req.params.id);
    const record = await models.admin_audit.create({ actorId: req.user._id, targetId: assignment._id, targetType: 'staff', action: req.input.action, reason: req.input.reason, before: assignment.status, after: assignment.status });
    res.status(201).json({ data: record });
  });
  router.get('/disputes', async (_req, res) => {
    const [refunds, issues] = await Promise.all([
      models.refund_requests.find().sort({ createdAt: -1 }).limit(100).lean(),
      models.issue_reports.find().sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    res.json({ data: [
      ...refunds.map(item => ({ ...item, kind: 'refund' })),
      ...issues.map(item => ({ ...item, kind: 'issue' })),
    ].sort((a, b) => b.createdAt - a.createdAt) });
  });
  router.patch('/disputes/:kind/:id', validate(z.object({ status: z.string(), reason }).strict()), async (req, res) => {
    const kind = z.enum(['refund', 'issue']).parse(req.params.kind);
    const status = (kind === 'refund' ? z.enum(['approved', 'rejected']) : z.enum(['in_progress', 'resolved', 'closed'])).parse(req.input.status);
    const model = kind === 'refund' ? models.refund_requests : models.issue_reports;
    const session = await connection.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        const record = await get(model, req.params.id, session);
        if (!['pending', 'open', 'in_progress'].includes(record.status)) fail(409, 'CONFLICT', 'Dispute cannot be changed from its current status');
        const before = record.status;
        record.status = status;
        if (kind === 'refund') { record.reviewedBy = req.user._id; record.adminNote = req.input.reason; record.resolvedAt = new Date(); }
        if (kind === 'issue' && ['resolved', 'closed'].includes(status)) record.resolvedAt = new Date();
        await record.save({ session });
        await models.admin_audit.create([{ actorId: req.user._id, targetId: record._id, targetType: kind, action: 'dispute_' + status, reason: req.input.reason, before, after: status }], { session });
        await models.notifications.create([{ userId: kind === 'refund' ? record.requestedBy : record.reportedBy, type: 'system', title: 'Dispute update', message: `Your ${kind} case is ${status.replace('_', ' ')}. ${req.input.reason}` }], { session });
        const booking = kind === 'refund' ? await models.bookings.findById(record.bookingId).session(session) : null;
        const facility = await models.facilities.findById(kind === 'refund' ? booking?.facilityId : record.facilityId).session(session);
        const requesterId = kind === 'refund' ? record.requestedBy : record.reportedBy;
        if (facility && !sameId(facility.ownerId, requesterId)) {
          await models.notifications.create([{ userId: facility.ownerId, type: 'system', title: 'Dispute update', message: `${kind} case ${status.replace('_', ' ')}. ${req.input.reason}` }], { session });
        }
        result = record;
      });
      res.json({ data: result });
    } finally { await session.endSession(); }
  });
  router.get('/facilities', (req, res) => {
    const status = z.enum(['pending_review', 'corrections_requested', 'rejected', 'active', 'suspended', 'archived']).optional().parse(req.query.status);
    return list(models.facilities, status ? { status } : {}, req, res);
  });
  router.get('/courts', async (_req, res) => {
    const facility = await models.facilities.findOne().sort({ createdAt: 1 }).lean();
    const courts = facility ? await models.courts.find({ facilityId: facility._id }).sort({ courtNumber: 1 }).lean() : [];
    res.json({ data: { facility, courts } });
  });
  router.post('/courts', validate(courtInput), async (req, res) => {
    const facility = await models.facilities.findOne().sort({ createdAt: 1 });
    if (!facility) fail(404, 'NOT_FOUND', 'No facility configured');
    const court = await models.courts.create({ ...req.input, facilityId: facility._id, status: 'available' });
    res.status(201).json({ data: court });
  });
  router.patch('/courts/rates', validate(z.object({ hourlyRate: z.number().min(0).max(1000000) }).strict()), async (req, res) => {
    const facility = await models.facilities.findOne().sort({ createdAt: 1 });
    if (!facility) fail(404, 'NOT_FOUND', 'No facility configured');
    const result = await models.courts.updateMany({ facilityId: facility._id }, { $set: { hourlyRate: req.input.hourlyRate } });
    res.json({ data: { updated: result.matchedCount } });
  });
  router.patch('/courts/:id/rate', validate(z.object({ hourlyRate: z.number().min(0).max(1000000) }).strict()), async (req, res) => {
    const facility = await models.facilities.findOne().sort({ createdAt: 1 });
    if (!facility) fail(404, 'NOT_FOUND', 'No facility configured');
    const court = await get(models.courts, id.parse(req.params.id));
    if (!sameId(court.facilityId, facility._id)) fail(404, 'NOT_FOUND', 'Court not found in facility');
    court.hourlyRate = req.input.hourlyRate;
    await court.save();
    res.json({ data: court });
  });
  router.patch('/courts/:id/status', validate(z.object({ status: z.enum(['available', 'maintenance', 'inactive']), statusNote: z.string().trim().max(1000).optional() }).strict()), async (req, res) => {
    const facility = await models.facilities.findOne().sort({ createdAt: 1 });
    if (!facility) fail(404, 'NOT_FOUND', 'No facility configured');
    const court = await get(models.courts, id.parse(req.params.id));
    if (!sameId(court.facilityId, facility._id)) fail(404, 'NOT_FOUND', 'Court not found in facility');
    if (req.input.status !== 'available' && !req.input.statusNote?.trim()) fail(400, 'VALIDATION_ERROR', 'Taking a court offline requires a reason');
    court.status = req.input.status;
    court.statusNote = req.input.status === 'available' ? '' : req.input.statusNote;
    await court.save();
    res.json({ data: court });
  });
  router.get('/tournaments', (req, res) => list(models.tournaments, {}, req, res));
  router.patch('/facilities/:id/verification', validate(review), async (req, res) => {
    const targetId = id.parse(req.params.id);
    const session = await connection.startSession();
    try {
      let updated;
      await session.withTransaction(async () => {
        const facility = await get(models.facilities, targetId, session);
        if (!['pending_review', 'corrections_requested', 'rejected'].includes(facility.status)) fail(409, 'CONFLICT', 'Facility is not awaiting verification');
        const before = facility.status;
        facility.status = req.input.decision === 'approved' ? 'active' : req.input.decision;
        await facility.save({ session });
        await models.admin_audit.create([{ actorId: req.user._id, targetId, targetType: 'facility', action: 'verification_' + req.input.decision, reason: req.input.reason, before, after: facility.status }], { session });
        await models.notifications.create([{ userId: facility.ownerId, type: 'system', title: 'Facility verification update', message: `${facility.name}: ${req.input.decision.replace('_', ' ')}. ${req.input.reason}` }], { session });
        updated = facility;
      });
      res.json({ data: updated });
    } finally { await session.endSession(); }
  });

  router.get('/overview', async (_req, res) => {
    const [users, facilities, pendingFacilities, courts, bookings, tournaments, paymentTotals, recent] = await Promise.all([
      models.users.countDocuments(), models.facilities.countDocuments(), models.facilities.countDocuments({ status: 'pending_review' }), models.courts.countDocuments(),
      models.bookings.countDocuments(), models.tournaments.countDocuments(),
      models.payments.aggregate([{ $match: { status: 'paid' } }, { $group: { _id: '$currency', amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
      models.admin_audit.find().sort({ createdAt: -1 }).limit(5).lean(),
    ]);
    res.json({ data: { users, facilities, pendingFacilities, courts, bookings, tournaments, paymentTotals, recent } });
  });
  router.get('/reports', async (req, res) => {
    const query = z.object({
      from: z.iso.date().optional(), to: z.iso.date().optional(), facilityId: id.optional(),
      status: z.enum(['pending', 'paid', 'failed', 'refunded', 'partially_refunded']).optional(),
      format: z.enum(['csv']).optional(),
    }).parse(req.query);
    if (query.from && query.to && query.from > query.to) fail(422, 'INVALID_RANGE', 'Start date must be before end date');
    const dates = {};
    if (query.from) dates.$gte = new Date(`${query.from}T00:00:00.000Z`);
    if (query.to) dates.$lte = new Date(`${query.to}T23:59:59.999Z`);
    const bookingFilter = { ...(Object.keys(dates).length && { createdAt: dates }), ...(query.facilityId && { facilityId: query.facilityId }) };
    const bookings = await models.bookings.find(bookingFilter).select('_id facilityId status createdAt').lean();
    const paymentFilter = { ...(Object.keys(dates).length && { createdAt: dates }), ...(query.status && { status: query.status }) };
    if (query.facilityId) paymentFilter.bookingId = { $in: bookings.map(booking => booking._id) };
    const payments = await models.payments.find(paymentFilter).select('amount currency status createdAt bookingId').lean();
    if (query.format === 'csv') {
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
  return router;
}
