import { useState } from 'react';
import { Search, X } from 'lucide-react';

/** Player or team search bar for match card lists; calls onSearch with the trimmed term ('' clears). */
export default function MatchSearch({ value, onSearch }) {
  const [draft, setDraft] = useState(value);
  return <form className="flex items-center gap-1 rounded-xl border border-slate-600 bg-slate-950 p-1.5 text-white"
    onSubmit={event => { event.preventDefault(); onSearch(draft.trim()); }}>
    <input type="text" aria-label="Search player or team" placeholder="Search by player or team" maxLength={100}
      className="min-w-0 flex-1 rounded bg-transparent px-3 py-2 placeholder:text-slate-400"
      value={draft} onChange={event => setDraft(event.target.value)} />
    {(draft || value) && <button type="button" aria-label="Clear search" className="rounded p-2"
      onClick={() => { setDraft(''); onSearch(''); }}><X size={18} /></button>}
    <button type="submit" aria-label="Search" className="rounded-lg bg-indigo-600 px-4 py-2.5 hover:bg-indigo-500"><Search size={18} /></button>
  </form>;
}
