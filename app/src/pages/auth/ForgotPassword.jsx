import { authApi } from '../../lib/api';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import Logo from '../../components/ui/Logo';
import AuthBackNav from '../../components/auth/AuthBackNav';
import { useIntegrationStatus } from '../../lib/use-integration-status';

export default function ForgotPassword() {
  const resendAvailable = useIntegrationStatus('resend');
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [error, setError] = useState('');

  const sendReset = async () => {
    if (!email || isLoading || !resendAvailable) return;
    setIsLoading(true);
    setError('');
    try {
      await authApi.forgotPassword(email);
      setIsSent(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setIsLoading(false);
    }
  };
  const handleSubmit = async (event) => {
    event.preventDefault();
    await sendReset();
  };
  const handleResend = sendReset;

  return (
    <div className="min-h-dvh flex">
      {/* ── Left panel – branding ── */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-brand-accent flex-col justify-between p-8">

        <div className="relative z-10">
          <Link to="/" id="forgot-logo-link" aria-label="Back to home">
            <span className="font-display text-2xl text-white font-bold tracking-tight">Shuddle Arena</span>
          </Link>
        </div>

        <div className="relative z-10">
          <h2 className="font-display text-3xl text-white font-bold leading-tight mb-4">
            We'll get you<br />back in game.
          </h2>
          <p className="text-white/70 text-sm leading-relaxed max-w-sm">
            Enter your account email and we'll send you a secure reset link.
          </p>
        </div>

        <div className="relative z-10">
          <p className="text-white/40 text-sm">© 2026 Shuddle Arena. All rights reserved.</p>
        </div>
      </div>

      {/* ── Right panel – form ── */}
      <div className="flex-1 flex items-center justify-center px-4 py-6 sm:px-6 bg-brand-bg">
        <div className="w-full max-w-sm">
          <AuthBackNav />
          {error && <p role="alert" className="auth-error">{error}</p>}
          {!resendAvailable && <p role="status" className="auth-error">Password recovery is currently unavailable or under maintenance.</p>}

          <div className="lg:hidden mb-6">
            <Link to="/" id="forgot-logo-link-mobile" aria-label="Back to home">
              <Logo />
            </Link>
          </div>

          {isSent ? (
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
                <MailCheck size={22} />
              </div>
              <h1 className="font-display text-2xl text-brand-text font-bold mb-2">Check your inbox</h1>
              <p className="text-brand-text-mute text-sm">
                If an account exists for <span className="font-medium text-brand-text">{email}</span>, a reset link is on its way.
              </p>
              <Link
                to="/auth/login"
                id="forgot-back-to-login-link"
                className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-brand-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#094d12] transition-all duration-300"
              >
                Back to sign in
              </Link>
              <button
                id="forgot-resend-btn"
                type="button"
                onClick={handleResend}
                 disabled={isLoading || !resendAvailable}
                className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-text hover:bg-brand-nav-hover disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300"
              >
                {isLoading ? 'Resending…' : 'Resend link'}
              </button>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <h1 className="font-display text-2xl text-brand-text font-bold mb-2">Reset password</h1>
                <p className="text-brand-text-mute text-sm">
                  Enter your account email to receive a reset link
                </p>
              </div>

              <form id="forgot-password-form" onSubmit={handleSubmit} noValidate className="space-y-3">
                <div>
                  <label htmlFor="forgot-email" className="block text-xs font-medium text-brand-text mb-1.5">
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
                    className="h-10 w-full px-3 py-2 rounded-lg border border-gray-200 bg-white text-brand-text text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-accent/20 focus:border-brand-accent transition-all duration-200"
                  />
                </div>

                <button
                  id="forgot-submit-btn"
                  type="submit"
                   disabled={isLoading || !email || !resendAvailable}
                  className="w-full mt-2 h-10 py-2.5 px-4 rounded-full bg-brand-accent text-white text-sm font-semibold hover:bg-[#094d12] disabled:opacity-60 disabled:cursor-not-allowed transition-all duration-300 shadow-sm flex items-center justify-center gap-2"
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

              <p className="mt-4 text-center text-sm text-brand-text-mute">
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
