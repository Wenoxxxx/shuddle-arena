import { Link } from 'react-router-dom';

export default function LandingFooter() {
  return (
    <footer className="bg-[#050505] text-white pt-12 pb-8 border-t border-gray-800 overflow-hidden">
      {/* Newsletter row like reference */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-10">
        <div className="flex flex-col gap-5 rounded-3xl border border-white/10 bg-white/5 p-6 sm:p-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-brand-accent">Stay ahead of the game</p>
            <p className="mt-2 font-display text-xl sm:text-2xl font-bold">Court drops, tournaments, and ranking news.</p>
          </div>
          <form className="flex flex-col sm:flex-row w-full max-w-md gap-3" onSubmit={(e) => e.preventDefault()}>
            <input
              type="email"
              required
              placeholder="you@example.com"
              aria-label="Email address"
              className="h-12 min-w-0 flex-1 rounded-full border border-white/15 bg-white/10 px-5 text-sm text-white placeholder:text-gray-500 focus:border-brand-accent focus:outline-none"
            />
            <button type="submit" className="h-12 shrink-0 rounded-full bg-brand-accent px-6 text-sm font-bold text-white hover:bg-[#094d12] transition-colors">
              Sign up
            </button>
          </form>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="col-span-1 md:col-span-2">
          <span className="font-display text-3xl text-brand-accent font-bold tracking-wide">Shuddle Arena</span>
          <p className="text-gray-400 mt-4 text-sm max-w-sm leading-relaxed">
            The ultimate platform for badminton enthusiasts. Book courts, organize tournaments, and track your rankings seamlessly.
          </p>
        </div>
        <div>
          <h4 className="font-display text-lg mb-4 text-white">Platform</h4>
          <ul className="space-y-2 text-sm text-gray-400">
            <li><a href="#" className="hover:text-brand-accent transition-colors">Find a Court</a></li>
            <li><a href="#" className="hover:text-brand-accent transition-colors">Tournaments</a></li>
            <li><a href="#" className="hover:text-brand-accent transition-colors">Leaderboards</a></li>
            <li><a href="#" className="hover:text-brand-accent transition-colors">Pricing</a></li>
          </ul>
        </div>
        <div>
          <h4 className="font-display text-lg mb-4 text-white">Account</h4>
          <ul className="space-y-2 text-sm text-gray-400">
            <li><Link to="/auth/signup" id="footer-signup-link" className="hover:text-brand-accent transition-colors">Sign Up</Link></li>
            <li><Link to="/auth/login" id="footer-login-link" className="hover:text-brand-accent transition-colors">Sign In</Link></li>
            <li><a href="#" className="hover:text-brand-accent transition-colors">Privacy Policy</a></li>
            <li><a href="#" className="hover:text-brand-accent transition-colors">Terms of Service</a></li>
            <li><a href="#" className="hover:text-brand-accent transition-colors">Contact Support</a></li>
          </ul>
        </div>
      </div>

      {/* Giant wordmark */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10" aria-hidden="true">
        <p className="font-display font-extrabold uppercase leading-none tracking-tight text-white/[0.07] text-[10vw] md:text-[5rem] whitespace-nowrap text-center select-none">
          Shuddle Arena
        </p>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 pt-8 border-t border-gray-800 text-center text-sm text-gray-500">
        &copy; {new Date().getFullYear()} Shuddle Arena. All rights reserved.
      </div>
    </footer>
  );
}
