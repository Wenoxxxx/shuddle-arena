import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import GuestTournaments from './GuestTournaments';

afterEach(cleanup);

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/" element={<p>home</p>} />
      <Route path="/tournaments/:sport" element={<GuestTournaments />} />
    </Routes>
  </MemoryRouter>,
);

describe('guest tournaments page', () => {
  it('shows the sport for a known slug', () => {
    renderAt('/tournaments/pickleball');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Pickleball tournaments');
  });

  it('sends unknown sports back home', () => {
    renderAt('/tournaments/tennis');
    expect(screen.getByText('home')).toBeTruthy();
  });
});
