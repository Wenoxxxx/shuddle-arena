import { useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { integrationApi } from '../../lib/api';
import '../auth/auth.css';

/** Superadmin confirmation: emailed code then the admin PIN, or the PIN alone when pinOnly. Calls onVerified once passed. */
export default function SecondFactorDialog({ title, onVerified, onClose, pinOnly = false, confirmPin = integrationApi.verifyPin }) {
  const [step, setStep] = useState(pinOnly ? 'pin' : 'otp');
  const [code, setCode] = useState('');
  const codeInputs = useRef([]);
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async action => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () => run(async () => {
    const { data } = await integrationApi.requestOtp();
    setEmail(data.email);
    setCode('');
    setStep('code');
  });

  const submitCode = event => {
    event.preventDefault();
    const value = code.trim();
    if (!/^\d{6}$/.test(value)) { setError('Enter the 6-digit code.'); return; }
    run(async () => {
      await integrationApi.verifyOtp(value);
      setPin('');
      setStep('pin');
    });
  };

  const submitPin = event => {
    event.preventDefault();
    const value = pin.trim();
    if (!value) { setError('Enter the admin PIN.'); return; }
    setBusy(true);
    setError('');
    confirmPin(value).then(() => {
      onClose();
      return onVerified();
    }).catch(failure => {
      setError(failure.message);
      setBusy(false);
      if (!pinOnly && (failure.code === 'CONFIRMATION_REQUIRED' || failure.code === 'INVALID_PIN')) setStep('otp');
    });
  };

  const stepNumber = step === 'pin' && !pinOnly ? 2 : 1;

  return (
    <div className="popup-scrim" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="second-factor-title" aria-describedby="second-factor-description" onKeyDown={event => { if (event.key === 'Escape' && !busy) onClose(); }} className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-border bg-card p-6 text-center shadow-2xl">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-accent/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-brand-accent">Step {stepNumber} of {pinOnly ? 1 : 2}</p>
        <h2 id="second-factor-title" className="mt-2 font-display text-lg font-bold text-foreground">{step === 'pin' ? 'Enter the admin PIN' : 'Verify with email code'}</h2>
        <p id="second-factor-description" className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-brand-text-mute">
          {title} {step === 'otp' && (email
            ? `A 6-digit code was sent to ${email}.`
            : 'We will email a 6-digit code to the superadmin inbox.')}
          {step === 'code' && `Enter the code sent to ${email}. It expires in 10 minutes.`}
          {step === 'pin' && 'Enter the admin PIN to finish. A wrong PIN requires a new email code.'}
        </p>
        {step === 'otp' && <div className="mt-5 flex justify-center gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="rounded-full">Cancel</Button>
          <Button type="button" onClick={sendCode} disabled={busy} className="rounded-full">{busy ? 'Sending…' : email ? 'Resend code' : 'Send code'}</Button>
        </div>}
        {step === 'code' && <form onSubmit={submitCode} className="mt-5 space-y-4">
          <div className="auth-code-field">
            <Label htmlFor="second-factor-code" className="sr-only">6-digit code</Label>
            <div className="auth-code-inputs">
              {Array.from({ length: 6 }, (_, index) => (
                <Input
                  key={index}
                  ref={node => { codeInputs.current[index] = node; }}
                  id={index === 0 ? 'second-factor-code' : `second-factor-code-${index + 1}`}
                  aria-label={index === 0 ? undefined : `Code digit ${index + 1}`}
                  inputMode="numeric"
                  pattern="[0-9]"
                  maxLength={6}
                  autoFocus={index === 0}
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  value={code[index] || ''}
                  onChange={event => {
                    const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
                    if (!digits) {
                      setCode(value => value.slice(0, index) + value.slice(index + 1));
                      return;
                    }
                    const next = `${code.slice(0, index)}${digits}${code.slice(index + digits.length)}`.slice(0, 6);
                    setCode(next);
                    codeInputs.current[Math.min(index + digits.length, 5)]?.focus();
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Backspace' && !code[index] && index > 0) codeInputs.current[index - 1]?.focus();
                    if (event.key === 'ArrowLeft' && index > 0) codeInputs.current[index - 1]?.focus();
                    if (event.key === 'ArrowRight' && index < 5) codeInputs.current[index + 1]?.focus();
                  }}
                  onPaste={event => {
                    event.preventDefault();
                    const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                    setCode(digits);
                    codeInputs.current[Math.min(digits.length, 5)]?.focus();
                  }}
                  className="auth-code-input"
                />
              ))}
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-center gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="rounded-full">Cancel</Button>
            <Button type="submit" disabled={busy} className="rounded-full">{busy ? 'Checking…' : 'Verify code'}</Button>
          </div>
        </form>}
        {step === 'pin' && <form onSubmit={submitPin} className="mt-5 space-y-3">
          <Label htmlFor="second-factor-pin" className="sr-only">Admin PIN</Label>
          <Input id="second-factor-pin" type="password" autoComplete="off" autoFocus value={pin} onChange={event => setPin(event.target.value)} placeholder="Admin PIN" className="text-center tracking-[0.3em]" />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-center gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="rounded-full">Cancel</Button>
            <Button type="submit" disabled={busy} className="rounded-full">{busy ? 'Confirming…' : 'Confirm change'}</Button>
          </div>
        </form>}
        {step === 'otp' && error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
