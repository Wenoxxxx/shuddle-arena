import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { Button } from '../ui/Button';

/** Player or team search bar for match card lists; calls onSearch with the trimmed term ('' clears). */
export default function MatchSearch({ value, onSearch }) {
  const [draft, setDraft] = useState(value);
  return <form className="flex items-center gap-1 rounded-xl border border-border bg-muted/30 p-1 pl-3 text-brand-text transition-[border-color,box-shadow] has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/20"
    onSubmit={event => { event.preventDefault(); onSearch(draft.trim()); }}>
    <Search size={16} aria-hidden="true" className="shrink-0 text-brand-text-mute" />
    <input type="text" aria-label="Search player or team" placeholder="Search by player or team" maxLength={100}
      className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm placeholder:text-brand-text-mute outline-none! border-0! shadow-none!"
      value={draft} onChange={event => setDraft(event.target.value)} />
    {(draft || value) && <button type="button" aria-label="Clear search" className="rounded-full p-1.5 text-brand-text-mute hover:bg-muted"
      onClick={() => { setDraft(''); onSearch(''); }}><X size={16} /></button>}
    <Button type="submit" size="sm">Search</Button>
  </form>;
}
