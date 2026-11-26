import { useState } from 'react';
import { Button } from '../ui/Button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

/**
 * In-app replacement for window.prompt: a modal with an optional text field
 * plus explicit Cancel/Confirm actions. Controlled by the caller:
 * `const [prompt, setPrompt] = useState(null)` then `{prompt && <PromptDialog ... />}`.
 */
export default function PromptDialog({
  open = true, title, message, fieldLabel, placeholder = '', required = false,
  initialValue = '', confirmLabel = 'Confirm', tone = 'accent', busy = false,
  onConfirm, onClose,
}) {
  // Remounted on every open (callers render conditionally or with a key), so initial state is fresh.
  const [value, setValue] = useState(initialValue ?? '');
  const [error, setError] = useState('');

  const submit = event => {
    event.preventDefault();
    const trimmed = value.trim();
    if (required && !trimmed) {
      setError('Enter a value to continue');
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next && !busy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {message && <DialogDescription className="whitespace-pre-line">{message}</DialogDescription>}
        </DialogHeader>
        <DialogBody>
          <form onSubmit={submit} className="grid gap-4" noValidate>
            {fieldLabel && (
              <div className="grid gap-2">
                <Label htmlFor="prompt-dialog-input">{fieldLabel}{required ? '' : ' (optional)'}</Label>
                <Input id="prompt-dialog-input" value={value} maxLength={500}
                  onChange={event => { setValue(event.target.value); setError(''); }}
                  placeholder={placeholder} required={required} />
              </div>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
              <Button type="submit" variant={tone === 'danger' ? 'destructive' : 'default'} disabled={busy}>
                {busy ? 'Working…' : confirmLabel}
              </Button>
            </div>
          </form>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
