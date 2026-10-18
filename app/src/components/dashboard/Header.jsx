import { Bell, Menu, Search, User, ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

export default function Header({ roleConfig, onMenuClick, onToggleCollapse, isSidebarCollapsed }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-white/80 dark:bg-card/90 backdrop-blur-xl">
      <div className="flex h-14 items-center justify-between gap-2 px-4 sm:px-5 lg:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            onClick={onMenuClick}
            aria-label="Open navigation"
            className="flex size-9 shrink-0 items-center justify-center rounded-md text-brand-text-mute transition-colors duration-150 hover:bg-muted lg:hidden"
          >
            <Menu size={19} />
          </button>

          <button
            onClick={onToggleCollapse}
            className="hidden size-9 shrink-0 items-center justify-center rounded-md text-brand-text-mute transition-colors duration-150 hover:bg-muted lg:flex"
            aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isSidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>

          <div className="relative hidden w-full max-w-sm sm:block">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" />
            <input
              type="text"
              placeholder={roleConfig.searchPlaceholder}
              className="h-9 w-full rounded-full border border-border bg-muted/30 py-1.5 pl-9 pr-3 text-xs text-brand-text placeholder:text-brand-text-mute focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/20 transition-colors duration-150"
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button aria-label="Notifications" className="relative flex size-9 shrink-0 items-center justify-center rounded-full text-brand-text-mute transition-colors duration-150 hover:bg-muted hover:text-brand-text">
            <Bell size={17} />
             <span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-white dark:border-card bg-red-500" />
          </button>

          <div className="h-8 w-px bg-border" />

           <button className="flex items-center gap-1.5 rounded-full border border-border bg-white dark:bg-card px-1.5 py-1 text-left shadow-sm transition-colors duration-150 hover:bg-muted">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent">
              <User size={16} />
            </div>
            <div className="hidden space-y-0.5 md:block">
              <p className="text-xs font-semibold text-brand-text leading-tight">{roleConfig.displayName}</p>
              <p className="text-[10px] text-brand-text-mute leading-tight">{roleConfig.label}</p>
            </div>
            <ChevronDown size={16} className="hidden text-brand-text-mute md:block" />
          </button>
        </div>
      </div>
    </header>
  );
}
