import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';
import { authApi, dashboardPath } from '../../lib/api';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Check, ArrowLeft } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import GoogleAuthButton from '../../components/auth/GoogleAuthButton';
import PasswordField from '../../components/auth/PasswordField';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';

const MIN_PASSWORD_LENGTH = 8;
// Everyone signs up as a player; organizer access unlocks later via approval or invite.
const SIGNUP_ROLE = 'player';

/** Render the signup form with API account creation; accepts no props and returns JSX. */
export default function SignUp() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '' });
  const [agreed, setAgreed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreated, setIsCreated] = useState(false);
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  const googleReturn = new URLSearchParams(window.location.search).get('google') === 'complete';
  const [pendingGoogle, setPendingGoogle] = useState(null);
  const [checkingGoogle, setCheckingGoogle] = useState(googleReturn);
  useEffect(() => {
    if (!googleReturn) return;
    let active = true;
    authApi.pendingGoogle().then(({ data }) => {
      if (!active) return;
      setPendingGoogle(data);
      if (!data) setError('Google sign-up expired. Continue with Google again.');
    }).catch(() => {
      if (active) setError('Could not restore Google sign-up. Please try again.');
    }).finally(() => { if (active) setCheckingGoogle(false); });
    return () => { active = false; };
  }, [googleReturn]);
  const oauthError = new URLSearchParams(window.location.search).get('error');
  const oauthMessage = oauthError === 'google_unavailable' ? 'Google sign-in is not configured.'
    : oauthError === 'google_account_exists' ? 'This email already has a password account. Sign in with your password; Google accounts are not linked automatically.'
      : oauthError === 'google_role' ? 'Choose a role before continuing with Google.'
        : oauthError ? 'Google sign-in could not be completed. Please try again.' : '';

  const passwordMatches = form.password.length >= MIN_PASSWORD_LENGTH && form.password === form.confirmPassword;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
  const detailsValid = Boolean(form.firstName.trim() && form.lastName.trim() && emailValid);
  const captchaVisible = Boolean(form.firstName.trim() && form.lastName.trim() && emailValid && passwordMatches);
  const canSubmit = Boolean(
    agreed && !isLoading && form.firstName.trim() && form.lastName.trim()
    && emailValid && passwordMatches
    && (!captchaRequired || Boolean(captchaToken))
  );
  const googleReady = Boolean(
    pendingGoogle && agreed && !isLoading
    && form.password.length >= MIN_PASSWORD_LENGTH && form.password === form.confirmPassword
  );

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const continueToPassword = (event) => {
    event.preventDefault();
    if (detailsValid) setStep(2);
  };

  const finishGoogle = async (event) => {
    event.preventDefault();
    if (!googleReady) return;
    setIsLoading(true);
    setError('');
    try {
      const { data } = await authApi.completeGoogle(SIGNUP_ROLE, form.password);
      window.location.assign(dashboardPath(data));
    } catch (failure) {
      setError(failure.message);
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsLoading(true);
    setError('');
    try {
      const { firstName, lastName, email, password } = form;
      await authApi.signup({ firstName, lastName, email, password, role: SIGNUP_ROLE,
        ...(captchaToken ? { recaptchaToken: captchaToken } : {}) });
      setIsCreated(true);
    } catch (failure) {
      setError(failure.message);
      setCaptchaReset(value => value + 1);
    } finally {
      setIsLoading(false);
    }
  };

  const passwordStrength = (() => {
    const password = form.password;
    if (!password) return 0;
    let score = 0;
    if (password.length >= MIN_PASSWORD_LENGTH) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    return score;
  })();

  const strengthLabel = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  const strengthColor = ['', 'bg-red-400', 'bg-amber-400', 'bg-lime-500', 'bg-brand-accent'];

  const googleSection = (
    <div className="auth-social">
      <div className="auth-divider"><span />or continue with<span /></div>
      <GoogleAuthButton role={SIGNUP_ROLE} />
    </div>
  );
  const organizerNote = (
    <p className="auth-note">
      Want to run tournaments? Organizer access unlocks later via staff approval
      or a co-organizer invite code.
    </p>
  );

  return (
    <AuthLayout mode="signup">
      {error && <p role="alert" className="auth-error">{error}</p>}
      {oauthMessage && <p role="alert" className="auth-error">{oauthMessage}</p>}

      {checkingGoogle ? (
        <p role="status" className="text-brand-text-mute text-sm">Checking your Google sign-up…</p>
      ) : pendingGoogle ? (
        <div>
          <div className="auth-heading">
            <h1 className="auth-title">Finish Google sign-up</h1>
            <p className="text-brand-text-mute text-sm">
              Create a password for <span className="font-medium text-brand-text">{pendingGoogle.email}</span> to finish your player account.
            </p>
          </div>
          <form onSubmit={finishGoogle} className="auth-form">
            <PasswordField
              id="google-signup-password"
              label="Create Shuddle Arena password"
              value={form.password}
              onChange={event => setForm(previous => ({ ...previous, password: event.target.value }))}
              minLength={MIN_PASSWORD_LENGTH}
              placeholder={`Min. ${MIN_PASSWORD_LENGTH} characters`}
            />
            <PasswordField
              id="google-signup-confirm"
              label="Confirm password"
              value={form.confirmPassword}
              onChange={event => setForm(previous => ({ ...previous, confirmPassword: event.target.value }))}
              minLength={MIN_PASSWORD_LENGTH}
              placeholder="Repeat your password"
            />
            {form.confirmPassword && form.password !== form.confirmPassword && <p role="alert" className="auth-error">Passwords don't match</p>}
            <div className="auth-consent">
              <Checkbox id="google-signup-terms" checked={agreed} onCheckedChange={setAgreed} />
              <Label htmlFor="google-signup-terms" className="auth-consent-label">I agree to the Terms of Service and Privacy Policy</Label>
            </div>
            <Button type="submit" disabled={!googleReady} className="auth-primary">
              {isLoading ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  Creating account…
                </>
              ) : (
                'Create account with Google'
              )}
            </Button>
          </form>
        </div>
      ) : isCreated ? (
        <div className="auth-success">
          <div className="auth-success-icon">
            <Check size={22} aria-hidden="true" />
          </div>
          <h1 className="auth-title">You're in!</h1>
          <p id="auth-success-msg" role="status" className="text-brand-text-mute text-sm">
            Account created for <span className="font-medium text-brand-text">{form.email}</span>. Sign in to get started.
          </p>
          <Button nativeButton={false} render={<Link role="link" to="/auth/login" />} id="signup-success-login-link"
            className="auth-primary"
          >
            Go to sign in
          </Button>
        </div>
      ) : (
        <div>
          <div
            className="auth-progress"
            role="progressbar"
            aria-label="Signup progress"
            aria-valuemin={1}
            aria-valuemax={2}
            aria-valuenow={step}
          >
            <div className="auth-progress-track">
              <div className="auth-progress-fill" style={{ width: `${(step / 2) * 100}%` }} />
            </div>
            <p className="auth-progress-label">
              Step {step} of 2 — {step === 1 ? 'Your details' : 'Create a password'}
            </p>
          </div>

          {/* Both steps share one grid cell so the panel height never jumps between them. */}
          <div className="auth-steps">
            <div className="auth-step" aria-hidden={step !== 1} inert={step !== 1}>
              <div className="auth-heading">
                <h1 className="auth-title">Create account</h1>
                <p className="text-brand-text-mute text-sm">
                  Start with your name and email address.
                </p>
              </div>

              <form id="signup-details-form" onSubmit={continueToPassword} noValidate className="auth-form">
                {/* Name row */}
                <div className="auth-name-row">
                  <div>
                    <Label htmlFor="signup-firstName" className="auth-label">
                      First name
                    </Label>
                    <Input
                      id="signup-firstName"
                      name="firstName"
                      type="text"
                      autoComplete="given-name"
                      required
                      value={form.firstName}
                      onChange={handleChange}
                      placeholder="Juan"
                    />
                  </div>
                  <div>
                    <Label htmlFor="signup-lastName" className="auth-label">
                      Last name
                    </Label>
                    <Input
                      id="signup-lastName"
                      name="lastName"
                      type="text"
                      autoComplete="family-name"
                      required
                      value={form.lastName}
                      onChange={handleChange}
                      placeholder="dela Cruz"
                    />
                  </div>
                </div>

                {/* Email */}
                <div>
                  <Label htmlFor="signup-email" className="auth-label">
                    Email address
                  </Label>
                  <Input
                    id="signup-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={form.email}
                    onChange={handleChange}
                    placeholder="you@example.com"
                  />
                </div>

                <div className="auth-actions">
                  <Button
                    id="signup-next-btn"
                    type="submit"
                    disabled={!detailsValid}
                    className="auth-primary"
                  >
                    Continue
                  </Button>
                  {googleSection}
                </div>
              </form>
              {organizerNote}
            </div>

            <div className="auth-step" aria-hidden={step !== 2} inert={step !== 2}>
              <div className="auth-heading">
                <Button
                  id="signup-back-btn"
                  variant="ghost"
                  type="button"
                  onClick={() => setStep(1)}
                  className="auth-change-role"
                >
                  <ArrowLeft aria-hidden="true" />
                  Back
                </Button>
                <h1 className="auth-title">Create a password</h1>
                <p className="text-brand-text-mute text-sm">
                  Secure your player account to finish signing up.
                </p>
              </div>

              <form id="signup-form" onSubmit={handleSubmit} noValidate className="auth-form">
                {/* Password */}
                <PasswordField
                  id="signup-password"
                  name="password"
                  label="Password"
                  minLength={MIN_PASSWORD_LENGTH}
                  value={form.password}
                  onChange={handleChange}
                  placeholder={`Min. ${MIN_PASSWORD_LENGTH} characters`}
                >
                  {/* Strength meter — always rendered to reserve space */}
                  <div className="auth-strength" aria-live="polite">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map((i) => (
                        <div
                          key={i}
                          className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                            form.password && i <= passwordStrength ? strengthColor[passwordStrength] : 'bg-gray-200'
                          }`}
                        />
                      ))}
                    </div>
                    <p className={`text-xs text-brand-text-mute ${form.password ? '' : 'invisible'}`}>
                      Strength: <span className="font-medium text-brand-text">{strengthLabel[passwordStrength] || '—'}</span>
                    </p>
                  </div>
                </PasswordField>

                {/* Confirm password */}
                <PasswordField
                  id="signup-confirm-password"
                  name="confirmPassword"
                  label="Confirm password"
                  value={form.confirmPassword}
                  onChange={handleChange}
                  placeholder="Repeat your password"
                  invalid={Boolean(form.confirmPassword && form.password !== form.confirmPassword)}
                  describedBy="signup-confirm-error"
                >
                  {/* Mismatch slot — fixed height so terms/submit never shift */}
                  <p id="signup-confirm-error" className="auth-error" role="alert">
                    {form.confirmPassword && form.password !== form.confirmPassword ? "Passwords don't match" : ''}
                  </p>
                </PasswordField>

                <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={captchaVisible} />
                {/* Terms */}
                <div className="auth-consent">
                  <Checkbox id="signup-terms" checked={agreed} onCheckedChange={setAgreed} />
                  <Label htmlFor="signup-terms" className="auth-consent-label">
                    I agree to the{' '}
                    <a href="#" className="text-brand-accent hover:underline font-medium">Terms of Service</a>{' '}
                    and{' '}
                    <a href="#" className="text-brand-accent hover:underline font-medium">Privacy Policy</a>
                  </Label>
                </div>

                {/* Submit */}
                <div className="auth-actions">
                  <Button
                    id="signup-submit-btn"
                    type="submit"
                    disabled={!canSubmit}
                    className="auth-primary"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="animate-spin" aria-hidden="true" />
                        Creating account…
                      </>
                    ) : (
                      'Create account'
                    )}
                  </Button>
                  {googleSection}
                </div>
              </form>
              {organizerNote}
            </div>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
