import { useState } from 'react';
import { Link } from 'react-router-dom';
import Logo from '../ui/Logo';
import Button from '../ui/Button';

const navItems = [
  { label: 'Home', href: '#home' },
  { label: 'Services', href: '#services' },
  { label: 'Locations', href: '#locations' },
  { label: 'About', href: '#about' },
];

export default function LandingHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 bg-brand-bg/80 backdrop-blur-lg border-b border-gray-200/50 transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center gap-4 h-16">
          {/* Logo → home */}
          <Link to="/" id="header-logo-link" onClick={() => setIsMenuOpen(false)}>
            <Logo />
          </Link>

          {/* Desktop Nav — pill group like reference */}
          <nav className="hidden lg:flex items-center gap-1 rounded-full border border-brand-text/10 bg-white/60 p-1.5">
            {navItems.map((item) => (
              <a key={item.label} href={item.href} className="text-brand-text hover:bg-brand-nav-hover hover:text-brand-text px-4 py-2 rounded-full text-sm font-medium transition-colors duration-150">
                {item.label}
              </a>
            ))}
          </nav>

          {/* CTA */}
          <div className="hidden lg:flex items-center gap-3">
            <Link
              to="/auth/login"
              id="header-signin-link"
              className="rounded-full px-4 py-2.5 text-sm font-medium text-brand-text transition-colors duration-150 hover:bg-brand-nav-hover hover:text-brand-accent"
            >
              Sign in
            </Link>
            <Link to="/auth/signup" id="header-signup-link">
              <Button className="group rounded-full bg-brand-accent text-white hover:bg-[#094d12] shadow-sm px-5 transition-colors duration-150">
                Book a Court
                <svg className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </Button>
            </Link>
          </div>

          {/* Mobile */}
          <div className="lg:hidden flex items-center gap-2">
            <Link
              to="/auth/login"
              id="mobile-signin-link"
              className="text-sm font-medium text-brand-accent hover:underline transition-colors duration-150"
            >
              Sign in
            </Link>
            <button
              onClick={() => setIsMenuOpen((v) => !v)}
              aria-expanded={isMenuOpen}
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              className="p-2 rounded-md text-brand-text hover:bg-brand-nav-hover transition-colors duration-150"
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

      {/* Mobile dropdown */}
      {isMenuOpen && (
        <div className="lg:hidden border-t border-gray-200/60 bg-brand-bg/95 backdrop-blur-lg">
          <nav className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col gap-1">
            {navItems.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setIsMenuOpen(false)}
                className="rounded-2xl px-4 py-2.5 text-sm font-medium text-brand-text hover:bg-brand-nav-hover"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/auth/signup"
              onClick={() => setIsMenuOpen(false)}
              className="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-4 py-3 text-sm font-semibold text-white hover:bg-[#094d12]"
            >
              Book a Court
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
