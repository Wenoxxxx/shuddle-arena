# Shared Layouts

## App shell
`app/src/App.jsx` mounts `AuthProvider` and `BrowserRouter`; route trees choose landing or role dashboard layouts.

## Landing layout
Header and footer surround the public landing pages.

### `app/src/layouts/LandingLayouts.jsx`

```jsx
import { Outlet } from 'react-router-dom';
import { useSidebarTheme } from '../hooks/use-sidebar-theme';
import LandingHeader from '../components/landing/LandingHeader';
import LandingFooter from '../components/landing/LandingFooter';
import FloatingScrollbar from '../components/shared/FloatingScrollbar';
import '../pages/landing/landing.css';

export default function LandingLayouts() {
  const { theme, toggleTheme } = useSidebarTheme();

  return (
    <div className="arena-landing min-h-screen flex flex-col bg-brand-bg text-brand-text" data-theme={theme}>
      <LandingHeader theme={theme} onToggleTheme={toggleTheme} />

      {/* Main Content Area */}
      <main className="flex-grow">
        <Outlet />
      </main>

      <LandingFooter />
      <FloatingScrollbar />
    </div>
  );
}
```

### `app/src/layouts/DashboardLayout.jsx`

```jsx
import { useRef, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../app/auth';
import { dashboardPath } from '../lib/api';
import Sidebar from '../components/dashboard/Sidebar';
import Header from '../components/dashboard/Header';
import FloatingScrollbar from '../components/shared/FloatingScrollbar';
import { getRoleConfig } from '../app/role-config';
import '../pages/superadmin/superadmin.css';

export default function DashboardLayout({ role = 'superadmin' }) {
  const { currentUser, loading, error, refresh, logout } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [signOutRequest, setSignOutRequest] = useState(0);
  const contentRef = useRef(null);
  const roleConfig = { ...getRoleConfig(role), displayName: currentUser?.label };

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);
  const closeSidebar = () => setIsSidebarOpen(false);
  const toggleSidebarCollapse = () => setIsSidebarCollapsed((prev) => !prev);

  if (loading) return <p role="status">Loading your account…</p>;
  if (error) return <div role="alert">{error} <button onClick={refresh}>Retry</button></div>;
  if (!currentUser) return <Navigate to="/auth/login" replace />;
  const requiredRole = { courtOwner: 'court_owner', organizer: 'tournament_organizer' }[role] || role;
  if (!currentUser.roles.includes(requiredRole) && !currentUser.roles.includes('superadmin')) return <Navigate to={dashboardPath(currentUser)} replace />;

  return (
    <div className="h-[100dvh] min-h-[100dvh] w-full bg-[#eef3ed] dark:bg-[#101a13] p-0 sm:p-1">
      <div className="mx-auto flex h-full max-w-[1600px] items-stretch overflow-hidden rounded-none sm:rounded-[16px] bg-[#eef3ed] dark:bg-[#101a13] shadow-none sm:shadow-[0_10px_28px_rgba(12,96,23,0.07)]">
        <Sidebar
          onSignOut={logout}
          roleConfig={roleConfig}
          isOpen={isSidebarOpen}
          onClose={closeSidebar}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
          signOutRequest={signOutRequest}
        />

        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-none sm:rounded-l-[16px] sm:rounded-tl-[16px] bg-[#eef3ed] dark:bg-[#101a13] transition-all duration-200">
          <Header
            roleConfig={roleConfig}
            onSignOutRequest={() => setSignOutRequest(value => value + 1)}
            onMenuClick={toggleSidebar}
            onToggleCollapse={toggleSidebarCollapse}
            isSidebarCollapsed={isSidebarCollapsed}
          />

          <main ref={contentRef} className={`dashboard-shell flex-1 overflow-y-auto overflow-x-hidden bg-[#f7f8f4] dark:bg-background p-4 [scrollbar-gutter:stable] sm:p-6 ${role === 'superadmin' ? 'superadmin-shell' : ''}`}>
            <Outlet />
          </main>
          <FloatingScrollbar scrollRef={contentRef} />
        </div>
      </div>
    </div>
  );
}
```

### `app/src/components/dashboard/Sidebar.jsx`

```jsx
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogOut, Moon, Sun } from 'lucide-react';

