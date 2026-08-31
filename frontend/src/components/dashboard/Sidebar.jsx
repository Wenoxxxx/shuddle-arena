import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Users,
  LayoutDashboard,
  Trophy,
  FileText,
  Settings,
  ShieldCheck,
  DoorOpen,
} from 'lucide-react';

export default function Sidebar({ isOpen, onClose, isCollapsed }) {
  const location = useLocation();
  const navigate = useNavigate();

  const handleSignOut = () => {
    const confirmed = window.confirm('Are you sure you want to sign out?');

    if (confirmed) {
      navigate('/auth/login');
    }
  };

  const navItems = [
    { name: 'Dashboard', path: '/superadmin/dashboard', icon: LayoutDashboard },
    { name: 'Users', path: '/superadmin/users', icon: Users },
    { name: 'Courts', path: '/superadmin/courts', icon: Home },
    { name: 'Tournaments', path: '/superadmin/tournaments', icon: Trophy },
    { name: 'Reports', path: '/superadmin/reports', icon: FileText },
    { name: 'Settings', path: '/superadmin/settings', icon: Settings },
  ];

  return (
    <>
      {isOpen && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={onClose} />}

      <aside
        className={`fixed left-0 top-0 z-50 flex h-screen flex-col overflow-hidden border-r border-[#e8eee7] bg-[#eef3ed] shadow-[0_8px_24px_rgba(12,96,23,0.06)] transition-[width,transform] duration-300 ease-out lg:sticky lg:top-0 lg:h-full lg:max-h-[calc(100vh-1.5rem)] lg:self-stretch lg:translate-x-0 ${
          isCollapsed ? 'w-20' : 'w-58'
        } ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-3 py-5">
          <Link
            to="/superadmin/dashboard"
            className={`block overflow-hidden transition-all duration-300 ease-out ${isCollapsed ? 'w-full text-center' : ''}`}
          >
            {!isCollapsed ? (
              <div className="transition-all duration-300 ease-out opacity-100">
                <p className="font-display text-xl font-bold tracking-tight text-brand-text">SHUDDLE ARENA</p>
                <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-brand-text-mute">Super admin</p>
              </div>
            ) : (
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.22em] text-brand-text transition-all duration-300 ease-out opacity-100">SA</p>
            )}
          </Link>

          <button onClick={onClose} className="rounded-md p-2 text-brand-text-mute hover:bg-muted lg:hidden">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-hidden px-2 pb-4">
          {navItems.map((item) => {
            const isActive = location.pathname === item.path;
            const Icon = item.icon;

            return (
              <Link
                key={item.name}
                to={item.path}
                className={`flex items-center rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-300 ease-out ${
                  isActive
                    ? 'bg-brand-accent text-white shadow-[0_8px_20px_rgba(12,96,23,0.18)]'
                    : 'text-brand-text hover:bg-muted hover:text-brand-text'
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

        <div className="px-2 pb-4 pt-2">
          <div
            className={`flex items-center rounded-2xl border border-brand-accent/15 bg-brand-accent/5 overflow-hidden transition-all duration-300 ease-out ${
              isCollapsed ? 'justify-center p-2' : 'gap-3 p-3'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-accent text-white shrink-0">
              <ShieldCheck size={18} />
            </div>
            <div
              className={`overflow-hidden transition-all duration-300 ease-out ${
                isCollapsed ? 'max-w-0 opacity-0' : 'max-w-48 opacity-100'
              }`}
            >
              <p className="text-sm font-semibold text-brand-text whitespace-nowrap">Admin Console</p>
              <p className="text-xs text-brand-text-mute whitespace-nowrap">All systems online</p>
            </div>
          </div>
        </div>

        <div className="border-t border-border p-3">
          <button
            onClick={handleSignOut}
            className={`flex items-center rounded-xl px-3 py-2.5 text-sm font-medium text-brand-text-mute transition-all duration-300 ease-out hover:bg-red-50 hover:text-red-700 ${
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
