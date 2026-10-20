import { Button } from '../../components/ui/Button';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, Trophy, ChartNoAxesCombined } from 'lucide-react';

const features = [
  { title: 'Make time for play.', description: 'Find available courts, book your next session, and spend more time doing what you love.', details: 'Court booking / Live availability', action: 'Find your next court', to: '/auth/signup', Icon: CalendarDays },
  { title: 'Bring the competition.', description: 'Bring your community together with seamless registrations, tournament brackets, and live scoring.', details: 'Tournaments / Live scoring / Rankings', action: 'Explore tournaments', to: '/auth/login', Icon: Trophy },
  { title: 'Grow your home court.', description: 'Keep your courts moving with smart scheduling, staff management, and clear revenue insights.', details: 'Smart scheduling / Owner analytics', action: 'Join the community', to: '/auth/signup', Icon: ChartNoAxesCombined },
];

export default function Services() {
  return (
    <section id="services" className="arena-services">
      <div className="arena-container">
        <div className="arena-section-heading"><p className="arena-eyebrow">02 / Your game, supported</p><h2>One arena.<br /><span>More possibilities.</span></h2></div>
        <div className="arena-feature-grid">
          {features.map(({ title, description, details, action, to, Icon }) => (
            <article key={title} className="arena-feature">
              <div className="arena-feature-art" aria-hidden="true"><Icon strokeWidth={2.2} /></div>
              <div className="arena-feature-content">
                <h3>{title}</h3>
                <p className="arena-feature-description">{description}</p>
                <ul className="arena-feature-details" aria-label="Features">
                  {details.split(' / ').map((detail) => <li key={detail}>{detail}</li>)}
                </ul>
                <Button nativeButton={false} render={<Link role="link" to={to} />} variant="link" className="arena-text-link">{action}<ArrowUpRight size={20} /></Button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
