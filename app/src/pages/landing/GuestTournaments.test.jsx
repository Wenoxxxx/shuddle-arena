import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import GuestTournaments from './GuestTournaments';

const responses = {
  '/api/public/tournaments?sport=pickleball': { data: [{ id: 't1', name: 'Bukidnon Open', status: 'ongoing', venue: 'Court A', startsAt: null, endsAt: null }] },
  '/api/public/tournaments/t1/results': { data: { tournament: { id: 't1', name: 'Bukidnon Open' }, categories: [] } },
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const body = responses[new URL(url, 'http://test').pathname + new URL(url, 'http://test').search];
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/" element={<p>home</p>} />
      <Route path="/tournaments/:sport" element={<GuestTournaments />} />
      <Route path="/tournaments/:sport/:id" element={<GuestTournaments />} />
    </Routes>
  </MemoryRouter>,
);

describe('guest tournaments page', () => {
  it('lists the sport tournaments from the public endpoint, linking to each view', async () => {
    renderAt('/tournaments/pickleball');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Pickleball tournaments');
    const link = await screen.findByRole('link', { name: /Bukidnon Open/ });
    expect(link.getAttribute('href')).toBe('/tournaments/pickleball/t1');
  });

  it('explains when a tournament has no locked draw yet', async () => {
    renderAt('/tournaments/pickleball/t1');
    expect(await screen.findByText(/draw for this tournament is not out yet/)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Bukidnon Open');
  });

  it('sends unknown sports back home', () => {
    renderAt('/tournaments/tennis');
    expect(screen.getByText('home')).toBeTruthy();
  });
});
