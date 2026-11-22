import { Link } from 'react-router-dom';
import { Button } from '../ui/Button';

export default function LandingFooter() {
  return (
    <footer className="arena-footer">
      <div className="arena-container">
        <div className="arena-footer-cta">
          {/* Three copies so the strip always covers the width while it slides by one copy per loop. */}
          <p className="arena-footer-mark" aria-hidden="true"><span>Shuddle Arena</span><span>Shuddle Arena</span><span>Shuddle Arena</span></p>
          <h2>See you on the court.</h2>
          <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} id="footer-signup-link" className="arena-cta arena-cta-solid">Create an account</Button>
        </div>
        <div className="arena-footer-bottom">
          <span>&copy; {new Date().getFullYear()} AAGO Systems</span>
          <nav aria-label="Footer">
            <Link to="/auth/login" id="footer-login-link">Sign in</Link>
            <Link to="/legal/terms">Terms of Service</Link>
            <Link to="/legal/privacy">Privacy Policy</Link>
            {/* Router links so guest pages go home without a reload; LandingLayouts scrolls to the hash. */}
            <Link to="/#locations">Location</Link>
            <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>Back to top</button>
          </nav>
        </div>
      </div>
    </footer>
  );
}
