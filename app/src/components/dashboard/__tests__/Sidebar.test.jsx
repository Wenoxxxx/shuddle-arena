import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from '../Sidebar';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function StubIcon(props) {
  return <svg {...props} />;
}

const roleConfig = {
  label: 'Player',
  displayName: 'Test User',
  homePath: '/player/dashboard',
  navigationGroups: [
    { label: 'Overview', items: [{ name: 'Dashboard', segment: 'dashboard', icon: StubIcon }] },
    { label: 'Play', items: [{ name: 'Book a Court', segment: 'book', icon: StubIcon }] },
  ],
};

function renderSidebar(overrides = {}, route = '/player/dashboard') {
  const props = {
    roleConfig,
    isOpen: false,
    onClose: vi.fn(),
    isCollapsed: false,
    onToggleCollapse: vi.fn(),
    onSignOut: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
  render(
    <MemoryRouter initialEntries={[route]}>
      <Sidebar {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe('Sidebar V1 port', () => {
  it('marks the active route and links to role paths', () => {
    renderSidebar({}, '/player/book');
    expect(screen.getByRole('link', { name: /Book a Court/ }).getAttribute('href')).toBe('/player/book');
    expect(screen.getByRole('link', { name: /Book a Court/ }).getAttribute('aria-current')).toBe('page');
  });

  it('does not expose sidebar search or collapse buttons', () => {
    renderSidebar();
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    expect(screen.queryByLabelText('Search pages and actions')).toBeNull();
  });

  it('toggles theme switch state and persists it', () => {
    renderSidebar();
    const toggle = screen.getByRole('switch', { name: 'Dark mode' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(screen.getByRole('switch', { name: 'Dark mode' }).getAttribute('aria-checked')).toBe('true');
    expect(window.localStorage.getItem('shuddle-theme')).toBe('dark');
  });

  it('collapses via Ctrl+B keyboard shortcut', () => {
    const props = renderSidebar();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }));
    expect(props.onToggleCollapse).toHaveBeenCalledTimes(1);
  });

  it('opens sign-out dialog and confirms via onSignOut prop', async () => {
    const props = renderSidebar();
    expect(screen.queryByRole('button', { name: /^sign out$/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Account menu for Test User' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out', exact: true }));
    await screen.findByText('Signing out…');
    expect(props.onSignOut).toHaveBeenCalledTimes(1);
  });
});
