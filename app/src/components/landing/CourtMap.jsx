import { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import { Card } from '../ui/card';
import { ArrowUpRight, Clock, MapPin, Minus, Phone, Plus } from 'lucide-react';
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
    <section id="locations" className="arena-locations w-full bg-brand-bg">
      <div className="arena-container">
        <div className="arena-location-heading">
          <h2 className="text-brand-text">Where to find us</h2>
          <p className="text-brand-text-mute">Open play, league nights and tournaments all happen here.</p>
        </div>

        {/* Map first so it leads on mobile; on wide screens the card floats over its lower-left corner. */}
        <div className="arena-location-content">
          <div data-testid={center && mapEnabled ? 'court-map-ready' : 'court-map-placeholder'}
            className="arena-map-frame relative overflow-hidden border border-brand-accent/15 bg-brand-bg"
            aria-label={`Map for ${court.name}`}>
            {center && mapEnabled ? (
              <MapContainer key={`${center.lat},${center.lng}`} center={center} zoom={zoom} zoomControl={false} scrollWheelZoom={false}
                className="h-full w-full" aria-label={`Location of ${court.name}`}>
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

          <Card className="arena-location-card border border-brand-accent/15 bg-brand-bg p-5 sm:p-6 gap-0 ring-0">
            <p className="arena-eyebrow">Home court</p>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-brand-text">{court.name}</h3>
            <dl className="arena-location-details">
              {[[MapPin, 'Address', court.address], [Clock, 'Hours', court.hours], [Phone, 'Contact', court.phone]].map(([Icon, label, value]) => (
                <div key={label}>
                  <span className="arena-location-icon"><Icon size={16} aria-hidden="true" /></span>
                  <div><dt>{label}</dt><dd>{value}</dd></div>
                </div>
              ))}
            </dl>
            {center && mapEnabled && (
              <Button nativeButton={false} render={<a role="link" href={buildDirectionsUrl(center)} target="_blank" rel="noreferrer" />}
                className="arena-cta arena-cta-solid mt-6 w-full gap-2">
                Get directions <ArrowUpRight size={16} aria-hidden="true" />
              </Button>
            )}
          </Card>
        </div>
      </div>
    </section>
  );
}
