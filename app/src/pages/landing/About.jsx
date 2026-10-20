import { Button } from '../../components/ui/Button';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, MapPin, Radio, Trophy } from 'lucide-react';

const steps = [
  { title: 'Find your court', Icon: MapPin },
  { title: 'Book your session', Icon: CalendarDays },
  { title: 'Play & score live', Icon: Radio },
  { title: 'Build your ranking', Icon: Trophy },
];

export default function About() {
  return (
    <section id="community" className="arena-community">
      <div className="arena-container">
        <div className="arena-community-heading">
          <p className="arena-eyebrow">04 / Better together</p>
          <div>
            <h2>Built for the love<br /><span>of the game.</span></h2>
            <p>A casual rally. A weekend league. A championship point. Whatever brings you to the court, you belong here.</p>
          </div>
        </div>
        <div className="arena-community-steps">
          {steps.map(({ title, Icon }, index) => (
            <div className="arena-community-step" key={title}>
              <div className="arena-community-step-top"><span>0{index + 1} / 04</span><Icon size={28} strokeWidth={1.8} aria-hidden="true" /></div>
              <h3>{title}</h3>
            </div>
          ))}
        </div>
        <div className="arena-community-cta"><p>Your next great game starts here.</p><Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="secondary" className="arena-button arena-button-light">Create your account <ArrowUpRight size={20} /></Button></div>
      </div>
    </section>
  );
}
