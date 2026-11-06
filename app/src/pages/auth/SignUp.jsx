import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';
import { authApi, dashboardPath } from '../../lib/api';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Zap, Building2 } from 'lucide-react';
import AuthLayout from '../../components/auth/AuthLayout';
import GoogleAuthButton from '../../components/auth/GoogleAuthButton';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';

const MIN_PASSWORD_LENGTH = 8;

const ROLES = [
  { id: 'player', label: 'Player', Icon: Zap, desc: 'Book courts & join tournaments' },
  { id: 'court-owner', label: 'Court Owner', Icon: Building2, desc: 'List and manage your courts' },
];
// Spec §5.1: Organizer unlocks on a player account (staff approval or invite
// code), Staff is owner-created, Super Admin is provisioned — none sign up here.

/** Render the two-step signup form with API account creation; accepts no props and returns JSX. */
export default function SignUp() {
  const [step, setStep] = useState(1); // 1 = role select, 2 = details
  const [selectedRole, setSelectedRole] = useState('');
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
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
      if (data?.role) setSelectedRole(data.role.replace('_', '-'));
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

  const captchaVisible = Boolean(
    selectedRole && form.firstName.trim() && form.lastName.trim()
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
    && form.password.length >= MIN_PASSWORD_LENGTH && form.password === form.confirmPassword
  );
  const canSubmit = Boolean(
    selectedRole && agreed && !isLoading && form.firstName.trim() && form.lastName.trim()
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
    && form.password.length >= MIN_PASSWORD_LENGTH && form.password === form.confirmPassword
    && (!captchaRequired || Boolean(captchaToken))
  );

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleRoleNext = () => {
    if (selectedRole) setStep(2);
  };

  const finishGoogle = async () => {
    if (!pendingGoogle || !selectedRole || !agreed || !form.password || form.password !== form.confirmPassword || isLoading) return;
    setIsLoading(true);
    setError('');
    try {
      const { data } = await authApi.completeGoogle(selectedRole.replace('-', '_'), form.password);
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
      await authApi.signup({ firstName, lastName, email, password, role: selectedRole.replace('-', '_'),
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

  return (
    <AuthLayout mode="signup">
      {error && <p role="alert" className="auth-error">{error}</p>}
      {oauthMessage && <p role="alert" className="auth-error">{oauthMessage}</p>}
      {/* Progress indicator — step 1 clickable once past it */}
      {!pendingGoogle && <div className="auth-progress" aria-label="Signup progress">
        {[1, 2].map((s) => {
          const isClickable = s === 1 && step === 2;
          const circle = (
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold transition-all duration-300 ${
                step >= s ? 'bg-brand-accent text-white' : 'bg-gray-200 text-brand-text-mute'
              }`}
            >
              {step > s ? (
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              ) : s}
            </div>
          );
          return (
            <div key={s} className="flex items-center gap-2">
              {isClickable ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  id="stepper-back-to-role-btn"
                  onClick={() => setStep(1)}
                  aria-label="Back to role selection"
                  className="rounded-full focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
                >
                  {circle}
                </Button>
              ) : (
                <span aria-current={step === s ? 'step' : undefined}>{circle}</span>
              )}
              <span className={`text-xs font-medium ${step >= s ? 'text-brand-text' : 'text-brand-text-mute'}`}>
                {s === 1 ? 'Choose role' : 'Your details'}
              </span>
              {s < 2 && <div className={`w-8 h-px ${step > s ? 'bg-brand-accent' : 'bg-gray-200'} transition-colors duration-300`} />}
            </div>
          );
        })}
      </div>}

      {/* ── Step 1: Role Selection ── */}
      {step === 1 && (
        <div>
          <div className="auth-heading">
            <h1 className="auth-title">{pendingGoogle ? 'Finish Google sign-up' : 'Join as…'}</h1>
            <p className="text-brand-text-mute text-sm">{pendingGoogle ? `Choose a role for ${pendingGoogle.email}` : 'Select the role that best describes you'}</p>
          </div>

          <div className="auth-stack" role="radiogroup" aria-label="Account role">
            {ROLES.map((role) => (
              <Button
                key={role.id}
                variant="outline"
                  id={`role-${role.id}-btn`}
                type="button"
                role="radio"
                aria-checked={selectedRole === role.id}
                onClick={() => setSelectedRole(role.id)}
                className={`auth-role-card ${
                  selectedRole === role.id
                    ? 'border-brand-accent bg-brand-accent/5 shadow-[0_0_0_3px_rgba(12,96,23,0.12)]'
                    : 'border-gray-200 bg-white hover:border-brand-accent/40 hover:bg-brand-nav-hover'
                }`}
              >
                <div className={`h-8 w-8 rounded-xl flex items-center justify-center flex-shrink-0 transition-all duration-200 ${
                  selectedRole === role.id ? 'bg-brand-accent text-white' : 'bg-gray-100 text-brand-text-mute'
                }`}>
                  <role.Icon size={16} strokeWidth={1.8} />
                </div>
                <div className="flex-1">
                  <p className={`text-sm font-semibold ${selectedRole === role.id ? 'text-brand-accent' : 'text-brand-text'}`}>
                    {role.label}
                  </p>
                  <p className="text-xs text-brand-text-mute mt-0.5">{role.desc}</p>
                </div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-all duration-200 ${
                  selectedRole === role.id ? 'border-brand-accent bg-brand-accent' : 'border-gray-300'
                }`}>
                  {selectedRole === role.id && (
                    <div className="w-2 h-2 rounded-full bg-white" />
                  )}
                </div>
              </Button>
            ))}
          </div>

          {pendingGoogle && <div className="mt-4 grid gap-3">
            <label className="grid gap-1 text-sm">Create Shuddle Arena password
              <input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required
                value={form.password} onChange={event => setForm(previous => ({ ...previous, password: event.target.value }))}
                className="rounded border border-border p-2" />
            </label>
            <label className="grid gap-1 text-sm">Confirm password
              <input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required
                value={form.confirmPassword} onChange={event => setForm(previous => ({ ...previous, confirmPassword: event.target.value }))}
                className="rounded border border-border p-2" />
            </label>
            {form.confirmPassword && form.password !== form.confirmPassword && <p role="alert" className="auth-error">Passwords don't match</p>}
            <div className="flex items-start gap-2">
              <Checkbox id="google-signup-terms" checked={agreed} onCheckedChange={setAgreed} />
              <Label htmlFor="google-signup-terms" className="text-sm">I agree to the Terms of Service and Privacy Policy</Label>
            </div>
          </div>}
          <Button
            id="role-next-btn"
            type="button"
            onClick={pendingGoogle ? finishGoogle : handleRoleNext}
            disabled={!selectedRole || checkingGoogle || (pendingGoogle && (!agreed || isLoading || form.password.length < MIN_PASSWORD_LENGTH || form.password !== form.confirmPassword))}
            aria-describedby="role-next-hint"
            className="auth-primary"
          >
            {pendingGoogle ? (isLoading ? 'Creating account…' : 'Create account with Google') : 'Continue'}
          </Button>
          {!selectedRole ? (
            <p id="role-next-hint" className="mt-2 min-h-[16px] text-center text-xs text-brand-text-mute">
              Select a role above to continue
            </p>
          ) : (
            <p aria-hidden="true" className="mt-2 min-h-[16px] text-center text-xs invisible">
              Role selected
            </p>
          )}

           {!pendingGoogle && <div className="auth-social">
              <div className="auth-divider"><span />or continue with<span /></div>
              <GoogleAuthButton role={selectedRole.replace('-', '_')} disabled={!selectedRole} />
            </div>}

          <p className="auth-note">
            Want to run tournaments? Join as a Player — organizer access unlocks
            via staff approval or a co-organizer invite code.
          </p>
        </div>
      )}

      {/* ── Step 2: Account Details ── */}
      {step === 2 && !isCreated && (
        <div>
          <div className="auth-heading">
            <Button
              variant="ghost"
                  id="back-btn"
              type="button"
              onClick={() => setStep(1)}
              className="auth-change-role"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Change role
            </Button>
            <h1 className="auth-title">Create account</h1>
            <p className="text-brand-text-mute text-sm">
              Joining as a{' '}
              <span className="font-medium text-brand-accent">
                {ROLES.find((r) => r.id === selectedRole)?.label}
              </span>
            </p>
          </div>

          <form id="signup-form" onSubmit={handleSubmit} noValidate className="auth-form auth-signup-form">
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
                  className="auth-input"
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
                  className="auth-input"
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
                className="auth-input"
              />
            </div>

            {/* Password */}
            <div className="auth-password-field">
              <Label htmlFor="signup-password" className="auth-label">
                Password
              </Label>
              <div className="relative">
                <Input
                  id="signup-password"
                  name="password"
                  minLength={MIN_PASSWORD_LENGTH}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={form.password}
                  onChange={handleChange}
                  placeholder={`Min. ${MIN_PASSWORD_LENGTH} characters`}
                  className="auth-input auth-input-password"
                />
                <Button
                  type="button"
                  variant="ghost"
                  id="signup-toggle-password-btn"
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
            </div>

            {/* Confirm password */}
            <div className="auth-confirm-field">
              <Label htmlFor="signup-confirm-password" className="auth-label">
                Confirm password
              </Label>
              <div className="relative">
                <Input
                  id="signup-confirm-password"
                  name="confirmPassword"
                  aria-invalid={Boolean(form.confirmPassword && form.password !== form.confirmPassword)}
                  aria-describedby="signup-confirm-error"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={form.confirmPassword}
                  onChange={handleChange}
                  placeholder="Repeat your password"
                  className={`auth-input auth-input-password ${
                    form.confirmPassword && form.password !== form.confirmPassword
                      ? 'border-red-400 focus:ring-red-300/40 focus:border-red-400'
                      : 'border-gray-200 focus:ring-brand-accent/40 focus:border-brand-accent'
                  }`}
                />
                <Button
                  type="button"
                  variant="ghost"
                  id="signup-toggle-confirm-btn"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="auth-password-toggle"
                  aria-label={showConfirm ? 'Hide password' : 'Show password'}
                >
                  {showConfirm ? (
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
              {/* Mismatch slot — fixed height so terms/submit never shift */}
              <p id="signup-confirm-error" className="auth-error" role="alert">
                {form.confirmPassword && form.password !== form.confirmPassword ? "Passwords don't match" : ''}
              </p>
            </div>

            <RecaptchaCheckbox onToken={setCaptchaToken} onRequiredChange={setCaptchaRequired} resetSignal={captchaReset} visible={captchaVisible} />
            {/* Terms */}
            <div className="flex items-start gap-2">
              <Checkbox
                id="signup-terms"
                checked={agreed}
                onCheckedChange={setAgreed}
                className="mt-0.5 w-4 h-4 accent-brand-accent rounded flex-shrink-0"
              />
              <Label htmlFor="signup-terms" className="block text-sm leading-normal text-brand-text-mute select-none cursor-pointer">
                I agree to the{' '}
                <a href="#" className="text-brand-accent hover:underline font-medium">Terms of Service</a>{' '}
                and{' '}
                <a href="#" className="text-brand-accent hover:underline font-medium">Privacy Policy</a>
              </Label>
            </div>

            {/* Submit */}
            <Button
              id="signup-submit-btn"
              type="submit"
              disabled={!canSubmit}
              className="auth-primary"
            >
              {isLoading ? (
                <>
                  <svg className="animate-spin w-4 h-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Creating account…
                </>
              ) : (
                'Create account'
              )}
            </Button>
          </form>
          <div className="auth-social">
            <div className="auth-divider"><span />or continue with<span /></div>
            <GoogleAuthButton role={selectedRole.replace('-', '_')} />
          </div>
        </div>
      )}

      {/* ── Success: account created ── */}
      {step === 2 && isCreated && (
        <div className="auth-success">
          <div className="auth-success-icon">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="auth-title">You're in!</h1>
          <p id="auth-success-msg" role="status" className="text-brand-text-mute text-sm">
            Account created for <span className="font-medium text-brand-text">{form.email}</span> as{' '}
            <span className="font-medium text-brand-accent">
              {ROLES.find((r) => r.id === selectedRole)?.label}
            </span>. Sign in to get started.
          </p>
          <Button nativeButton={false} render={<Link role="link" to="/auth/login" />} id="signup-success-login-link"
            className="auth-primary"
          >
            Go to sign in
          </Button>
        </div>
      )}
    </AuthLayout>
  );
}
