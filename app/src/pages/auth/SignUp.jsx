import SuffixField from '../../components/profile/SuffixField';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';
import { authApi, dashboardPath } from '../../lib/api';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import LegalDialog from '../../components/legal/LegalDocument';
import { TERMS_VERSION } from '../../lib/legal-documents';

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_REQUEST_MEMORY = 'shuddle-code-requested';
const CODE_LIFETIME_MS = 15 * 60000;

// Remember that a code was already emailed for this address in this tab, so a reload does not
// spend another request on the server's per-address request limit.
function codeRequestedFor(email) {
  try {
    const stored = JSON.parse(sessionStorage.getItem(CODE_REQUEST_MEMORY) || 'null');
    return Boolean(stored) && stored.email === email && Date.now() - stored.at < CODE_LIFETIME_MS;
  } catch {
    return false;
  }
}

function rememberCodeRequest(email) {
  try {
    sessionStorage.setItem(CODE_REQUEST_MEMORY, JSON.stringify({ email, at: Date.now() }));
  } catch {
    // Private mode can refuse storage; the flow still works without the memory.
  }
}

// A rate limit or a duplicate request must not read as a dead end: the code already sent still works.
function codeRequestMessage(failure, email) {
  if (failure.code === 'TOO_SOON') return 'We sent a code a moment ago. Check your inbox and spam folder.';
  if (failure.code === 'RATE_LIMITED') return `Too many code requests from this network. The code sent to ${email} is still valid — enter it below.`;
  return failure.message;
}
// Everyone signs up as a player; organizer access unlocks later via approval or invite.
const SIGNUP_ROLE = 'player';
const RESEND_SECONDS = 60;

