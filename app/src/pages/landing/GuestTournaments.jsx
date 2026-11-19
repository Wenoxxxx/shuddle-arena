import { Navigate, useParams } from 'react-router-dom';
import { WATCH_SPORTS } from './watch-sports';

// shortcut: placeholder only; every tournament API still requires sign-in (context FR section 12), so wire this to a public read-only endpoint once guest access is approved.
export default function GuestTournaments() {
  const { sport } = useParams();
  const label = WATCH_SPORTS[sport];
  if (!label) return <Navigate to="/" replace />;

  return (
    <section className="arena-guest">
      <div className="arena-container">
        <p className="arena-guest-tag">Guest view</p>
        <h1>{label} tournaments</h1>
        <p>Standings and brackets will appear here soon. You can browse them without an account.</p>
        {/* Plain anchor: router Links do not scroll to a hash. */}
        <a href="/#tournaments" className="arena-guest-back">Back to home</a>
      </div>
    </section>
  );
}
