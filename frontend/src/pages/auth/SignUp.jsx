import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Zap, Building2 } from 'lucide-react';
import Logo from '../../components/ui/Logo';
import AuthBackNav from '../../components/auth/AuthBackNav';

const ROLES = [
  { id: 'player', label: 'Player', Icon: Zap, desc: 'Book courts & join tournaments' },
  { id: 'court-owner', label: 'Court Owner', Icon: Building2, desc: 'List and manage your courts' },
];
// Spec §5.1: Organizer unlocks on a player account (staff approval or invite
// code), Staff is owner-created, Super Admin is provisioned — none sign up here.

export default function SignUp() {
  const [step, setStep] = useState(1); // 1 = role select, 2 = details
  const [selectedRole, setSelectedRole] = useState('');
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreated, setIsCreated] = useState(false);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleRoleNext = () => {
    if (selectedRole) setStep(2);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!agreed) return;
    setIsLoading(true);
    // TODO: connect to auth API
    await new Promise((r) => setTimeout(r, 1400));
    setIsLoading(false);
    setIsCreated(true);
  };

  const passwordStrength = (() => {
    const p = form.password;
    if (!p) return 0;
    let score = 0;
    if (p.length >= 8) score++;
    if (/[A-Z]/.test(p)) score++;
    if (/[0-9]/.test(p)) score++;
    if (/[^A-Za-z0-9]/.test(p)) score++;
    return score;
  })();

  const strengthLabel = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  const strengthColor = ['', 'bg-red-400', 'bg-amber-400', 'bg-lime-500', 'bg-brand-accent'];

  return (
    <div className="min-h-dvh flex">
      {/* ── Left panel – branding ── */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-brand-accent flex-col justify-between p-12">
        {/* Decorative blobs */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-32 -right-32 w-96 h-96 bg-white/10 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-black/20 rounded-full blur-3xl" />
          <div className="absolute top-1/3 right-1/4 w-48 h-48 bg-white/5 rounded-full blur-2xl" />
        </div>

        {/* Court grid pattern */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.06]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="signup-court-grid" width="60" height="60" patternUnits="userSpaceOnUse">
              <path d="M 60 0 L 0 0 0 60" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#signup-court-grid)" />
        </svg>

        {/* Logo → home */}
        <div className="relative z-10">
          <Link to="/" id="signup-logo-link" aria-label="Back to home">
            <span className="font-display text-3xl text-white font-bold tracking-tight">Shuddle Arena</span>
          </Link>
        </div>

        {/* Hero copy */}
        <div className="relative z-10">
          <h2 className="font-display text-5xl text-white font-bold leading-tight mb-6">
            Join the<br />arena today.
          </h2>
          <p className="text-white/70 text-lg leading-relaxed max-w-sm">
            Whether you're a player, court owner, or tournament organizer — there's a place for you here.
          </p>

          {/* Feature list */}
          <ul className="mt-10 space-y-4">
            {[
              'Instant court booking & availability',
              'Real-time tournament brackets',
              'Global leaderboard & rankings',
              'Smart scheduling & notifications',
            ].map((feat) => (
              <li key={feat} className="flex items-start gap-3 text-white/80 text-sm">
                <span className="mt-0.5 flex-shrink-0 w-5 h-5 rounded-full bg-white/20 flex items-center justify-center">
                  <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                {feat}
              </li>
            ))}
          </ul>
        </div>

        {/* Bottom tagline */}
        <div className="relative z-10">
          <p className="text-white/40 text-sm">© 2026 Shuddle Arena. All rights reserved.</p>
        </div>
      </div>

      {/* ── Right panel – form ── */}
      <div className="flex-1 flex items-start justify-center px-4 py-8 sm:px-6 sm:py-12 bg-brand-bg overflow-y-auto">
        <div className="w-full max-w-md m-auto">
          {/* Back navigation */}
          <AuthBackNav />

          {/* Mobile logo → home */}
          <div className="lg:hidden mb-8">
            <Link to="/" id="signup-logo-link-mobile" aria-label="Back to home">
              <Logo />
            </Link>
          </div>

          {/* Progress indicator — step 1 clickable once past it */}
          <div className="flex items-center gap-2 mb-8" aria-label="Signup progress">
            {[1, 2].map((s) => {
              const isClickable = s === 1 && step === 2;
              const circle = (
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold transition-all duration-300 ${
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
                    <button
                      type="button"
                      id="stepper-back-to-role-btn"
                      onClick={() => setStep(1)}
                      aria-label="Back to role selection"
                      className="rounded-full focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
                    >
                      {circle}
                    </button>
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
          </div>

          {/* ── Step 1: Role Selection ── */}
          {step === 1 && (
            <div>
              <div className="mb-8">
                <h1 className="font-display text-4xl text-brand-text font-bold mb-2">Join as…</h1>
                <p className="text-brand-text-mute text-base">Select the role that best describes you</p>
              </div>

              <div className="space-y-3" role="radiogroup" aria-label="Account role">
                {ROLES.map((role) => (
                  <button
                    key={role.id}
                    id={`role-${role.id}-btn`}
                    type="button"
                    role="radio"
                    aria-checked={selectedRole === role.id}
                    onClick={() => setSelectedRole(role.id)}
                    className={`w-full flex items-center gap-4 px-5 py-4 rounded-2xl border-2 text-left transition-all duration-200 ${
                      selectedRole === role.id
                        ? 'border-brand-accent bg-brand-accent/5 shadow-[0_0_0_3px_rgba(12,96,23,0.12)]'
                        : 'border-gray-200 bg-white hover:border-brand-accent/40 hover:bg-brand-nav-hover'
                    }`}
                  >
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 transition-all duration-200 ${
                      selectedRole === role.id ? 'bg-brand-accent text-white' : 'bg-gray-100 text-brand-text-mute'
                    }`}>
                      <role.Icon size={20} strokeWidth={1.8} />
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
                  </button>
                ))}
              </div>

              <button
                id="role-next-btn"
                type="button"
                onClick={handleRoleNext}
                disabled={!selectedRole}
                aria-describedby="role-next-hint"
                className="w-full mt-6 py-3.5 px-6 rounded-full bg-brand-accent text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#094d12] transition-all duration-300 shadow-[0_4px_20px_rgba(12,96,23,0.35)] hover:shadow-[0_6px_28px_rgba(12,96,23,0.45)]"
              >
                Continue
              </button>
              {!selectedRole ? (
                <p id="role-next-hint" className="mt-2 min-h-[16px] text-center text-xs text-brand-text-mute">
                  Select a role above to continue
                </p>
              ) : (
                <p aria-hidden="true" className="mt-2 min-h-[16px] text-center text-xs invisible">
                  Role selected
                </p>
              )}

              <p className="mt-4 rounded-2xl border border-gray-200 bg-white px-4 py-3 text-center text-xs text-brand-text-mute">
                Want to run tournaments? Join as a Player — organizer access unlocks
                via staff approval or a co-organizer invite code.
              </p>

              <p className="mt-6 text-center text-sm text-brand-text-mute">
                Already have an account?{' '}
                <Link to="/auth/login" id="goto-login-link" className="text-brand-accent font-semibold hover:underline">
                  Sign in
                </Link>
              </p>
            </div>
          )}

          {/* ── Step 2: Account Details ── */}
          {step === 2 && !isCreated && (
            <div>
              <div className="mb-8">
                <button
                  id="back-btn"
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 text-sm text-brand-text-mute hover:text-brand-accent transition-colors mb-4"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                  Change role
                </button>
                <h1 className="font-display text-4xl text-brand-text font-bold mb-2">Create account</h1>
                <p className="text-brand-text-mute text-base">
                  Joining as a{' '}
                  <span className="font-medium text-brand-accent">
                    {ROLES.find((r) => r.id === selectedRole)?.label}
                  </span>
                </p>
              </div>

              {/* Social sign up — OAuth lands with backend; badges keep it honest */}
              <div className="grid grid-cols-2 gap-3 mb-6">
                <button
                  id="signup-google-btn"
                  type="button"
                  disabled
                  title="Google sign-up lands with the backend"
                  className="relative flex items-center justify-center gap-2 px-4 py-3 border border-gray-200 rounded-2xl text-brand-text text-sm font-medium transition-all duration-200 opacity-60 cursor-not-allowed"
                >
                  <span className="absolute -top-2 right-3 rounded-full bg-brand-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                    Soon
                  </span>
                  <svg viewBox="0 0 24 24" className="w-5 h-5" xmlns="http://www.w3.org/2000/svg">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                  </svg>
                  Google
                </button>
                <button
                  id="signup-facebook-btn"
                  type="button"
                  disabled
                  title="Facebook sign-up lands with the backend"
                  className="flex items-center justify-center gap-2 px-4 py-3 border border-gray-200 rounded-2xl text-brand-text text-sm font-medium transition-all duration-200 opacity-60 cursor-not-allowed"
                >
                  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="#1877F2" xmlns="http://www.w3.org/2000/svg">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                  </svg>
                  Facebook
                </button>
              </div>

              {/* Divider */}
              <div className="flex items-center gap-4 mb-6">
                <div className="flex-1 h-px bg-gray-200" />
                <span className="text-brand-text-mute text-xs">or fill in your details</span>
                <div className="flex-1 h-px bg-gray-200" />
              </div>

              {/* Form */}
              <form id="signup-form" onSubmit={handleSubmit} noValidate className="space-y-4">
                {/* Name row */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="signup-firstName" className="block text-sm font-medium text-brand-text mb-2">
                      First name
                    </label>
                    <input
                      id="signup-firstName"
                      name="firstName"
                      type="text"
                      autoComplete="given-name"
                      required
                      value={form.firstName}
                      onChange={handleChange}
                      placeholder="Juan"
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-white text-brand-text text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-accent/40 focus:border-brand-accent transition-all duration-200"
                    />
                  </div>
                  <div>
                    <label htmlFor="signup-lastName" className="block text-sm font-medium text-brand-text mb-2">
                      Last name
                    </label>
                    <input
                      id="signup-lastName"
                      name="lastName"
                      type="text"
                      autoComplete="family-name"
                      required
                      value={form.lastName}
                      onChange={handleChange}
                      placeholder="dela Cruz"
                      className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-white text-brand-text text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-accent/40 focus:border-brand-accent transition-all duration-200"
                    />
                  </div>
                </div>

                {/* Email */}
                <div>
                  <label htmlFor="signup-email" className="block text-sm font-medium text-brand-text mb-2">
                    Email address
                  </label>
                  <input
                    id="signup-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={form.email}
                    onChange={handleChange}
                    placeholder="you@example.com"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-white text-brand-text text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-accent/40 focus:border-brand-accent transition-all duration-200"
                  />
                </div>

                {/* Password */}
                <div>
                  <label htmlFor="signup-password" className="block text-sm font-medium text-brand-text mb-2">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="signup-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={form.password}
                      onChange={handleChange}
                      placeholder="Min. 8 characters"
                      className="w-full px-4 py-3 pr-12 rounded-2xl border border-gray-200 bg-white text-brand-text text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-accent/40 focus:border-brand-accent transition-all duration-200"
                    />
                    <button
                      type="button"
                      id="signup-toggle-password-btn"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center text-gray-400 hover:text-brand-accent transition-colors"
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
                    </button>
                  </div>
                  {/* Strength meter — always rendered to reserve space */}
                  <div className="mt-2 min-h-[44px] space-y-1.5" aria-live="polite">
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
                <div>
                  <label htmlFor="signup-confirm-password" className="block text-sm font-medium text-brand-text mb-2">
                    Confirm password
                  </label>
                  <div className="relative">
                    <input
                      id="signup-confirm-password"
                      name="confirmPassword"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={form.confirmPassword}
                      onChange={handleChange}
                      placeholder="Repeat your password"
                      className={`w-full px-4 py-3 pr-12 rounded-2xl border bg-white text-brand-text text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 transition-all duration-200 ${
                        form.confirmPassword && form.password !== form.confirmPassword
                          ? 'border-red-400 focus:ring-red-300/40 focus:border-red-400'
                          : 'border-gray-200 focus:ring-brand-accent/40 focus:border-brand-accent'
                      }`}
                    />
                    <button
                      type="button"
                      id="signup-toggle-confirm-btn"
                      onClick={() => setShowConfirm(!showConfirm)}
                      className="absolute right-1 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center text-gray-400 hover:text-brand-accent transition-colors"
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
                    </button>
                  </div>
                  {/* Mismatch slot — fixed height so terms/submit never shift */}
                  <p className="mt-1.5 min-h-[18px] text-xs text-red-500" role="alert">
                    {form.confirmPassword && form.password !== form.confirmPassword ? "Passwords don't match" : ''}
                  </p>
                </div>

                {/* Terms */}
                <div className="flex items-start gap-2">
                  <input
                    id="signup-terms"
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-brand-accent rounded flex-shrink-0"
                  />
                  <label htmlFor="signup-terms" className="text-sm text-brand-text-mute select-none cursor-pointer">
                    I agree to the{' '}
                    <a href="#" className="text-brand-accent hover:underline font-medium">Terms of Service</a>{' '}
                    and{' '}
                    <a href="#" className="text-brand-accent hover:underline font-medium">Privacy Policy</a>
                  </label>
                </div>

                {/* Submit */}
                <button
                  id="signup-submit-btn"
                  type="submit"
                  disabled={
                    isLoading ||
                    !agreed ||
                    !form.email ||
                    !form.password ||
                    !form.firstName ||
                    !form.lastName ||
                    form.password !== form.confirmPassword
                  }
                  className="w-full mt-2 py-3.5 px-6 rounded-full bg-brand-accent text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#094d12] transition-all duration-300 shadow-[0_4px_20px_rgba(12,96,23,0.35)] hover:shadow-[0_6px_28px_rgba(12,96,23,0.45)] flex items-center justify-center gap-2"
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
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-brand-text-mute">
                Already have an account?{' '}
                <Link to="/auth/login" id="goto-login-link-2" className="text-brand-accent font-semibold hover:underline">
                  Sign in
                </Link>
              </p>
            </div>
          )}

          {/* ── Success: account created ── */}
          {step === 2 && isCreated && (
            <div className="text-center">
              <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-accent/10 text-brand-accent">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h1 className="font-display text-4xl text-brand-text font-bold mb-2">You're in!</h1>
              <p id="auth-success-msg" role="status" className="text-brand-text-mute text-base">
                Account created for <span className="font-medium text-brand-text">{form.email}</span> as{' '}
                <span className="font-medium text-brand-accent">
                  {ROLES.find((r) => r.id === selectedRole)?.label}
                </span>. Sign in to get started.
              </p>
              <Link
                to="/auth/login"
                id="signup-success-login-link"
                className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-accent px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#094d12] transition-all duration-300 shadow-[0_4px_20px_rgba(12,96,23,0.35)]"
              >
                Go to sign in
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
