import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip';
import { cn } from '../../../lib/utils';

function NavLink({ item, isActive, onNavigate, withIcon, rail, className, ...props }) {
  const Icon = item.icon;
  return (
    <Link
      {...props}
      to={item.path}
      onClick={onNavigate}
      aria-current={isActive ? 'page' : undefined}
      aria-label={rail ? item.name : undefined}
      className={cn('sv1-row sv1-item', className)}
    >
      {withIcon && <Icon size={17} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />}
      {!rail && <span className="min-w-0 flex-1 truncate">{item.name}</span>}
      {!rail && item.shortcut && <kbd aria-hidden="true" className="sv1-kbd">{item.shortcut}</kbd>}
    </Link>
  );
}

function RailLink(props) {
  return (
    <Tooltip>
      <TooltipTrigger render={<NavLink {...props} rail />} />
      <TooltipContent side="right" sideOffset={10}>{props.item.name}</TooltipContent>
    </Tooltip>
  );
}

function RailGroup({ group, activePath, onNavigate }) {
  const [open, setOpen] = useState(false);
  const Icon = group.icon;
  const isCurrent = group.items.some((item) => item.path === activePath);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger openOnHover delay={80} closeDelay={120} aria-label={group.label} data-current={isCurrent || undefined} className="sv1-row sv1-group-trigger">
        <Icon size={17} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
      </PopoverTrigger>
      <PopoverContent side="right" align="start" sideOffset={10} aria-label={group.label} className="sv1-flyout w-48 gap-0.5 p-1.5">
        <p className="px-2.5 py-1.5 text-xs font-semibold text-brand-text-mute">{group.label}</p>
        {group.items.map((item) => (
          <NavLink key={item.path} item={item} isActive={item.path === activePath} withIcon
            onNavigate={() => { setOpen(false); onNavigate?.(); }} />
        ))}
      </PopoverContent>
    </Popover>
  );
}

function Group({ group, isOpen, onToggle, activePath, onNavigate }) {
  const id = useId();
  const Icon = group.icon;
  const isCurrent = group.items.some((item) => item.path === activePath);
  return (
    <div className="sv1-group" data-open={isOpen || undefined}>
      <button type="button" aria-expanded={isOpen} aria-controls={id} onClick={onToggle}
        data-current={isCurrent || undefined} className="sv1-row sv1-group-trigger">
        <Icon size={17} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left">{group.label}</span>
        {/* Keeps "you are here" visible while the current page is folded away. */}
        {isCurrent && <span aria-hidden="true" className="sv1-here" />}
        <ChevronDown size={15} aria-hidden="true" className="sv1-chevron shrink-0" />
      </button>
      <div id={id} inert={!isOpen} className="sv1-panel">
        <div>
          <ul className="sv1-tree">
            {group.items.map((item, index) => (
              <li key={item.path} style={{ '--i': index }}>
                <NavLink item={item} isActive={item.path === activePath} onNavigate={onNavigate} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/**
 * Sidebar links: a one-page category is a plain link, a larger one is a dropdown (one open at a time).
 * The collapsed rail shows one icon per category with a flyout.
 */
export default function SidebarNav({ groups, activePath, collapsed, onNavigate }) {
  const dropdowns = groups.filter((group) => group.items.length > 1);
  const current = dropdowns.find((group) => group.items.some((item) => item.path === activePath))?.label;
  // Pages outside every dropdown start with the first one open, so the main actions stay one click away.
  const [openLabel, setOpenLabel] = useState(current ?? dropdowns[0]?.label);
  const [lastPath, setLastPath] = useState(activePath);
  if (activePath !== lastPath) {
    setLastPath(activePath);
    if (current) setOpenLabel(current);
  }

  return (
    <nav aria-label="Sidebar navigation" className="sv1-nav mt-2 min-h-0 flex-1 overflow-y-auto p-1">
      {groups.map((group) => {
        if (group.items.length === 1) {
          const item = group.items[0];
          const LinkComponent = collapsed ? RailLink : NavLink;
          return <LinkComponent key={item.path} item={item} isActive={item.path === activePath} onNavigate={onNavigate} withIcon />;
        }
        if (collapsed) return <RailGroup key={group.label} group={group} activePath={activePath} onNavigate={onNavigate} />;
        return (
          <Group key={group.label} group={group} activePath={activePath} onNavigate={onNavigate}
            isOpen={openLabel === group.label}
            onToggle={() => setOpenLabel((label) => (label === group.label ? null : group.label))} />
        );
      })}
    </nav>
  );
}
