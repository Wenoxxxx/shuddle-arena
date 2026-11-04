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
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const captchaReady = !captchaRequired || Boolean(captchaToken);

  const sendReset = async event => {
    event?.preventDefault();
    if (!validEmail || isLoading || resendAvailable !== true || !captchaReady) return;
    setIsLoading(true);
    setError('');
    try {
      await authApi.forgotPassword(email.trim(), captchaToken);
      setIsSent(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setIsLoading(false);
      setCaptchaReset(value => value + 1);
    }
  };

  const recaptcha = <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={validEmail} />;

  return <AuthLayout mode="forgot">
    {isSent ? <div className="auth-success">
      <span className="auth-success-icon"><MailCheck size={22} aria-hidden="true" /></span>
      <div className="auth-heading"><h1 className="auth-title">Check your inbox</h1><p>If an account exists for <strong className="break-all font-medium text-brand-text">{email.trim()}</strong>, a reset link is on its way.</p></div>
      {error && <p role="alert" className="auth-error">{error}</p>}
      <Button nativeButton={false} render={<Link to="/auth/login" />} className="auth-primary">Back to sign in</Button>
      {recaptcha}
      <Button type="button" variant="outline" className="auth-secondary" disabled={isLoading || resendAvailable !== true || !captchaReady} onClick={sendReset}>{isLoading ? 'Resending…' : 'Resend link'}</Button>
    </div> : <>
      <div className="auth-heading"><h1 className="auth-title">Reset password</h1><p>Enter your account email and we’ll send you a secure link.</p></div>
      {resendAvailable === false && <p role="status" className="auth-error">Password recovery is currently unavailable or under maintenance.</p>}
      {resendAvailable === null && <p role="status" className="text-xs text-brand-text-mute">Checking password recovery availability…</p>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      <form id="forgot-password-form" className="auth-form" onSubmit={sendReset} noValidate>
        <div><Label htmlFor="forgot-email" className="auth-label">Email address</Label><Input id="forgot-email" name="email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" className="auth-input" /></div>
        {recaptcha}
        <Button id="forgot-submit-btn" type="submit" disabled={isLoading || !validEmail || resendAvailable !== true || !captchaReady} className="auth-primary">{isLoading ? 'Sending link…' : 'Send reset link'}</Button>
      </form>
      <p className="auth-switch-copy">Remembered it? <Link to="/auth/login" className="auth-switch">Sign in</Link></p>
    </>}
  </AuthLayout>;
}
