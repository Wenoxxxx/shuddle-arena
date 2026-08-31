import { Link } from 'react-router-dom';
import Logo from '../ui/Logo';
import Button from '../ui/Button';

export default function LandingHeader() {
  return (
    <header className="sticky top-0 z-50 bg-brand-bg/80 backdrop-blur-lg border-b border-gray-200/50 transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-20">
          {/* Logo → home */}
          <Link to="/" id="header-logo-link">
            <Logo />
          </Link>
          
          {/* Desktop Nav */}
          <nav className="hidden md:flex space-x-2">
            <a href="#home" className="text-brand-text hover:bg-brand-nav-hover hover:text-brand-text px-4 py-2.5 rounded-full text-sm font-medium transition-all duration-300">Home</a>
            <a href="#services" className="text-brand-text hover:bg-brand-nav-hover hover:text-brand-text px-4 py-2.5 rounded-full text-sm font-medium transition-all duration-300">Services</a>
            <a href="#about" className="text-brand-text hover:bg-brand-nav-hover hover:text-brand-text px-4 py-2.5 rounded-full text-sm font-medium transition-all duration-300">About</a>
          </nav>
          
          {/* CTA */}
          <div className="hidden md:flex items-center gap-3">
            <Link
              to="/auth/login"
              id="header-signin-link"
              className="rounded-full px-4 py-2.5 text-sm font-medium text-brand-text transition-all duration-300 hover:bg-brand-nav-hover hover:text-brand-accent"
            >
              Sign in
            </Link>
            <Link to="/auth/signup" id="header-signup-link">
              <Button className="rounded-full bg-brand-accent text-white hover:bg-[#094d12] shadow-sm">Get Started</Button>
            </Link>
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden flex items-center gap-2">
            <Link
              to="/auth/login"
              id="mobile-signin-link"
              className="text-sm font-medium text-brand-accent hover:underline"
            >
              Sign in
            </Link>
            <button className="p-2 rounded-md text-brand-text hover:bg-brand-nav-hover">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
