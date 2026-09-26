import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronUp, DoorOpen, Loader2, LogOut, X } from 'lucide-react';

import { authApi } from '../../lib/api';

const defaultSignOut = authApi.logout;

export default function Sidebar({ roleConfig, isOpen, onClose, isCollapsed, onSignOut }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(null);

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
      if (onSignOut) {
        await onSignOut();
      } else {
        await defaultSignOut();
      }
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
    const onKey = (e) => {
      if (e.key === 'Escape') closeDialog();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDialogOpen, closeDialog]);

  const initial = (roleConfig.displayName || 'S').charAt(0).toUpperCase();

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={onClose} />}

      <aside
        className={`fixed left-0 top-0 z-50 flex h-[100dvh] shrink-0 flex-col overflow-hidden bg-[#eef3ed] shadow-2xl transition-[width,transform] duration-200 ease-out motion-reduce:transition-none lg:sticky lg:top-0 lg:h-full lg:max-h-[calc(100vh-1.5rem)] lg:self-stretch lg:translate-x-0 lg:shadow-none lg:rounded-tl-[16px] w-60 ${
          isCollapsed ? 'lg:w-14' : 'lg:w-56'
        } ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between px-3">
          <Link
            to={roleConfig.homePath}
            onClick={onClose}
            className="flex min-w-0 items-center gap-2 overflow-hidden"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-accent font-display text-[11px] font-bold text-white shadow-xs">
              SA
            </div>
            <div
              className={`min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-out motion-reduce:transition-none ${
                isCollapsed ? 'max-w-48 opacity-100 lg:max-w-0 lg:opacity-0' : 'max-w-48 opacity-100'
              }`}
            >
              <p className="truncate font-display text-[13px] font-bold tracking-tight text-brand-text leading-tight">SHUDDLE ARENA</p>
              <p className="truncate text-[8px] font-medium uppercase tracking-[0.14em] text-brand-text-mute leading-tight">{roleConfig.label}</p>
            </div>
          </Link>

          <button onClick={onClose} aria-label="Close navigation" className="flex size-10 shrink-0 items-center justify-center rounded-md text-brand-text-mute transition-colors duration-150 hover:bg-muted lg:hidden">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav
          className={`flex-1 ${
            isCollapsed
              ? 'py-3 lg:space-y-2 lg:px-0 space-y-4 px-2.5 overflow-y-auto lg:overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden'
              : 'space-y-2 px-2 py-2 overflow-y-auto'
          }`}
        >
          {roleConfig.navigationGroups.map((group, groupIndex) => (
            <div key={group.label} className={groupIndex > 0 && isCollapsed ? 'lg:border-t lg:border-brand-text-mute/20 lg:pt-3' : ''}>
              <p className={isCollapsed ? 'mb-1.5 flex items-center gap-1.5 px-2 text-[8px] font-semibold uppercase tracking-[0.14em] text-brand-text-mute transition-all duration-200 hidden lg:hidden' : 'mb-1 px-2 text-[10px] font-medium leading-4 text-muted-foreground'}>
                {isCollapsed && <span className="h-1 w-1 rounded-full bg-brand-accent/50" aria-hidden="true" />}
                {group.label}
              </p>
              <div className={isCollapsed ? 'space-y-1' : 'space-y-0.5'}>
                {group.items.map((item) => {
                  const path = `${roleConfig.homePath.replace(/\/[^/]+$/, '')}/${item.segment}`;
                  const isActive = location.pathname === path;
                  const Icon = item.icon;

                  return (
                    <Link
                      key={item.name}
                      to={path}
                      onClick={onClose}
                      aria-current={isActive ? 'page' : undefined}
                      className={`group relative flex items-center text-xs font-medium transition-colors duration-150 ${
                        isActive
                          ? `bg-brand-accent text-white ${isCollapsed ? 'shadow-[0_4px_12px_rgba(12,96,23,0.18)]' : 'shadow-none'}`
                          : 'text-brand-text-mute hover:bg-brand-accent/12 hover:text-brand-accent'
                      } ${
                        isCollapsed
                          ? 'h-10 rounded-lg lg:h-9 lg:w-9 lg:ml-2.5 lg:justify-center lg:px-0 px-2.5 gap-2.5'
                          : 'h-11 rounded-md px-2 gap-2 lg:h-8 [@media(pointer:coarse)]:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent'
                      }`}
                    >
                      <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} className={`shrink-0 transition-colors duration-150 ${isActive ? 'text-white' : 'group-hover:text-brand-accent'}`} />
                      <span
                        className={`overflow-hidden transition-all duration-200 ease-out ${
                          isCollapsed ? 'lg:hidden max-w-48 opacity-100' : 'max-w-48 opacity-100'
                        }`}
                      >
                        {item.name}
                      </span>
                      {isCollapsed && (
                        <span className="pointer-events-none absolute left-full z-50 ml-2.5 hidden whitespace-nowrap rounded-lg bg-brand-accent px-2.5 py-1 text-[11px] font-semibold text-white shadow-md lg:group-hover:block">
                          {item.name}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 px-2.5 pb-1.5">
          <div
            className={`flex h-10 items-center gap-2 overflow-hidden rounded-lg bg-white/70 px-[3.5px] transition-[height] duration-200 ease-out motion-reduce:transition-none ${
              isCollapsed ? 'lg:h-9' : ''
            }`}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-accent text-xs font-bold text-white">
              {initial}
            </div>
            <div
              className={`min-w-0 flex-1 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-out motion-reduce:transition-none ${
                isCollapsed ? 'max-w-48 opacity-100 lg:max-w-0 lg:opacity-0' : 'max-w-48 opacity-100'
              }`}
            >
              <p className="truncate text-[11px] font-semibold text-brand-text">{roleConfig.displayName}</p>
              <p className="truncate text-[9px] uppercase tracking-[0.12em] text-brand-text-mute">{roleConfig.label}</p>
            </div>
            <span className={`flex shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-out motion-reduce:transition-none ${isCollapsed ? 'w-[15px] opacity-100 lg:w-0 lg:opacity-0' : 'w-[15px] opacity-100'}`}>
              <ChevronUp size={15} className="shrink-0 text-brand-text-mute" />
            </span>
          </div>
        </div>

        <div className="shrink-0 px-2.5 pb-2 pt-1.5">
          <button
            onClick={openDialog}
            className={`group relative flex h-10 items-center rounded-lg text-xs font-medium text-brand-text-mute transition-colors duration-150 hover:bg-red-50 hover:text-red-700 lg:h-9 ${
              isCollapsed
                ? 'lg:h-9 lg:w-9 lg:justify-center lg:px-0 w-full px-2.5 gap-2.5'
                : 'w-full px-2.5 gap-2.5'
            }`}
          >
            <DoorOpen size={16} className="shrink-0" />
            <span
              className={`overflow-hidden transition-all duration-200 ease-out ${
                isCollapsed ? 'lg:hidden max-w-32 opacity-100' : 'max-w-32 opacity-100'
              }`}
            >
              Sign Out
            </span>
            {isCollapsed && (
              <span className="pointer-events-none absolute left-full z-50 ml-2.5 hidden whitespace-nowrap rounded-lg bg-brand-accent px-2.5 py-1 text-[11px] font-semibold text-white shadow-md lg:group-hover:block">
                Sign Out
              </span>
            )}
          </button>
        </div>
      </aside>

      {isDialogOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          onClick={closeDialog}
          role="presentation"
        >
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
              You&apos;ll be signed out of <span className="font-semibold text-brand-text">{roleConfig.displayName}</span> ({roleConfig.label}) on this device.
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

            <p className="mt-3 text-center text-[11px] text-brand-text-mute">
              Wired for backend via the <code className="rounded bg-muted px-1 font-mono">onSignOut</code> prop.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
