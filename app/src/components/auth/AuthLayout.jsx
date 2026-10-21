import { Link } from 'react-router-dom';
import { ArrowLeft, Hexagon, Moon, Sun } from 'lucide-react';
import { useSidebarTheme } from '../../hooks/use-sidebar-theme';
import './auth.css';

/**
 * Render the shared responsive auth shell.
 * @param {{mode: 'login' | 'signup', children: import('react').ReactNode}} props - Page variant and form content.
 * @returns {import('react').ReactElement} Split desktop layout or a single mobile panel; does not throw intentionally.
 */
export default function AuthLayout({ mode, children }) {
  const isLogin = mode === 'login';
  const { theme, toggleTheme } = useSidebarTheme();

  return (
    <main className={`auth-page auth-page-${mode}`} data-theme={theme}>
      <div className="auth-shell">
      <aside className="auth-brand" aria-label="Shuddle Arena">
        <Link to="/" className="auth-wordmark"><Hexagon size={18} strokeWidth={2.5} />Shuddle Arena</Link>
        <div className="auth-brand-copy">
          <p className="auth-eyebrow">{isLogin ? 'Your court is calling' : 'Join us on the court'} <span aria-hidden="true">✦</span></p>
          <h2>{isLogin ? 'Your next game awaits' : 'Start your journey'}</h2>
          <p>{isLogin ? 'Your courts, your people, your game. All in one place.' : 'Follow these simple steps to get your game started.'}</p>
          <ol className="auth-journey">
            {(isLogin ? ['Sign in to your account', 'Find your perfect court', 'Get together and play'] : ['Choose your account', 'Set up your profile', 'Find your next game']).map((label, index) => (
              <li key={label}><span className="auth-journey-number">{index + 1}</span><span>{label}</span></li>
            ))}
          </ol>
        </div>
      </aside>
      <section className="auth-panel" aria-label={isLogin ? 'Sign in' : 'Create an account'}>
        <header className="auth-topbar">
           <Link to="/" className="auth-home"><ArrowLeft size={16} /><span>Home</span></Link>
           <Link to="/" className="auth-mobile-brand">Shuddle Arena</Link>
           <button type="button" className="auth-theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={theme === 'dark'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
             {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
           </button>
        </header>
        <div className="auth-form-viewport">
          <div className="auth-content">
            {children}
            <p className="auth-switch-copy">
              {isLogin ? 'New to Shuddle Arena? ' : 'Already have an account? '}
              <Link to={isLogin ? '/auth/signup' : '/auth/login'} className="auth-switch">{isLogin ? 'Create account' : 'Sign in'}</Link>
            </p>
            <div className="auth-footer-note"><span />Made for the love of the game<span /></div>
          </div>
        </div>
      </section>
      </div>
    </main>
  );
}
