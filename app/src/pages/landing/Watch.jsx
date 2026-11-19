import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { WATCH_SPORTS } from './watch-sports';

export default function Watch() {
  return (
    <section id="tournaments" className="arena-watch">
      <div className="arena-container">
        <h2>Follow the action, no account needed.</h2>
        <p className="arena-watch-lead">Check tournament standings and brackets as a guest. Viewing is open to everyone; sign in only when you want to join.</p>
        <div className="arena-watch-grid">
          {Object.entries(WATCH_SPORTS).map(([slug, label]) => (
            <Link key={slug} to={`/tournaments/${slug}`} className="arena-watch-card">
              <h3>{label}</h3>
              <p>Standings, brackets and results</p>
              <span className="arena-watch-go">View as guest <ArrowRight size={18} aria-hidden="true" /></span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
