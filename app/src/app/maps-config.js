const lat = Number(import.meta.env.VITE_COURT_LAT);
const lng = Number(import.meta.env.VITE_COURT_LNG);

export const MAPS_CONFIG = {
  center: import.meta.env.VITE_COURT_LAT && import.meta.env.VITE_COURT_LNG &&
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : null,
  zoom: 16,
};

// Replace with verified client details before launch.
export const SAMPLE_COURT_HQ = {
  id: 'hq',
  name: 'Shuddle Arena — court location pending',
  address: 'Court address pending confirmation',
  hours: 'Hours pending confirmation',
  phone: 'Contact pending confirmation',
};

export function buildDirectionsUrl({ lat, lng }) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}
