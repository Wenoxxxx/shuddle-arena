import { fail, get, isAdmin } from '../utils/http.js';

const OPEN = ['pending', 'open', 'in_progress'];
// Issues filed before categories existed were all on-site reports, so a missing category means facility.
const SYSTEM = { category: 'system' };
const FACILITY = { category: { $ne: 'system' } };

/** Throws unless the user handles this problem: superadmins take system issues, staff take facility issues and booking refunds. */
export function assertProblemScope(user, kind, record) {
  const system = kind === 'issue' && record.category === 'system';
  const allowed = isAdmin(user) ? system : user.roles.includes('staff') && !system;
  if (!allowed) fail(404, 'NOT_FOUND', 'Resource not found');
}

/** Problems: user-reported issues and booking refund disputes, routed by who handles them. */
export function createProblemsService(models, connection) {
  return {
    list: async user => {
      if (isAdmin(user)) {
        const issues = await models.issue_reports.find(SYSTEM).sort({ createdAt: -1 }).limit(100).lean();
        return issues.map(item => ({ ...item, kind: 'issue', category: 'system' }));
      }
      const [refunds, issues] = await Promise.all([
        models.refunds.find({ type: 'booking' }).sort({ createdAt: -1 }).limit(100).lean(),
        models.issue_reports.find(FACILITY).sort({ createdAt: -1 }).limit(100).lean(),
      ]);
      return [
        ...refunds.map(item => ({ ...item, kind: 'refund' })),
        ...issues.map(item => ({ ...item, kind: 'issue', category: 'facility' })),
      ].sort((a, b) => b.createdAt - a.createdAt);
    },

    decide: async (user, kind, recordId, status, reason) => {
      const model = kind === 'refund' ? models.refunds : models.issue_reports;
      const session = await connection.startSession();
      try {
        let result;
        await session.withTransaction(async () => {
          const record = await get(model, recordId, session);
          if (kind === 'refund' && record.type !== 'booking') fail(404, 'NOT_FOUND', 'Resource not found');
          assertProblemScope(user, kind, record);
          if (!OPEN.includes(record.status)) fail(409, 'CONFLICT', 'Problem cannot be changed from its current status');
          const before = record.status;
          record.status = status;
          if (kind === 'refund') { record.decidedBy = user._id; record.note = reason; record.decidedAt = new Date(); }
          if (kind === 'issue' && ['resolved', 'closed'].includes(status)) record.resolvedAt = new Date();
          await record.save({ session });
          // Audit actions keep the `dispute_` prefix so existing history reads the same.
          await models.admin_audit.create([{ actorId: user._id, targetId: record._id, targetType: kind, action: 'dispute_' + status, reason, before, after: status }], { session });
          await models.notifications.create([{ userId: kind === 'refund' ? record.requestedBy : record.reportedBy, type: 'system', title: 'Problem update', message: `Your ${kind === 'refund' ? 'refund' : 'problem'} report is ${status.replace('_', ' ')}. ${reason}`,
            // Refunds are booking refunds; issue reporters have no page listing their own reports, so those stay informational.
            ...(kind === 'refund' ? { related: { bookingId: record.bookingId }, actionUrl: '/player/bookings' } : {}) }], { session });
          result = record;
        });
        return result;
      } finally { await session.endSession(); }
    },
  };
}
