import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronsUpDown, CreditCard, LogOut, User } from 'lucide-react';

/**
 * User card with popover menu (profile / billing / sign out).
 * @param {{displayName: string, roleLabel: string, userEmail: string, profilePath: string, onSignOutRequest: () => void}} props
 */
export default function SidebarProfileMenu({ displayName, roleLabel, userEmail, profilePath, onSignOutRequest }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('click', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const initial = (displayName || 'S').charAt(0).toUpperCase();

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        data-tip={displayName}
        onClick={(event) => { event.stopPropagation(); setOpen((prev) => !prev); }}
        aria-haspopup="menu"
        aria-label={`Account menu for ${displayName}`}
        aria-expanded={open}
        className="sv1-tip flex h-11 w-full items-center gap-2 rounded-lg px-1.5 text-left transition-colors hover:bg-muted lg:h-9"
      >
        <span className="sv1-profile-avatar grid h-7 w-7 flex-none place-items-center rounded-lg bg-brand-text text-xs font-bold text-white lg:h-6 lg:w-6 lg:text-[11px]">
          {initial}
        </span>
        <span className="sv1-fade min-w-0 flex-1 leading-4">
          <b className="block truncate text-xs font-semibold text-brand-text lg:text-[11px]">{displayName}</b>
          <span className="block truncate text-[10px] text-brand-text-mute">{roleLabel}</span>
        </span>
        <ChevronsUpDown size={14} className="sv1-fade mr-2 shrink-0 text-brand-text-mute" />
      </button>

      {open && (
        <div role="menu" className="absolute bottom-[-6px] left-[calc(100%+26px)] z-40 w-[184px] rounded-lg border border-border bg-white p-1 shadow-xl">
          <p className="mb-1 border-b border-border px-2 py-1.5 text-[10px] leading-4 [overflow-wrap:anywhere] text-brand-text-mute">
            <b className="block truncate text-[11px] font-semibold text-brand-text" title={displayName}>{displayName}</b>
            {userEmail}
          </p>
          <Link
            to={profilePath}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex h-11 w-full items-center gap-1.5 rounded-md px-2 text-xs text-brand-text transition-colors hover:bg-muted lg:h-7 lg:text-[11px]"
          >
            <User size={14} className="shrink-0 text-brand-text-mute" /> Your profile
          </Link>
          <Link
            to={profilePath}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex h-11 w-full items-center gap-1.5 rounded-md px-2 text-xs text-brand-text transition-colors hover:bg-muted lg:h-7 lg:text-[11px]"
          >
            <CreditCard size={14} className="shrink-0 text-brand-text-mute" /> Billing and plan
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onSignOutRequest(); }}
            className="flex h-11 w-full items-center gap-1.5 rounded-md px-2 text-xs text-brand-text transition-colors hover:bg-muted lg:h-7 lg:text-[11px]"
          >
            <LogOut size={14} className="shrink-0 text-brand-text-mute" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
