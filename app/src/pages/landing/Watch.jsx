import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { WATCH_SPORTS } from './watch-sports';

/**
 * Top-down court line art at true proportions, one per sport, so each card shows the court it is about.
 * Badminton: 13.4 x 6.1 m (1 unit = 0.1 m). Pickleball: 44 x 20 ft (1 unit = 0.1 ft).
 */
const COURTS = {
  badminton: {
    viewBox: '0 0 134 61',
    lines: [
      'M0 4.6H134', 'M0 56.4H134', // singles sidelines
      'M7.6 0V61', 'M126.4 0V61', // doubles long service lines, 0.76 m from the back
      'M47.2 0V61', 'M86.8 0V61', // short service lines, 1.98 m from the net
      'M0 30.5H47.2', 'M86.8 30.5H134', // centre lines
    ],
    net: 67,
  },
  pickleball: {
    viewBox: '0 0 440 200',
    lines: [
      'M150 0V200', 'M290 0V200', // non-volley zone (kitchen), 7 ft from the net
      'M0 100H150', 'M290 100H440', // centre lines
    ],
    net: 220,
  },
};

function CourtArt({ sport }) {
  const court = COURTS[sport];
  if (!court) return null;
  const [, , width, height] = court.viewBox.split(' ').map(Number);
  return (
    <svg className="arena-watch-court" viewBox={court.viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <rect x="0" y="0" width={width} height={height} />
      {court.lines.map(line => <path key={line} d={line} />)}
      <path className="arena-watch-net" d={`M${court.net} 0V${height}`} />
    </svg>
  );
}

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
              <CourtArt sport={slug} />
              <span className="arena-watch-go">View as guest <ArrowRight size={18} aria-hidden="true" /></span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
