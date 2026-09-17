import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import Logo from '../../components/ui/Logo';
import AuthBackNav from '../../components/auth/AuthBackNav';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email) return;
    setIsLoading(true);
    // TODO: connect to auth API (POST /auth/forgot-password)
    await new Promise((r) => setTimeout(r, 1200));
    setIsLoading(false);
    setIsSent(true);
  };

  const handleResend = async () => {
    if (!email || isLoading) return;
    setIsLoading(true);
    // TODO: connect to auth API (POST /auth/forgot-password)
    await new Promise((r) => setTimeout(r, 1200));
    setIsLoading(false);
  };

  return (
    <div className="min-h-dvh flex">
      {/* ── Left panel – branding ── */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-brand-accent flex-col justify-between p-12">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-32 -left-32 w-96 h-96 bg-white/10 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-black/20 rounded-full blur-3xl" />
        </div>

        <div className="relative z-10">
          <Link to="/" id="forgot-logo-link" aria-label="Back to home">
            <span className="font-display text-3xl text-white font-bold tracking-tight">Shuddle Arena</span>
          </Link>
        </div>

        <div className="relative z-10">
          <h2 className="font-display text-5xl text-white font-bold leading-tight mb-6">
            We'll get you<br />back in game.
          </h2>
          <p className="text-white/70 text-lg leading-relaxed max-w-sm">
            Enter your account email and we'll send you a secure reset link.
          </p>
        </div>

        <div className="relative z-10">
          <p className="text-white/40 text-sm">© 2026 Shuddle Arena. All rights reserved.</p>
        </div>
      </div>

      {/* ── Right panel – form ── */}
      <div className="flex-1 flex items-center justify-center px-4 py-8 sm:px-6 sm:py-12 bg-brand-bg">
        <div className="w-full max-w-md">
          <AuthBackNav />

          <div className="lg:hidden mb-8">
            <Link to="/" id="forgot-logo-link-mobile" aria-label="Back to home">
              <Logo />
            </Link>
          </div>

          {isSent ? (
            <div className="text-center">
              <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-accent/10 text-brand-accent">
                <MailCheck size={26} />
              </div>
              <h1 className="font-display text-4xl text-brand-text font-bold mb-2">Check your inbox</h1>
              <p className="text-brand-text-mute text-base">
                If an account exists for <span className="font-medium text-brand-text">{email}</span>, a reset link is on its way.
              </p>
              <Link
                to="/auth/login"
                id="forgot-back-to-login-link"
                className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-accent px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#094d12] transition-all duration-300"
              >
                Back to sign in
              </Link>
              <button
                id="forgot-resend-btn"
                type="button"
                onClick={handleResend}
                disabled={isLoading}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border border-gray-200 bg-white px-6 py-3.5 text-sm font-semibold text-brand-text hover:bg-brand-nav-hover disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300"
              >
                {isLoading ? 'Resending…' : 'Resend link'}
              </button>
            </div>
          ) : (
            <>
              <div className="mb-8">
                <h1 className="font-display text-4xl text-brand-text font-bold mb-2">Reset password</h1>
                <p className="text-brand-text-mute text-base">
                  Enter your account email to receive a reset link
                </p>
              </div>

              <form id="forgot-password-form" onSubmit={handleSubmit} noValidate className="space-y-4">
                <div>
                  <label htmlFor="forgot-email" className="block text-sm font-medium text-brand-text mb-1.5">
                    Email address
                  </label>
                  <input
                    id="forgot-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-4 py-3 rounded-2xl border border-gray-200 bg-white text-brand-text text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-accent/40 focus:border-brand-accent transition-all duration-200"
                  />
                </div>

                <button
                  id="forgot-submit-btn"
                  type="submit"
                  disabled={isLoading || !email}
                  className="w-full mt-2 py-3.5 px-6 rounded-full bg-brand-accent text-white text-sm font-semibold hover:bg-[#094d12] disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300 shadow-[0_4px_20px_rgba(12,96,23,0.35)] hover:shadow-[0_6px_28px_rgba(12,96,23,0.45)] flex items-center justify-center gap-2"
                >
                  {isLoading ? (
                    <>
                      <svg className="animate-spin w-4 h-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      Sending link…
                    </>
                  ) : (
                    'Send reset link'
                  )}
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-brand-text-mute">
                Remembered it?{' '}
                <Link to="/auth/login" id="forgot-goto-login-link" className="text-brand-accent font-semibold hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
