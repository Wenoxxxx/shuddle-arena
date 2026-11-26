import { Button } from '../ui/Button';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import arenaLogo from '../../assets/sa-new-logo-transparent.svg';
import arenaLogoWhite from '../../assets/sa-new-logo-transparent-white.svg';
import { Moon, Sun } from 'lucide-react';

const navItems = [
  // Rooted at "/" so the links still work from other landing pages such as /tournaments/:sport.
  { label: 'Services', href: '/#services' },
  { label: 'Tournaments', href: '/#tournaments' },
  { label: 'Location', href: '/#locations' },
];

// Probe line in the middle of the 60px bar: the tone flips as a section's edge passes under it.
const PROBE_Y = 30;

export default function LandingHeader({ theme = 'light', onToggleTheme = () => {} }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [overDark, setOverDark] = useState(false);
  const { pathname } = useLocation();

  // Sections with dark backgrounds opt in with data-nav-tone="dark"; the transparent bar switches to light ink over them.
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      setOverDark([...document.querySelectorAll('[data-nav-tone="dark"]')].some((section) => {
        const { top, bottom } = section.getBoundingClientRect();
        return top <= PROBE_Y && bottom > PROBE_Y;
      }));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [pathname]);

  const themeToggle = (
    <button type="button" className="arena-theme-toggle" onClick={onToggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={theme === 'dark'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );

  return (
    <header className="arena-header" data-tone={overDark ? 'dark' : undefined}>
      <div className="arena-header-bar">
      <div className="arena-container">
        <div className="arena-header-inner">
          {/* Router ignores a link to the current page, so on "/" scroll back to the hero by hand. */}
          <Link to="/" id="header-logo-link" onClick={() => {
            setIsMenuOpen(false);
            if (pathname === '/') document.getElementById('home')?.scrollIntoView();
          }}>
            <img src={theme === 'dark' || overDark ? arenaLogoWhite : arenaLogo} alt="Shuddle Arena" className="arena-header-logo" />
          </Link>

          <nav aria-label="Main navigation" className="arena-desktop-nav hidden">
            {navItems.map((item) => (
              <a key={item.label} href={item.href} className="arena-nav-link">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="arena-header-actions hidden">
            {themeToggle}
            <Button nativeButton={false} render={<Link role="link" to="/auth/login" />} variant="ghost" size="sm" id="header-signin-link" className="arena-login-link">
              Sign in
            </Button>
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="default" size="sm" id="header-signup-link" className="arena-signup-link">
              Sign Up
            </Button>
          </div>

          <div className="arena-mobile-actions flex items-center gap-2">
            {themeToggle}
            <Button variant="ghost" size="icon"
              onClick={() => setIsMenuOpen((v) => !v)}
              aria-expanded={isMenuOpen}
              aria-controls="landing-mobile-navigation"
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              className="arena-menu-toggle"
            >
              {isMenuOpen ? (
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </Button>
          </div>
        </div>
      </div>
      </div>

      {isMenuOpen && (
        <div className="arena-mobile-menu">
          <nav aria-label="Mobile navigation" id="landing-mobile-navigation" className="arena-container flex flex-col gap-1">
            {navItems.map((item) => (
              <a key={item.label} href={item.href} onClick={() => setIsMenuOpen(false)} className="font-medium text-brand-text">
                {item.label}
              </a>
            ))}
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="default" size="sm" onClick={() => setIsMenuOpen(false)} className="arena-signup-link mt-2 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold">
              Book a court
            </Button>
          </nav>
        </div>
      )}
    </header>
  );
}
