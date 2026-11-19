import { Button } from '../../components/ui/Button';
import { Link } from 'react-router-dom';
import Services from './Services';
import CourtMap from '../../components/landing/CourtMap';
import HeroHeadline from '../../components/landing/HeroHeadline';

export default function Home() {
  return (
    <div className="arena-home">
      <section id="home" className="arena-hero">
        <div className="arena-container arena-hero-content">
          <HeroHeadline />
          <p>Reserve badminton and pickleball courts, join tournaments and follow live scores at Shuddle Arena, Malaybalay City.</p>
          <div className="arena-hero-actions">
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} id="hero-book-court-btn" className="arena-cta">Book a court</Button>
            <Button nativeButton={false} render={<Link role="link" to="/auth/login" />} className="arena-cta arena-cta-ghost">Sign in</Button>
          </div>
        </div>
      </section>
      <Services />
      <CourtMap />
    </div>
  );
}
