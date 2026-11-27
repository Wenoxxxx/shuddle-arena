import { useEffect, useId, useState } from 'react';
import { BadgeCheck, Loader2, Search } from 'lucide-react';
import { Input } from '../ui/input';
import InitialsAvatar from '../profile/InitialsAvatar';
import { apiRequest } from '../../lib/api';

// Matches the API: shorter name searches are rejected to limit player enumeration.
export const MIN_SEARCH_LENGTH = 3;
const DEBOUNCE_MS = 300;
// Same exact-match patterns as partnerSearch on the server.
const TP_ID = /^TP-[A-Z2-9]{8}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Echo the typed email rather than one from the API, so search never reveals another player's address.
function matchedBy(term, player) {
  if (TP_ID.test(term)) return `Tournament Player ID · ${player.tournamentPlayerId || term.toUpperCase()}`;
  if (EMAIL.test(term)) return `Email · ${term.toLowerCase()}`;
  return '';
}

// Kept here rather than in entryApi so lib/api.js stays untouched while other branches rework it.
const searchPlayers = (q, categoryId, signal) =>
  apiRequest(`/players/partner-search?${new URLSearchParams({ q, ...(categoryId ? { categoryId } : {}) })}`, { signal });

/** Verified-player combobox: debounced, cancels stale requests, keyboard and touch friendly. */
export default function PlayerSearch({ label, categoryId, onPick, children }) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState({ term: '', status: 'idle', players: [], notices: [], unavailable: [], error: '' });
  const term = query.trim();
  const searchable = term.length >= MIN_SEARCH_LENGTH;

  useEffect(() => {
    if (!searchable) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setResult(current => ({ ...current, term, status: 'loading' }));
      searchPlayers(term, categoryId, controller.signal)
        .then(({ data, meta }) => {
          setResult({ term, status: 'done', players: data ?? [], notices: meta?.notices ?? [], unavailable: meta?.unavailable ?? [], error: '' });
          setActive(-1);
        })
        .catch(failure => {
          if (controller.signal.aborted) return;
          setResult({ term, status: 'error', players: [], notices: [], unavailable: [], error: failure.message || 'Search failed. Try again.' });
        });
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, searchable, categoryId]);

  // Results for an older term are never shown, even for a moment.
  const current = searchable && result.term === term ? result : null;
  const loading = searchable && (!current || current.status === 'loading');
  const players = current?.status === 'done' ? current.players : [];
  const unavailable = current?.status === 'done' ? current.unavailable : [];
  const showList = open && searchable;

  const pick = player => {
    onPick(player);
    setQuery('');
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = event => {
    if (event.key === 'Escape') { setOpen(false); setActive(-1); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (!players.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(index => (index + step + players.length) % players.length);
      return;
    }
    if (event.key === 'Enter' && showList && players[active]) {
      event.preventDefault();
      pick(players[active]);
    }
  };

  return (
    <div className="space-y-2">
      <label className="grid gap-1.5 text-sm font-medium text-foreground" htmlFor={`${listId}-input`}>
        {label}
      </label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
        <Input
          id={`${listId}-input`}
          className="pl-10 pr-10"
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${listId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showList && players[active] ? `${listId}-option-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          placeholder="Search a verified player"
          onChange={event => { setQuery(event.target.value); setOpen(true); setActive(-1); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {loading && <Loader2 aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground" size={16} />}
      </div>
      {term.length > 0 && !searchable && (
        <p className="text-xs text-muted-foreground">Type at least {MIN_SEARCH_LENGTH} characters to search.</p>
      )}
      {showList && (
        // Prevent the input blur on press so a tap selects before the list closes.
        <div className="overflow-hidden rounded-lg border border-border" onMouseDown={event => event.preventDefault()}>
          {loading && <p role="status" className="p-3 text-sm text-muted-foreground">Searching…</p>}
          {current?.status === 'error' && <p role="alert" className="p-3 text-sm text-destructive">{current.error}</p>}
          {current?.status === 'done' && players.length === 0 && (
            <p role="status" className="p-3 text-sm text-muted-foreground">
              {unavailable.length ? 'No players you can enter with.' : 'No verified players found.'}
            </p>
          )}
          <ul id={`${listId}-list`} role="listbox" aria-label="Matching verified players" className="max-h-72 overflow-y-auto">
            {players.map((player, index) => (
              <li
                key={player.id}
                id={`${listId}-option-${index}`}
                role="option"
                aria-selected={index === active}
                className={`flex min-h-11 cursor-pointer items-center justify-between gap-3 border-b border-border p-3 text-sm last:border-0 hover:bg-muted/40 ${index === active ? 'bg-muted/60' : ''}`}
                onClick={() => pick(player)}
                onMouseEnter={() => setActive(index)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <InitialsAvatar name={player.name} className="size-7 text-[10px]" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1">
                      <span className="truncate">{player.name}</span>
                      {player.verificationStatus === 'verified' && (
                        <BadgeCheck className="shrink-0 text-brand-accent" size={15} aria-label="Verified" role="img" />
                      )}
                    </span>
                    {matchedBy(current.term, player) && (
                      <span className="block truncate text-xs text-muted-foreground">{matchedBy(current.term, player)}</span>
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs text-muted-foreground">
                  {player.age != null ? `${player.age} · ` : ''}{player.city || '—'} · {player.team || 'No team'}
                </span>
              </li>
            ))}
          </ul>
          {/* Outside the listbox so arrow keys and Enter never pick a player who can't be entered. */}
          {unavailable.length > 0 && (
            <ul aria-label="Matching players who can't be entered" className="border-t border-border bg-muted/20">
              {unavailable.map(player => (
                <li key={player.id} className="flex min-h-11 items-center gap-2 border-b border-border p-3 text-sm text-muted-foreground last:border-0">
                  <InitialsAvatar name={player.name} className="size-7 shrink-0 text-[10px] opacity-60" />
                  <span className="min-w-0 break-words">{player.reason}</span>
                </li>
              ))}
            </ul>
          )}
          {children}
        </div>
      )}
      {current?.notices?.map(notice => <p key={notice} className="text-xs text-amber-700 dark:text-amber-400">{notice}</p>)}
    </div>
  );
}
