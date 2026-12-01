import { Router } from 'express';
import { respectLock } from '../middleware/edit-lock.js';
import { z } from 'zod';
import { roles } from '../middleware/require-role.js';
import { validate } from '../middleware/validate.js';
import { fail, get, list, sameId } from '../utils/http.js';
import { id } from '../validators/common.js';
import { email } from '../validators/auth.js';
import { consumeApproval } from '../services/integration-confirmation.js';
import { integrationEnabled } from '../services/integrations.js';
import { LISTED_STAFF, awaitingSetup, inviteByEmail, ownerRow, setOversightStatus, setStaffStatus, staffRow } from '../services/staff.js';
import { SPORTS, organizerSportOf } from '../services/sports.js';
import { deletePictureFiles } from '../services/profile-pictures.js';
import { removePaymentProof } from '../services/payment-proofs.js';
import { playerName } from '../../../shared/player-name.mjs';
import { recoveryDecision } from '../validators/recovery.js';
import { createAdminRecoveryController } from '../controllers/admin-recovery.js';

const reason = z.string().trim().min(5).max(1000);
const role = z.enum(['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin']);
const ROLE_SETS = ['player', 'player,tournament_organizer', 'court_owner', 'staff', 'superadmin'];
const accountUpdate = z.object({
  status: z.enum(['active', 'suspended']).optional(),
  // Organizer needs a player account; every other role stands alone.
  roles: z.array(role).min(1)
    .refine(list => ROLE_SETS.includes([...new Set(list)].sort().join(',')), 'Only player can be combined, with tournament_organizer')
    .optional(),
  organizerSport: z.enum(SPORTS).optional(),
  reason,
}).strict().refine(value => value.status !== undefined || value.roles !== undefined || value.organizerSport !== undefined);

const oversightInput = z.object({ status: z.enum(['active', 'inactive']), reason }).strict();

