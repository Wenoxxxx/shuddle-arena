import { Button } from '../../components/ui/Button';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import Services from './Services';
import About from './About';
import CourtMap from '../../components/landing/CourtMap';

export default function Home() {
  return (
    <div className="arena-home">
      <section id="home" className="arena-hero">
        <div className="arena-container arena-hero-content">
          <p className="arena-eyebrow">Your badminton and pickleball community</p>
          <h1 className="arena-hero-title">More play. More connection. More game.</h1>
          <div className="arena-hero-bottom">
            <p>Good games start here. Find your court, bring your people, and make every match count.</p>
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="secondary" id="hero-book-court-btn" className="arena-button arena-button-light">Book a Court <ArrowUpRight size={20} /></Button>
          </div>
          <div className="arena-hero-auth">
            <Link to="/auth/login" className="arena-hero-auth-login">Login</Link>
            <Link to="/auth/signup" className="arena-hero-auth-signup">Sign Up <ArrowUpRight size={18} aria-hidden="true" /></Link>
          </div>
        </div>
        <span className="arena-hero-caption">Find your court. Find your community.</span>
        <div className="arena-announcement">
          <span>A place for players, organizers and court owners.</span>
          <a href="#about">Explore the arena</a>
        </div>
      </section>
      <section id="about" className="arena-intro arena-container">
        <p className="arena-eyebrow">Who we are</p>
        <div>
          <h2>Connected by the court. United by the game.</h2>
          <div className="arena-intro-detail">
            <p>Shuddle Arena brings players, tournament organizers, and court owners together. From your first rally to your next title, we make it easier to play, compete, and grow.</p>
            <a href="#services" className="arena-text-link">Get to know Shuddle</a>
          </div>
        </div>
      </section>
      <Services /><CourtMap /><About />
    </div>
  );
}
