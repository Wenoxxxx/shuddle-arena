import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import AuthLayout from '../../components/auth/AuthLayout';
import PasswordField from '../../components/auth/PasswordField';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';
import PasswordChecklist from '../../components/auth/PasswordChecklist';
import { isStrongPassword } from '../../lib/password-rules';
import { authApi } from '../../lib/api';

const MIN_PASSWORD_LENGTH = 8;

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
  const passwordValid = isStrongPassword(password) && password === confirm;
  const captchaVisible = Boolean(token && passwordValid);

  const submit = async event => {
    event.preventDefault();
    if (busy || !token || !passwordValid || !captchaReady) return;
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
          <PasswordField
            id="reset-password"
            label="New password"
            minLength={MIN_PASSWORD_LENGTH}
            value={password}
            onChange={event => setPassword(event.target.value)}
            placeholder={`Min. ${MIN_PASSWORD_LENGTH} characters`}
            describedBy="reset-password-rules"
          >
            <PasswordChecklist id="reset-password-rules" value={password} />
          </PasswordField>
          <PasswordField
            id="reset-confirm"
            label="Confirm password"
            value={confirm}
            onChange={event => setConfirm(event.target.value)}
            placeholder="Repeat your password"
            invalid={Boolean(confirm && password !== confirm)}
            describedBy="reset-confirm-error"
          >
            <p id="reset-confirm-error" className="auth-error" role="alert">
              {confirm && password !== confirm ? "Passwords don't match." : ''}
            </p>
          </PasswordField>
          <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={captchaVisible} />
          <Button type="submit" disabled={busy || !passwordValid || !captchaReady} className="auth-primary">
            {busy ? <><Loader2 className="animate-spin" aria-hidden="true" />Saving…</> : 'Set password'}
          </Button>
        </form>}
    {!done && <p className="auth-switch-copy"><Link to="/auth/login" className="auth-switch">Back to sign in</Link></p>}
  </AuthLayout>;
}