export function adminRouter(models, connection, config, auth) {
  const router = Router();
  const admin = [auth, roles('superadmin')];
  const recovery = createAdminRecoveryController(models, connection, config);

  // Accounts left soft-deleted by account recovery stay out of the directory.
  router.get('/users', admin, (req, res) => list(models.users, { status: { $ne: 'deleted' } }, req, res, '-passwordHash'));
  router.get('/users/stats', admin, async (_req, res) => {
    const live = { status: { $ne: 'deleted' } };
    const [total, owners, players, staff, organizers] = await Promise.all([
      models.users.countDocuments(live),
      models.users.countDocuments({ ...live, roles: 'court_owner' }),
      models.users.countDocuments({ ...live, roles: 'player' }),
      models.users.countDocuments({ ...live, roles: 'staff' }),
      models.users.countDocuments({ ...live, roles: 'tournament_organizer' }),
    ]);
    res.json({ data: { total, owners, players, staff, organizers } });
  });
  router.patch('/users/:id', admin, validate(accountUpdate), respectLock(models, 'user'), async (req, res) => {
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
  router.delete('/users/:id', admin, validate(z.object({ reason }).strict()), respectLock(models, 'user'), async (req, res) => {
    const targetId = id.parse(req.params.id);
    if (sameId(req.user._id, targetId)) fail(403, 'FORBIDDEN', 'You cannot delete your own account');
    consumeApproval(req);
    const session = await connection.startSession();
    let proofFileIds = [];
    try {
      await session.withTransaction(async () => {
        const user = await models.users.findById(targetId).select('+profilePicture').session(session).lean();
        if (!user) fail(404, 'NOT_FOUND', 'Resource not found');
        if (user.roles.includes('superadmin')) fail(403, 'FORBIDDEN', 'Superadmin accounts must be provisioned separately');
        // Hard delete: the audit record is the only trace kept of the account itself.
        // Tournament entries and matches keep their now-dangling user id: partners, opponents and brackets still need them.
        const documents = await models.player_documents.find({ userId: targetId }).select('fileId').session(session).lean();
        const fileIds = documents.map(document => document.fileId);
        // Sequential: one transaction session cannot run operations in parallel.
        await models.users.deleteOne({ _id: targetId }, { session });
        await models.player_documents.deleteMany({ userId: targetId }, { session });
        await connection.db.collection('player_documents.files').deleteMany({ _id: { $in: fileIds } }, { session });
        await connection.db.collection('player_documents.chunks').deleteMany({ files_id: { $in: fileIds } }, { session });
        await deletePictureFiles(connection, user.profilePicture, session);
        await models.notifications.deleteMany({ userId: targetId }, { session });
        await models.password_resets.deleteMany({ userId: targetId }, { session });
        await models.drive_connections.deleteMany({ userId: targetId }, { session });
        await models.verification_change_requests.deleteMany({ userId: targetId }, { session });
        await models.organizer_requests.deleteMany({ playerId: targetId }, { session });
        await models.tournament_organizers.deleteMany({ userId: targetId }, { session });
        // Court history is the user's alone, so it goes with them; satellites (cancellations, check-ins, provider refs) follow their rows.
        const bookingIds = await models.bookings.find({ playerId: targetId }).session(session).distinct('_id');
        const bookingPayments = await models.payments.find({ bookingId: { $in: bookingIds } }).select('proofFileId').session(session).lean();
        const paymentIds = bookingPayments.map(payment => payment._id);
        proofFileIds = bookingPayments.map(payment => payment.proofFileId).filter(Boolean);
        await models.court_reviews.deleteMany({ $or: [{ playerId: targetId }, { bookingId: { $in: bookingIds } }] }, { session });
        await models.refunds.deleteMany({ $or: [{ bookingId: { $in: bookingIds } }, { paymentId: { $in: paymentIds } }] }, { session });
        await models.payments.deleteMany({ _id: { $in: paymentIds } }, { session });
        await models.bookings.deleteMany({ _id: { $in: bookingIds } }, { session });
        await models.reports.deleteMany({ requestedBy: targetId }, { session });
        await models.issue_reports.deleteMany({ reportedBy: targetId }, { session });
        // Frees the court day for another umpire.
        await models.umpire_assignments.updateMany({ playerId: targetId, status: { $in: ['invited', 'accepted', 'active'] } },
          { $set: { status: 'revoked', unlockedAt: null, lockedUntil: null }, $inc: { scoreRevision: 1 } }, { session });
        // An open recovery would otherwise still move the old account to the deleted user's email.
        await models.account_recovery_requests.updateMany({ requesterId: targetId, status: { $in: ['pending', 'approved_hold'] } },
          { $set: { status: 'cancelled', decisionNote: 'Requester account deleted' } }, { session });
        await connection.db.collection('sessions').deleteMany({ session: { $regex: `"userId":"${String(targetId)}"` } }, { session });
        // The actor's roles go onto their past audit entries so the audit columns still place them once the user is gone.
        await models.admin_audit.updateMany({ actorId: targetId }, { $set: { actorRoles: user.roles } }, { session });
        const before = { status: user.status, email: user.email, roles: user.roles, name: playerName(user.profile) };
        await models.admin_audit.create([{ actorId: req.user._id, targetId, targetType: 'user', action: 'account_deleted', reason: req.input.reason, before: JSON.stringify(before), after: 'hard_deleted' }], { session });
      });
      // GridFS deletes take no session, so proofs go only once the rows that name them are committed away.
      for (const fileId of proofFileIds) await removePaymentProof(connection, fileId);
      res.status(204).end();
    } finally { await session.endSession(); }
  });

  router.get('/audit', admin, async (req, res) => {
    const { page, limit, actorRole } = z.object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      actorRole: z.enum(['superadmin', 'court_owner', 'staff', 'player']).optional(),
    }).parse(req.query);
    let actorFilter = {};
    if (actorRole) {
      const actorIds = await models.users.find({ roles: actorRole }).select('_id').lean();
      actorFilter = { $or: [{ actorId: { $in: actorIds.map(user => user._id) } }, { actorRoles: actorRole }] };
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
  router.get('/staff', admin, async (_req, res) => {
    const users = await models.users.find({ 'staff.status': { $in: LISTED_STAFF }, status: { $ne: 'deleted' } })
      .select('email status roles profile staff createdAt +passwordHash googleId').sort({ 'staff.joinedAt': -1, _id: -1 }).limit(100).lean();
    res.json({ data: users.map(user => ({ ...staffRow(user, { roles: user.roles, profile: user.profile }), awaitingSetup: awaitingSetup(user) })) });
  });
  router.post('/staff/invite', admin, validate(z.object({ email }).strict()), async (req, res) => {
    const user = await inviteByEmail(models, connection, config, req.user, req.input.email, 'staff');
    res.status(201).json({ data: { ...staffRow(user, { roles: user.roles, profile: user.profile }), awaitingSetup: true } });
  });
  router.patch('/staff/:id/status', admin, validate(oversightInput), respectLock(models, 'staff'), async (req, res) => {
    const user = await setOversightStatus(models, connection, req.user, id.parse(req.params.id), 'staff', req.input);
    res.json({ data: staffRow(user, { roles: user.roles, profile: user.profile }) });
  });
  router.get('/owners', admin, async (_req, res) => {
    // shortcut: newest 100 owners only, as the staff list, add paging once the platform outgrows that
    const users = await models.users.find({ roles: 'court_owner', status: { $ne: 'deleted' } })
      .select('email status roles profile ownerInvite createdAt +passwordHash googleId').sort({ createdAt: -1, _id: -1 }).limit(100).lean();
    res.json({ data: users.map(user => ({ ...ownerRow(user), awaitingSetup: awaitingSetup(user, 'court_owner') })) });
  });
  router.post('/owners/invite', admin, validate(z.object({ email }).strict()), async (req, res) => {
    const user = await inviteByEmail(models, connection, config, req.user, req.input.email, 'court_owner');
    res.status(201).json({ data: { ...ownerRow(user), awaitingSetup: true } });
  });
  router.patch('/owners/:id/status', admin, validate(oversightInput), respectLock(models, 'user'), async (req, res) => {
    const user = await setOversightStatus(models, connection, req.user, id.parse(req.params.id), 'court_owner', req.input);
    res.json({ data: ownerRow(user) });
  });
  router.get('/tournaments', admin, (req, res) => {
    const { sport } = z.object({ sport: z.enum(SPORTS).optional() }).parse({ sport: req.query.sport });
    // Tournaments from before the sport field count as badminton, as sportOf does on the client.
    const filter = !sport ? {} : sport === 'badminton' ? { sport: { $in: ['badminton', null] } } : { sport };
    return list(models.tournaments, filter, req, res, undefined, undefined, async rows => {
      const organizers = await models.users.find({ _id: { $in: rows.map(row => row.organizerId) } }).select('email profile.firstName profile.lastName profile.suffix').lean();
      const byId = new Map(organizers.map(user => [String(user._id), { email: user.email, name: playerName(user.profile) }]));
      return rows.map(row => ({ ...row, organizer: byId.get(String(row.organizerId)) ?? null }));
    });
  });

  router.get('/overview', admin, async (_req, res) => {
    const [users, courts, bookings, tournaments, paymentTotals, recent] = await Promise.all([
      models.users.countDocuments({ status: { $ne: 'deleted' } }), models.courts.countDocuments(),
      models.bookings.countDocuments(), models.tournaments.countDocuments(),
      models.payments.aggregate([{ $match: { status: 'paid' } }, { $group: { _id: '$currency', amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
      models.admin_audit.find().sort({ createdAt: -1 }).limit(5).lean(),
    ]);
    res.json({ data: { users, courts, bookings, tournaments, paymentTotals, recent } });
  });
  router.get('/reports', admin, async (req, res) => {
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

  router.get('/recovery-requests', admin, recovery.listRecoveryRequests);
  router.post('/recovery-requests/:id/decision', admin, validate(recoveryDecision), recovery.decideRecoveryRequest);
  router.get('/recovery-requests/:id/id/url', admin, recovery.recoveryIdUrl);
  router.get('/recovery-requests/:id/id/content', admin, recovery.recoveryIdContent);
  router.get('/recovery-requests/:id/old-documents/:kind/url', admin, recovery.oldDocumentUrl);
  router.get('/recovery-requests/:id/old-documents/:docId/content', admin, recovery.oldDocumentContent);

  return router;
}
