import { Search } from 'lucide-react';

export default function SearchInput({ placeholder = 'Search', className = '', ...props }) {
  return (
    <div className={`relative w-full min-w-0 sm:w-72 ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} />
      <input
        className="h-10 w-full rounded-full border border-border bg-muted/30 py-2 pl-10 pr-4 text-sm outline-none focus:border-brand-accent"
        placeholder={placeholder}
        {...props}
      />
    </div>
  );
}
