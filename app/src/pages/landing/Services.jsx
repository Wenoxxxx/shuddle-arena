import { Button } from '../../components/ui/Button';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, Trophy, ChartNoAxesCombined } from 'lucide-react';

const features = [
  { title: 'Make time for play.', label: 'For players', description: 'Find available courts, book your next session, and spend more time doing what you love.', details: 'Court booking / Live availability', action: 'Find your next court', to: '/auth/signup', Icon: CalendarDays },
  { title: 'Bring the competition.', label: 'For organizers', description: 'Bring your community together with seamless registrations, tournament brackets, and live scoring.', details: 'Tournaments / Live scoring / Rankings', action: 'Explore tournaments', to: '/auth/login', Icon: Trophy },
  { title: 'Grow your home court.', label: 'For court owners', description: 'Keep your courts moving with smart scheduling, staff management, and clear revenue insights.', details: 'Smart scheduling / Owner analytics', action: 'Join the community', to: '/auth/signup', Icon: ChartNoAxesCombined },
];

export default function Services() {
  return (
    <section id="services" className="arena-services">
      <div className="arena-container">
        <div className="arena-section-heading"><p className="arena-eyebrow">02 / Your game, supported</p><h2>One arena.<br />More possibilities.</h2></div>
        <div className="arena-feature-grid">
          {features.map(({ title, label, description, details, action, to, Icon }, index) => (
            <article key={title} className="arena-feature">
              <div className={`arena-feature-art arena-feature-art-${index + 1}`} aria-hidden="true"><span className="arena-feature-number">0{index + 1}</span><Icon strokeWidth={2.2} /><span className="arena-art-label">{label}</span></div>
              <p className="arena-eyebrow">{label}</p><h3>{title}</h3><p className="arena-feature-description">{description}</p><p className="arena-feature-details">{details}</p>
              <Button nativeButton={false} render={<Link role="link" to={to} />} variant="link" className="arena-text-link">{action}<ArrowUpRight size={20} /></Button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
