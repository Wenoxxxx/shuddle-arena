import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck, DoorOpen } from 'lucide-react';

export default function Sidebar({ roleConfig, isOpen, onClose, isCollapsed }) {
  const location = useLocation();
  const navigate = useNavigate();

  const handleSignOut = () => {
    const confirmed = window.confirm('Are you sure you want to sign out?');

    if (confirmed) {
      navigate('/auth/login');
    }
  };

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={onClose} />}

      <aside
        className={`fixed left-0 top-0 z-50 flex h-screen flex-col overflow-hidden bg-[#eef3ed] transition-[width,transform] duration-300 ease-out lg:sticky lg:top-0 lg:h-full lg:max-h-[calc(100vh-1.5rem)] lg:self-stretch lg:translate-x-0 ${
          isCollapsed ? 'w-16' : 'w-60'
        } ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Link
            to={roleConfig.homePath}
            className={`block overflow-hidden transition-all duration-300 ease-out ${isCollapsed ? 'w-full text-center' : ''}`}
          >
            {!isCollapsed ? (
              <div className="transition-all duration-300 ease-out opacity-100">
                <p className="font-display text-base font-bold tracking-tight text-brand-text">SHUDDLE ARENA</p>
                <p className="text-[9px] font-medium uppercase tracking-[0.16em] text-brand-text-mute">{roleConfig.label}</p>
              </div>
            ) : (
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.22em] text-brand-text transition-all duration-300 ease-out opacity-100">SA</p>
            )}
          </Link>

          <button onClick={onClose} aria-label="Close navigation" className="rounded-md p-1.5 text-brand-text-mute hover:bg-muted lg:hidden">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-hidden px-3 py-4">
          {roleConfig.navigation.map((item) => {
            const path = `${roleConfig.homePath.replace(/\/[^/]+$/, '')}/${item.segment}`;
            const isActive = location.pathname === path;
            const Icon = item.icon;

            return (
              <Link
                key={item.name}
                to={path}
                className={`flex h-10 items-center rounded-lg px-3 text-sm font-medium transition-colors duration-200 ${
                  isActive
                    ? 'bg-brand-accent text-white shadow-[0_8px_20px_rgba(12,96,23,0.18)]'
                    : 'text-brand-text-mute hover:bg-white/70 hover:text-brand-text'
                } ${isCollapsed ? 'justify-center px-2' : 'gap-3'}`}
                title={isCollapsed ? item.name : undefined}
              >
                <Icon size={18} strokeWidth={isActive ? 2.4 : 1.8} />
                <span
                  className={`overflow-hidden transition-all duration-300 ease-out ${
                    isCollapsed ? 'max-w-0 opacity-0' : 'max-w-48 opacity-100'
                  }`}
                >
                  {item.name}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="px-3 pb-3">
          <div
            className={`flex items-center overflow-hidden rounded-lg border border-brand-accent/15 bg-brand-accent/5 transition-all duration-300 ease-out ${
              isCollapsed ? 'justify-center p-2' : 'gap-2.5 px-3 py-2'
            }`}
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-accent text-white shrink-0">
              <ShieldCheck size={16} />
            </div>
            <div
              className={`overflow-hidden transition-all duration-300 ease-out ${
                isCollapsed ? 'max-w-0 opacity-0' : 'max-w-48 opacity-100'
              }`}
            >
              <p className="text-xs font-semibold text-brand-text whitespace-nowrap">Workspace ready</p>
              <p className="text-[11px] text-brand-text-mute whitespace-nowrap">All systems online</p>
            </div>
          </div>
        </div>

        <div className="border-t border-[#e2e9e1] p-3">
          <button
            onClick={handleSignOut}
            className={`flex h-10 items-center rounded-lg px-3 text-sm font-medium text-brand-text-mute transition-colors duration-200 hover:bg-red-50 hover:text-red-700 ${
              isCollapsed ? 'justify-center w-full' : 'justify-between w-full'
            }`}
            title={isCollapsed ? 'Sign Out' : undefined}
          >
            <span className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-3'}`}>
              <DoorOpen size={18} />
              <span
                className={`overflow-hidden transition-all duration-300 ease-out ${
                  isCollapsed ? 'max-w-0 opacity-0' : 'max-w-32 opacity-100'
                }`}
              >
                Sign Out
              </span>
            </span>
            {!isCollapsed && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-brand-text-mute transition-colors hover:bg-red-100 hover:text-red-700">
                Exit
              </span>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
