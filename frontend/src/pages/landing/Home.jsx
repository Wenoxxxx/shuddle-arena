import { Link } from 'react-router-dom';
import Services from './Services';
import CourtMap from '../../components/landing/CourtMap';
import About from './About';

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
      <section id="home" className="relative w-full overflow-hidden flex justify-center bg-brand-bg">
        {/* Court-line texture + soft blobs, brand tokens only */}
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
          <div className="absolute top-[-12%] left-[-10%] w-[45%] h-[55%] bg-brand-accent/5 rounded-full blur-3xl" />
          <div className="absolute bottom-[-15%] right-[-8%] w-[40%] h-[50%] bg-brand-accent/10 rounded-full blur-3xl" />
          <div className="absolute inset-0 opacity-[0.5] [background-image:linear-gradient(to_right,rgba(12,96,23,0.07)_1px,transparent_1px),linear-gradient(to_bottom,rgba(12,96,23,0.07)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_35%,black,transparent)]" />
        </div>

        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 relative z-10 pt-10 pb-12 sm:pt-14 sm:pb-16 lg:pt-20 lg:pb-20">
          <div className="lg:grid lg:grid-cols-12 lg:gap-12 items-center">

            {/* Left copy */}
            <div className="lg:col-span-7 animate-in fade-in slide-in-from-bottom-8 duration-1000 fill-mode-forwards">
              <p className="inline-flex items-center gap-2 rounded-full border border-brand-accent/20 bg-brand-accent/5 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-accent">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
                Badminton & Pickleball ecosystem
              </p>

              <h1 className="mt-6 font-display font-extrabold uppercase leading-[0.95] tracking-tight text-brand-text text-4xl sm:text-6xl md:text-7xl xl:text-[5.5rem]">
                Book Courts.
                <br />
                <span className="text-brand-accent">Compete.</span>
                <br />
                Dominate.
              </h1>

              <p className="mt-6 text-base text-brand-text-mute sm:text-lg max-w-xl leading-relaxed">
                The ultimate ecosystem for badminton enthusiasts. Find available courts instantly, organize brackets seamlessly, and track your global rankings.
              </p>

              <div className="mt-6 flex flex-col sm:flex-row gap-3">
                <Link
                  to="/auth/signup"
                  id="hero-book-court-btn"
                  className="group inline-flex items-center justify-center gap-2.5 px-6 py-3 text-base font-medium rounded-full text-white bg-brand-accent hover:bg-[#094d12] transition-colors duration-150 shadow-[0_8px_30px_rgb(12,96,23,0.3)] hover:shadow-[0_8px_30px_rgb(12,96,23,0.5)] text-center w-full sm:w-auto"
                >
                  Book a Court
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 transition-transform duration-150 group-hover:translate-x-0.5">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  </span>
                </Link>
                <Link
                  to="/auth/login"
                  id="hero-browse-tournaments-btn"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 border-2 border-brand-accent text-base font-medium rounded-full text-brand-accent bg-transparent hover:bg-brand-nav-hover transition-colors duration-150 text-center w-full sm:w-auto"
                >
                  Browse Tournaments
                </Link>
              </div>

              {/* Proof strip */}
              <dl className="mt-8 grid max-w-xl grid-cols-3 divide-x divide-brand-accent/15 border-y border-brand-accent/15">
                {proofStats.map((s) => (
                  <div key={s.label} className="flex flex-col px-2 sm:px-4 py-2.5 sm:py-3 text-center sm:text-left">
                    <dd className="order-1 font-display text-lg sm:text-2xl font-extrabold text-brand-text">{s.value}</dd>
                    <dt className="order-2 mt-0.5 sm:mt-1 text-[9px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] sm:tracking-[0.16em] text-brand-text-mute">{s.label}</dt>
                  </div>
                ))}
              </dl>
            </div>

            {/* Right asset — live booking card, fills previous empty shell */}
            <div className="mt-10 lg:mt-0 lg:col-span-5 relative flex justify-center lg:justify-end animate-in fade-in slide-in-from-right-8 duration-1000 delay-300 fill-mode-forwards">
              <div className="relative w-full max-w-sm mx-auto lg:mx-0">
                <div className="absolute inset-0 bg-gradient-to-tr from-brand-accent/20 to-brand-accent/5 rounded-3xl transform rotate-3 scale-105" aria-hidden="true" />
                <div className="relative bg-brand-text text-white rounded-3xl shadow-2xl overflow-hidden border border-white/10">
                  <div className="flex items-center justify-between px-5 pt-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">Live availability</p>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-accent px-3 py-1 text-[11px] font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" /> 6 courts open
                    </span>
                  </div>
                  <div className="px-5 pt-3 pb-1">
                    <p className="font-display text-2xl font-extrabold uppercase leading-none">Court 03<br /><span className="text-white/50 text-lg">Tournament court</span></p>
                  </div>
                  <div className="space-y-2 px-5 py-3">
                    {[
                      { time: '09:00', tag: 'Open', active: true },
                      { time: '11:30', tag: '2 left', active: true },
                      { time: '17:30', tag: 'Open', active: true },
                    ].map((slot) => (
                      <div key={slot.time} className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm ${slot.active ? 'bg-white/10' : 'bg-white/5 opacity-60'}`}>
                        <span className="font-display text-lg font-bold">{slot.time}</span>
                        <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${slot.active ? 'bg-brand-accent text-white' : 'bg-white/10 text-white/60'}`}>{slot.tag}</span>
                      </div>
                    ))}
                  </div>
                  <div className="px-5 pb-5">
                    <div className="rounded-xl bg-brand-accent px-4 py-3 text-center text-sm font-bold text-white">Reserve in under 60 seconds</div>
                  </div>
                </div>
              </div>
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
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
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
