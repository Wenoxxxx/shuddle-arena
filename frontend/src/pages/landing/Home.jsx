import { Link } from 'react-router-dom';
import Services from './Services';
import CourtMap from '../../components/landing/CourtMap';
import About from './About';
import '../../index.css';

const marqueeItems = [
  'Court Booking',
  'Tournaments',
  'Live Scoring',
  'Player Rankings',
  'Smart Scheduling',
  'Owner Analytics',
];

const proofStats = [
  { value: '50+', label: 'Partner courts' },
  { value: '10k+', label: 'Active players' },
  { value: '200+', label: 'Tournaments' },
];

export default function Home() {
  return (
    <div className="w-full flex flex-col items-center overflow-x-hidden">

      {/* Hero — PerformanceLab composition, Shuddle branding */}
      <section id="home" className="relative w-full overflow-hidden flex justify-center bg-brand-bg h-screen">
        {/* Court-line texture + soft blobs, brand tokens only */}
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
          <div className="absolute top-[-12%] left-[-10%] w-[45%] h-[55%] bg-brand-accent/5 rounded-full blur-3xl" />
          <div className="absolute bottom-[-15%] right-[-8%] w-[40%] h-[50%] bg-brand-accent/10 rounded-full blur-3xl" />
          <div className="absolute inset-0 opacity-[0.5] [background-image:linear-gradient(to_right,rgba(12,96,23,0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgba(12,96,23,0.07)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_35%,black,transparent)]" />
        </div>

        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 relative z-10 pt-10 pb-12 sm:pt-14 sm:pb-14">
          <div className="lg:grid lg:grid-cols-12 lg:gap-12 items-center">

            {/* Left copy */}
            <div className="lg:col-span-9 animate-in fade-in slide-in-from-bottom-8 duration-1000 fill-mode-forwards">
              <p className="inline-flex items-center gap-2 rounded-full border border-brand-accent/20 bg-brand-accent/5 px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-brand-accent">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
                Badminton & Pickleball ecosystem
              </p>

              <h1 className="pt-59 font-display font-extrabold uppercase leading-[1] tracking-tight text-brand-text text-5xl sm:text-6xl md:text-7xl xl:text-8xl">
                Book Courts.
                <br />
                <span className="text-brand-accent">Compete.</span>
                <br />
                Dominate.
              </h1>

            </div>

          </div>
        </div>
      </section>

      {/* Partner marquee */}
      <div className="w-full border-y border-brand-accent/15 bg-white/60 py-3 overflow-hidden" aria-hidden="true">
        <div className="flex w-max animate-marquee gap-8 pr-8">
          {[...marqueeItems, ...marqueeItems].map((item, i) => (
            <span key={i} className="flex items-center gap-8 text-xs font-bold uppercase tracking-[0.25em] text-brand-text-mute whitespace-nowrap">
              {item}
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
            </span>
          ))}
        </div>
      </div>

      {/* Statement — editorial intro like reference */}
      <section className="w-full bg-brand-bg flex justify-center">
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-brand-accent">What is Shuddle Arena</p>
          <h2 className="mt-3 max-w-4xl font-display text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-brand-text leading-[1.05]">
            Helping you play more, compete smarter, and rank higher.
          </h2>
          <div className="mt-6 grid gap-6 md:grid-cols-2 max-w-5xl">
            <p className="text-brand-text-mute text-base leading-relaxed">
              Whether you are chasing league titles, running a weekend tournament, or filling courts seven days a week — Shuddle Arena gives you the bookings, brackets, and insight to get there.
            </p>
            <p className="text-brand-text-mute text-base leading-relaxed">
              No guesswork. Live availability, real-time scoring, and rankings in one place — built for players, organizers, and court owners alike.
            </p>
          </div>
        </div>
      </section>

      {/* Services and Map Sections rendered below */}
      <Services />
      <CourtMap />
      <About />

    </div>
  );
}
