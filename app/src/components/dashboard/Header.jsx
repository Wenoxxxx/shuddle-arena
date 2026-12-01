import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Bell, ChevronDown, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings, Sun, User } from 'lucide-react';
import { toast } from 'sonner';
import { notificationApi } from '../../lib/api';
import { canOpenRoute, getNotificationRoute, routeDashboard } from '../../lib/notification-route';
import { canAccessOrganizer } from '../../lib/access';
import { useCurrentTournament } from '../../app/current-tournament';
import { useSidebarTheme } from '../../hooks/use-sidebar-theme';
import UserAvatar from '../profile/UserAvatar';

const UNREAD_POLL_MS = 60000;

export default function Header({ roleConfig, onMenuClick, onToggleCollapse, isSidebarCollapsed, onSignOutRequest, userId = '', user = null }) {
  const navigate = useNavigate();
  const currentTournament = useCurrentTournament();
  const { theme, toggleTheme } = useSidebarTheme();
  const [search, setSearch] = useState('');
  const [activeMenu, setActiveMenu] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationError, setNotificationError] = useState('');
  const [loading, setLoading] = useState(false);
  const headerRef = useRef(null);
  const basePath = roleConfig.homePath.replace(/\/[^/]+$/, '');
  const pages = roleConfig.navigationGroups.flatMap(group => group.items.map(item => ({ ...item, path: `${basePath}/${item.segment}` })));
  // Organizer is an upgrade on a player account, so these users move between both workspaces.
  const switchView = canAccessOrganizer(user) && { '/organizer': { to: '/player/dashboard', label: 'Player' }, '/player': { to: '/organizer/dashboard', label: 'Organizer' } }[basePath];
  const results = pages.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()));
  const [unreadCount, setUnreadCount] = useState(0);
  // The server count drives the dot so it shows before the menu is ever opened.
  const refreshUnread = useCallback(() => notificationApi.unreadCount()
    .then(({ data }) => setUnreadCount(data.count)).catch(() => {}), []);

  useEffect(() => {
    void refreshUnread();
    const timer = window.setInterval(refreshUnread, UNREAD_POLL_MS);
    window.addEventListener('focus', refreshUnread);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refreshUnread); };
  }, [refreshUnread]);

  useEffect(() => {
    if (!activeMenu) return;
    const onPointerDown = event => { if (!headerRef.current?.contains(event.target)) setActiveMenu(null); };
    const onKeyDown = event => { if (event.key === 'Escape') setActiveMenu(null); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown); };
  }, [activeMenu]);

  // "T" toggles the theme anywhere on the dashboard except while typing.
  useEffect(() => {
    const onKey = event => {
      const tag = event.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable;
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === 't') toggleTheme();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleTheme]);

  const toggleNotifications = async () => {
    if (activeMenu === 'notifications') { setActiveMenu(null); return; }
    setActiveMenu('notifications');
    setLoading(true);
    setNotificationError('');
    try {
      const { data } = await notificationApi.list();
      setNotifications(data);
      void refreshUnread();
    } catch (error) { setNotificationError(error.message); }
    finally { setLoading(false); }
  };

  // The badge drops before the request settles; a failed write puts the notice back.
  const markRead = async item => {
    const readAt = new Date().toISOString();
    setNotifications(current => current.map(entry => entry._id === item._id ? { ...entry, readAt } : entry));
    setUnreadCount(count => Math.max(0, count - 1));
    try { await notificationApi.markRead(item._id); }
    catch {
      setNotifications(current => current.map(entry => entry._id === item._id ? { ...entry, readAt: null } : entry));
      void refreshUnread();
    }
  };

  const openNotification = item => {
    setActiveMenu(null);
    if (!item.readAt) void markRead(item);
    const route = getNotificationRoute(item, user);
    if (!route) return;
    // Stay put with a reason instead of landing on another role's dashboard; DashboardLayout and the API still enforce access.
    if (user && !canOpenRoute(route, user)) { toast.error("You don't have access to this page."); return; }
    // Never switch workspaces silently: offer the switch so the user knows which view they land in.
    const target = routeDashboard(route);
    if (target && target !== basePath) {
      const label = target === '/organizer' ? 'Organizer' : 'Player';
      toast.info(`This opens in your ${label} view.`, { action: { label: `Open in ${label} view`, onClick: () => navigate(route) } });
      return;
    }
    navigate(route);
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
              aria-label="Search dashboard pages" placeholder={roleConfig.searchPlaceholder}
              className="h-9 w-full text-ellipsis rounded-full border border-border bg-muted/30 py-1.5 pl-9 pr-3 text-xs text-brand-text placeholder:text-brand-text-mute focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            {activeMenu === 'search' && <div className="absolute left-0 right-0 top-full z-40 mt-2 max-h-72 overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-lg" role="listbox" aria-label="Dashboard pages">
              {results.length ? results.map(item => <Link key={item.path} to={item.path} role="option" aria-selected="false" onClick={() => { setActiveMenu(null); setSearch(''); }} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted focus-visible:bg-muted"><item.icon size={16} aria-hidden="true" />{item.name}</Link>) : <p className="px-3 py-2 text-sm text-muted-foreground">No matching pages</p>}
            </div>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {currentTournament?.tournament && (
            <div className="hidden min-w-0 max-w-[14rem] text-right lg:block" title={currentTournament.tournament.name}>
              <span className="block text-[10px] uppercase tracking-wide text-brand-text-mute">Current tournament</span>
              <span className="block truncate text-xs font-semibold text-brand-text">{currentTournament.tournament.name}</span>
            </div>
          )}
          <div className="relative">
            <button type="button" onClick={toggleNotifications} aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'} aria-expanded={activeMenu === 'notifications'} aria-haspopup="true" className="relative flex size-9 items-center justify-center rounded-full text-brand-text-mute hover:bg-muted hover:text-brand-text">
              <Bell size={17} />{unreadCount > 0 && <span data-testid="unread-dot" aria-hidden="true" className="absolute right-2 top-2 size-2 rounded-full border-2 border-white bg-red-500 dark:border-card" />}
            </button>
            {activeMenu === 'notifications' && <div className="absolute right-0 top-full z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-lg border border-border bg-card p-2 text-card-foreground shadow-lg">
              <h2 className="px-2 py-2 text-sm font-semibold">Notifications</h2>
              {notificationError && <p role="alert" className="px-2 py-2 text-xs text-destructive">{notificationError}</p>}
              {loading ? <p role="status" className="px-2 py-3 text-sm text-muted-foreground">Loading notifications…</p> : notifications.length ? <ul className="max-h-72 overflow-y-auto divide-y divide-border">{notifications.map(item => <li key={item._id}><button type="button" onClick={() => openNotification(item)} className="w-full cursor-pointer rounded-md px-2 py-3 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"><span className="flex items-center gap-2 text-sm font-medium">{!item.readAt && <span className="size-2 shrink-0 rounded-full bg-primary" />}{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.message}</span></button></li>)}</ul> : !notificationError && <p className="px-2 py-3 text-sm text-muted-foreground">No notifications yet.</p>}
            </div>}
          </div>
          <button type="button" role="switch" aria-checked={theme === 'dark'} aria-label="Dark mode" title={theme === 'dark' ? 'Switch to light mode (T)' : 'Switch to dark mode (T)'} onClick={toggleTheme}
            className="flex size-9 items-center justify-center rounded-md text-brand-text-mute hover:bg-muted hover:text-brand-text">
            {theme === 'dark' ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </button>
          <div className="h-8 w-px bg-border" />
          <div className="relative">
            <button type="button" onClick={() => setActiveMenu(activeMenu === 'profile' ? null : 'profile')} aria-label={`Account menu for ${roleConfig.displayName ?? ''} ${roleConfig.label}`} aria-expanded={activeMenu === 'profile'} aria-haspopup="true" className="flex items-center gap-1.5 rounded-full border border-border bg-card px-1.5 py-1 text-left hover:bg-muted">
              <UserAvatar subjectId={userId} className="size-7" fallback={<span className="flex size-7 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent"><User size={16} /></span>} />
              <span className="hidden space-y-0.5 md:block"><span className="block text-xs font-semibold leading-tight text-brand-text">{roleConfig.displayName}</span>{' '}<span className="block text-[10px] leading-tight text-brand-text-mute">{roleConfig.label}</span></span>
              <ChevronDown size={16} className="hidden text-brand-text-mute md:block" />
            </button>
            {activeMenu === 'profile' && <div className="absolute right-0 top-full z-40 mt-2 w-48 rounded-lg border border-border bg-card p-1 text-sm shadow-lg">
              <Link to={`${basePath}/profile`} onClick={() => setActiveMenu(null)} className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-muted"><User size={16} /> Profile</Link>
              <Link to={`${basePath}/settings`} onClick={() => setActiveMenu(null)} className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-muted"><Settings size={16} /> Settings</Link>
              {switchView && <Link to={switchView.to} onClick={() => setActiveMenu(null)} className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-muted"><ArrowLeftRight size={16} /> Switch to {switchView.label} view</Link>}
              <button type="button" onClick={() => { setActiveMenu(null); onSignOutRequest(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-muted"><LogOut size={16} /> Sign out</button>
            </div>}
          </div>
        </div>
      </div>
    </header>
  );
}
