import { Link } from 'react-router-dom';

export default function LandingFooter() {
  return (
    <footer className="bg-[#050505] text-white py-16 border-t border-gray-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-4 gap-12">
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-12 pt-8 border-t border-gray-800 text-center text-sm text-gray-500">
        &copy; {new Date().getFullYear()} Shuddle Arena. All rights reserved.
      </div>
    </footer>
  );
}

