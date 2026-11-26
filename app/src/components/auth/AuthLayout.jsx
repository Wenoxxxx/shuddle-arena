import { Link } from 'react-router-dom';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { Button } from '../ui/Button';
import { useSidebarTheme } from '../../hooks/use-sidebar-theme';
import arenaLogoWhite from '../../assets/sa-new-logo-transparent-white.svg';
import './auth.css';

/**
 * Render the shared responsive auth shell.
 * @param {{mode: 'login' | 'signup' | 'forgot' | 'reset', children: import('react').ReactNode}} props - Page variant and form content.
 * @returns {import('react').ReactElement} Split desktop layout or a single mobile panel; does not throw intentionally.
 */
export default function AuthLayout({ mode, children }) {
  const isLogin = mode === 'login';
  const isRecovery = mode === 'forgot' || mode === 'reset';
  const { theme, toggleTheme } = useSidebarTheme();

  return (
    <main className={`auth-page auth-page-${mode}`} data-theme={theme}>
      <div className="auth-shell">
      <aside className="auth-brand" aria-label="Shuddle Arena">
        <Link to="/" className="auth-wordmark" aria-label="Shuddle Arena home"><img src={arenaLogoWhite} alt="" /></Link>
        <div className="auth-brand-copy">
          <p className="auth-eyebrow">{isRecovery ? 'Back in the game' : isLogin ? 'Your court is calling' : 'Join us on the court'}</p>
          <h2>{isRecovery ? 'See you on court.' : isLogin ? 'Your next game awaits.' : 'The court is yours.'}</h2>
          <p>{isRecovery ? 'A fresh start is only a moment away.' : isLogin ? 'Pick up where you left off.' : 'A place to play, connect, and belong.'}</p>
        </div>
      </aside>
      <section className="auth-panel" aria-label={mode === 'forgot' ? 'Request password reset' : mode === 'reset' ? 'Set new password' : isLogin ? 'Sign in' : 'Create an account'}>
        <header className="auth-topbar">
           <Button nativeButton={false} render={<Link to="/" />} variant="ghost" className="auth-home"><ArrowLeft size={16} /><span>Home</span></Button>
           <Button type="button" variant="ghost" size="icon" className="auth-theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={theme === 'dark'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
             {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
           </Button>
        </header>
        <div className="auth-form-viewport">
          <div className="auth-content">
            {children}
            {!isRecovery && <p className="auth-switch-copy">
              {isLogin ? 'New to Shuddle Arena? ' : 'Already have an account? '}
              <Link to={isLogin ? '/auth/signup' : '/auth/login'} className="auth-switch">{isLogin ? 'Create account' : 'Sign in'}</Link>
            </p>}
          </div>
        </div>
      </section>
      </div>
    </main>
  );
}
