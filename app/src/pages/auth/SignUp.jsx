import SuffixField from '../../components/profile/SuffixField';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';
import { authApi, dashboardPath } from '../../lib/api';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Check, ArrowLeft } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import GoogleAuthButton from '../../components/auth/GoogleAuthButton';
import PasswordField from '../../components/auth/PasswordField';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';
import PasswordChecklist from '../../components/auth/PasswordChecklist';
import OtpInput from '../../components/auth/OtpInput';
import { isStrongPassword } from '../../lib/password-rules';
import { useIntegrationStatus } from '../../lib/use-integration-status';

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Everyone signs up as a player; organizer access unlocks later via approval or invite.
const SIGNUP_ROLE = 'player';
const RESEND_SECONDS = 60;

/** Render the signup form with API account creation; accepts no props and returns JSX. */
export default function SignUp() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ firstName: '', lastName: '', suffix: '', email: '', password: '', confirmPassword: '' });
  const [agreed, setAgreed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreated, setIsCreated] = useState(false);
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  // The server verifies signup emails only while email delivery (Brevo) is on.
  const verifyEmail = useIntegrationStatus('resend', null) === true;
  const totalSteps = verifyEmail ? 3 : 2;
  const [code, setCode] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (resendAt <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [resendAt, now]);
  const resendWait = Math.max(0, Math.ceil((resendAt - now) / 1000));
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
  // Google sign-up must prove the inbox with an emailed code before it may set a password.
  const googleCodeStep = Boolean(pendingGoogle?.codeRequired);
  const googleCodeSent = useRef(false);
  const sendGoogleCode = async () => {
    setError('');
    setIsLoading(true);
    try {
      await authApi.requestGoogleCode();
      setCode('');
      const sentAt = Date.now();
      setNow(sentAt);
      setResendAt(sentAt + RESEND_SECONDS * 1000);
    } catch (failure) {
      // A code sent moments ago (reload) is still valid; only real failures are shown.
      if (failure.code !== 'TOO_SOON') setError(failure.message);
    } finally {
      setIsLoading(false);
    }
  };
  useEffect(() => {
    if (!googleCodeStep || googleCodeSent.current) return;
    googleCodeSent.current = true;
    sendGoogleCode();
  }, [googleCodeStep]);
  const verifyGoogleCode = async (event) => {
    event.preventDefault();
    if (code.length !== 6 || isLoading) return;
    setIsLoading(true);
    setError('');
    try {
      await authApi.verifyGoogleCode(code);
      setPendingGoogle(previous => ({ ...previous, codeRequired: false }));
    } catch (failure) {
      setError(failure.message);
      setCode('');
    } finally {
      setIsLoading(false);
    }
  };
  const oauthError = new URLSearchParams(window.location.search).get('error');
  const oauthMessage = oauthError === 'google_unavailable' ? 'Google sign-in is not configured.'
    : oauthError === 'google_account_exists' ? 'This email already has a password account. Sign in with your password; Google accounts are not linked automatically.'
      : oauthError === 'google_signup_exists' ? 'This Google account already has an account. Sign in instead.'
        : oauthError === 'google_role' ? 'Choose a role before continuing with Google.'
          : oauthError ? 'Google sign-in could not be completed. Please try again.' : '';

  const passwordMatches = isStrongPassword(form.password) && form.password === form.confirmPassword;
  const normalizedEmail = form.email.trim().toLowerCase();
  const emailValid = EMAIL_PATTERN.test(normalizedEmail);
  // Result is keyed by the email it answers, so a stale reply never applies to newer input.
  const [emailCheck, setEmailCheck] = useState({ email: '', available: null });
  const [emailTouched, setEmailTouched] = useState(false);
  useEffect(() => {
    if (!emailValid || pendingGoogle) return;
    let active = true;
    const timer = setTimeout(() => {
      authApi.emailAvailable(normalizedEmail)
        .then(({ data }) => { if (active) setEmailCheck({ email: normalizedEmail, available: data.available }); })
        // Rate limit or network failure must not block signup; the server still rejects duplicates.
        .catch(() => { if (active) setEmailCheck({ email: normalizedEmail, available: true }); });
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [normalizedEmail, emailValid, pendingGoogle]);
  const emailStatus = !emailValid ? '' : emailCheck.email !== normalizedEmail ? 'checking' : emailCheck.available ? 'available' : 'taken';
  const emailError = emailTouched && form.email && !emailValid ? 'Enter a valid email address.'
    : emailStatus === 'taken' ? 'An account with this email already exists.' : '';
  const detailsValid = Boolean(form.firstName.trim() && form.lastName.trim() && emailStatus === 'available');
  const captchaVisible = Boolean(form.firstName.trim() && form.lastName.trim() && emailValid && passwordMatches);
  const canSubmit = Boolean(
    agreed && !isLoading && form.firstName.trim() && form.lastName.trim()
    && emailValid && passwordMatches
    && (!captchaRequired || Boolean(captchaToken))
  );
  const googleReady = Boolean(pendingGoogle && agreed && !isLoading && passwordMatches);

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
      const { data } = await authApi.completeGoogle(SIGNUP_ROLE, form.password, form.suffix);
      window.location.assign(dashboardPath(data));
    } catch (failure) {
      setError(failure.message);
      setIsLoading(false);
    }
  };

  const showFailure = (failure) => {
    if (failure.code === 'CONFLICT') {
      setEmailCheck({ email: normalizedEmail, available: false });
      setStep(1);
      setError('An account with this email already exists. Sign in instead.');
    } else setError(failure.message);
  };

  const createAccount = async (verificationCode) => {
    const { firstName, lastName, email, password } = form;
    await authApi.signup({ firstName, lastName, ...(form.suffix && { suffix: form.suffix }), email, password, role: SIGNUP_ROLE,
      ...(verificationCode ? { code: verificationCode } : captchaToken ? { recaptchaToken: captchaToken } : {}) });
    setIsCreated(true);
  };

  const sendCode = async () => {
    await authApi.requestSignupCode(normalizedEmail, captchaToken);
    setCode('');
    setStep(3);
    const sentAt = Date.now();
    setNow(sentAt);
    setResendAt(sentAt + RESEND_SECONDS * 1000);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsLoading(true);
    setError('');
    try {
      if (verifyEmail) await sendCode();
      else await createAccount();
    } catch (failure) {
      showFailure(failure);
    } finally {
      // Each reCAPTCHA token is single-use, so always ask for a fresh one.
      setCaptchaReset(value => value + 1);
      setIsLoading(false);
    }
  };

  const verifyCode = async (event) => {
    event.preventDefault();
    if (code.length !== 6 || isLoading) return;
    setIsLoading(true);
    setError('');
    try {
      await createAccount(code);
    } catch (failure) {
      showFailure(failure);
      setCode('');
    } finally {
      setIsLoading(false);
    }
  };

  const resendCode = async () => {
    setError('');
    // A new code needs a fresh reCAPTCHA, which lives on the password step.
    if (captchaRequired) {
      setStep(2);
      setError('Complete the reCAPTCHA check, then send a new code.');
      return;
    }
    setIsLoading(true);
    try { await sendCode(); } catch (failure) { showFailure(failure); } finally { setIsLoading(false); }
  };

  const googleSection = (
    <div className="auth-social">
      <div className="auth-divider"><span />or<span /></div>
      <GoogleAuthButton role={SIGNUP_ROLE} />
    </div>
  );
  const organizerNote = (
    <p className="auth-note">
      Running tournaments? Request organizer access or use an invite code after you sign up.
    </p>
  );

  return (
    <AuthLayout mode="signup">
      {error && <p role="alert" className="auth-error">{error}</p>}
      {oauthMessage && <p role="alert" className="auth-error">{oauthMessage}</p>}

      {checkingGoogle ? (
        <p role="status" className="text-brand-text-mute text-sm">Checking your Google sign-up…</p>
      ) : googleCodeStep ? (
        <div>
          <div className="auth-heading">
            <h1 className="auth-title">Verify your email</h1>
            <p>
              We sent a 6-digit code to <strong className="break-all font-medium text-brand-text">{pendingGoogle.email}</strong>. Enter it to continue to password creation. It expires in 15 minutes.
            </p>
          </div>
          <form id="google-code-form" onSubmit={verifyGoogleCode} noValidate className="auth-form">
            <OtpInput id="google-signup-code" value={code} onChange={setCode} />
            <div className="auth-actions">
              <Button id="google-verify-btn" type="submit" disabled={code.length !== 6 || isLoading} className="auth-primary">
                {isLoading ? (
                  <>
                    <Loader2 className="animate-spin" aria-hidden="true" />
                    Checking code…
                  </>
                ) : (
                  'Verify and continue'
                )}
              </Button>
              <Button type="button" variant="ghost" className="auth-resend" disabled={isLoading || resendWait > 0} onClick={sendGoogleCode}>
                {resendWait > 0 ? `Resend code in ${resendWait}s` : 'Resend code'}
              </Button>
            </div>
          </form>
        </div>
      ) : pendingGoogle ? (
        <div>
          <div className="auth-heading">
            <h1 className="auth-title">Finish Google sign-up</h1>
            <p>
              Create a password for <span className="font-medium text-brand-text">{pendingGoogle.email}</span> to finish your player account.
            </p>
          </div>
          <form onSubmit={finishGoogle} className="auth-form">
            <SuffixField value={form.suffix} onChange={handleChange} />
            <PasswordField
              id="google-signup-password"
              label="Create Shuddle Arena password"
              value={form.password}
              onChange={event => setForm(previous => ({ ...previous, password: event.target.value }))}
              minLength={MIN_PASSWORD_LENGTH}
              describedBy="google-signup-rules"
            >
              <PasswordChecklist id="google-signup-rules" value={form.password} />
            </PasswordField>
            <PasswordField
              id="google-signup-confirm"
              label="Confirm password"
              value={form.confirmPassword}
              onChange={event => setForm(previous => ({ ...previous, confirmPassword: event.target.value }))}
              minLength={MIN_PASSWORD_LENGTH}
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
          <p id="auth-success-msg" role="status" className="auth-muted">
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
            aria-valuemax={totalSteps}
            aria-valuenow={step}
            aria-valuetext={`Step ${step} of ${totalSteps}`}
          >
            <div className="auth-progress-track">
              <div className="auth-progress-fill" style={{ width: `${(step / totalSteps) * 100}%` }} />
            </div>
            <p className="auth-progress-label" aria-hidden="true">Step {step} of {totalSteps}</p>
          </div>

          {/* Both steps share one grid cell so the panel height never jumps between them. */}
          <div className="auth-steps">
            <div className="auth-step" aria-hidden={step !== 1} inert={step !== 1}>
              <div className="auth-heading">
                <h1 className="auth-title">Create account</h1>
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
                  <SuffixField value={form.suffix} onChange={handleChange} hint={null} />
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
                    onBlur={() => setEmailTouched(true)}
                    aria-invalid={Boolean(emailError) || undefined}
                    aria-describedby="signup-email-status"
                  />
                  <p id="signup-email-status" className={emailError ? 'auth-error' : 'auth-hint'} role={emailError ? 'alert' : 'status'}>
                    {emailError}
                    {emailStatus === 'taken' && <> <Link to="/auth/login" className="auth-switch">Sign in instead</Link></>}
                    {emailStatus === 'checking' && 'Checking email…'}
                    {emailStatus === 'available' && 'Email is available.'}
                  </p>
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
                <p>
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
                  describedBy="signup-password-rules"
                >
                  <PasswordChecklist id="signup-password-rules" value={form.password} />
                </PasswordField>
                {/* Confirm password */}
                <PasswordField
                  id="signup-confirm-password"
                  name="confirmPassword"
                  label="Confirm password"
                  value={form.confirmPassword}
                  onChange={handleChange}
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
                        {verifyEmail ? 'Sending code…' : 'Creating account…'}
                      </>
                    ) : (
                      verifyEmail ? 'Send verification code' : 'Create account'
                    )}
                  </Button>
                </div>
              </form>
            </div>

            <div className="auth-step" aria-hidden={step !== 3} inert={step !== 3}>
              <div className="auth-heading">
                <Button id="signup-code-back-btn" variant="ghost" type="button" onClick={() => setStep(2)} className="auth-change-role">
                  <ArrowLeft aria-hidden="true" />
                  Back
                </Button>
                <h1 className="auth-title">Verify your email</h1>
                <p>
                  We sent a 6-digit code to <strong className="break-all font-medium text-brand-text">{normalizedEmail}</strong>. It expires in 15 minutes.
                </p>
              </div>
              <form id="signup-code-form" onSubmit={verifyCode} noValidate className="auth-form">
                <OtpInput id="signup-code" value={code} onChange={setCode} />
                <div className="auth-actions">
                  <Button id="signup-verify-btn" type="submit" disabled={code.length !== 6 || isLoading} className="auth-primary">
                    {isLoading ? (
                      <>
                        <Loader2 className="animate-spin" aria-hidden="true" />
                        Creating account…
                      </>
                    ) : (
                      'Verify and create account'
                    )}
                  </Button>
                  <Button type="button" variant="ghost" className="auth-resend" disabled={isLoading || resendWait > 0} onClick={resendCode}>
                    {resendWait > 0 ? `Resend code in ${resendWait}s` : 'Resend code'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
