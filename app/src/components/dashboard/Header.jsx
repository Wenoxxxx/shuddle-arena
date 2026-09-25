import { Bell, Menu, Search, User, ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

export default function Header({ roleConfig, onMenuClick, onToggleCollapse, isSidebarCollapsed }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-white/80 backdrop-blur-xl">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            onClick={onMenuClick}
            aria-label="Open navigation"
            className="flex size-10 shrink-0 items-center justify-center rounded-md text-brand-text-mute transition-colors duration-150 hover:bg-muted lg:hidden"
          >
            <Menu size={22} />
          </button>

          <button
            onClick={onToggleCollapse}
            className="hidden size-10 shrink-0 items-center justify-center rounded-md text-brand-text-mute transition-colors duration-150 hover:bg-muted lg:flex"
            aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isSidebarCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </button>

          <div className="relative hidden w-full max-w-md sm:block">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" />
            <input
              type="text"
              placeholder={roleConfig.searchPlaceholder}
              className="h-10 w-full rounded-full border border-border bg-muted/30 py-2 pl-10 pr-4 text-sm text-brand-text placeholder:text-brand-text-mute focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/20 transition-colors duration-150"
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button aria-label="Notifications" className="relative flex size-10 shrink-0 items-center justify-center rounded-full text-brand-text-mute transition-colors duration-150 hover:bg-muted hover:text-brand-text">
            <Bell size={18} />
            <span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-white bg-red-500" />
          </button>

          <div className="h-8 w-px bg-border" />

          <button className="flex items-center gap-2 rounded-full border border-border bg-white px-2 py-1.5 text-left shadow-sm transition-colors duration-150 hover:bg-muted">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent">
              <User size={17} />
            </div>
            <div className="hidden space-y-1 md:block">
              <p className="text-sm font-semibold text-brand-text leading-tight">{roleConfig.displayName}</p>
              <p className="text-[11px] text-brand-text-mute leading-tight">{roleConfig.label}</p>
            </div>
            <ChevronDown size={16} className="hidden text-brand-text-mute md:block" />
          </button>
        </div>
      </div>
    </header>
  );
}
