import { Button } from '../../components/ui/Button';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUpRight } from 'lucide-react';
import Services from './Services';
import About from './About';
import CourtMap from '../../components/landing/CourtMap';

export default function Home() {
  return (
    <div className="arena-home">
      <section id="home" className="arena-hero">
        <div className="arena-court-art" aria-hidden="true">
          <svg viewBox="0 0 1000 900" fill="none" preserveAspectRatio="xMidYMid slice">
            <g transform="translate(530 440) rotate(-28) translate(-400 -440)" stroke="currentColor">
              <path d="M80 0H720V880H80Z M120 0V880 M680 0V880 M80 80H720 M80 800H720 M80 330H720 M80 550H720 M400 0V330 M400 550V880" strokeWidth="3" />
              <path d="M20 440H780" strokeWidth="8" /><path d="M20 451H780" strokeWidth="1" strokeDasharray="3 5" />
              <circle cx="530" cy="660" r="95" strokeWidth="2" /><circle cx="530" cy="660" r="85" strokeWidth="1" />
              <path d="M530 755V885" strokeWidth="12" />
              <path d="M450 625H610 M445 645H615 M445 665H615 M450 685H610 M465 705H595 M470 590V730 M490 580V740 M510 577V743 M530 577V743 M550 577V743 M570 580V740 M590 590V730" opacity=".5" />
            </g>
          </svg>
        </div>
        <div className="arena-container arena-hero-content">
          <p className="arena-eyebrow">Your badminton & pickleball community</p>
          <h1>More play.<br />More connection.<br /><span>More game.</span></h1>
          <div className="arena-hero-bottom">
            <p>Good games start here. Find your court, bring your people, and make every match count.</p>
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="secondary" id="hero-book-court-btn" className="arena-button arena-button-light">Book a Court <ArrowUpRight size={20} /></Button>
          </div>
        </div>
        <a className="arena-hero-scroll" href="#about" aria-label="Discover Shuddle Arena"><ArrowDown size={20} /></a>
        <span className="arena-hero-caption">Find your court. Find your community.</span>
      </section>
      <div className="arena-announcement arena-container">
        <span><span className="arena-dot" /> A place for players, organizers & court owners.</span>
        <a href="#services">Explore the arena <ArrowUpRight size={18} /></a>
      </div>
      <section id="about" className="arena-intro arena-container">
        <p className="arena-eyebrow">01 / Who we are</p>
        <div>
          <h2>Connected by the court.<br /><span>United by the game.</span></h2>
          <div className="arena-intro-detail">
            <p>Shuddle Arena brings players, tournament organizers, and court owners together. From your first rally to your next title, we make it easier to play, compete, and grow.</p>
            <a href="#community" className="arena-text-link">Get to know Shuddle <ArrowUpRight size={20} /></a>
          </div>
        </div>
      </section>
      <Services /><CourtMap /><About />
    </div>
  );
}
