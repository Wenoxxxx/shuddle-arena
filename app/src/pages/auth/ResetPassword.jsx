import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import AuthLayout from '../../components/auth/AuthLayout';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';
import { authApi } from '../../lib/api';

export default function ResetPassword() {
  const token = new URLSearchParams(window.location.search).get('token');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  const captchaReady = !captchaRequired || Boolean(captchaToken);
  const captchaVisible = Boolean(token && password.length >= 8 && password === confirm);

  const submit = async event => {
    event.preventDefault();
    if (busy || !token || password.length < 8 || password !== confirm || !captchaReady) return;
    setBusy(true);
    setError('');
    try {
      await authApi.resetPassword({ token, password, ...(captchaToken ? { recaptchaToken: captchaToken } : {}) });
      setDone(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
      setCaptchaReset(value => value + 1);
    }
  };

  return <AuthLayout mode="reset">
    <div className="auth-heading"><h1 className="auth-title">Set your password</h1><p>Choose a new password to get back to your account.</p></div>
    {done ? <div className="auth-success"><p>Your password has been updated.</p><Button nativeButton={false} render={<Link to="/auth/login" />} className="auth-primary">Sign in</Button></div>
      : !token ? <div className="auth-stack"><p role="alert" className="auth-error">This reset link is invalid.</p><Button nativeButton={false} render={<Link to="/auth/forgot-password" />} className="auth-primary">Request a new link</Button></div>
        : <form onSubmit={submit} className="auth-form">
          {error && <p role="alert" className="auth-error">{error}</p>}
          <div><Label htmlFor="reset-password" className="auth-label">New password</Label><Input id="reset-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} className="auth-input" /></div>
          <div><Label htmlFor="reset-confirm" className="auth-label">Confirm password</Label><Input id="reset-confirm" type="password" autoComplete="new-password" required value={confirm} onChange={event => setConfirm(event.target.value)} className="auth-input" /></div>
          {confirm && password !== confirm && <p role="alert" className="auth-error">Passwords don’t match.</p>}
          <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={captchaVisible} />
          <Button type="submit" disabled={busy || password.length < 8 || password !== confirm || !captchaReady} className="auth-primary">{busy ? 'Saving…' : 'Set password'}</Button>
        </form>}
    {!done && <p className="auth-switch-copy"><Link to="/auth/login" className="auth-switch">Back to sign in</Link></p>}
  </AuthLayout>;
}
