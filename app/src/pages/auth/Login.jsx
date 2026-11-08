import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { authApi, dashboardPath } from '../../lib/api';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import GoogleAuthButton from '../../components/auth/GoogleAuthButton';
import PasswordField from '../../components/auth/PasswordField';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';

/** Render the login form with cookie-based API authentication; accepts no props and returns JSX. */
export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [isLoading, setIsLoading] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  const oauthError = new URLSearchParams(window.location.search).get('error');
  const oauthMessage = oauthError === 'google_unavailable' ? 'Google sign-in is not configured.'
    : oauthError === 'google_account_exists' ? 'This email already has a password account. Sign in with your password; Google accounts are not linked automatically.'
      : oauthError ? 'Google sign-in could not be completed. Please try again.' : '';

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
  const captchaVisible = isEmailValid && form.password.length > 0;
  const canSubmit = captchaVisible && !isLoading && (!captchaRequired || Boolean(captchaToken));

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsLoading(true);
    setError('');
    try {
      const { data } = await authApi.login({ ...form, ...(captchaToken ? { recaptchaToken: captchaToken } : {}) });
      setIsSignedIn(true);
      // Reload so AuthProvider reads the new cookie before mounting the workspace.
      window.location.assign(dashboardPath(data));
    } catch (failure) {
      setError(failure.message);
      setCaptchaReset(value => value + 1);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout mode="login">
      {/* Header */}
      <div className="auth-heading">
        <h1 className="auth-title">Welcome back</h1>
        <p className="text-brand-text-mute text-sm">
          Sign in to your account to continue
        </p>
      </div>
      {/* Form */}
      <form id="login-form" onSubmit={handleSubmit} noValidate className="auth-form">
        {/* Email */}
        <div>
          <Label htmlFor="login-email" className="auth-label">
            Email address
          </Label>
          <Input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={form.email}
            onChange={handleChange}
            placeholder="you@example.com"
          />
        </div>

        {/* Password */}
        <PasswordField
          id="login-password"
          name="password"
          label="Password"
          autoComplete="current-password"
          value={form.password}
          onChange={handleChange}
          placeholder="••••••••"
          labelAction={(
            <Link
              to="/auth/forgot-password"
              id="forgot-password-link"
              className="text-xs text-brand-accent hover:underline font-medium"
            >
              Forgot password?
            </Link>
          )}
        />

        <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={captchaVisible} />
        {/* Submit */}
        <Button
          id="login-submit-btn"
          type="submit"
          disabled={!canSubmit}
          aria-describedby="login-submit-hint"
          className="auth-primary"
        >
          {isLoading ? (
            <>
              <Loader2 className="animate-spin" aria-hidden="true" />
              Signing in…
            </>
          ) : (
            'Sign in'
          )}
        </Button>
        {/* Status slot — fixed height so footer link never shifts */}
        <div className="auth-status">
          {isSignedIn ? (
            <p id="auth-success-msg" role="status" className="text-center text-xs font-medium text-brand-accent">
              Signed in — taking you home…
            </p>
          ) : (
            <p id="login-submit-hint" className={`text-center text-xs text-brand-text-mute ${canSubmit ? 'invisible' : ''}`}>
              Enter a valid email and your password to sign in
            </p>
          )}
        </div>

        {error && <p role="alert" className="auth-error">{error}</p>}
        {oauthMessage && <p role="alert" className="auth-error">{oauthMessage}</p>}
      </form>
      <div className="auth-social">
        <div className="auth-divider"><span />or continue with<span /></div>
        <GoogleAuthButton />
      </div>
    </AuthLayout>
  );
}
