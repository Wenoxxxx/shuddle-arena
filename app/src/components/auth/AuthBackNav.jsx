import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Home } from 'lucide-react';

export default function AuthBackNav() {
  const navigate = useNavigate();

  const handleBack = () => {
    // Smart back: previous page when history exists, landing otherwise.
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/', { replace: true });
    }
  };

  return (
    <div className="mb-6 flex items-center justify-between">
      <button
        id="auth-back-btn"
        type="button"
        onClick={handleBack}
        className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-brand-text transition-colors duration-150 hover:border-brand-accent/40 hover:bg-brand-nav-hover hover:text-brand-accent"
      >
        <ArrowLeft size={16} />
        Back
      </button>
      <Link
        to="/"
        id="back-to-home-link"
        className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-brand-text-mute transition-colors duration-150 hover:bg-brand-nav-hover hover:text-brand-accent"
      >
        <Home size={16} />
        Home
      </Link>
    </div>
  );
}
