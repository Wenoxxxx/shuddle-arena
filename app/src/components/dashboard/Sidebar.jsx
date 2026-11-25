import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogOut } from 'lucide-react';

import { authApi } from '../../lib/api';
import { playerInitials } from '../../lib/initials';
import { Button } from '../ui/Button';
import { cn } from '../../lib/utils';
import SidebarProfileMenu from './sidebar/SidebarProfileMenu';
import logoGreen from '../../assets/sa-new-logo-transparent.svg';
import logoWhite from '../../assets/sa-new-logo-transparent-white.svg';
import './Sidebar.css';

const defaultSignOut = authApi.logout;

function basePathFor(homePath) {
  return homePath.replace(/\/[^/]+$/, '');
}

/**
 * Sidebar V1 port: floating card, sliding pill + hover ghost,
 * profile popover (the theme switch lives in Header).
 * Keeps dashboard contract: role routes, mobile drawer, collapse, sign-out dialog.
 */
export default function Sidebar({ roleConfig, isOpen, onClose, isCollapsed, onToggleCollapse, onSignOut, signOutRequest = 0, userEmail = '', userId = '' }) {
  const location = useLocation();
  const navigate = useNavigate();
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
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flatNav, navigate, onClose, onToggleCollapse]);

  const displayName = roleConfig.displayName || 'Account';
  const profilePath = `${basePath}/profile`;
  const indexByPath = useMemo(() => new Map(flatNav.map((entry, index) => [entry.path, index])), [flatNav]);

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={onClose} />}

      <aside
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
            className={cn('sv1-brand-mark grid h-8 w-8 flex-none place-items-center rounded-[10px] bg-brand-accent text-[11px] font-bold text-white lg:h-7 lg:w-7', isCollapsed && 'cursor-pointer')}
          >
            <span className="sv1-logo-default" aria-hidden="true">SA</span>
            <img src={logoGreen} alt="" className="sv1-logo-light hidden h-full w-full object-contain" />
            <img src={logoWhite} alt="" className="sv1-logo-dark hidden h-full w-full object-contain" />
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
            <div key={group.label ?? group.items[0].segment} className="sv1-group">
              {/* A group may omit its label, e.g. a lone Profile link that needs no heading. */}
              {group.label && <p className="sv1-group-label flex h-5 items-center px-3.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-brand-text-mute lg:px-3">
                <span className="sv1-fade">{group.label}</span>
              </p>}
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
                    aria-label={isCollapsed ? item.name : undefined}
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
                        : <kbd aria-hidden="true" className="sv1-kbd rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium text-brand-text-mute">{index + 1}</kbd>}
                    </span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

         <div className="mt-auto shrink-0 border-t border-border pt-2">
           <div>
            <SidebarProfileMenu
              userId={userId}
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
        <div className="popup-scrim" onClick={closeDialog} role="presentation">
          {/* Signing out is reversible, so it uses the brand action color, not red; the account card shows exactly who is leaving. */}
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-title"
            aria-describedby="signout-desc"
            onClick={(e) => e.stopPropagation()}
            className="signout-dialog max-h-[90vh] w-full max-w-[400px] overflow-y-auto border border-border bg-card p-6 shadow-xl"
          >
            <h2 id="signout-title" className="font-display text-lg font-semibold tracking-tight text-foreground">
              Sign out of Shuddle Arena?
            </h2>
            <p id="signout-desc" className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              You&apos;ll be signed out on this device. Sign back in with your email and password, or with Google.
            </p>

            <div className="mt-5 flex items-center gap-3 border border-border bg-muted/40 p-3">
              <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-accent text-sm font-semibold text-white">{playerInitials(displayName)}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{displayName}</p>
                {userEmail && <p className="truncate text-xs text-muted-foreground">{userEmail}</p>}
              </div>
              <span className="shrink-0 rounded-full bg-brand-accent/10 px-2.5 py-1 text-[11px] font-medium text-brand-accent">{roleConfig.label}</span>
            </div>

            {signOutError && (
              <p role="alert" className="mt-4 text-sm text-destructive">{signOutError}</p>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {/* Cancel takes focus first so an accidental Enter keeps the session. */}
              <Button type="button" variant="outline" autoFocus onClick={closeDialog} disabled={isSigningOut} className="w-full sm:w-auto">
                Stay signed in
              </Button>
              <Button type="button" onClick={confirmSignOut} disabled={isSigningOut} className="w-full gap-2 sm:w-auto">
                {isSigningOut
                  ? <><Loader2 size={16} className="animate-spin" aria-hidden="true" />Signing out…</>
                  : <><LogOut size={16} aria-hidden="true" />Sign out</>}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
