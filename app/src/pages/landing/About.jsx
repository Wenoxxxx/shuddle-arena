import { Button } from '../../components/ui/Button';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

export default function About() {
  return (
    <section id="community" className="arena-community">
      <div className="arena-container">
        <p className="arena-eyebrow">04 / Better together</p>
        <div className="arena-community-heading"><h2>Built for the love<br />of the game.</h2><p>A casual rally. A weekend league. A championship point. Whatever brings you to the court, you belong here.</p></div>
        <div className="arena-community-steps">
          {['Find your court', 'Book your session', 'Play & score live', 'Build your ranking'].map((step, index) => <div key={step}><span>0{index + 1}</span><h3>{step}</h3></div>)}
        </div>
        <div className="arena-community-cta"><p>Your next great game starts here.</p><Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="secondary" className="arena-button arena-button-light">Create your account <ArrowUpRight size={20} /></Button></div>
      </div>
    </section>
  );
}
