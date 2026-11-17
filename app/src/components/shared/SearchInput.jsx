import { Search } from 'lucide-react';
import { Input } from '../ui/input';
import { cn } from '../../lib/utils';

/** Search field with a leading icon. `label` is the accessible name (defaults to the placeholder). */
export default function SearchInput({ placeholder = 'Search', label, className = '', inputClassName = '', ...props }) {
  return (
    <div className={cn('relative w-full min-w-0 sm:w-72', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} aria-hidden="true" />
      <Input
        aria-label={label ?? placeholder}
        className={cn('rounded-full bg-muted/30 pl-10 pr-4 focus-visible:border-brand-accent', inputClassName)}
        placeholder={placeholder}
        {...props}
      />
    </div>
  );
}
