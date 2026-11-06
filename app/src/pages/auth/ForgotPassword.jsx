import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import AuthLayout from '../../components/auth/AuthLayout';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';
import { authApi } from '../../lib/api';
import { useIntegrationStatus } from '../../lib/use-integration-status';

export default function ForgotPassword() {
  const resendAvailable = useIntegrationStatus('resend', null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const captchaReady = !captchaRequired || Boolean(captchaToken);

  const sendReset = async event => {
    event.preventDefault();
    if (!validEmail || isLoading || resendAvailable !== true || !captchaReady) return;
    setIsLoading(true); setError('');
    try { await authApi.forgotPassword(email.trim(), captchaToken); setIsSent(true); }
    catch (failure) { setError(failure.message); }
    finally { setIsLoading(false); setCaptchaReset(value => value + 1); }
  };

  const changePassword = async event => {
    event.preventDefault();
    if (isLoading || !/^\d{6}$/.test(code) || password.length < 8 || password !== confirm || !captchaReady) return;
    setIsLoading(true); setError('');
    try { await authApi.resetPassword({ token: code, password, ...(captchaToken ? { recaptchaToken: captchaToken } : {}) }); setIsDone(true); }
    catch (failure) { setError(failure.message); }
    finally { setIsLoading(false); setCaptchaReset(value => value + 1); }
  };

  const recaptcha = <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={isSent ? /^\d{6}$/.test(code) && password.length >= 8 && password === confirm : validEmail} />;

  return <AuthLayout mode="forgot">
    {isDone ? <div className="auth-success"><p>Your password has been updated.</p><Button nativeButton={false} render={<Link to="/auth/login" />} className="auth-primary">Sign in</Button></div>
      : isSent ? <><div className="auth-success"><span className="auth-success-icon"><MailCheck size={22} aria-hidden="true" /></span><div className="auth-heading"><h1 className="auth-title">Enter your reset code</h1><p>We sent a 6-digit code to <strong className="break-all font-medium text-brand-text">{email.trim()}</strong>.</p></div></div>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <form className="auth-form" onSubmit={changePassword}>
          <div><Label htmlFor="reset-code" className="auth-label">6-digit code</Label><Input id="reset-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} className="auth-input" /></div>
          <div><Label htmlFor="new-password" className="auth-label">New password</Label><Input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} className="auth-input" /></div>
          <div><Label htmlFor="confirm-password" className="auth-label">Confirm password</Label><Input id="confirm-password" type="password" autoComplete="new-password" required value={confirm} onChange={event => setConfirm(event.target.value)} className="auth-input" /></div>
          {confirm && password !== confirm && <p role="alert" className="auth-error">Passwords don’t match.</p>}
          {recaptcha}<Button type="submit" disabled={isLoading || !/^\d{6}$/.test(code) || password.length < 8 || password !== confirm || !captchaReady} className="auth-primary">{isLoading ? 'Saving…' : 'Set password'}</Button>
        </form><p className="auth-switch-copy"><button type="button" className="auth-switch" onClick={() => { setIsSent(false); setError(''); }}>Use a different email</button></p>
      </> : <><div className="auth-heading"><h1 className="auth-title">Reset password</h1><p>Enter your account email and we’ll send you a 6-digit code.</p></div>
        {resendAvailable === false && <p role="status" className="auth-error">Password recovery is currently unavailable or under maintenance.</p>}{resendAvailable === null && <p role="status" className="text-xs text-brand-text-mute">Checking password recovery availability…</p>}{error && <p role="alert" className="auth-error">{error}</p>}
        <form className="auth-form" onSubmit={sendReset}><div><Label htmlFor="forgot-email" className="auth-label">Email address</Label><Input id="forgot-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} className="auth-input" /></div>{recaptcha}<Button type="submit" disabled={isLoading || !validEmail || resendAvailable !== true || !captchaReady} className="auth-primary">{isLoading ? 'Sending code…' : 'Send reset code'}</Button></form><p className="auth-switch-copy">Remembered it? <Link to="/auth/login" className="auth-switch">Sign in</Link></p>
      </>}
  </AuthLayout>;
}
