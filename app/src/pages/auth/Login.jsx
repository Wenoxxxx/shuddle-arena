import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';
import { authApi, dashboardPath } from '../../lib/api';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../../components/auth/AuthLayout';
import GoogleAuthButton from '../../components/auth/GoogleAuthButton';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';

/** Render the login form with cookie-based API authentication; accepts no props and returns JSX. */
export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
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
            className="auth-input"
          />
        </div>

        {/* Password */}
        <div>
          <div className="auth-label-row">
            <Label htmlFor="login-password" className="auth-label">
              Password
            </Label>
            <Link
              to="/auth/forgot-password"
              id="forgot-password-link"
              className="text-xs text-brand-accent hover:underline font-medium"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={form.password}
              onChange={handleChange}
              placeholder="••••••••"
              className="auth-input auth-input-password"
            />
            <Button
              type="button"
              variant="ghost"
              id="toggle-password-btn"
              onClick={() => setShowPassword(!showPassword)}
              className="auth-password-toggle"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
              )}
            </Button>
          </div>
        </div>

        {/* Remember me */}
        <div className="flex items-center gap-2">
          <Checkbox
            id="remember-me"
            name="remember"
            className="w-4 h-4 accent-brand-accent rounded"
          />
          <Label htmlFor="remember-me" className="block text-sm leading-normal text-brand-text-mute select-none cursor-pointer">
            Remember me for 30 days
          </Label>
        </div>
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
              <svg className="animate-spin w-4 h-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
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
