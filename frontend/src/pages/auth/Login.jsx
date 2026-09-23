import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Logo from '../../components/ui/Logo';
import AuthBackNav from '../../components/auth/AuthBackNav';

export default function Login() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
  const canSubmit = isEmailValid && form.password.length > 0 && !isLoading;

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsLoading(true);
    // TODO: connect to auth API, then route by role instead of home
    await new Promise((r) => setTimeout(r, 1200));
    setIsLoading(false);
    setIsSignedIn(true);
    window.setTimeout(() => navigate('/', { replace: true }), 1400);
  };

  return (
    <div className="min-h-dvh flex">
      {/* ── Left panel – branding ── */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-brand-accent flex-col justify-between p-12">
        {/* Decorative blobs */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-32 -left-32 w-96 h-96 bg-white/10 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-black/20 rounded-full blur-3xl" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-white/5 rounded-full blur-2xl" />
        </div>

        {/* Court grid pattern */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.06]" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="court-grid" width="60" height="60" patternUnits="userSpaceOnUse">
              <path d="M 60 0 L 0 0 0 60" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#court-grid)" />
        </svg>

        {/* Logo → home */}
        <div className="relative z-10">
          <Link to="/" id="login-logo-link" aria-label="Back to home">
            <span className="font-display text-3xl text-white font-bold tracking-tight">Shuddle Arena</span>
          </Link>
        </div>

        {/* Hero copy */}
        <div className="relative z-10">
          <h2 className="font-display text-5xl text-white font-bold leading-tight mb-6">
            Step back<br />on the court.
          </h2>
          <p className="text-white/70 text-lg leading-relaxed max-w-sm">
            Book courts, join tournaments, and track your global ranking — all in one place.
          </p>

          {/* Stats row */}
          <div className="mt-10 flex gap-10">
            {[
              { value: '200+', label: 'Courts' },
              { value: '50K+', label: 'Players' },
              { value: '1K+', label: 'Tournaments' },
            ].map((s) => (
              <div key={s.label}>
                <p className="text-white font-display text-3xl font-bold">{s.value}</p>
                <p className="text-white/60 text-sm mt-1">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom tagline */}
        <div className="relative z-10">
          <p className="text-white/40 text-sm">© 2026 Shuddle Arena. All rights reserved.</p>
        </div>
      </div>

      {/* ── Right panel – form ── */}
      <div className="flex-1 flex items-center justify-center px-4 py-8 sm:px-6 sm:py-12 bg-brand-bg">
        <div className="w-full max-w-md">
          {/* Back navigation */}
          <AuthBackNav />

          {/* Mobile logo → home */}
          <div className="lg:hidden mb-8">
            <Link to="/" id="login-logo-link-mobile" aria-label="Back to home">
              <Logo />
            </Link>
          </div>

          {/* Header */}
          <div className="mb-8">
            <h1 className="font-display text-4xl text-brand-text font-bold mb-2">Welcome back</h1>
            <p className="text-brand-text-mute text-base">
              Sign in to your account to continue
            </p>
          </div>

          {/* Social login — OAuth lands with backend; badges keep it honest */}
          <div className="grid grid-cols-2 gap-3 mb-6">
            <button
              id="login-google-btn"
              type="button"
              disabled
              title="Google sign-in lands with the backend"
              className="relative flex items-center justify-center gap-2 px-4 py-3 border border-gray-200 rounded-2xl text-brand-text text-sm font-medium transition-all duration-200 opacity-60 cursor-not-allowed"
            >
              <span id="social-soon-badge" className="absolute -top-2 right-3 rounded-full bg-brand-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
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
              id="login-facebook-btn"
              type="button"
              disabled
              title="Facebook sign-in lands with the backend"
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
            <span className="text-brand-text-mute text-xs">or continue with email</span>
            <div className="flex-1 h-px bg-gray-200" />
          </div>

          {/* Form */}
          <form id="login-form" onSubmit={handleSubmit} noValidate className="space-y-4">
            {/* Email */}
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-brand-text mb-2">
                Email address
              </label>
              <input
                id="login-email"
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
              <div className="flex items-center justify-between mb-2">
                <label htmlFor="login-password" className="block text-sm font-medium text-brand-text">
                  Password
                </label>
                <Link
                  to="/auth/forgot-password"
                  id="forgot-password-link"
                  className="text-xs text-brand-accent hover:underline font-medium"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={form.password}
                  onChange={handleChange}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 pr-12 rounded-2xl border border-gray-200 bg-white text-brand-text text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-accent/40 focus:border-brand-accent transition-all duration-200"
                />
                <button
                  type="button"
                  id="toggle-password-btn"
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
            </div>

            {/* Remember me */}
            <div className="flex items-center gap-2">
              <input
                id="remember-me"
                name="remember"
                type="checkbox"
                className="w-4 h-4 accent-brand-accent rounded"
              />
              <label htmlFor="remember-me" className="text-sm text-brand-text-mute select-none cursor-pointer">
                Remember me for 30 days
              </label>
            </div>

            {/* Submit */}
            <button
              id="login-submit-btn"
              type="submit"
              disabled={!canSubmit}
              aria-describedby="login-submit-hint"
              className="w-full mt-2 py-3.5 px-6 rounded-full bg-brand-accent text-white text-sm font-semibold hover:bg-[#094d12] disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300 shadow-[0_4px_20px_rgba(12,96,23,0.35)] hover:shadow-[0_6px_28px_rgba(12,96,23,0.45)] flex items-center justify-center gap-2"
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
            </button>
            {/* Status slot — fixed height so footer link never shifts */}
            <div className="min-h-[46px]">
              {isSignedIn ? (
                <p id="auth-success-msg" role="status" className="rounded-2xl bg-brand-accent/10 px-4 py-3 text-center text-sm font-medium text-brand-accent">
                  Signed in — taking you home…
                </p>
              ) : (
                <p id="login-submit-hint" className={`text-center text-xs text-brand-text-mute ${canSubmit ? 'invisible' : ''}`}>
                  Enter a valid email and your password to sign in
                </p>
              )}
            </div>
          </form>

          {/* Sign up link */}
          <p className="mt-6 text-center text-sm text-brand-text-mute">
            Don't have an account?{' '}
            <Link to="/auth/signup" id="goto-signup-link" className="text-brand-accent font-semibold hover:underline">
              Create one for free
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
