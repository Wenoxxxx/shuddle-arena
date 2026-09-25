import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LandingHeader from './LandingHeader';

afterEach(cleanup);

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
});
