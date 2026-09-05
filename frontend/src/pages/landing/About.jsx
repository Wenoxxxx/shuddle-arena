import { Link } from 'react-router-dom';

const steps = [
  { n: '001', title: 'Find your court', desc: 'Search live availability by location, time, and court type. No calls, no waiting.' },
  { n: '002', title: 'Book in seconds', desc: 'Reserve and pay online with instant confirmation sent to you and the facility.' },
  { n: '003', title: 'Play & score live', desc: 'Check in courtside, track matches point-by-point, and keep fans updated.' },
  { n: '004', title: 'Rank up', desc: 'Results feed your rating automatically. Climb leaderboards every match you play.' },
];

export default function About() {
  return (
    <>
      {/* Process — how it works */}
      <section className="w-full py-12 sm:py-16 lg:py-20 bg-brand-bg border-t border-brand-accent/10 flex justify-center">
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col mb-8 sm:mb-10">
            <div className="max-w-2xl">
              <h2 className="text-[11px] text-brand-accent font-bold tracking-[0.25em] uppercase mb-3">Our process</h2>
              <p className="text-3xl md:text-4xl font-extrabold tracking-tight font-display text-brand-text leading-[1.05]">
                How match day actually gets built.
              </p>
            </div>
            <p className="mt-3 max-w-2xl text-sm sm:text-base text-brand-text-mute leading-relaxed">
              The same flow for casual open play and sanctioned tournaments: find, book, play, rank.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-brand-text/10 border border-brand-text/10 rounded-3xl overflow-hidden">
            {steps.map((s) => (
              <div key={s.n} className="bg-brand-bg p-6 transition-colors duration-300 hover:bg-brand-nav-hover">
                <p className="font-display text-sm font-bold tracking-[0.2em] text-brand-accent">{s.n}</p>
                <h3 className="mt-3 font-display text-lg font-bold text-brand-text">{s.title}</h3>
                <p className="mt-2 text-sm text-brand-text-mute leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Dark band — mission + numbers + quote */}
      <section id="about" className="w-full py-12 sm:py-16 lg:py-20 relative overflow-hidden bg-brand-text text-white flex justify-center scroll-mt-20">
        <div className="absolute inset-0 z-0 opacity-40" aria-hidden="true">
          <div className="absolute top-0 right-0 w-full h-full bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-brand-accent/40 via-transparent to-transparent"></div>
          <div className="absolute bottom-0 left-0 w-full h-full bg-[radial-gradient(ellipse_at_bottom_left,_var(--tw-gradient-stops))] from-brand-accent/20 via-transparent to-transparent"></div>
        </div>

        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 relative z-10">

          <div className="text-center max-w-4xl mx-auto mb-10">
            <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-brand-accent mb-3">#1 badminton hub for players & owners</p>
            <h2 className="text-3xl md:text-4xl font-extrabold font-display mb-4 tracking-tight uppercase">
              Built for the love of the game.
            </h2>
            <p className="text-lg md:text-xl text-gray-300 leading-relaxed font-light">
              Shuddle Arena was created to bridge the gap between players looking for a game, organizers hosting events, and owners managing facilities. We make badminton more accessible, competitive, and enjoyable.
            </p>
          </div>

          {/* Stats Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center mb-10 border-y border-white/10 py-8">
            <div className="p-3 transform hover:scale-105 transition-transform duration-300">
              <p className="text-4xl md:text-5xl font-display font-bold text-brand-accent mb-2">50+</p>
              <p className="text-base text-gray-400 font-medium uppercase tracking-widest">Partner Courts</p>
            </div>
            <div className="p-3 transform hover:scale-105 transition-transform duration-300 border-t border-b md:border-t-0 md:border-b-0 md:border-x border-white/10 my-6 md:my-0">
              <p className="text-4xl md:text-5xl font-display font-bold text-brand-accent mb-2">10k+</p>
              <p className="text-base text-gray-400 font-medium uppercase tracking-widest">Active Players</p>
            </div>
            <div className="p-3 transform hover:scale-105 transition-transform duration-300">
              <p className="text-4xl md:text-5xl font-display font-bold text-brand-accent mb-2">200+</p>
              <p className="text-base text-gray-400 font-medium uppercase tracking-widest">Tournaments</p>
            </div>
          </div>

          {/* Quote */}
          <figure className="max-w-4xl mx-auto text-center mb-10 rounded-3xl border border-white/10 bg-white/5 px-6 py-6">
            <blockquote className="text-lg md:text-xl font-light leading-relaxed text-gray-100">
              “We filled our off-peak slots within a month. Bookings, brackets, and payouts finally live in one place.”
            </blockquote>
            <figcaption className="mt-3 text-sm font-bold uppercase tracking-[0.2em] text-brand-accent">Court owner — partner facility</figcaption>
          </figure>

          {/* Featured pair */}
          <div className="grid gap-4 md:grid-cols-2 mb-10">
            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 hover:bg-white/10 transition-colors">
              <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-brand-accent">Weekend leagues</p>
              <p className="mt-2 font-display text-xl font-bold">City Smash Cup — registrations open</p>
              <p className="mt-1.5 text-sm text-gray-400">32 slots · All levels · Live draws on Shuddle Arena.</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-white/5 p-6 hover:bg-white/10 transition-colors">
              <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-brand-accent">New facilities</p>
              <p className="mt-2 font-display text-xl font-bold">12 courts added this month</p>
              <p className="mt-1.5 text-sm text-gray-400">Peak and off-peak availability now live near you.</p>
            </div>
          </div>

          {/* Final CTA Card */}
          <div className="bg-brand-accent rounded-3xl p-8 md:p-12 text-center transform hover:scale-[1.01] transition-transform duration-500 shadow-2xl relative overflow-hidden group">
            <div className="absolute inset-0 bg-gradient-to-tr from-[#094d12] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-700" aria-hidden="true"></div>

            <div className="relative z-10">
              <h3 className="text-3xl md:text-4xl font-display font-bold mb-4 tracking-tight text-white uppercase">
                Ready to step onto the court?
              </h3>
              <p className="text-base sm:text-lg mb-8 max-w-2xl mx-auto text-green-50">
                Join thousands of players and organizers on the fastest-growing badminton platform. Sign up today and elevate your game.
              </p>
              <Link to="/auth/signup" className="bg-brand-bg text-brand-text font-bold px-8 py-4 rounded-full text-base hover:bg-white hover:text-brand-accent transition-all shadow-lg hover:shadow-xl hover:-translate-y-1 inline-flex items-center space-x-3">
                <span>Create Your Account</span>
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </Link>
            </div>
          </div>

        </div>
      </section>
    </>
  );
}
