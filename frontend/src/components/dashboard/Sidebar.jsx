import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronUp, DoorOpen, Loader2, LogOut, X } from 'lucide-react';

// ---------------------------------------------------------------------------
// Backend seam: pass `onSignOut` to wire real logout (e.g. POST /auth/logout,
// clear auth store/cookies). Return a promise; throw on failure to show error.
// Default is a safe no-op that best-effort clears local session keys so the
// modal works before the backend exists.
// ---------------------------------------------------------------------------
const SESSION_KEYS = ['shuddle.token', 'shuddle.refreshToken', 'token', 'authToken', 'refreshToken'];

async function defaultSignOut() {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  } catch {
    // No backend yet — client-side sign-out still proceeds below.
  }
  for (const storage of [localStorage, sessionStorage]) {
    try {
      SESSION_KEYS.forEach((k) => storage.removeItem(k));
    } catch {
      // Storage unavailable (private mode) — ignore.
    }
  }
}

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
        className={`fixed left-0 top-0 z-50 flex h-[100dvh] flex-col overflow-hidden bg-[#eef3ed] shadow-2xl transition-[width,transform] duration-200 ease-out lg:sticky lg:top-0 lg:h-full lg:max-h-[calc(100vh-1.5rem)] lg:self-stretch lg:translate-x-0 lg:shadow-none lg:rounded-tl-[20px] w-64 ${
          isCollapsed ? 'lg:w-16' : 'lg:w-60'
        } ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className={`flex h-16 shrink-0 items-center px-4 ${isCollapsed ? 'lg:justify-center lg:px-0 justify-between' : 'justify-between'}`}>
          <Link
            to={roleConfig.homePath}
            onClick={onClose}
            className={`block overflow-hidden transition-all duration-200 ease-out ${isCollapsed ? 'lg:flex lg:justify-center lg:items-center' : ''}`}
          >
            {!isCollapsed ? (
              <div className="transition-all duration-200 ease-out opacity-100">
                <p className="font-display text-base font-bold tracking-tight text-brand-text">SHUDDLE ARENA</p>
                <p className="text-[9px] font-medium uppercase tracking-[0.16em] text-brand-text-mute">{roleConfig.label}</p>
              </div>
            ) : (
              <>
                <div className="hidden lg:flex lg:h-9 lg:w-9 lg:items-center lg:justify-center lg:rounded-xl lg:bg-brand-accent/10">
                  <p className="font-display text-xs font-bold uppercase tracking-wider text-brand-accent">SA</p>
                </div>
                <div className="lg:hidden">
                  <p className="font-display text-base font-bold tracking-tight text-brand-text">SHUDDLE ARENA</p>
                  <p className="text-[9px] font-medium uppercase tracking-[0.16em] text-brand-text-mute">{roleConfig.label}</p>
                </div>
              </>
            )}
          </Link>

          <button onClick={onClose} aria-label="Close navigation" className="rounded-md p-1.5 text-brand-text-mute transition-colors duration-150 hover:bg-muted lg:hidden">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav
          className={`flex-1 py-4 ${
            isCollapsed
              ? 'lg:space-y-3 lg:px-0 space-y-5 px-3 overflow-y-auto lg:overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden'
              : 'space-y-5 px-3 overflow-y-auto'
          }`}
        >
          {roleConfig.navigationGroups.map((group, groupIndex) => (
            <div key={group.label} className={groupIndex > 0 && isCollapsed ? 'lg:border-t lg:border-brand-text-mute/20 lg:pt-3' : ''}>
              <p className={`mb-1.5 flex items-center gap-1.5 px-2 text-[9px] font-semibold uppercase tracking-[0.15em] text-brand-text-mute transition-all duration-200 ${isCollapsed ? 'hidden lg:hidden' : 'block'}`}>
                <span className="h-1 w-1 rounded-full bg-brand-accent/50" aria-hidden="true" />
                {group.label}
              </p>
              <div className="space-y-1">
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
                      className={`group relative flex h-9 items-center rounded-xl text-[13px] font-medium transition-colors duration-150 ${
                        isActive
                          ? 'bg-brand-accent text-white shadow-[0_6px_16px_rgba(12,96,23,0.22)]'
                          : 'text-brand-text-mute hover:bg-brand-accent/12 hover:text-brand-accent'
                      } ${
                        isCollapsed
                          ? 'lg:h-9 lg:w-9 lg:mx-auto lg:justify-center lg:px-0 px-3 gap-3'
                          : 'px-3 gap-3'
                      }`}
                    >
                      <Icon size={17} strokeWidth={isActive ? 2.4 : 1.8} className={`shrink-0 transition-colors duration-150 ${isActive ? 'text-white' : 'group-hover:text-brand-accent'}`} />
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

        <div className="shrink-0 px-3 pb-2">
          <div
            className={`flex items-center overflow-hidden rounded-xl bg-white/70 transition-all duration-200 ease-out ${
              isCollapsed
                ? 'lg:h-9 lg:w-9 lg:mx-auto lg:justify-center lg:p-0 gap-2.5 px-3 py-2'
                : 'gap-2.5 px-3 py-2'
            }`}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-accent text-[13px] font-bold text-white">
              {initial}
            </div>
            <div
              className={`min-w-0 flex-1 overflow-hidden transition-all duration-200 ease-out ${
                isCollapsed ? 'lg:hidden max-w-48 opacity-100' : 'max-w-48 opacity-100'
              }`}
            >
              <p className="truncate text-xs font-semibold text-brand-text">{roleConfig.displayName}</p>
              <p className="truncate text-[10px] uppercase tracking-[0.14em] text-brand-text-mute">{roleConfig.label}</p>
            </div>
            {!isCollapsed && <ChevronUp size={15} className="shrink-0 text-brand-text-mute" />}
          </div>
        </div>

        <div className="shrink-0 px-3 pb-3 pt-2">
          <button
            onClick={openDialog}
            className={`group relative flex h-9 items-center rounded-xl text-[13px] font-medium text-brand-text-mute transition-colors duration-150 hover:bg-red-50 hover:text-red-700 ${
              isCollapsed
                ? 'lg:h-9 lg:w-9 lg:mx-auto lg:justify-center lg:px-0 w-full px-3 gap-3'
                : 'w-full px-3 gap-3'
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
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-[0_24px_60px_rgba(5,5,5,0.25)]"
          >
            <div className="flex items-start justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600">
                <LogOut size={19} />
              </div>
              <button
                onClick={closeDialog}
                disabled={isSigningOut}
                aria-label="Close sign out dialog"
                className="rounded-md p-1.5 text-brand-text-mute transition-colors hover:bg-muted disabled:opacity-50"
              >
                <X size={17} />
              </button>
            </div>

            <h2 id="signout-title" className="font-display mt-4 text-lg font-bold tracking-tight text-brand-text">
              Sign out?
            </h2>
            <p id="signout-desc" className="mt-1 text-sm leading-relaxed text-brand-text-mute">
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
