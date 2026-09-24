import { useState } from 'react';
import { Link } from 'react-router-dom';
import Logo from '../ui/Logo';

const navItems = [
  { label: 'Home', href: '#home' },
  { label: 'Services', href: '#services' },
  { label: 'Locations', href: '#locations' },
  { label: 'About', href: '#about' },
];

export default function LandingHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <header className="arena-header sticky top-0 z-50 bg-brand-bg/80 backdrop-blur-lg border-b border-gray-200/50 transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="arena-header-inner flex justify-between items-center gap-4 h-16">
          <Link to="/" id="header-logo-link" onClick={() => setIsMenuOpen(false)}>
            <Logo />
          </Link>

          <nav className="arena-desktop-nav hidden items-center gap-1">
            {navItems.map((item) => (
              <a key={item.label} href={item.href} className="text-brand-text hover:bg-brand-nav-hover hover:text-brand-text px-3 py-2 rounded-full text-sm font-medium transition-colors duration-150">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="arena-header-actions hidden items-center gap-2">
            <Link to="/auth/login" id="header-signin-link" className="arena-login-link rounded-full px-3 py-2 text-sm font-medium text-brand-text transition-colors duration-150 hover:bg-brand-nav-hover hover:text-brand-accent">
              Login
            </Link>
            <Link to="/auth/signup" id="header-signup-link" className="arena-signup-link inline-flex items-center gap-2 rounded-full bg-brand-accent text-white px-4 py-2.5 text-sm font-medium hover:opacity-90">
              Sign Up
              <svg className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Link>
          </div>

          <div className="arena-mobile-actions flex items-center gap-2">
            <Link to="/auth/login" id="mobile-signin-link" className="arena-login-link inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-brand-accent">
              Login
            </Link>
            <Link to="/auth/signup" id="mobile-signup-link" className="arena-signup-link inline-flex min-h-10 items-center rounded-full px-3 text-xs font-semibold text-white">
              Sign Up
            </Link>
            <button
              onClick={() => setIsMenuOpen((v) => !v)}
              aria-expanded={isMenuOpen}
              aria-controls="landing-mobile-navigation"
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              className="min-h-10 min-w-10 p-2 rounded-md text-brand-text hover:bg-brand-nav-hover transition-colors duration-150"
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
            </button>
          </div>
        </div>
      </div>

      {isMenuOpen && (
        <div className="arena-mobile-menu border-t border-gray-200/60 bg-brand-bg/95 backdrop-blur-lg">
          <nav id="landing-mobile-navigation" className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-1">
            {navItems.map((item) => (
              <a key={item.label} href={item.href} onClick={() => setIsMenuOpen(false)} className="rounded-2xl px-4 py-2.5 text-sm font-medium text-brand-text hover:bg-brand-nav-hover">
                {item.label}
              </a>
            ))}
            <Link to="/auth/signup" onClick={() => setIsMenuOpen(false)} className="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-4 py-3 text-sm font-semibold text-white hover:bg-[#094d12]">
              Book a Court
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
