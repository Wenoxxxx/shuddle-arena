import { Button } from '../../components/ui/Button';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import Services from './Services';
import Watch from './Watch';
import CourtMap from '../../components/landing/CourtMap';
import HeroHeadline from '../../components/landing/HeroHeadline';
import HeroArt from '../../components/landing/HeroArt';

// One span per word so the scroll reveal fills whole words, never partial letters.
const MANIFESTO_WORDS = 'Every booking confirmed, every rally counted. Shuddle Arena puts court reservations, tournament draws and live scoring in one place, so players spend less time arranging games and more time playing them.'.split(' ');

export default function Home() {
  return (
    <div className="arena-home">
      <section id="home" className="arena-hero" data-nav-tone="dark">
        <HeroArt />
        <div className="arena-container arena-hero-content">
          <HeroHeadline />
          <div className="arena-hero-summary">
            <p>Reserve badminton and pickleball courts, join tournaments and follow live scores at Shuddle Arena, Malaybalay City.</p>
            <div className="arena-hero-actions">
              <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} id="hero-book-court-btn" className="arena-cta">Book a court</Button>
              <Button nativeButton={false} render={<Link role="link" to="/auth/login" />} className="arena-cta arena-cta-ghost">Sign in</Button>
            </div>
          </div>
        </div>
      </section>
      <section className="arena-manifesto" aria-label="About Shuddle Arena">
        {/* The pin wrapper holds the text on screen while the taller section scrolls past (see landing.css). */}
        <div className="arena-manifesto-pin">
          <div className="arena-container">
            <p className="arena-eyebrow">Book. Play. Compete.</p>
            <p className="arena-manifesto-text" style={{ '--n': MANIFESTO_WORDS.length }}>
              {MANIFESTO_WORDS.map((word, i) => <Fragment key={i}>{i > 0 && ' '}<span style={{ '--i': i }}>{word}</span></Fragment>)}
            </p>
          </div>
        </div>
      </section>
      <Services />
      <Watch />
      <CourtMap />
    </div>
  );
}
