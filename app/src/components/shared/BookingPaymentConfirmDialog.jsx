import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/Button';

export default function BookingPaymentConfirmDialog({ booking, open, busy, error, onClose, onConfirm }) {
  if (!booking) return null;
  const pending = booking.paymentStatus === 'pending';
  const amount = `₱${Number(booking.amount).toLocaleString()}`;
  const player = booking.playerName || booking.guestName || 'Walk-in guest';

  return <Dialog open={open} onOpenChange={next => { if (!next && !busy) onClose(); }}>
    <DialogContent className="max-w-md" showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>{pending ? 'Confirm payment received?' : 'Record cash payment?'}</DialogTitle>
        <DialogDescription>
          {pending ? `Confirm ${amount} received for ${player}.` : `Record ${amount} cash received for ${player}.`}
          {' '}This will mark the booking paid.
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <div className="rounded-xl border border-border bg-muted/30 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{booking.courtName}</p>
          <p className="mt-1 text-sm font-semibold text-foreground">{player}</p>
          <p className="mt-2 font-display text-xl font-bold tabular-nums text-foreground">{amount}</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="button" className="bg-brand-accent text-white hover:bg-[#094d12]" onClick={onConfirm} disabled={busy}>
          {busy ? 'Saving…' : pending ? 'Confirm as paid' : 'Record cash'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
