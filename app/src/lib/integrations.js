import { CalendarDays, FileText, Folder, Mail, MapPinned, PlugZap, ShieldCheck } from 'lucide-react';

/** Display metadata for known integrations; unknown entries get a readable fallback. */
export const integrationMeta = {
  google: { label: 'Google sign-in', icon: ShieldCheck, group: 'Google' },
  recaptcha: { label: 'Google reCAPTCHA', icon: ShieldCheck, group: 'Google' },
  drive: { label: 'Google Drive reports', icon: Folder, group: 'Google' },
  leaflet: { label: 'Leaflet map', icon: MapPinned, group: 'Libraries & services' },
  resend: { label: 'Brevo password recovery', icon: Mail, group: 'Libraries & services' },
  pdf_reports: { label: 'PDF reports', icon: FileText, group: 'Libraries & services' },
  calendar: { label: 'In-app calendar', icon: CalendarDays, group: 'Libraries & services' },
};

/** Settings page grouping, in display order. */
export const integrationGroups = ['Google', 'Libraries & services'];

export const integrationLabel = key => integrationMeta[key]?.label
  ?? key.replaceAll('_', ' ').replace(/\b\w/g, character => character.toUpperCase());

export const integrationIcon = key => integrationMeta[key]?.icon ?? PlugZap;

/** Prefer the server list so integrations added later appear automatically. */
export const integrationKeys = integrations => integrations ? Object.keys(integrations) : Object.keys(integrationMeta);

/** Display order: grouped integrations first, then anything unknown. */
export const integrationDisplayKeys = integrations => {
  const keys = integrationKeys(integrations);
  const grouped = integrationGroups.flatMap(group => keys.filter(key => (integrationMeta[key]?.group ?? 'Libraries & services') === group));
  return [...grouped, ...keys.filter(key => !grouped.includes(key))];
};
