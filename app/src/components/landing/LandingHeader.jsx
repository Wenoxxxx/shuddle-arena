import { Button } from '../ui/Button';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import arenaLogo from '../../assets/sa-logo-transparent.svg';
import arenaLogoWhite from '../../assets/sa-logo-transparent-white.svg';
import { Moon, Sun } from 'lucide-react';

const navItems = [
  { label: 'Home', href: '#home' },
  { label: 'About', href: '#about' },
  { label: 'Services', href: '#services' },
  { label: 'Locations', href: '#locations' },

];

export default function LandingHeader({ theme = 'light', onToggleTheme = () => {} }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const themeToggle = (
    <button type="button" className="arena-theme-toggle" onClick={onToggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={theme === 'dark'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );

  return (
    <header className="arena-header">
      <div className="arena-container">
        <div className="arena-header-inner">
          <Link to="/" id="header-logo-link" onClick={() => setIsMenuOpen(false)}>
            <img src={theme === 'dark' ? arenaLogoWhite : arenaLogo} alt="Shuddle Arena" className="arena-header-logo" />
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
              Login
            </Button>
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="default" size="sm" id="header-signup-link" className="arena-signup-link">
              Sign Up
              <svg className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Button>
          </div>

          <div className="arena-mobile-actions flex items-center gap-2">
            {themeToggle}
            <Button nativeButton={false} render={<Link role="link" to="/auth/login" />} variant="ghost" size="sm" id="mobile-signin-link" className="arena-login-link inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-brand-accent">
              Login
            </Button>
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="default" size="sm" id="mobile-signup-link" className="arena-signup-link inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold text-white">
              Sign Up
            </Button>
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

      {isMenuOpen && (
        <div className="arena-mobile-menu border-t border-gray-200/60 bg-brand-bg/95 backdrop-blur-lg">
          <nav aria-label="Mobile navigation" id="landing-mobile-navigation" className="arena-container flex flex-col gap-1">
            {navItems.map((item) => (
              <a key={item.label} href={item.href} onClick={() => setIsMenuOpen(false)} className="rounded-2xl px-4 py-2.5 text-sm font-medium text-brand-text hover:bg-brand-nav-hover">
                {item.label}
              </a>
            ))}
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="default" size="sm" onClick={() => setIsMenuOpen(false)} className="arena-signup-link mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-4 py-3 text-sm font-semibold text-white hover:bg-[#094d12]">
              Book a Court
            </Button>
          </nav>
        </div>
      )}
    </header>
  );
}