import { authApi } from '../../lib/api';
import { cn } from '../../lib/utils';
import { useSidebarTheme } from '../../hooks/use-sidebar-theme';
import SidebarProfileMenu from './sidebar/SidebarProfileMenu';
import './Sidebar.css';

const defaultSignOut = authApi.logout;

function basePathFor(homePath) {
  return homePath.replace(/\/[^/]+$/, '');
}

/**
 * Sidebar V1 port: floating card, sliding pill + hover ghost,
 * theme switch, profile popover.
 * Keeps dashboard contract: role routes, mobile drawer, collapse, sign-out dialog.
 */
export default function Sidebar({ roleConfig, isOpen, onClose, isCollapsed, onToggleCollapse, onSignOut, signOutRequest = 0, userEmail = '' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useSidebarTheme();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [dismissedSignOutRequest, setDismissedSignOutRequest] = useState(0);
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
    setDismissedSignOutRequest(signOutRequest);
  }, [isSigningOut, signOutRequest]);
  const showSignOutDialog = isDialogOpen || signOutRequest > dismissedSignOutRequest;

  const confirmSignOut = async () => {
    setIsSigningOut(true);
    setSignOutError(null);
    try {
      if (onSignOut) await onSignOut();
      else await defaultSignOut();
      setIsDialogOpen(false);
      setDismissedSignOutRequest(signOutRequest);
      onClose?.();
      navigate('/auth/login');
    } catch (err) {
      setSignOutError(err?.message || 'Could not sign you out. Please try again.');
    } finally {
      setIsSigningOut(false);
    }
  };

  useEffect(() => {
    if (!showSignOutDialog) return;
    const onKey = (e) => { if (e.key === 'Escape') closeDialog(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSignOutDialog, closeDialog]);

  useEffect(() => {
    const onKey = (event) => {
      const meta = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (meta && key === 'b') {
        event.preventDefault();
        onToggleCollapse?.();
        return;
      }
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
  }, [flatNav, navigate, onClose, onToggleCollapse, toggleTheme]);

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
           'sv1 fixed left-0 top-0 z-50 flex h-[100dvh] w-[264px] shrink-0 flex-col bg-white p-3 shadow-2xl transition-[width,transform] duration-200 ease-out motion-reduce:transition-none lg:sticky lg:mx-3 lg:h-auto lg:min-h-0 lg:self-stretch lg:rounded-2xl lg:border lg:border-border lg:p-2 lg:shadow-[0_18px_40px_-16px_rgba(20,23,28,0.22)] dark:bg-card',
          isCollapsed && 'sv1-collapsed lg:w-[52px]',
          !isCollapsed && 'lg:w-[220px]',
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
          <div className={cn('flex h-14 shrink-0 items-center px-2 lg:h-12', isCollapsed && 'lg:justify-center lg:px-0')}>
          <button
            type="button"
            aria-label="Shuddle Arena home"
            onClick={() => { if (isCollapsed) onToggleCollapse?.(); }}
            className={cn('grid h-8 w-8 flex-none place-items-center rounded-[10px] bg-brand-accent text-[11px] font-bold text-white lg:h-7 lg:w-7', isCollapsed && 'cursor-pointer')}
          >
            SA
          </button>
            <div className="sv1-fade ml-2.5 min-w-0 flex-1 leading-tight">
            <p className="truncate font-display text-[11px] font-bold leading-4 text-brand-text">Shuddle Arena</p>
            <p className="truncate text-[10px] leading-4 text-brand-text-mute">{roleConfig.label}</p>
           </div>
          </div>

          <nav aria-label="Sidebar navigation" onMouseLeave={hideGhost} className="sv1-nav relative mt-2 min-h-0 flex-1 overflow-y-auto py-1">
          <div ref={ghostRef} className="sv1-ghost bg-muted/70" style={{ opacity: 0 }} />
          <div ref={pillRef} className={cn('sv1-pill bg-muted', isCollapsed && 'bg-transparent')} style={{ opacity: 0 }}>
            {!isCollapsed && <span aria-hidden="true" className="absolute left-2 top-[8px] h-7 w-7 rounded-lg bg-[var(--sv1-accent)] lg:top-1 lg:h-6 lg:w-6" />}
          </div>

          {roleConfig.navigationGroups.map((group) => (
            <div key={group.label} className="sv1-group">
               <p className="sv1-group-label flex h-5 items-center px-3.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-brand-text-mute lg:px-3">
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
                    aria-label={item.name}
                    data-tip={item.name}
                    data-badge={item.badge ? true : undefined}
                    className={cn(
                       'sv1-tip sv1-item relative z-[1] flex h-9 w-full items-center gap-2 rounded-lg px-3.5 text-xs font-medium transition-colors lg:px-3',
                      isActive ? 'font-semibold text-brand-text' : 'text-brand-text-mute hover:text-brand-text',
                    )}
                  >
                    <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} className={cn('shrink-0', isActive && !isCollapsed ? 'text-white' : '')} />
                    <span className="sv1-fade min-w-0 truncate leading-4" style={{ '--d': index }}>
                      {item.name}
                    </span>
                    <span className="sv1-fade ml-auto flex shrink-0 items-center" style={{ '--d': index }}>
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

         <div className="mt-auto shrink-0 border-t border-border pt-2">
          <button
            type="button"
            data-tip="Dark mode"
            role="switch"
            aria-checked={theme === 'dark'}
            aria-label="Dark mode"
            onClick={toggleTheme}
             className="sv1-tip sv1-item flex h-11 w-full items-center gap-2 rounded-lg px-3.5 text-xs font-medium text-brand-text-mute transition-colors hover:text-brand-text lg:px-3"
          >
             <Moon size={16} className="sv1-moon shrink-0" />
             <Sun size={16} className="sv1-sun shrink-0" />
             <span className="sv1-fade">Dark mode</span>
             <span aria-hidden="true" className="sv1-fade sv1-switch ml-auto" />
          </button>

           <div className="mt-2">
            <SidebarProfileMenu
              displayName={displayName}
              roleLabel={roleConfig.label}
              userEmail={userEmail}
              profilePath={profilePath}
              onSignOutRequest={openDialog}
            />
          </div>

        </div>
      </aside>

       {showSignOutDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]" onClick={closeDialog} role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-title"
            aria-describedby="signout-desc"
            onClick={(e) => e.stopPropagation()}
             className="w-full max-w-sm rounded-xl bg-white dark:bg-card p-5 text-center shadow-[0_20px_48px_rgba(5,5,5,0.22)]"
           >
             <div className="flex justify-center">
               <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
                 <LogOut size={18} />
               </div>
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
```

### `app/src/components/dashboard/Sidebar.css`

```css
/* Scoped sidebar motion, compact desktop sizing, and overflow treatment. */
.sv1 {
  --sv1-ease: cubic-bezier(0.32, 0.72, 0, 1);
  --sv1-spring: cubic-bezier(0.34, 1.3, 0.64, 1);
  --sv1-accent: #0c6017;
  --sv1-accent-ink: #ffffff;
}

.sv1[data-theme='dark'] {
  --sv1-accent: #0c6017;
  --sv1-accent-ink: #ffffff;
}

.sv1-switch {
  position: relative;
  display: inline-block;
  width: 34px;
  height: 20px;
  flex: none;
  border-radius: 99px;
  background: color-mix(in srgb, var(--color-brand-text-mute) 20%, transparent);
  transition: background 0.3s;
}

.sv1-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
  transition: transform 0.45s var(--sv1-spring), background 0.3s;
}

.sv1[data-theme='dark'] .sv1-switch { background: var(--sv1-accent); }
.sv1[data-theme='dark'] .sv1-switch::after { transform: translateX(14px); background: var(--sv1-accent-ink); }
.sv1-sun { display: none; }
.sv1[data-theme='dark'] .sv1-sun { display: block; }
.sv1[data-theme='dark'] .sv1-moon { display: none; }

.sv1-fade {
  opacity: 1;
  transition: opacity 0.25s ease calc(var(--d, 0) * 22ms + 0.14s);
}

.sv1-collapsed .sv1-fade {
  opacity: 0;
  pointer-events: none;
  transition-duration: 0.12s;
  transition-delay: 0s;
}

.sv1-pill,
.sv1-ghost {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 36px;
  border-radius: 8px;
  pointer-events: none;
}

.sv1-pill {
  transition: transform 0.6s var(--sv1-spring), background-color 0.3s, box-shadow 0.3s;
}

.sv1-ghost {
  transition: transform 0.32s var(--sv1-ease), opacity 0.2s;
}

.sv1-item svg {
  transition: transform 0.4s var(--sv1-spring), color 0.2s;
}

.sv1-item:hover svg {
  transform: translateY(-1px) scale(1.07);
}

.sv1-kbd {
  opacity: 0;
  transition: opacity 0.2s;
}

.sv1-item:hover .sv1-kbd,
.sv1-item:focus-visible .sv1-kbd {
  opacity: 1;
}

.sv1-tip {
  position: relative;
}

.sv1-collapsed .sv1-tip::after {
  content: attr(data-tip);
  position: absolute;
  left: calc(100% + 14px);
  top: 50%;
  transform: translate(-4px, -50%);
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--color-brand-text, #050505);
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.18s, transform 0.25s var(--sv1-ease);
  z-index: 30;
}

.sv1-collapsed .sv1-tip:hover::after {
  opacity: 1;
  transform: translate(0, -50%);
  transition-delay: 0.12s;
}

.sv1-nav {
  scrollbar-width: none;
}

.sv1-nav::-webkit-scrollbar {
  display: none;
}

.sv1-group {
  padding-bottom: 6px;
}

.sv1-group + .sv1-group {
  margin-top: 10px;
}

.sv1-nav .sv1-item {
  margin-bottom: 3px;
}

.sv1-nav .sv1-item:last-child {
  margin-bottom: 0;
}

@media (min-width: 64rem) {
  .sv1 .sv1-item {
    height: 32px;
    gap: 8px;
    font-size: 12px;
  }

  .sv1-item > svg {
    width: 15px;
    height: 15px;
  }

  .sv1 .sv1-group-label {
    height: 22px;
  }

  .sv1-kbd {
    font-size: 10px;
  }

  .sv1-pill,
  .sv1-ghost {
    left: 4px;
    right: 4px;
    height: 32px;
  }

  .sv1-pill > span {
    width: 26px;
    height: 26px;
    left: 3px;
    top: 3px;
    border-radius: 6px;
  }

  .sv1-collapsed .sv1-fade {
    display: none;
  }

  .sv1-collapsed .sv1-pill,
  .sv1-collapsed .sv1-ghost {
    left: calc(50% - 16px);
    right: auto;
    width: 32px;
  }

  .sv1-collapsed .sv1-group-label {
    display: none;
  }

  .sv1-collapsed .sv1-tip {
    justify-content: center;
    padding-inline: 0;
  }

  .sv1-collapsed .sv1-profile-avatar {
    width: 28px;
    height: 28px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .sv1 *,
  .sv1 *::before,
  .sv1 *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
```

### `app/src/components/dashboard/Header.jsx`

```jsx
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, Settings, User } from 'lucide-react';
import { notificationApi } from '../../lib/api';

export default function Header({ roleConfig, onMenuClick, onToggleCollapse, isSidebarCollapsed, onSignOutRequest }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [activeMenu, setActiveMenu] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationError, setNotificationError] = useState('');
  const [loading, setLoading] = useState(false);
  const headerRef = useRef(null);
  const basePath = roleConfig.homePath.replace(/\/[^/]+$/, '');
  const pages = roleConfig.navigationGroups.flatMap(group => group.items.map(item => ({ ...item, path: `${basePath}/${item.segment}` })));
  const results = pages.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()));
  const unread = notifications.some(item => !item.readAt);

  useEffect(() => {
    if (!activeMenu) return;
    const onPointerDown = event => { if (!headerRef.current?.contains(event.target)) setActiveMenu(null); };
    const onKeyDown = event => { if (event.key === 'Escape') setActiveMenu(null); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown); };
  }, [activeMenu]);

  const toggleNotifications = async () => {
    if (activeMenu === 'notifications') { setActiveMenu(null); return; }
    setActiveMenu('notifications');
    setLoading(true);
    setNotificationError('');
    try {
      const { data } = await notificationApi.list();
      setNotifications(data);
    } catch (error) { setNotificationError(error.message); }
    finally { setLoading(false); }
  };

  const markRead = async item => {
    if (item.readAt) return;
    try {
      await notificationApi.markRead(item._id);
      setNotifications(current => current.map(entry => entry._id === item._id ? { ...entry, readAt: new Date().toISOString() } : entry));
    } catch (error) { setNotificationError(error.message); }
  };

  return (
    <header ref={headerRef} className="sticky top-0 z-30 border-b border-border bg-white/80 backdrop-blur-xl dark:bg-card/90">
      <div className="flex h-14 items-center justify-between gap-2 px-4 sm:px-5 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button type="button" onClick={onMenuClick} aria-label="Open navigation" className="flex size-9 shrink-0 items-center justify-center rounded-md text-brand-text-mute hover:bg-muted lg:hidden"><Menu size={19} /></button>
          <button type="button" onClick={onToggleCollapse} className="hidden size-9 shrink-0 items-center justify-center rounded-md text-brand-text-mute hover:bg-muted lg:flex" aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{isSidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" />
            <input type="search" value={search} onChange={event => { setSearch(event.target.value); setActiveMenu('search'); }} onFocus={() => setActiveMenu('search')}
              onKeyDown={event => { if (event.key === 'Enter' && results.length) { navigate(results[0].path); setActiveMenu(null); setSearch(''); } }}
              aria-label="Search dashboard pages" aria-expanded={activeMenu === 'search'} placeholder={roleConfig.searchPlaceholder}
              className="h-9 w-full rounded-full border border-border bg-muted/30 py-1.5 pl-9 pr-3 text-xs text-brand-text placeholder:text-brand-text-mute focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            {activeMenu === 'search' && <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-72 overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-lg" role="listbox" aria-label="Dashboard pages">
              {results.length ? results.map(item => <Link key={item.path} to={item.path} role="option" aria-selected="false" onClick={() => { setActiveMenu(null); setSearch(''); }} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted focus-visible:bg-muted"><item.icon size={16} aria-hidden="true" />{item.name}</Link>) : <p className="px-3 py-2 text-sm text-muted-foreground">No matching pages</p>}
            </div>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="relative">
            <button type="button" onClick={toggleNotifications} aria-label="Notifications" aria-expanded={activeMenu === 'notifications'} aria-haspopup="true" className="relative flex size-9 items-center justify-center rounded-full text-brand-text-mute hover:bg-muted hover:text-brand-text">
              <Bell size={17} />{unread && <span className="absolute right-2 top-2 size-2 rounded-full border-2 border-white bg-red-500 dark:border-card" />}
            </button>
            {activeMenu === 'notifications' && <div className="absolute right-0 top-full z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-lg border border-border bg-card p-2 text-card-foreground shadow-lg">
              <h2 className="px-2 py-2 text-sm font-semibold">Notifications</h2>
              {notificationError && <p role="alert" className="px-2 py-2 text-xs text-destructive">{notificationError}</p>}
              {loading ? <p role="status" className="px-2 py-3 text-sm text-muted-foreground">Loading notifications…</p> : notifications.length ? <ul className="max-h-72 overflow-y-auto divide-y divide-border">{notifications.map(item => <li key={item._id}><button type="button" onClick={() => markRead(item)} className="w-full rounded-md px-2 py-3 text-left hover:bg-muted"><span className="flex items-center gap-2 text-sm font-medium">{!item.readAt && <span className="size-2 shrink-0 rounded-full bg-primary" />}{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.message}</span></button></li>)}</ul> : !notificationError && <p className="px-2 py-3 text-sm text-muted-foreground">No notifications yet.</p>}
            </div>}
          </div>
          <div className="h-8 w-px bg-border" />
          <div className="relative">
            <button type="button" onClick={() => setActiveMenu(activeMenu === 'profile' ? null : 'profile')} aria-label="Account menu" aria-expanded={activeMenu === 'profile'} aria-haspopup="true" className="flex items-center gap-1.5 rounded-full border border-border bg-card px-1.5 py-1 text-left hover:bg-muted">
              <span className="flex size-7 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent"><User size={16} /></span>
              <span className="hidden space-y-0.5 md:block"><span className="block text-xs font-semibold leading-tight text-brand-text">{roleConfig.displayName}</span><span className="block text-[10px] leading-tight text-brand-text-mute">{roleConfig.label}</span></span>
              <ChevronDown size={16} className="hidden text-brand-text-mute md:block" />
            </button>
            {activeMenu === 'profile' && <div className="absolute right-0 top-full z-40 mt-2 w-48 rounded-lg border border-border bg-card p-1 text-sm shadow-lg">
              <Link to={`${basePath}/profile`} onClick={() => setActiveMenu(null)} className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-muted"><User size={16} /> Profile</Link>
              <Link to={`${basePath}/settings`} onClick={() => setActiveMenu(null)} className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-muted"><Settings size={16} /> Settings</Link>
              <button type="button" onClick={() => { setActiveMenu(null); onSignOutRequest(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-muted"><LogOut size={16} /> Sign out</button>
            </div>}
          </div>
        </div>
      </div>
    </header>
  );
}
```

### `app/src/components/landing/LandingHeader.jsx`

```jsx
import { Button } from '../ui/Button';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import arenaLogo from '../../assets/sa-logo-transparent.svg';
import arenaLogoWhite from '../../assets/sa-logo-transparent-white.svg';
import { Moon, Sun } from 'lucide-react';

const navItems = [
  { label: 'Home', href: '#home' },
  { label: 'About', href: '#about' },
  { label: 'Services', href: '#services' },
  { label: 'Location', href: '#locations' },

];

export default function LandingHeader({ theme = 'light', onToggleTheme = () => {} }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const themeToggle = (
    <button type="button" className="arena-theme-toggle" onClick={onToggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={theme === 'dark'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );

  return (
    <header className="arena-header">
      <div className="arena-container">
        <div className="arena-header-inner">
          <Link to="/" id="header-logo-link" onClick={() => setIsMenuOpen(false)}>
            <img src={theme === 'dark' ? arenaLogoWhite : arenaLogo} alt="Shuddle Arena" className="arena-header-logo" />
          </Link>

          <nav aria-label="Main navigation" className="arena-desktop-nav hidden">
            {navItems.map((item) => (
              <a key={item.label} href={item.href} className="arena-nav-link">
                {item.label}
              </a>
            ))}
          </nav>

          <div className="arena-header-actions hidden">
            {themeToggle}
            <Button nativeButton={false} render={<Link role="link" to="/auth/login" />} variant="ghost" size="sm" id="header-signin-link" className="arena-login-link">
              Login
            </Button>
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="default" size="sm" id="header-signup-link" className="arena-signup-link">
              Sign Up
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Button>
          </div>

          <div className="arena-mobile-actions flex items-center gap-2">
            {themeToggle}
            <Button variant="ghost" size="icon"
              onClick={() => setIsMenuOpen((v) => !v)}
              aria-expanded={isMenuOpen}
              aria-controls="landing-mobile-navigation"
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              className="arena-menu-toggle"
            >
              {isMenuOpen ? (
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </Button>
          </div>
        </div>
      </div>

      {isMenuOpen && (
        <div className="arena-mobile-menu border-t border-gray-200/60 bg-brand-bg/95 backdrop-blur-lg">
          <nav aria-label="Mobile navigation" id="landing-mobile-navigation" className="arena-container flex flex-col gap-1">
            {navItems.map((item) => (
              <a key={item.label} href={item.href} onClick={() => setIsMenuOpen(false)} className="rounded-2xl px-4 py-2.5 text-sm font-medium text-brand-text hover:bg-brand-nav-hover">
                {item.label}
              </a>
            ))}
            <Button nativeButton={false} render={<Link role="link" to="/auth/signup" />} variant="default" size="sm" onClick={() => setIsMenuOpen(false)} className="arena-signup-link mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-brand-accent px-4 py-3 text-sm font-semibold text-white hover:bg-[#094d12]">
              Book a Court
            </Button>
          </nav>
        </div>
      )}
    </header>
  );
}
```

### `app/src/components/landing/LandingFooter.jsx`

```jsx
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

export default function LandingFooter() {
  return (
    <footer className="arena-footer">
      <div className="arena-container">
        <div className="arena-footer-top">
          <div className="arena-footer-intro"><p className="arena-eyebrow">Keep the game going</p><h2>See you on<br />the court.</h2></div>
          <nav aria-label="Explore Shuddle Arena"><h3>Explore</h3><a href="#services">Our services</a><a href="#locations">Find a court</a><Link to="/auth/login">Tournaments <ArrowUpRight size={14} aria-hidden="true" /></Link></nav>
          <nav aria-label="Join Shuddle Arena"><h3>Join in</h3><Link to="/auth/signup" id="footer-signup-link">Create an account <ArrowUpRight size={14} aria-hidden="true" /></Link><Link to="/auth/login" id="footer-login-link">Sign in</Link><a href="#about">About Shuddle</a></nav>
        </div>
        <p className="arena-footer-wordmark" aria-hidden="true"><span>Shuddle</span><span>Arena</span></p>
        <div className="arena-footer-bottom"><span>&copy; {new Date().getFullYear()} AAGO SYSTEMS</span><span>Badminton. Pickleball. Community.</span><a href="#home">Back to top</a></div>
      </div>
    </footer>
  );
}
```

### `app/src/components/landing/court-map.css`

```css
/* Leaflet chrome only; keep map tiles legible and attribution visible. */
.arena-map-frame {
  /* Contain Leaflet's high-z-index panes/controls below the sticky header. */
  isolation: isolate;
  z-index: 0;
}

.arena-map-frame .leaflet-container {
  background: var(--color-brand-bg);
  font-family: var(--font-sans);
}

.arena-map-zoom {
  position: absolute;
  z-index: 1000;
  top: 16px;
  left: 16px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--color-brand-accent) 18%, transparent);
  border-radius: 12px;
  box-shadow: 0 8px 24px rgb(5 5 5 / 12%);
}

.arena-map-zoom button {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  background: var(--color-brand-bg);
  color: var(--color-brand-accent);
  cursor: pointer;
}

.arena-map-zoom button + button {
  border-top: 1px solid color-mix(in srgb, var(--color-brand-accent) 15%, transparent);
}

.arena-map-zoom button:hover,
.arena-map-zoom button:focus-visible {
  background: var(--color-brand-accent);
  color: white;
}

.arena-landing[data-theme="dark"] .arena-map-zoom button {
  color: var(--arena-accent-ink);
}

.arena-landing[data-theme="dark"] .arena-map-zoom button:hover,
.arena-landing[data-theme="dark"] .arena-map-zoom button:focus-visible {
  color: white;
}

.arena-map-zoom button:focus-visible {
  outline: 3px solid var(--color-brand-accent);
  outline-offset: -3px;
}

.arena-map-frame .leaflet-tooltip.arena-map-label {
  border: 1px solid color-mix(in srgb, var(--color-brand-accent) 18%, transparent);
  border-radius: 14px;
  background: var(--color-brand-bg);
  color: var(--color-brand-text);
  box-shadow: 0 12px 30px rgb(5 5 5 / 16%);
  padding: 10px 14px;
  text-align: center;
  line-height: 1.6;
  font-size: 13px;
  white-space: normal;
  box-sizing: border-box;
  width: min(220px, calc(100vw - 64px));
  overflow-wrap: anywhere;
  pointer-events: none;
}

.arena-map-frame .leaflet-tooltip.arena-map-label strong,
.arena-map-frame .leaflet-tooltip.arena-map-label span { display: block; }
.arena-map-frame .leaflet-tooltip.arena-map-label strong { color: var(--color-brand-accent); }
.arena-landing[data-theme="dark"] .leaflet-tooltip.arena-map-label strong { color: var(--arena-accent-ink); }
.arena-map-frame .leaflet-tooltip-top.arena-map-label::before { border-top-color: var(--color-brand-bg); }

.arena-map-frame .leaflet-control-attribution {
  padding: 3px 8px;
  background: color-mix(in srgb, var(--color-brand-bg) 92%, transparent);
  color: var(--color-brand-text-mute);
  font-size: 10px;
}
.arena-map-frame .leaflet-control-attribution a { color: var(--color-brand-accent); }

.arena-map-marker {
  display: block;
  background: none;
  border: 0;
  filter: drop-shadow(0 5px 7px rgb(5 5 5 / 28%));
}

.arena-map-marker svg {
  color: var(--color-brand-accent);
  stroke: white;
}

.arena-map-marker svg circle {
  fill: white;
  stroke: white;
}
```
