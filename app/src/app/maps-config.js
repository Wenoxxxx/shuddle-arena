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
  name: 'Joseph Racket Co.',
  address: 'Zone 1 Sayre Highway, Malaybalay City, Bukidnon',
  hours: '8am to 9pm',
  email: 'http.aago@gmail.com',
};

export function buildDirectionsUrl({ lat, lng }) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}
