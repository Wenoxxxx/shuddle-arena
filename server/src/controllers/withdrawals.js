import { id } from '../validators/common.js';
import { fail } from '../utils/http.js';
import { refundDecisionInput } from '../validators/withdrawals.js';
import { createWithdrawalsService } from '../services/withdrawals.js';
import { createRefundsService } from '../services/refunds.js';

/** Request handlers for withdrawals, late entries, tournament postpone/cancel, and refunds. */
export function createWithdrawalsController(models, connection, config) {
  const withdrawals = createWithdrawalsService(models, connection, config);
  const refunds = createRefundsService(models, connection, config);
  const send = handler => async (req, res) => res.json({ data: await handler(req) });
  return {
    info: send(req => withdrawals.info(req.user, id.parse(req.params.id))),
    withdraw: send(req => withdrawals.withdraw(req.user, id.parse(req.params.id), req.input)),
    list: async (req, res) => res.json(await withdrawals.list(req.user, req.queryInput)),
    decideRequest: send(req => withdrawals.decideRequest(req.user, id.parse(req.params.id), req.input)),
    confirmWalkovers: send(() => {
      fail(403, 'FORBIDDEN', 'Walkovers are recorded automatically when an entry withdraws. No manual confirmation is needed.');
    }),
    organizerCancel: send(req => withdrawals.organizerCancel(req.user, id.parse(req.params.id), req.input)),
    lateEntry: send(req => withdrawals.lateEntry(req.user, id.parse(req.params.id), req.input)),
    postpone: send(req => withdrawals.postpone(req.user, id.parse(req.params.id), req.input)),
    cancel: send(req => withdrawals.cancel(req.user, id.parse(req.params.id), req.input)),
    reopenRegistration: send(req => withdrawals.reopenRegistration(req.user, id.parse(req.params.id), req.input)),
    refunds: async (req, res) => res.json(await refunds.list(req.user, req.queryInput)),
    refund: send(req => refunds.get(req.user, id.parse(req.params.refundId))),
    decideRefund: send(req => refunds.decide(
      req.user, id.parse(req.params.refundId), refundDecisionInput.parse(req.body ?? {}), req.file,
    )),
    refundProofUrl: send(req => refunds.proofUrl(req.user, id.parse(req.params.refundId))),
    refundProofContent: async (req, res) => {
      const { refund, stream } = await refunds.proofStream(req.user, id.parse(req.params.refundId), req.query.token);
      res.set({
        'Content-Type': refund.proofContentType,
        'Content-Disposition': `inline; filename="${String(refund.proofOriginalName || 'refund-proof').replace(/["\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
      });
      stream.on('error', () => {
        if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Refund proof file not found' } });
        else res.destroy();
      }).pipe(res);
    },
  };
}
