import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Loader2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import AuthLayout from '../../components/auth/AuthLayout';
import PasswordField from '../../components/auth/PasswordField';
import OtpInput from '../../components/auth/OtpInput';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';
import PasswordChecklist from '../../components/auth/PasswordChecklist';
import { isStrongPassword } from '../../lib/password-rules';
import { authApi } from '../../lib/api';
import { useIntegrationStatus } from '../../lib/use-integration-status';

const MIN_PASSWORD_LENGTH = 8;
const TOTAL_STEPS = 3;
const RESEND_SECONDS = 60;

/** Three-step password reset (email, code, new password) laid out like signup; accepts no props and returns JSX. */
export default function ForgotPassword() {
  const resendAvailable = useIntegrationStatus('resend', null);
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (step !== 2 || resendAt <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [step, resendAt, now]);
  const resendWait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const trimmedEmail = email.trim();
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
  const captchaReady = !captchaRequired || Boolean(captchaToken);
  const codeValid = /^\d{6}$/.test(code);
  const mismatch = Boolean(confirm && password !== confirm);
  const passwordValid = isStrongPassword(password) && password === confirm;

  const sendCode = async () => {
    await authApi.forgotPassword(trimmedEmail, captchaToken);
    setCode('');
    setStep(2);
    const sentAt = Date.now();
    setNow(sentAt);
    setResendAt(sentAt + RESEND_SECONDS * 1000);
  };

  const sendReset = async event => {
    event.preventDefault();
    if (!validEmail || isLoading || resendAvailable !== true || !captchaReady) return;
    setIsLoading(true); setError('');
    try { await sendCode(); }
    catch (failure) { setError(failure.message); }
    finally { setIsLoading(false); setCaptchaReset(value => value + 1); }
  };

  const resendCode = async () => {
    setError('');
    // A new code needs a fresh reCAPTCHA, which lives on the email step.
    if (captchaRequired) {
      setStep(1);
      setError('Complete the reCAPTCHA check, then send a new code.');
      return;
    }
    setIsLoading(true);
    try { await sendCode(); } catch (failure) { setError(failure.message); } finally { setIsLoading(false); }
  };

  const continueToPassword = event => {
    event.preventDefault();
    if (codeValid) { setError(''); setStep(3); }
  };

  const changePassword = async event => {
    event.preventDefault();
    if (isLoading || !codeValid || !passwordValid || !captchaReady) return;
    setIsLoading(true); setError('');
    try {
      await authApi.resetPassword({ token: code, password, ...(captchaToken ? { recaptchaToken: captchaToken } : {}) });
      setIsDone(true);
    } catch (failure) {
      // The code is only checked on submit, so send the user back to fix it.
      if (failure.code === 'INVALID_RESET') { setCode(''); setStep(2); }
      setError(failure.message);
    } finally { setIsLoading(false); setCaptchaReset(value => value + 1); }
  };

  const recaptcha = <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={step === 3 ? passwordValid : validEmail} />;
  const backButton = target => (
    <Button variant="ghost" type="button" onClick={() => { setError(''); setStep(target); }} className="auth-change-role">
      <ArrowLeft aria-hidden="true" />
      Back
    </Button>
  );

  if (isDone) {
    return <AuthLayout mode="forgot">
      <div className="auth-success">
        <div className="auth-success-icon"><Check size={22} aria-hidden="true" /></div>
        <h1 className="auth-title">Password updated</h1>
        <p role="status" className="auth-muted">Your password has been updated. Sign in with your new password.</p>
        <Button nativeButton={false} render={<Link to="/auth/login" />} className="auth-primary">Go to sign in</Button>
      </div>
    </AuthLayout>;
  }

  return <AuthLayout mode="forgot">
    {error && <p role="alert" className="auth-error">{error}</p>}
    <div className="auth-progress" role="progressbar" aria-label="Password reset progress" aria-valuemin={1} aria-valuemax={TOTAL_STEPS} aria-valuenow={step} aria-valuetext={`Step ${step} of ${TOTAL_STEPS}`}>
      <div className="auth-progress-track">
        <div className="auth-progress-fill" style={{ width: `${(step / TOTAL_STEPS) * 100}%` }} />
      </div>
      <p className="auth-progress-label" aria-hidden="true">Step {step} of {TOTAL_STEPS}</p>
    </div>

    {/* All steps share one grid cell so the panel height never jumps between them. */}
    <div className="auth-steps">
      <div className="auth-step" aria-hidden={step !== 1} inert={step !== 1}>
        <div className="auth-heading">
          <h1 className="auth-title">Reset password</h1>
          <p>We'll email you a 6-digit code.</p>
        </div>
        {resendAvailable === false && <p role="status" className="auth-error">Password recovery is unavailable right now. Try again later.</p>}
        {resendAvailable === null && <p role="status" className="auth-hint">Checking password recovery…</p>}
        <form className="auth-form" onSubmit={sendReset} noValidate>
          <div>
            <Label htmlFor="forgot-email" className="auth-label">Email address</Label>
            <Input id="forgot-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" />
          </div>
          {step === 1 && recaptcha}
          <div className="auth-actions">
            <Button type="submit" disabled={isLoading || !validEmail || resendAvailable !== true || !captchaReady} className="auth-primary">
              {isLoading ? <><Loader2 className="animate-spin" aria-hidden="true" />Sending code…</> : 'Send reset code'}
            </Button>
          </div>
        </form>
        <p className="auth-switch-copy">Remembered it? <Link to="/auth/login" className="auth-switch">Sign in</Link></p>
      </div>

      <div className="auth-step" aria-hidden={step !== 2} inert={step !== 2}>
        <div className="auth-heading">
          {backButton(1)}
          <h1 className="auth-title">Enter your reset code</h1>
          <p>We sent a 6-digit code to <strong className="break-all font-medium text-brand-text">{trimmedEmail}</strong>. It expires in 15 minutes.</p>
        </div>
        <form className="auth-form" onSubmit={continueToPassword} noValidate>
          <OtpInput id="reset-code" value={code} onChange={setCode} />
          <div className="auth-actions">
            <Button type="submit" disabled={!codeValid} className="auth-primary">Continue</Button>
            <Button type="button" variant="ghost" className="auth-resend" disabled={isLoading || resendWait > 0} onClick={resendCode}>
              {resendWait > 0 ? `Resend code in ${resendWait}s` : 'Resend code'}
            </Button>
          </div>
        </form>
      </div>

      <div className="auth-step" aria-hidden={step !== 3} inert={step !== 3}>
        <div className="auth-heading">
          {backButton(2)}
          <h1 className="auth-title">Create a new password</h1>
        </div>
        <form className="auth-form" onSubmit={changePassword} noValidate>
          <PasswordField
            id="new-password"
            label="New password"
            minLength={MIN_PASSWORD_LENGTH}
            value={password}
            onChange={event => setPassword(event.target.value)}
            describedBy="new-password-rules"
          >
            <PasswordChecklist id="new-password-rules" value={password} />
          </PasswordField>
          <PasswordField
            id="confirm-password"
            label="Confirm password"
            value={confirm}
            onChange={event => setConfirm(event.target.value)}
            invalid={mismatch}
            describedBy="reset-password-error"
          >
            <p id="reset-password-error" className="auth-error" role="alert">{mismatch ? "Passwords don't match" : ''}</p>
          </PasswordField>
          {step === 3 && recaptcha}
          <div className="auth-actions">
            <Button type="submit" disabled={isLoading || !codeValid || !passwordValid || !captchaReady} className="auth-primary">
              {isLoading ? <><Loader2 className="animate-spin" aria-hidden="true" />Saving…</> : 'Set password'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  </AuthLayout>;
}
