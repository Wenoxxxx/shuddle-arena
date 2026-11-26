import { Button } from '../ui/Button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';

/**
 * Popup confirmation styled like the booking confirm dialog.
 * Use directly, or via useConfirm() for a promise-based `await requestConfirm()`.
 */
export default function ConfirmDialog({
  open, title, message, confirmLabel = 'Confirm', cancelLabel = 'Keep',
  tone = 'accent', busy = false, onConfirm, onClose,
}) {
  return (
    <Dialog open={open} onOpenChange={value => { if (!value && !busy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {message && <DialogDescription className="whitespace-pre-line">{message}</DialogDescription>}
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-2">
            <Button
              variant={tone === 'danger' ? 'destructive' : 'default'}
              disabled={busy}
              onClick={onConfirm}
            >
              {busy ? 'Working…' : confirmLabel}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={onClose}>{cancelLabel}</Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
