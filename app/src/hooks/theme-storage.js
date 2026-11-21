export const THEME_KEY = 'shuddle-theme';
// Same-tab signal: the `storage` event only reaches other tabs, so the header and Settings toggles listen for this.
export const THEME_EVENT = 'shuddle-theme-change';

export function readTheme() {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.localStorage.getItem('arena-landing-theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.documentElement.style.colorScheme = theme;
  try {
    window.localStorage.setItem(THEME_KEY, theme);
    window.localStorage.removeItem('arena-landing-theme');
  } catch {
    // Keep current theme when storage is unavailable.
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}
