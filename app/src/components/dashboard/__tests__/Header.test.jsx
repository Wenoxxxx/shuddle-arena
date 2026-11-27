import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { notificationApi } from '../../../lib/api';
import { MemoryRouter } from 'react-router-dom';
import Header from '../Header';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  document.documentElement.classList.remove('dark');
});

const roleConfig = {
  label: 'Superadmin',
  displayName: 'Test Admin',
  homePath: '/superadmin/dashboard',
  searchPlaceholder: 'Search',
  navigationGroups: [],
};

function renderHeader() {
  render(
    <MemoryRouter>
      <Header roleConfig={roleConfig} onMenuClick={vi.fn()} onToggleCollapse={vi.fn()} isSidebarCollapsed={false} onSignOutRequest={vi.fn()} />
    </MemoryRouter>,
  );
}

describe('dashboard header theme switch', () => {
  it('sits between notifications and the account menu', () => {
    renderHeader();
    // DOM order, so the switch (role="switch") is counted alongside plain buttons.
    const buttons = [...document.querySelectorAll('header button')].map(button => button.getAttribute('aria-label'));
    const notifications = buttons.indexOf('Notifications');
    expect(buttons[notifications + 1]).toBe('Dark mode');
    expect(buttons[notifications + 2]).toBe('Account menu for Test Admin Superadmin');
  });

  it('toggles and persists the theme by click and by the T shortcut', () => {
    renderHeader();
    const toggle = screen.getByRole('switch', { name: 'Dark mode' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(screen.getByRole('switch', { name: 'Dark mode' }).getAttribute('aria-checked')).toBe('true');
    expect(window.localStorage.getItem('shuddle-theme')).toBe('dark');
    fireEvent.keyDown(window, { key: 't' });
    expect(screen.getByRole('switch', { name: 'Dark mode' }).getAttribute('aria-checked')).toBe('false');
  });
});

describe('dashboard header notifications', () => {
  it('shows the red unread dot on load from the server count', async () => {
    vi.spyOn(notificationApi, 'unreadCount').mockResolvedValue({ data: { count: 2 } });
    renderHeader();
    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
    expect(screen.getByTestId('unread-dot')).toBeTruthy();
  });

  it('marks an informational notice read, drops the dot at once and closes the menu', async () => {
    vi.spyOn(notificationApi, 'unreadCount').mockResolvedValue({ data: { count: 1 } });
    vi.spyOn(notificationApi, 'list').mockResolvedValue({ data: [{ _id: 'n1', title: 'Google sign-in is available', message: 'x', readAt: null, related: {} }] });
    let settle;
    const markRead = vi.spyOn(notificationApi, 'markRead').mockReturnValue(new Promise(resolve => { settle = resolve; }));
    renderHeader();
    fireEvent.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    fireEvent.click(await screen.findByRole('button', { name: /Google sign-in is available/ }));
    expect(markRead).toHaveBeenCalledWith('n1');
    expect(screen.queryByRole('heading', { name: 'Notifications' })).toBeNull();
    expect(screen.queryByTestId('unread-dot')).toBeNull();
    settle({});
  });

  it('hides the dot when nothing is unread', async () => {
    const count = vi.spyOn(notificationApi, 'unreadCount').mockResolvedValue({ data: { count: 0 } });
    renderHeader();
    await vi.waitFor(() => expect(count).toHaveBeenCalled());
    expect(screen.queryByTestId('unread-dot')).toBeNull();
  });
});
