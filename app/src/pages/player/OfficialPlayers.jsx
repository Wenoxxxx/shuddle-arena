import InitialsAvatar from '../../components/profile/InitialsAvatar';
import { comparePlayerNames, playerName } from '../../../../shared/player-name.mjs';
import { ArrowLeft, ChevronDown, Shield, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBack } from '../../hooks/use-back';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import SearchInput from '../../components/shared/SearchInput';
import { paymentApi, tournamentApi } from '../../lib/api';
import { cn } from '../../lib/utils';

const fmt = value => new Date(value).toLocaleString('en-PH', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
});

function buildPlayers(rows) {
  const players = new Map();
  for (const row of rows) {
    const names = row.players.map(playerName);
    const team = row.team && row.team !== 'None' ? row.team : 'Independent';
    for (const profile of row.players) {
      const name = playerName(profile);
      if (!players.has(name)) players.set(name, { ...profile, name, team, events: [] });
      const player = players.get(name);
      if (player.team === 'Independent') player.team = team;
      player.events.push({ category: row.category, partners: names.filter(other => other !== name) });
    }
  }
  return [...players.values()].sort(comparePlayerNames);
}

function EventList({ events }) {
  return (
    <ul className="flex flex-col gap-2">
      {events.map((event, index) => (
        <li key={`${event.category}-${index}`} className="rounded-lg border border-border bg-background/60 px-4 py-3">
          <p className="text-sm font-bold uppercase text-foreground break-words">{event.category}</p>
          <p className="text-xs font-semibold text-muted-foreground break-words">
            {event.partners.length > 0 ? `w/ ${event.partners.join(', ')}` : 'Singles'}
          </p>
        </li>
      ))}
    </ul>
  );
}

function PlayerCard({ player, expanded, onToggle, onOpen }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={event => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onOpen();
        }
      }}
      className="flex cursor-pointer flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:gap-4 sm:p-5 shadow-sm transition hover:border-brand-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-b border-border pb-3 max-sm:[&>:first-child]:row-span-2 sm:flex sm:flex-col sm:items-stretch sm:gap-2 sm:pb-4">
        <InitialsAvatar name={player.name} profile={player} className="size-10 text-sm" />
        <h2 className="font-display text-base font-bold uppercase leading-tight sm:text-lg text-foreground break-words">{player.name}</h2>
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground break-words">
          <Shield size={14} className="shrink-0 text-brand-accent" aria-hidden="true" />
          {player.team}
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={event => { event.stopPropagation(); onToggle(); }}
          className="flex w-full items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-2.5 text-left transition hover:bg-muted/50"
        >
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Events &amp; Partners
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none text-foreground">{player.events.length}</span>
          </span>
          <ChevronDown size={16} className={cn('shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
        </button>
        {expanded && <EventList events={player.events} />}
      </div>
    </div>
  );
}

export default function OfficialPlayersPage() {
  const { id } = useParams();
  const goBack = useBack(`/player/tournaments/${id}`);
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [tournamentName, setTournamentName] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    let active = true;
    paymentApi.officialPlayers(id, {})
      .then(res => {
        if (!active) return;
        setRows(res?.data ?? []);
        setMeta(res?.meta ?? null);
        setError('');
      })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    let active = true;
    tournamentApi.get(id)
      .then(res => { if (active) setTournamentName(res?.data?.name ?? ''); })
      .catch(() => {});
    return () => { active = false; };
  }, [id]);

  const players = useMemo(() => buildPlayers(rows ?? []), [rows]);

  const visiblePlayers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return players;
    return players.filter(player => player.name.toLowerCase().includes(needle) || player.team.toLowerCase().includes(needle));
  }, [players, query]);

  const toggleExpanded = name => setExpanded(current => {
    const next = new Set(current);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    return next;
  });

  return (
    <Page>
      <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={goBack}>
        <ArrowLeft size={14} /> Back to tournament
      </Button>
      <PageHeader
        center
        title="Tournament players"
        description={rows === null
          ? 'Loading players…'
          : `${tournamentName ? `${tournamentName} · ` : ''}Browse all ${players.length} participating players, view their events, or click a player to inspect their full profile.`}
      />

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}

      {rows !== null && meta && meta.visible === false ? (
        <Card className="border-0 bg-card shadow-sm">
          <CardContent className="py-12 text-center">
            <Users className="mx-auto text-muted-foreground" size={28} />
            <p className="mt-3 text-sm text-muted-foreground">
              {meta.visibleFrom
                ? `The official players list will be published on ${fmt(meta.visibleFrom)}.`
                : 'The official players list has not been published yet.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <SearchInput
            className="mx-auto max-w-xl sm:w-full"
            placeholder="Search player name..."
            value={query}
            onChange={event => setQuery(event.target.value)}
          />

          {rows === null ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading players…</p>
          ) : visiblePlayers.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No players match this search.</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {visiblePlayers.map(player => (
                <PlayerCard
                  key={player.name}
                  player={player}
                  expanded={expanded.has(player.name)}
                  onToggle={() => toggleExpanded(player.name)}
                  onOpen={() => setSelected(player)}
                />
              ))}
            </div>
          )}
        </>
      )}

      <Dialog open={selected !== null} onOpenChange={open => { if (!open) setSelected(null); }}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="break-words uppercase">{selected.name}</DialogTitle>
                <DialogDescription className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                  <Shield size={14} className="shrink-0 text-brand-accent" aria-hidden="true" />
                  {selected.team}
                </DialogDescription>
              </DialogHeader>
              <DialogBody>
                <section className="grid gap-3">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Tournament events · {selected.events.length}
                  </h3>
                  <EventList events={selected.events} />
                </section>
                <p className="text-xs text-muted-foreground">
                  Match history, results, and upcoming matches are not available for this list yet.
                </p>
              </DialogBody>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
