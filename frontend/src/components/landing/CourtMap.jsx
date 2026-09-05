import { Clock, MapPin, Phone } from 'lucide-react';
import { MAPS_CONFIG, SAMPLE_COURT_HQ, buildDirectionsUrl } from '../../app/maps-config';

// Placeholder section — renders a branded map frame with zero Google calls.
// Integration path (later):
//   1. `npm i @vis.gl/react-google-maps`
//   2. Set VITE_GOOGLE_MAPS_API_KEY (+ optional VITE_GOOGLE_MAP_ID).
//   3. Replace the <div data-testid="court-map-placeholder"> block below with:
//        <APIProvider apiKey={apiKey}>
//          <Map mapId={mapId} defaultCenter={center} defaultZoom={zoom} gestureHandling="greedy">
//            <AdvancedMarker position={center} />
//          </Map>
//        </APIProvider>
//      Keep the surrounding layout, copy, and test ids unchanged.
export default function CourtMap({
  court = SAMPLE_COURT_HQ,
  apiKey = MAPS_CONFIG.apiKey,
  center = MAPS_CONFIG.center,
  zoom = MAPS_CONFIG.zoom,
}) {
  const isMapReady = Boolean(apiKey);
  const directionsUrl = buildDirectionsUrl(court);

  return (
    <section id="locations" className="w-full py-12 sm:py-16 lg:py-20 bg-white border-t border-brand-accent/10 flex justify-center scroll-mt-20">
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col mb-8 sm:mb-10">
          <div className="max-w-2xl">
            <h2 className="text-[11px] text-brand-accent font-bold tracking-[0.25em] uppercase mb-3">
              Find us
            </h2>
            <p className="text-3xl md:text-4xl font-extrabold tracking-tight font-display text-brand-text leading-[1.05]">
              One hub. Easy to reach.
            </p>
          </div>
          <p className="mt-3 max-w-2xl text-sm sm:text-base text-brand-text-mute leading-relaxed">
            Drop by for open play, league nights, and tournaments. Live Google Maps drops in here once the API key is set.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-stretch">
          {/* Info card */}
          <div className="rounded-3xl border border-brand-accent/15 bg-brand-bg p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-brand-accent/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-accent">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
                {isMapReady ? 'Map connected' : 'Live map coming soon'}
              </p>
              <h3 className="mt-3 font-display text-xl sm:text-2xl font-bold text-brand-text">{court.name}</h3>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex gap-3">
                  <MapPin size={17} className="mt-0.5 shrink-0 text-brand-accent" aria-hidden="true" />
                  <div>
                    <dt className="font-bold text-brand-text">Address</dt>
                    <dd className="text-brand-text-mute">{court.address}</dd>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Clock size={17} className="mt-0.5 shrink-0 text-brand-accent" aria-hidden="true" />
                  <div>
                    <dt className="font-bold text-brand-text">Hours</dt>
                    <dd className="text-brand-text-mute">{court.hours}</dd>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Phone size={17} className="mt-0.5 shrink-0 text-brand-accent" aria-hidden="true" />
                  <div>
                    <dt className="font-bold text-brand-text">Contact</dt>
                    <dd className="text-brand-text-mute">{court.phone}</dd>
                  </div>
                </div>
              </dl>
            </div>
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <a
                href={directionsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-6 py-3 text-sm font-bold text-white hover:bg-[#094d12] transition-colors"
              >
                Get Directions
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </a>
              <span className="inline-flex items-center justify-center rounded-full border border-brand-text/15 px-6 py-3 text-sm font-medium text-brand-text-mute">
                {center.lat.toFixed(4)}, {center.lng.toFixed(4)} · z{zoom}
              </span>
            </div>
          </div>

          {/* Map frame — placeholder until API key lands */}
          <div
            data-testid={isMapReady ? 'court-map-ready' : 'court-map-placeholder'}
            className="relative min-h-[300px] sm:min-h-[360px] overflow-hidden rounded-3xl border border-brand-accent/15 bg-brand-bg"
            role="img"
            aria-label={`Map placeholder for ${court.name}`}
          >
            <div aria-hidden="true" className="absolute inset-0 [background-image:linear-gradient(to_right,rgba(12,96,23,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(12,96,23,0.08)_1px,transparent_1px)] [background-size:44px_44px]" />
            <div aria-hidden="true" className="absolute top-[-20%] right-[-10%] w-[55%] h-[60%] bg-brand-accent/10 rounded-full blur-3xl" />
            {/* Road hint lines */}
            <svg aria-hidden="true" className="absolute inset-0 h-full w-full text-brand-accent/15" fill="none" preserveAspectRatio="none" viewBox="0 0 800 500">
              <path d="M-20 340 C 160 320, 240 220, 420 230 S 680 160, 830 190" stroke="currentColor" strokeWidth="14" strokeLinecap="round" />
              <path d="M180 -20 C 200 140, 120 300, 200 520" stroke="currentColor" strokeWidth="10" strokeLinecap="round" />
              <path d="M480 -20 C 460 160, 560 320, 520 520" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
            </svg>
            {/* Center pin */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-accent text-white shadow-[0_12px_30px_rgba(12,96,23,0.45)] ring-8 ring-brand-accent/15">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 21s-7-5.5-7-11a7 7 0 1114 0c0 5.5-7 11-7 11z" />
                  <circle cx="12" cy="10" r="2.5" fill="currentColor" stroke="none" />
                </svg>
              </div>
              <div className="mt-3 rounded-full bg-brand-text px-4 py-1.5 text-[11px] font-bold text-white shadow-lg whitespace-nowrap">
                {court.name}
              </div>
            </div>
            {/* Status chip */}
            <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-white/85 backdrop-blur px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-brand-text shadow">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent animate-pulse" />
              {isMapReady ? 'Ready for JS API' : 'Google Maps placeholder'}
            </div>
            <div className="absolute bottom-4 right-4 rounded-full bg-brand-text/85 backdrop-blur px-4 py-2 text-[11px] font-medium text-white">
              Set VITE_GOOGLE_MAPS_API_KEY to go live
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
