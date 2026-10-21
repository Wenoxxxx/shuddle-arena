import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingHeader from './LandingHeader';
import LandingLayouts from '../../layouts/LandingLayouts';

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
});
afterEach(() => { cleanup(); localStorage.clear(); document.documentElement.classList.remove('dark'); });

describe('landing navigation', () => {
  it('keeps signup actions as links and closes the mobile menu after navigation', () => {
    render(<MemoryRouter><LandingHeader /></MemoryRouter>);
    for (const signup of screen.getAllByRole('link', { name: 'Sign Up' })) {
      expect(signup.getAttribute('href')).toBe('/auth/signup');
      expect(signup.querySelector('button')).toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = screen.getByRole('navigation', { name: 'Mobile navigation' });
    expect(screen.getByRole('button', { name: 'Close menu' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(menu).getByRole('link', { name: 'Services' }));
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).toBeNull();
  });

  it('toggles landing theme and restores saved preference', () => {
    const { container, unmount } = render(<MemoryRouter><LandingLayouts /></MemoryRouter>);
    expect(container.firstChild.getAttribute('data-theme')).toBe('light');
    fireEvent.click(screen.getAllByRole('button', { name: 'Switch to dark mode' })[0]);
    expect(container.firstChild.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('shuddle-theme')).toBe('dark');
    unmount();

    const next = render(<MemoryRouter><LandingLayouts /></MemoryRouter>);
    expect(next.container.firstChild.getAttribute('data-theme')).toBe('dark');
    fireEvent.click(screen.getAllByRole('button', { name: 'Switch to light mode' })[0]);
    expect(localStorage.getItem('shuddle-theme')).toBe('light');
  });
});
