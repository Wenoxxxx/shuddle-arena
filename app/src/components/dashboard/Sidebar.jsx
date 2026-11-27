import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogOut } from 'lucide-react';

import { authApi } from '../../lib/api';
import { playerInitials } from '../../lib/initials';
import { Button } from '../ui/Button';
import { cn } from '../../lib/utils';
import SidebarNav from './sidebar/SidebarNav';
import SidebarProfileMenu from './sidebar/SidebarProfileMenu';
import logoGreen from '../../assets/sa-new-logo-transparent.svg';
import logoWhite from '../../assets/sa-new-logo-transparent-white.svg';
import './Sidebar.css';

const defaultSignOut = authApi.logout;

function basePathFor(homePath) {
  return homePath.replace(/\/[^/]+$/, '');
}

/**
 * Sidebar: category dropdowns, icon rail with flyouts, profile popover (the theme switch lives in Header).
 * Keeps dashboard contract: role routes, mobile drawer, collapse, sign-out dialog.
 */
export default function Sidebar({ roleConfig, isOpen, onClose, isCollapsed, onToggleCollapse, onSignOut, signOutRequest = 0, userEmail = '', userId = '' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [dismissedSignOutRequest, setDismissedSignOutRequest] = useState(0);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(null);

  // The mobile drawer always shows labels, even if the desktop sidebar was left collapsed.
  const collapsed = isCollapsed && !isOpen;

  const basePath = useMemo(() => basePathFor(roleConfig.homePath), [roleConfig.homePath]);

  const groups = useMemo(() => {
    const segments = roleConfig.navigationGroups.flatMap((group) => group.items.map((item) => item.segment));
    return roleConfig.navigationGroups.map((group) => ({
      ...group,
      items: group.items.map((item) => {
        const position = segments.indexOf(item.segment) + 1;
        return { ...item, path: `${basePath}/${item.segment}`, shortcut: position <= 9 ? position : undefined };
      }),
    }));
  }, [roleConfig.navigationGroups, basePath]);
  const flatNav = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  // Detail pages (/tournaments/abc) keep their parent link active.
  const activePath = flatNav.find(({ path }) => location.pathname === path || location.pathname.startsWith(`${path}/`))?.path;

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

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={onClose} />}

      <aside
        aria-label="Main navigation"
        className={cn(
           'sv1 fixed left-0 top-0 z-50 flex h-[100dvh] w-[264px] shrink-0 flex-col bg-white p-3 shadow-2xl transition-[width,transform] duration-200 ease-out motion-reduce:transition-none lg:sticky lg:mx-3 lg:h-auto lg:min-h-0 lg:self-stretch lg:rounded-2xl lg:border lg:border-border lg:p-2 lg:shadow-[0_18px_40px_-16px_rgba(20,23,28,0.22)] dark:bg-card',
          collapsed && 'sv1-collapsed lg:w-[60px]',
          !collapsed && 'lg:w-[236px]',
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
          <div className={cn('flex h-14 shrink-0 items-center px-2 lg:h-12', collapsed && 'lg:justify-center lg:px-0')}>
          <button
            type="button"
            aria-label="Shuddle Arena home"
            onClick={() => { if (collapsed) onToggleCollapse?.(); }}
            className={cn('sv1-brand-mark grid h-8 w-8 flex-none place-items-center rounded-[10px] bg-brand-accent text-[11px] font-bold text-white lg:h-7 lg:w-7', collapsed && 'cursor-pointer')}
          >
            <span className="sv1-logo-default" aria-hidden="true">SA</span>
            <img src={logoGreen} alt="" className="sv1-logo-light hidden h-full w-full object-contain" />
            <img src={logoWhite} alt="" className="sv1-logo-dark hidden h-full w-full object-contain" />
          </button>
            <div className="sv1-fade ml-2.5 min-w-0 flex-1 leading-tight">
            <p className="truncate font-display text-[13px] font-semibold leading-4 text-brand-text">Shuddle Arena</p>
            <p className="truncate text-[11px] leading-4 text-brand-text-mute">{roleConfig.label}</p>
           </div>
          </div>

          <SidebarNav groups={groups} activePath={activePath} collapsed={collapsed} onNavigate={onClose} />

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
