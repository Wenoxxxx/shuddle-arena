import { Link } from 'react-router-dom';
import { Button } from '../ui/Button';

export default function LandingFooter() {
  return (
    <footer className="arena-footer">
      <div className="arena-container">
        <div className="arena-footer-cta">
          <h2>See you on the court.</h2>
          <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} id="footer-signup-link" className="arena-cta arena-cta-solid">Create an account</Button>
        </div>
        <div className="arena-footer-bottom">
          <span>&copy; {new Date().getFullYear()} AAGO Systems</span>
          <nav aria-label="Footer">
            <Link to="/auth/login" id="footer-login-link">Sign in</Link>
            <a href="/#locations">Location</a>
            <a href="#home">Back to top</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
