import { useState } from 'react';
import { Button } from '../ui/Button';
import PasswordField from '../auth/PasswordField';
import { integrationApi } from '../../lib/api';
import { DigitBoxes } from './SecondFactorDialog';

/**
 * Create (first sign-in, cannot be dismissed) or reset a superadmin's own PIN: an emailed code to their inbox,
 * then the new PIN twice; a reset also asks for the account password.
 */
export default function AdminPinDialog({ reset = false, email, onDone, onClose, onSignOut }) {
  const [step, setStep] = useState('send');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async action => {
    setBusy(true);
    setError('');
    try { await action(); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  };

  const sendCode = () => run(async () => {
    const { data } = await integrationApi.requestOtp(false, 'admin_pin');
    setSentTo(data.email);
    setCode('');
    setStep('code');
  });

  const submitCode = event => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError('Enter the 6-digit code.'); return; }
    run(async () => {
      await integrationApi.verifyOtp(code);
      setStep('pin');
    });
  };

  const submitPin = event => {
    event.preventDefault();
    if (!/^\d{6}$/.test(pin)) { setError('Enter a 6-digit PIN.'); return; }
    if (pin !== confirmPin) { setError('The two PINs do not match.'); return; }
    if (reset && !password) { setError('Enter your account password.'); return; }
    run(async () => {
      try {
        await integrationApi.setPin({ pin, ...(reset ? { password } : {}) });
      } catch (failure) {
        // The emailed approval is single-use and short-lived; start over with a new code when it is gone.
        if (failure.code === 'CONFIRMATION_REQUIRED') setStep('send');
        setPin('');
        setConfirmPin('');
        throw failure;
      }
      await onDone();
    });
  };

  const title = reset ? 'Reset your admin PIN' : 'Create your admin PIN';
  const stepNumber = { send: 1, code: 1, pin: 2 }[step];

  return (
    <div className="popup-scrim" onMouseDown={event => { if (onClose && event.target === event.currentTarget && !busy) onClose(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="admin-pin-title" aria-describedby="admin-pin-description"
        onKeyDown={event => { if (onClose && event.key === 'Escape' && !busy) onClose(); }}
        className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-border bg-card p-6 text-center shadow-2xl">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-accent/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-brand-accent">Step {stepNumber} of 2</p>
        <h2 id="admin-pin-title" className="mt-2 font-display text-lg font-bold text-foreground">{step === 'pin' ? title : 'Verify with email code'}</h2>
        <p id="admin-pin-description" className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-brand-text-mute">
          {step === 'send' && (reset
            ? `We will email a code to ${email || 'your inbox'} before you choose a new PIN.`
            : `Welcome back. Each superadmin now has their own 6-digit PIN for confirming sensitive changes. We will email a code to ${email || 'your inbox'} first.`)}
          {step === 'code' && `Enter the code sent to ${sentTo}. It expires in 10 minutes.`}
          {step === 'pin' && 'Choose 6 digits only you know. Avoid repeated digits and sequences like 123456.'}
        </p>
        {step === 'send' && <div className="mt-5 flex justify-center gap-2">
          {onClose
            ? <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            : <Button type="button" variant="outline" onClick={onSignOut} disabled={busy}>Sign out</Button>}
          <Button type="button" onClick={sendCode} disabled={busy}>{busy ? 'Sending…' : 'Send code'}</Button>
        </div>}
        {step === 'code' && <form onSubmit={submitCode} className="mt-5 space-y-4" noValidate>
          <DigitBoxes id="admin-pin-code" label="6-digit code" value={code} onChange={setCode} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-center gap-2">
            <Button type="button" variant="outline" onClick={sendCode} disabled={busy}>Resend code</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Checking…' : 'Verify code'}</Button>
          </div>
        </form>}
        {step === 'pin' && <form onSubmit={submitPin} className="mt-5 space-y-4 text-left" noValidate>
          <div className="space-y-1.5">
            <p className="text-center text-xs font-medium text-foreground">New PIN</p>
            <DigitBoxes id="admin-pin-new" label="New admin PIN" value={pin} onChange={setPin} masked />
          </div>
          <div className="space-y-1.5">
            <p className="text-center text-xs font-medium text-foreground">Confirm PIN</p>
            <DigitBoxes id="admin-pin-confirm" label="Confirm admin PIN" value={confirmPin} onChange={setConfirmPin} masked autoFocus={false} />
          </div>
          {reset && <PasswordField id="admin-pin-password" label="Account password" autoComplete="current-password"
            value={password} onChange={event => setPassword(event.target.value)} />}
          {error && <p role="alert" className="text-center text-sm text-destructive">{error}</p>}
          <div className="flex justify-center gap-2">
            {onClose
              ? <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
              : <Button type="button" variant="outline" onClick={onSignOut} disabled={busy}>Sign out</Button>}
            <Button type="submit" disabled={busy}>{busy ? 'Saving…' : reset ? 'Reset PIN' : 'Create PIN'}</Button>
          </div>
        </form>}
        {step === 'send' && error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
