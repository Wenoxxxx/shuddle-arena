import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { DoorOpen, Loader2, LogOut, Moon, PanelLeftClose, Search, Sun, X } from 'lucide-react';

import { authApi } from '../../lib/api';
import { cn } from '../../lib/utils';
import { useSidebarTheme } from '../../hooks/use-sidebar-theme';
import SidebarPalette from './sidebar/SidebarPalette';
import SidebarProfileMenu from './sidebar/SidebarProfileMenu';
import './Sidebar.css';

const defaultSignOut = authApi.logout;

function basePathFor(homePath) {
  return homePath.replace(/\/[^/]+$/, '');
}

/**
 * Sidebar V1 port: floating card, sliding pill + hover ghost,
 * command palette, theme switch, profile popover.
 * Keeps dashboard contract: role routes, mobile drawer, collapse, sign-out dialog.
 */
export default function Sidebar({ roleConfig, isOpen, onClose, isCollapsed, onToggleCollapse, onSignOut, userEmail = '' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useSidebarTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(null);

  const itemRefs = useRef([]);
  const pillRef = useRef(null);
  const ghostRef = useRef(null);
  const prevCollapsed = useRef(isCollapsed);

  const basePath = useMemo(() => basePathFor(roleConfig.homePath), [roleConfig.homePath]);

  const flatNav = useMemo(
    () => roleConfig.navigationGroups.flatMap((group) =>
      group.items.map((item) => ({
        name: item.name,
        segment: item.segment,
        path: `${basePath}/${item.segment}`,
        Icon: item.icon,
        badge: item.badge,
        group: group.label,
      })),
    ),
    [roleConfig.navigationGroups, basePath],
  );

  const activeIndex = useMemo(
    () => flatNav.findIndex((entry) => entry.path === location.pathname),
    [flatNav, location.pathname],
  );

  const positionPill = useCallback((index, instant) => {
    const pill = pillRef.current;
    const ghost = ghostRef.current;
    const target = itemRefs.current[index];
    if (!pill || !ghost || !target) return;
    const y = target.offsetTop;
    for (const el of [pill, ghost]) {
      if (instant) el.style.transition = 'none';
      el.style.transform = `translateY(${y}px)`;
      if (instant) {
        // Force reflow so the next move animates again.
        void el.offsetWidth;
        el.style.transition = '';
      }
    }
    pill.style.opacity = index >= 0 ? '1' : '0';
  }, []);

  useLayoutEffect(() => {
    const instant = prevCollapsed.current !== isCollapsed;
    prevCollapsed.current = isCollapsed;
    if (activeIndex >= 0) positionPill(activeIndex, instant);
  }, [activeIndex, isCollapsed, positionPill]);

  useEffect(() => {
    const onResize = () => { if (activeIndex >= 0) positionPill(activeIndex, true); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [activeIndex, positionPill]);

  const hoverItem = useCallback((index) => {
    const ghost = ghostRef.current;
    const target = itemRefs.current[index];
    if (!ghost || !target) return;
    if (ghost.style.opacity !== '1') {
      ghost.style.transition = 'none';
      ghost.style.transform = `translateY(${target.offsetTop}px)`;
      void ghost.offsetWidth;
      ghost.style.transition = '';
    } else {
      ghost.style.transform = `translateY(${target.offsetTop}px)`;
    }
    ghost.style.opacity = '1';
  }, []);

  const hideGhost = useCallback(() => {
    if (ghostRef.current) ghostRef.current.style.opacity = '0';
  }, []);

  const openDialog = () => {
    setSignOutError(null);
    setIsDialogOpen(true);
  };
  const closeDialog = useCallback(() => {
    if (isSigningOut) return;
    setSignOutError(null);
    setIsDialogOpen(false);
  }, [isSigningOut]);

  const confirmSignOut = async () => {
    setIsSigningOut(true);
    setSignOutError(null);
    try {
      if (onSignOut) await onSignOut();
      else await defaultSignOut();
      setIsDialogOpen(false);
      onClose?.();
      navigate('/auth/login');
    } catch (err) {
      setSignOutError(err?.message || 'Could not sign you out. Please try again.');
    } finally {
      setIsSigningOut(false);
    }
  };

  useEffect(() => {
    if (!isDialogOpen) return;
    const onKey = (e) => { if (e.key === 'Escape') closeDialog(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDialogOpen, closeDialog]);

  const paletteEntries = useMemo(() => [
    ...flatNav.map((entry, index) => ({
      title: `Go to ${entry.name}`,
      hint: String(index + 1),
      run: () => { onClose?.(); navigate(entry.path); },
    })),
    { title: 'Switch theme', hint: 'T', run: toggleTheme },
    { title: 'Collapse or expand sidebar', hint: 'Ctrl B', run: () => onToggleCollapse?.() },
  ], [flatNav, navigate, onClose, onToggleCollapse, toggleTheme]);

  useEffect(() => {
    const onKey = (event) => {
      const meta = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (meta && key === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (meta && key === 'b') {
        event.preventDefault();
        onToggleCollapse?.();
        return;
      }
      if (key === 'escape') {
        setPaletteOpen(false);
        return;
      }
      if (paletteOpen) return;
      const tag = event.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable;
      if (typing || meta || event.altKey) return;
      const numeric = Number(key);
      if (Number.isInteger(numeric) && numeric >= 1 && numeric <= flatNav.length) {
        onClose?.();
        navigate(flatNav[numeric - 1].path);
      }
      if (key === 't') toggleTheme();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flatNav, navigate, onClose, onToggleCollapse, paletteOpen, toggleTheme]);

  const displayName = roleConfig.displayName || 'Account';
  const profilePath = `${basePath}/profile`;
  const indexByPath = useMemo(() => new Map(flatNav.map((entry, index) => [entry.path, index])), [flatNav]);

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={onClose} />}

      <aside
        data-theme={theme}
        aria-label="Main navigation"
        className={cn(
          'sv1 fixed left-0 top-0 z-50 flex h-[100dvh] w-[264px] shrink-0 flex-col bg-white p-3 shadow-2xl transition-[width,transform] duration-200 ease-out motion-reduce:transition-none lg:sticky lg:mx-3 lg:h-auto lg:min-h-0 lg:self-stretch lg:rounded-2xl lg:border lg:border-border lg:p-2 lg:shadow-[0_18px_40px_-16px_rgba(20,23,28,0.22)]',
          isCollapsed && 'sv1-collapsed lg:w-[52px]',
          !isCollapsed && 'lg:w-[220px]',
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className={cn('relative flex h-12 shrink-0 items-center pl-2 lg:h-10', isCollapsed && 'lg:justify-center lg:pl-0')}>
          <button
            type="button"
            aria-label="Shuddle Arena home"
            onClick={() => { if (isCollapsed) onToggleCollapse?.(); }}
            className={cn('grid h-8 w-8 flex-none place-items-center rounded-[10px] bg-brand-accent text-[11px] font-bold text-white lg:h-7 lg:w-7', isCollapsed && 'cursor-pointer')}
          >
            SA
          </button>
          <div className="sv1-fade ml-2.5 min-w-0 flex-1 pr-8 leading-tight">
            <p className="truncate font-display text-xs font-bold tracking-tight text-brand-text">SHUDDLE ARENA</p>
            <p className="truncate text-[10px] font-medium uppercase tracking-[0.14em] text-brand-text-mute">{roleConfig.label}</p>
          </div>
          <button
            type="button"
            onClick={() => onToggleCollapse?.()}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title="Collapse (Ctrl/Cmd + B)"
            className={cn('absolute right-0 top-1.5 grid h-9 w-9 place-items-center rounded-xl text-brand-text-mute transition-colors hover:bg-muted hover:text-brand-text lg:top-1 lg:h-8 lg:w-8', isCollapsed && 'lg:hidden')}
          >
            <PanelLeftClose size={16} />
          </button>
        </div>

        <button
          type="button"
          data-tip="Search"
          aria-label="Search"
          onClick={() => setPaletteOpen(true)}
          className="sv1-tip sv1-search mt-2 flex h-11 w-full shrink-0 items-center gap-2 rounded-lg bg-muted px-3.5 text-xs font-medium text-brand-text-mute transition-colors hover:text-brand-text lg:mt-1 lg:h-8 lg:px-3"
        >
          <Search size={16} className="shrink-0" />
          <span className="sv1-fade">Search</span>
          <span className="sv1-fade ml-auto">
            <kbd className="sv1-search-kbd rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-brand-text-mute">Ctrl K</kbd>
          </span>
        </button>

        <nav aria-label="Sidebar navigation" onMouseLeave={hideGhost} className="sv1-nav relative mt-1 min-h-0 flex-1 overflow-y-auto py-1">
          <div ref={ghostRef} className="sv1-ghost bg-muted/70" style={{ opacity: 0 }} />
          <div ref={pillRef} className={cn('sv1-pill bg-muted', isCollapsed && 'bg-transparent')} style={{ opacity: 0 }}>
            {!isCollapsed && <span aria-hidden="true" className="absolute left-2 top-[8px] h-7 w-7 rounded-lg bg-[var(--sv1-accent)] lg:top-1 lg:h-6 lg:w-6" />}
          </div>

          {roleConfig.navigationGroups.map((group) => (
            <div key={group.label}>
              <p className="sv1-group-label flex h-5 items-center px-3.5 text-[10px] font-medium text-brand-text-mute/80 lg:px-3">
                <span className="sv1-fade">{group.label}</span>
              </p>
              {group.items.map((item) => {
                const entryPath = `${basePath}/${item.segment}`;
                const index = indexByPath.get(entryPath) ?? -1;
                const entry = flatNav[index];
                if (!entry) return null;
                const isActive = location.pathname === entry.path;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.name}
                    ref={(el) => { itemRefs.current[index] = el; }}
                    to={entry.path}
                    onClick={onClose}
                    onMouseEnter={() => hoverItem(index)}
                    aria-current={isActive ? 'page' : undefined}
                    data-tip={item.name}
                    data-badge={item.badge ? true : undefined}
                    className={cn(
                      'sv1-tip sv1-item relative z-[1] flex h-11 w-full items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors lg:h-8 lg:px-3',
                      isActive ? 'font-semibold text-brand-text' : 'text-brand-text-mute hover:text-brand-text',
                    )}
                  >
                    <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} className={cn('shrink-0', isActive && !isCollapsed ? 'text-white' : '')} />
                    <span className="sv1-fade" style={{ '--d': index }}>
                      {item.name}
                    </span>
                    <span className="sv1-fade ml-auto flex items-center" style={{ '--d': index }}>
                      {item.badge
                        ? <span className="rounded-full bg-[var(--sv1-accent)] px-2 py-1 text-[11px] font-semibold text-white">{item.badge}</span>
                        : <kbd className="sv1-kbd rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-brand-text-mute">{index + 1}</kbd>}
                    </span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="mt-auto shrink-0 border-t border-border pt-1.5">
          <button
            type="button"
            data-tip="Dark mode"
            role="switch"
            aria-checked={theme === 'dark'}
            aria-label="Dark mode"
            onClick={toggleTheme}
            className="sv1-tip sv1-item flex h-11 w-full items-center gap-2 rounded-lg px-3.5 text-xs font-medium text-brand-text-mute transition-colors hover:text-brand-text lg:h-8 lg:px-3"
          >
            {theme === 'dark' ? <Sun size={16} className="shrink-0" /> : <Moon size={16} className="shrink-0" />}
            <span className="sv1-fade">Dark mode</span>
            <span className="sv1-fade ml-auto flex h-5 w-[34px] items-center rounded-full bg-brand-text-mute/20 px-0.5">
              <span className={cn('h-4 w-4 rounded-full bg-white shadow transition-transform', theme === 'dark' && 'translate-x-[14px] bg-[var(--sv1-accent)]')} />
            </span>
          </button>

          <div className="mt-1">
            <SidebarProfileMenu
              displayName={displayName}
              roleLabel={roleConfig.label}
              userEmail={userEmail}
              profilePath={profilePath}
              onSignOutRequest={openDialog}
            />
          </div>

          <button
            type="button"
            onClick={openDialog}
            data-tip="Sign Out"
            className="sv1-tip sv1-item mt-1 flex h-11 w-full items-center gap-2 rounded-lg px-3.5 text-xs font-medium text-brand-text-mute transition-colors hover:bg-red-50 hover:text-red-700 lg:h-8 lg:px-3"
          >
            <DoorOpen size={16} className="shrink-0" />
            <span className="sv1-fade">Sign Out</span>
          </button>
        </div>
      </aside>

      {paletteOpen && <SidebarPalette open entries={paletteEntries} onClose={() => setPaletteOpen(false)} />}

      {isDialogOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]" onClick={closeDialog} role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-title"
            aria-describedby="signout-desc"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl bg-white p-5 shadow-[0_20px_48px_rgba(5,5,5,0.22)]"
          >
            <div className="flex items-start justify-between">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
                <LogOut size={18} />
              </div>
              <button
                onClick={closeDialog}
                disabled={isSigningOut}
                aria-label="Close sign out dialog"
                className="flex size-10 shrink-0 items-center justify-center rounded-md text-brand-text-mute transition-colors hover:bg-muted disabled:opacity-50"
              >
                <X size={17} />
              </button>
            </div>

            <h2 id="signout-title" className="font-display mt-3 text-base font-bold tracking-tight text-brand-text">
              Sign out?
            </h2>
            <p id="signout-desc" className="mt-1 text-xs leading-relaxed text-brand-text-mute">
              You&apos;ll be signed out of <span className="font-semibold text-brand-text">{displayName}</span> ({roleConfig.label}) on this device.
            </p>

            {signOutError && (
              <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {signOutError}
              </p>
            )}

            <div className="mt-5 flex gap-2.5">
              <button
                onClick={closeDialog}
                disabled={isSigningOut}
                className="h-10 flex-1 rounded-full border border-border text-sm font-semibold text-brand-text transition-colors hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmSignOut}
                disabled={isSigningOut}
                className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-red-600 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                {isSigningOut ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Signing out…
                  </>
                ) : (
                  'Sign out'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
