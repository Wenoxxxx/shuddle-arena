import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'sonner';
import { notificationApi } from '../../../lib/api';
import Header from '../Header';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const organizer = { roles: ['player', 'tournament_organizer'] };

function renderOrganizerHeader() {
  render(<MemoryRouter initialEntries={['/organizer/dashboard']}>
    <Header roleConfig={{ label: 'Organizer', homePath: '/organizer/dashboard', navigationGroups: [] }} user={organizer} />
    <Routes>
      <Route path="/organizer/dashboard" element={<p>organizer home</p>} />
      <Route path="/player/bookings" element={<p>player bookings</p>} />
      <Route path="/player/dashboard" element={<p>player home</p>} />
    </Routes>
  </MemoryRouter>);
}

it('keeps an organizer in the organizer view when a notice links to the player view', async () => {
  vi.spyOn(notificationApi, 'unreadCount').mockResolvedValue({ data: { count: 0 } });
  vi.spyOn(notificationApi, 'list').mockResolvedValue({ data: [{ _id: 'n1', title: 'Booking requested', readAt: '2026-01-01', actionUrl: '/player/bookings' }] });
  const info = vi.spyOn(toast, 'info');
  renderOrganizerHeader();
  fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
  fireEvent.click(await screen.findByRole('button', { name: /Booking requested/ }));
  expect(screen.getByText('organizer home')).toBeTruthy();
  const { action } = info.mock.calls[0][1];
  expect(action.label).toBe('Open in Player view');
});

it('offers a switch between the organizer and player views', () => {
  vi.spyOn(notificationApi, 'unreadCount').mockResolvedValue({ data: { count: 0 } });
  renderOrganizerHeader();
  fireEvent.click(screen.getByRole('button', { name: /Account menu/ }));
  fireEvent.click(screen.getByRole('link', { name: 'Switch to Player view' }));
  expect(screen.getByText('player home')).toBeTruthy();
});
