import { afterEach, describe, expect, it } from 'vitest';
import { applyTheme, readTheme } from './theme-storage';

afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  document.documentElement.style.colorScheme = '';
});

describe('shared theme preference', () => {
  it('reads the previous landing preference when no shared preference exists', () => {
    localStorage.setItem('arena-landing-theme', 'dark');
    expect(readTheme()).toBe('dark');
    applyTheme(readTheme());
    expect(localStorage.getItem('shuddle-theme')).toBe('dark');
    expect(localStorage.getItem('arena-landing-theme')).toBeNull();
  });

  it('resets the document and saved preference to light on sign-out', () => {
    applyTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    applyTheme('light');
    expect(readTheme()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
