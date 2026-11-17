import { useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { integrationApi } from '../../lib/api';
import '../auth/auth.css';

/** Six single-digit boxes with paste, arrow and backspace navigation; masked hides the digits (PINs). */
function DigitBoxes({ id, label, value, onChange, masked = false }) {
  const inputs = useRef([]);
  return <div className="auth-code-field">
    <Label htmlFor={id} className="sr-only">{label}</Label>
    <div className="auth-code-inputs">
      {Array.from({ length: 6 }, (_, index) => (
        <Input
          key={index}
          ref={node => { inputs.current[index] = node; }}
          id={index === 0 ? id : `${id}-${index + 1}`}
          aria-label={index === 0 ? undefined : `${label} digit ${index + 1}`}
          type={masked ? 'password' : 'text'}
          inputMode="numeric"
          pattern="[0-9]"
          maxLength={6}
          autoFocus={index === 0}
          autoComplete={index === 0 && !masked ? 'one-time-code' : 'off'}
          value={value[index] || ''}
          onChange={event => {
            const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
            if (!digits) {
              onChange(value.slice(0, index) + value.slice(index + 1));
              return;
            }
            onChange(`${value.slice(0, index)}${digits}${value.slice(index + digits.length)}`.slice(0, 6));
            inputs.current[Math.min(index + digits.length, 5)]?.focus();
          }}
          onKeyDown={event => {
            if (event.key === 'Backspace' && !value[index] && index > 0) inputs.current[index - 1]?.focus();
            if (event.key === 'ArrowLeft' && index > 0) inputs.current[index - 1]?.focus();
            if (event.key === 'ArrowRight' && index < 5) inputs.current[index + 1]?.focus();
          }}
          onPaste={event => {
            event.preventDefault();
            const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            onChange(digits);
            inputs.current[Math.min(digits.length, 5)]?.focus();
          }}
          className="auth-code-input"
        />
      ))}
    </div>
  </div>;
}

/**
 * Superadmin confirmation: emailed code then the 6-digit admin PIN, the PIN alone (pinOnly), or the code alone
 * (codeOnly, already sent to sentTo). forceOtp always emails a fresh code, even in an unlocked session. Calls onVerified once passed.
 */
export default function SecondFactorDialog({ title, onVerified, onClose, pinOnly = false, codeOnly = false, forceOtp = false, sentTo = '', confirmPin = integrationApi.verifyPin }) {
  const [step, setStep] = useState(pinOnly ? 'pin' : sentTo ? 'code' : 'otp');
  const [twoStep, setTwoStep] = useState(!pinOnly && !codeOnly);
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState(sentTo);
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
    const { data } = await integrationApi.requestOtp(forceOtp);
    // Session already unlocked by an earlier code: no email is sent, go straight to the PIN.
    if (data.unlocked) { setPin(''); setStep('pin'); return; }
    setEmail(data.email);
    setCode('');
    setStep('code');
  });

  const submitCode = event => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError('Enter the 6-digit code.'); return; }
    run(async () => {
      await integrationApi.verifyOtp(code);
      if (codeOnly) { onClose(); onVerified(); return; }
      setPin('');
      setStep('pin');
    });
  };

  const submitPin = event => {
    event.preventDefault();
    if (!/^\d{6}$/.test(pin)) { setError('Enter the 6-digit admin PIN.'); return; }
    setBusy(true);
    setError('');
    confirmPin(pin).then(() => {
      onClose();
      return onVerified();
    }).catch(failure => {
      setError(failure.message);
      setBusy(false);
      setPin('');
      // The email unlock expired or too many wrong PINs: fall back to the full two-step flow.
      if (failure.code === 'CONFIRMATION_REQUIRED') { setTwoStep(true); setStep('otp'); }
    });
  };

  const stepNumber = step === 'pin' && twoStep ? 2 : 1;

  return (
    <div className="popup-scrim" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="second-factor-title" aria-describedby="second-factor-description" onKeyDown={event => { if (event.key === 'Escape' && !busy) onClose(); }} className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-border bg-card p-6 text-center shadow-2xl">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-accent/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-brand-accent">Step {stepNumber} of {twoStep ? 2 : 1}</p>
        <h2 id="second-factor-title" className="mt-2 font-display text-lg font-bold text-foreground">{step === 'pin' ? 'Enter the admin PIN' : 'Verify with email code'}</h2>
        <p id="second-factor-description" className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-brand-text-mute">
          {title} {step === 'otp' && (email
            ? `A 6-digit code was sent to ${email}.`
            : 'We will email a 6-digit code to the superadmin inbox.')}
          {step === 'code' && `Enter the code sent to ${email}. It expires in 10 minutes.`}
          {step === 'pin' && 'Enter the 6-digit admin PIN to finish.'}
        </p>
        {step === 'otp' && <div className="mt-5 flex justify-center gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="rounded-full">Cancel</Button>
          <Button type="button" onClick={sendCode} disabled={busy} className="rounded-full">{busy ? 'Sending…' : email ? 'Resend code' : 'Send code'}</Button>
        </div>}
        {step === 'code' && <form onSubmit={submitCode} className="mt-5 space-y-4">
          <DigitBoxes id="second-factor-code" label="6-digit code" value={code} onChange={setCode} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-center gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="rounded-full">Cancel</Button>
            <Button type="submit" disabled={busy} className="rounded-full">{busy ? 'Checking…' : 'Verify code'}</Button>
          </div>
        </form>}
        {step === 'pin' && <form onSubmit={submitPin} className="mt-5 space-y-4">
          <DigitBoxes id="second-factor-pin" label="Admin PIN" value={pin} onChange={setPin} masked />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-center gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="rounded-full">Cancel</Button>
            <Button type="submit" disabled={busy} className="rounded-full">{busy ? 'Confirming…' : 'Confirm'}</Button>
          </div>
        </form>}
        {step === 'otp' && error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
