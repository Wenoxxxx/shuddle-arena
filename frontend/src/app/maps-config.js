// Google Maps integration seam — placeholder values only.
// Later: set VITE_GOOGLE_MAPS_API_KEY + VITE_GOOGLE_MAP_ID in .env,
// `npm i @vis.gl/react-google-maps`, then swap <CourtMapPlaceholder/>
// for <APIProvider><Map><AdvancedMarker/> (see CourtMap.jsx TODO).

export const MAPS_CONFIG = {
  apiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '',
  mapId: import.meta.env.VITE_GOOGLE_MAP_ID ?? 'SHUDDLE_HQ_MAP',
  // TODO: replace with real HQ coordinates.
  center: { lat: 14.5995, lng: 120.9842 },
  zoom: 15,
  libraries: ['places', 'marker'],
};

// TODO: replace with real facility data (API response shape).
export const SAMPLE_COURT_HQ = {
  id: 'hq',
  name: 'Shuddle Arena — Flagship Hub',
  address: '123 Smash Avenue, Manila, PH (placeholder)',
  hours: 'Mon–Sun · 7:00 AM – 10:00 PM (placeholder)',
  phone: '+63 (2) 8555 0100 (placeholder)',
  lat: 14.5995,
  lng: 120.9842,
};

export function buildDirectionsUrl({ name, address, lat, lng }) {
  const query = encodeURIComponent(name ? `${name}, ${address}` : address);
  // Keyless universal URL — works today, still valid after JS API lands.
  void lat;
  void lng;
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}
