import { CalendarDays, Mail, MapPinned, PlugZap, ShieldCheck } from 'lucide-react';

/** Display metadata for known integrations; unknown entries get a readable fallback. */
export const integrationMeta = {
  google: { label: 'Google sign-in', icon: ShieldCheck },
  leaflet: { label: 'Leaflet map', icon: MapPinned },
  resend: { label: 'Brevo password recovery', icon: Mail },
  recaptcha: { label: 'Google reCAPTCHA', icon: ShieldCheck },
  calcom: { label: 'Cal.com', icon: CalendarDays },
};

export const integrationLabel = key => integrationMeta[key]?.label
  ?? key.replaceAll('_', ' ').replace(/\b\w/g, character => character.toUpperCase());

export const integrationIcon = key => integrationMeta[key]?.icon ?? PlugZap;

/** Prefer the server list so integrations added later appear automatically. */
export const integrationKeys = integrations => integrations ? Object.keys(integrations) : Object.keys(integrationMeta);
