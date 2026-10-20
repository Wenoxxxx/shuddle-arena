import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

export default function LandingFooter() {
  return (
    <footer className="arena-footer">
      <div className="arena-container">
        <div className="arena-footer-top">
          <div className="arena-footer-intro"><p className="arena-eyebrow">Keep the game going</p><h2>See you on<br />the court.</h2></div>
          <nav aria-label="Explore Shuddle Arena"><h3>Explore</h3><a href="#services">Our services</a><a href="#locations">Find a court</a><Link to="/auth/login">Tournaments <ArrowUpRight size={14} aria-hidden="true" /></Link></nav>
          <nav aria-label="Join Shuddle Arena"><h3>Join in</h3><Link to="/auth/signup" id="footer-signup-link">Create an account <ArrowUpRight size={14} aria-hidden="true" /></Link><Link to="/auth/login" id="footer-login-link">Sign in</Link><a href="#about">About Shuddle</a></nav>
        </div>
        <p className="arena-footer-wordmark" aria-hidden="true"><span>Shuddle</span><span>Arena</span></p>
        <div className="arena-footer-bottom"><span>&copy; {new Date().getFullYear()} AAGO SYSTEMS</span><span>Badminton. Pickleball. Community.</span><a href="#home">Back to top</a></div>
      </div>
    </footer>
  );
}
