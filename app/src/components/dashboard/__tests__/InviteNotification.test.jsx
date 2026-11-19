import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { entryApi, notificationApi } from '../../../lib/api';
import MyEntriesPage from '../../../pages/player/Entries';
import Header from '../Header';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([null, '2026-01-01'])('opens the matching invite when readAt is %s', async readAt => {
  const entryId = '123456789012345678901234';
  vi.spyOn(notificationApi, 'list').mockResolvedValue({ data: [{
    _id: 'notice', title: 'Doubles partner invite', readAt,
    actionUrl: '/player/entries', related: { registrationId: entryId },
  }] });
  const markRead = vi.spyOn(notificationApi, 'markRead').mockResolvedValue({});
  const mine = vi.spyOn(entryApi, 'mine').mockResolvedValue({ data: [{
    _id: entryId, status: 'pending_partner', canRespond: true, tournament: { name: 'Club doubles' },
  }] });
  render(<MemoryRouter initialEntries={['/player/dashboard']}>
    <Header roleConfig={{ homePath: '/player/dashboard', navigationGroups: [] }} />
    <Routes>
      <Route path="/player/dashboard" element={null} />
      <Route path="/player/entries" element={<MyEntriesPage />} />
    </Routes>
  </MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Doubles partner invite' }));
  expect(await screen.findByRole('button', { name: 'Accept invite' })).toBeTruthy();
  expect(mine).toHaveBeenCalledWith({ entryId });
  expect(markRead).toHaveBeenCalledTimes(readAt ? 0 : 1);
});