/** Render the signup form with API account creation; accepts no props and returns JSX. */
export default function SignUp() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ firstName: '', lastName: '', suffix: '', email: '', password: '', confirmPassword: '' });
  const [agreed, setAgreed] = useState(false);
  // Which legal document the modal shows, or null when it is closed.
  const [legalDoc, setLegalDoc] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreated, setIsCreated] = useState(false);
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaReset, setCaptchaReset] = useState(0);
  // The server verifies signup emails only while email delivery (Brevo) is on.
  const verifyEmail = useIntegrationStatus('resend', null) === true;
  const totalSteps = verifyEmail ? 3 : 2;
  // The email code comes before the password, so the code step sits in the middle.
  const otpStep = 2;
  const passwordStep = verifyEmail ? 3 : 2;
  const [code, setCode] = useState('');
  // True once a code has been emailed for the current address.
  const [codeSent, setCodeSent] = useState(false);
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
  // Google sign-up must prove the inbox with an emailed code before it may set a password.
  const googleCodeStep = Boolean(pendingGoogle?.codeRequired);
  const googleCodeSent = useRef(false);
  const sendGoogleCode = useCallback(async (email) => {
    setError('');
    setIsLoading(true);
    try {
      await authApi.requestGoogleCode();
      setCode('');
      rememberCodeRequest(email);
      const sentAt = Date.now();
      setNow(sentAt);
      setResendAt(sentAt + RESEND_SECONDS * 1000);
    } catch (failure) {
      setError(codeRequestMessage(failure, email));
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!googleReturn) return;
    let active = true;
    authApi.pendingGoogle().then(({ data }) => {
      if (!active) return;
      setPendingGoogle(data);
      if (!data) {
        setError('Google sign-up expired. Continue with Google again.');
        return;
      }
      // Code requests are limited, so only ask when this tab has not asked for this address yet;
      // a reload reuses the code that was already emailed.
      if (data.codeRequired && !googleCodeSent.current && !codeRequestedFor(data.email)) {
        googleCodeSent.current = true;
        sendGoogleCode(data.email);
      }
    }).catch(() => {
      if (active) setError('Could not restore Google sign-up. Please try again.');
    }).finally(() => { if (active) setCheckingGoogle(false); });
    return () => { active = false; };
  }, [googleReturn, sendGoogleCode]);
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
    // With email verification on, the code proves the address and replaces reCAPTCHA.
    && (verifyEmail || !captchaRequired || Boolean(captchaToken))
  );
  const googleReady = Boolean(pendingGoogle && agreed && !isLoading && passwordMatches);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const continueToNextStep = (event) => {
    event.preventDefault();
    if (!detailsValid) return;
    setError('');
    // A new address needs its own code, so the code step always starts unsent.
    setCode('');
    setCodeSent(false);
    setStep(verifyEmail ? otpStep : passwordStep);
  };

  const finishGoogle = async (event) => {
    event.preventDefault();
    if (!googleReady) return;
    setIsLoading(true);
    setError('');
    try {
      const { data } = await authApi.completeGoogle(SIGNUP_ROLE, form.password, form.suffix, TERMS_VERSION);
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
    } else if (failure.code === 'INVALID_CODE' || failure.code === 'CODE_REQUIRED') {
      // The server checks the code when the account is created, so a bad code sends the user back.
      setCode('');
      setStep(otpStep);
      setError(failure.message);
    } else setError(failure.message);
  };

  const createAccount = async (verificationCode) => {
    const { firstName, lastName, email, password } = form;
    await authApi.signup({ firstName, lastName, ...(form.suffix && { suffix: form.suffix }), email, password, role: SIGNUP_ROLE, termsVersion: TERMS_VERSION,
      ...(verificationCode ? { code: verificationCode } : captchaToken ? { recaptchaToken: captchaToken } : {}) });
    setIsCreated(true);
  };

  const sendCode = async () => {
    await authApi.requestSignupCode(normalizedEmail, captchaToken);
    setCode('');
    setCodeSent(true);
    const sentAt = Date.now();
    setNow(sentAt);
    setResendAt(sentAt + RESEND_SECONDS * 1000);
  };

  const requestCode = async (event) => {
    event.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    setError('');
    try {
      await sendCode();
      rememberCodeRequest(normalizedEmail);
    } catch (failure) {
      setError(codeRequestMessage(failure, normalizedEmail));
    } finally {
      // Each reCAPTCHA token is single-use, so always ask for a fresh one.
      setCaptchaReset(value => value + 1);
      setIsLoading(false);
    }
  };

  // The code itself is checked by the server when the account is created.
  const continueToPassword = (event) => {
    event.preventDefault();
    if (code.length !== 6) return;
    setError('');
    setStep(passwordStep);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsLoading(true);
    setError('');
    try {
      await createAccount(verifyEmail ? code : undefined);
    } catch (failure) {
      showFailure(failure);
    } finally {
      // Each reCAPTCHA token is single-use, so always ask for a fresh one.
      setCaptchaReset(value => value + 1);
      setIsLoading(false);
    }
  };

  const resendCode = async () => {
    setError('');
    // A new code needs a fresh reCAPTCHA, which sits above the code field.
    if (captchaRequired && !captchaToken) {
      setError('Complete the reCAPTCHA check, then resend the code.');
      return;
    }
    setIsLoading(true);
    try { await sendCode(); rememberCodeRequest(normalizedEmail); }
    catch (failure) { setError(codeRequestMessage(failure, normalizedEmail)); }
    finally { setCaptchaReset(value => value + 1); setIsLoading(false); }
  };

  // Clickwrap consent: the document names open the full text in a modal, the checkbox stays unchecked by default.
  const consentRow = (id) => (
    <div className="auth-consent">
      <Checkbox id={id} checked={agreed} onCheckedChange={setAgreed}
        aria-label="I agree to the Terms of Service and Privacy Policy" />
      <span className="auth-consent-label">
        I agree to the{' '}
        <button type="button" className="auth-consent-link" onClick={() => setLegalDoc('terms')}>Terms of Service</button>{' '}
        and{' '}
        <button type="button" className="auth-consent-link" onClick={() => setLegalDoc('privacy')}>Privacy Policy</button>
      </span>
    </div>
  );
  const legalDialog = (
    <LegalDialog document={legalDoc} open={Boolean(legalDoc)} onOpenChange={open => { if (!open) setLegalDoc(null); }} />
  );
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
      {legalDialog}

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
              <Button type="button" variant="ghost" className="auth-resend" disabled={isLoading || resendWait > 0} onClick={() => sendGoogleCode(pendingGoogle.email)}>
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
          <form onSubmit={finishGoogle} className="auth-form" noValidate>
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
            {consentRow('google-signup-terms')}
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

          {/* All steps share one grid cell so the panel height never jumps between them. */}
          <div className="auth-steps">
            <div className="auth-step" aria-hidden={step !== 1} inert={step !== 1}>
              <div className="auth-heading">
                <h1 className="auth-title">Create account</h1>
              </div>

              <form id="signup-details-form" onSubmit={continueToNextStep} noValidate className="auth-form">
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

            {verifyEmail && (
              <div className="auth-step" aria-hidden={step !== otpStep} inert={step !== otpStep}>
                <div className="auth-heading">
                  <Button id="signup-code-back-btn" variant="ghost" type="button" onClick={() => setStep(1)} className="auth-change-role">
                    <ArrowLeft aria-hidden="true" />
                    Back
                  </Button>
                  <h1 className="auth-title">Verify your email</h1>
                  <p>
                    {codeSent ? (
                      <>We sent a 6-digit code to <strong className="break-all font-medium text-brand-text">{normalizedEmail}</strong>. It expires in 15 minutes.</>
                    ) : (
                      <>Enter the 6-digit code we email to <strong className="break-all font-medium text-brand-text">{normalizedEmail}</strong>. It expires in 15 minutes.</>
                    )}
                  </p>
                </div>
                {/* The code request is what reCAPTCHA guards, so the check sits on this step. */}
                <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible />
                <form id="signup-code-form" onSubmit={continueToPassword} noValidate className="auth-form">
                  <OtpInput id="signup-code" value={code} onChange={setCode} />
                  <div className="auth-actions">
                    <Button id="signup-verify-btn" type="submit" disabled={code.length !== 6 || isLoading} className="auth-primary">
                      Continue to password
                    </Button>
                    {/* The box stays usable even when a request is refused, so a code that
                        already arrived can still be entered. */}
                    {codeSent ? (
                      <Button type="button" variant="ghost" className="auth-resend" disabled={isLoading || resendWait > 0} onClick={resendCode}>
                        {resendWait > 0 ? `Resend code in ${resendWait}s` : 'Resend code'}
                      </Button>
                    ) : (
                      <Button id="signup-send-code-btn" type="button" variant="ghost" className="auth-resend" disabled={isLoading || (captchaRequired && !captchaToken)} onClick={requestCode}>
                        {isLoading ? 'Sending code…' : 'Send verification code'}
                      </Button>
                    )}
                  </div>
                </form>
              </div>
            )}

            <div className="auth-step" aria-hidden={step !== passwordStep} inert={step !== passwordStep}>
              <div className="auth-heading">
                <Button
                  id="signup-back-btn"
                  variant="ghost"
                  type="button"
                  onClick={() => setStep(verifyEmail ? otpStep : 1)}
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

                {/* Without email verification the signup itself carries the reCAPTCHA token. */}
                {!verifyEmail && <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={captchaVisible} />}
                {/* Terms */}
                {consentRow('signup-terms')}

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
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </AuthLayout>
  );
}
