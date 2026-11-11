import { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Clock, MapPin, Minus, Phone, Plus } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapContainer, Marker, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { divIcon } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './court-map.css';
import { MAPS_CONFIG, SAMPLE_COURT_HQ, buildDirectionsUrl } from '../../app/maps-config';
import { leafletApi } from '../../lib/api';
import { useIntegrationStatus } from '../../lib/use-integration-status';

const courtIcon = divIcon({
  className: 'arena-map-marker',
  html: renderToStaticMarkup(<MapPin size={46} strokeWidth={2.5} fill="currentColor" aria-hidden="true" />),
  iconSize: [46, 46],
  iconAnchor: [23, 44],
  tooltipAnchor: [0, -42],
});

function MapZoomControls() {
  const map = useMap();

  return (
    <div className="arena-map-zoom" aria-label="Map zoom controls">
      <button type="button" aria-label="Zoom in" onClick={() => map.zoomIn()}><Plus size={19} strokeWidth={3} aria-hidden="true" /></button>
      <button type="button" aria-label="Zoom out" onClick={() => map.zoomOut()}><Minus size={19} strokeWidth={3} aria-hidden="true" /></button>
    </div>
  );
}

export default function CourtMap({ court = SAMPLE_COURT_HQ, zoom = MAPS_CONFIG.zoom }) {
  const mapEnabled = useIntegrationStatus('leaflet');
  const [override, setOverride] = useState(null);
  useEffect(() => {
    let active = true;
    leafletApi.get().then(({ data }) => {
      if (!active) return;
      if (data.enabled !== false && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)
        && Math.abs(data.latitude) <= 90 && Math.abs(data.longitude) <= 180) {
        setOverride({ lat: data.latitude, lng: data.longitude });
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const center = Number.isFinite(court.lat) && Number.isFinite(court.lng) &&
    Math.abs(court.lat) <= 90 && Math.abs(court.lng) <= 180
    ? { lat: court.lat, lng: court.lng }
    : override ?? MAPS_CONFIG.center;

  return (
    <section id="locations" className="arena-locations w-full bg-white border-t border-brand-accent/10">
      <div className="arena-container">
        <div className="arena-location-heading">
          <p className="arena-eyebrow text-brand-accent">03 / Find us</p>
          <div>
            <h2 className="text-brand-text">One hub. Easy to reach.</h2>
            <p className="max-w-2xl text-sm text-brand-text-mute leading-relaxed">
              Drop by for open play, league nights, and tournaments. Find your way to your next game.
            </p>
          </div>
        </div>

        <div className="arena-location-content grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-stretch">
          <Card className="rounded-2xl border border-brand-accent/15 bg-brand-bg p-5 sm:p-6 gap-0 ring-0 justify-between">
            <div>
              <Badge variant="secondary" className="h-auto gap-2 bg-brand-accent/10 px-3 py-1 text-[11px] tracking-[0.2em] text-brand-accent uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />Court location
              </Badge>
              <h3 className="mt-3 font-display text-lg sm:text-xl font-bold text-brand-text">{court.name}</h3>
              <dl className="mt-4 space-y-3 text-sm">
                {[[MapPin, 'Address', court.address], [Clock, 'Hours', court.hours], [Phone, 'Contact', court.phone]].map(([Icon, label, value]) => (
                  <div className="flex gap-3" key={label}>
                    <Icon size={17} className="mt-0.5 shrink-0 text-brand-accent" aria-hidden="true" />
                    <div><dt className="font-bold text-brand-text">{label}</dt><dd className="text-brand-text-mute">{value}</dd></div>
                  </div>
                ))}
              </dl>
            </div>
            {center && mapEnabled && <div className="mt-6">
              <Button nativeButton={false} render={<a role="link" href={buildDirectionsUrl(center)} target="_blank" rel="noreferrer" />}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-[#094d12] transition-colors">
                Get Directions
              </Button>
            </div>}
          </Card>

          <div data-testid={center && mapEnabled ? 'court-map-ready' : 'court-map-placeholder'}
            className="arena-map-frame relative min-h-[280px] sm:min-h-[320px] overflow-hidden rounded-2xl border border-brand-accent/15 bg-brand-bg"
            aria-label={`Map for ${court.name}`}>
            {center && mapEnabled ? (
              <MapContainer key={`${center.lat},${center.lng}`} center={center} zoom={zoom} zoomControl={false} scrollWheelZoom={false}
                className="h-full min-h-[280px] sm:min-h-[320px] w-full" aria-label={`Location of ${court.name}`}>
                <MapZoomControls />
                <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <Marker position={center} icon={courtIcon}>
                  <Tooltip permanent direction="top" className="arena-map-label">
                    <strong>{court.name}</strong><span>{court.address}</span>
                  </Tooltip>
                </Marker>
              </MapContainer>
            ) : (
              <p role="status" className="absolute inset-0 flex items-center justify-center p-6 text-center text-brand-text-mute">{!mapEnabled ? 'Map is currently unavailable or under maintenance.' : 'Court location awaiting verified coordinates.'}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
