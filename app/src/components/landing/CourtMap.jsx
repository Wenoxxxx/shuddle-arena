import { Button } from '../ui/Button';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Clock, MapPin, Phone } from 'lucide-react';
import { MAPS_CONFIG, SAMPLE_COURT_HQ, buildDirectionsUrl } from '../../app/maps-config';

// Placeholder section â€” renders a branded map frame with zero Google calls.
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
    <section id="locations" className="w-full py-11 sm:py-14 lg:py-15 bg-white border-t border-brand-accent/10 flex justify-center scroll-mt-20">
      <div className="arena-container">
        <div className="flex flex-col mb-8 sm:mb-10">
          <div className="max-w-2xl">
            <p className="arena-eyebrow text-brand-accent mb-3">
              03 / Find us
            </p>
            <h2 className="text-brand-text">
              One hub. Easy to reach.
            </h2>
          </div>
          <p className="mt-3 max-w-2xl text-sm text-brand-text-mute leading-relaxed">
            Drop by for open play, league nights, and tournaments. Find your way to your next game.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-stretch">
          {/* Info card */}
          <Card className="rounded-2xl border border-brand-accent/15 bg-brand-bg p-5 sm:p-6 gap-0 ring-0 justify-between">
            <div>
              <Badge variant="secondary" className="h-auto gap-2 bg-brand-accent/10 px-3 py-1 text-[11px] tracking-[0.2em] text-brand-accent uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />
                Court location
              </Badge>
              <h3 className="mt-3 font-display text-lg sm:text-xl font-bold text-brand-text">{court.name}</h3>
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
            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                nativeButton={false}
                render={<a role="link" href={directionsUrl} target="_blank" rel="noreferrer" />}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-[#094d12] transition-colors"
              >
                Get Directions
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </Button>
              <span className="inline-flex items-center justify-center rounded-full border border-brand-text/15 px-4 py-2.5 text-xs font-medium text-brand-text-mute">
                {center.lat.toFixed(4)}, {center.lng.toFixed(4)} Â· z{zoom}
              </span>
            </div>
          </Card>

          {/* Map frame â€” placeholder until API key lands */}
          <div
            data-testid={isMapReady ? 'court-map-ready' : 'court-map-placeholder'}
            className="relative min-h-[280px] sm:min-h-[320px] overflow-hidden rounded-2xl border border-brand-accent/15 bg-brand-bg"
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
            <div className="absolute left-1/2 top-1/2 w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-accent text-white shadow-[0_12px_30px_rgba(12,96,23,0.45)] ring-8 ring-brand-accent/15">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 21s-7-5.5-7-11a7 7 0 1114 0c0 5.5-7 11-7 11z" />
                  <circle cx="12" cy="10" r="2.5" fill="currentColor" stroke="none" />
                </svg>
              </div>
              <div className="mt-3 rounded-full bg-brand-text px-4 py-1.5 text-[11px] font-bold text-white shadow-lg text-center break-words max-w-full">
                {court.name}
              </div>
            </div>
            {/* Status chip */}
            <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-white/85 backdrop-blur px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-brand-text shadow">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-accent animate-pulse" />
              Location preview
            </div>
            <div className="absolute bottom-4 left-4 right-4 text-center rounded-full bg-brand-text/85 backdrop-blur px-4 py-2 text-[11px] font-medium text-white">
              Open directions to explore the area
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
