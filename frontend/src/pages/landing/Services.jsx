const features = [
  {
    title: 'Court Booking',
    desc: 'Real-time availability and instant booking for courts across the network.',
    meta: 'Live availability · Instant confirm',
    icon: (
      <svg className="w-5 h-5 text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
    )
  },
  {
    title: 'Tournament Manager',
    desc: 'Create events, manage brackets, and oversee tournaments seamlessly.',
    meta: 'Brackets · Registrations · Draws',
    icon: (
      <svg className="w-5 h-5 text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      </svg>
    )
  },
  {
    title: 'Live Scoring',
    desc: 'Track matches in real-time, broadcast scores, and keep the audience engaged.',
    meta: 'Real-time · Courtside ready',
    icon: (
      <svg className="w-5 h-5 text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    )
  },
  {
    title: 'Player Rankings',
    desc: 'Climb the competitive leaderboards, track ELO, and showcase your skills.',
    meta: 'ELO · Leaderboards · History',
    icon: (
      <svg className="w-5 h-5 text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
      </svg>
    )
  },
  {
    title: 'Smart Scheduling',
    desc: 'AI-powered court scheduling to maximize playtime and reduce conflicts.',
    meta: 'Peak hours · Auto-assign',
    icon: (
      <svg className="w-5 h-5 text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    )
  },
  {
    title: 'Owner Analytics',
    desc: 'Deep insights, revenue reports, and staff management for court owners.',
    meta: 'Revenue · Utilization · Staff',
    icon: (
      <svg className="w-5 h-5 text-brand-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    )
  },
];

export default function Services() {
  return (
    <section id="services" className="w-full py-12 sm:py-16 lg:py-24 bg-white relative border-t border-brand-accent/10 scroll-mt-20">
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">

        {/* Section Header — editorial like reference */}
        <div className="flex flex-col mb-8 sm:mb-10">
          <div className="max-w-2xl">
            <h2 className="text-[11px] text-brand-accent font-bold tracking-[0.25em] uppercase mb-3">
              Our services
            </h2>
            <p className="text-3xl md:text-4xl font-extrabold tracking-tight font-display text-brand-text leading-[1.05]">
              Everything your game needs to play, compete, and last.
            </p>
          </div>
          <p className="mt-3 max-w-2xl text-sm sm:text-base text-brand-text-mute leading-relaxed">
            Every feature runs on live court data. Anyone can list courts. We turn availability into bookings, matches, and rankings.
          </p>
        </div>

        {/* Numbered rows 001–006 */}
        <div className="border-t border-brand-text/10">
          {features.map((feature, idx) => (
            <div
              key={feature.title}
              className="group grid grid-cols-[auto_1fr] sm:grid-cols-[64px_1fr_auto] items-start sm:items-center gap-4 sm:gap-6 border-b border-brand-text/10 px-3 py-5 sm:px-4 sm:py-6 transition-colors duration-150 hover:bg-brand-nav-hover/60"
            >
              <span className="font-display text-sm font-bold tracking-[0.2em] text-brand-text-mute pt-2 sm:pt-0">
                {String(idx + 1).padStart(3, '0')}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-nav-hover border border-brand-accent/15 transition-colors duration-150 group-hover:bg-brand-accent/10 group-hover:border-brand-accent/30">
                    {feature.icon}
                  </span>
                  <h3 className="text-xl sm:text-2xl font-bold font-display uppercase tracking-tight text-brand-text transition-colors duration-150 group-hover:text-brand-accent">
                    {feature.title}
                  </h3>
                </div>
                <p className="mt-1.5 max-w-2xl text-sm sm:text-base text-brand-text-mute leading-relaxed">
                  {feature.desc}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-accent/80">
                  {feature.meta}
                </p>
              </div>
              <span className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full border border-brand-text/15 text-brand-text transition-colors duration-150 group-hover:bg-brand-accent group-hover:border-brand-accent group-hover:text-white" aria-hidden="true">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </span>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
}
