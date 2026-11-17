import { redactJsonText } from '../utils/redact.js';

/**
 * Fire-and-forget activity log for the audit trail. Call it WITHOUT await so
 * audit writes never slow down or fail the request they describe; storage
 * errors are swallowed. Reads stay cheap via the actorId/createdAt index and
 * paginated admin queries (never unbounded).
 */
export function recordActivity(models, { actorId, targetId, targetType, action, reason, before, after }) {
  // actorId null marks a system action (e.g. automatic payment expiry); undefined means a caller bug.
  if (actorId === undefined || !targetId || !targetType || !action) return;
  models.admin_audit.create([{
    actorId, targetId, targetType, action,
    reason: redactJsonText(reason ?? String(action).replaceAll('_', ' ')),
    before: redactJsonText(before ?? ''), after: redactJsonText(after ?? ''),
  }]).catch(() => {});
}
