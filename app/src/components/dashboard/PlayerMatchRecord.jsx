import { ChevronDown } from 'lucide-react';
import SectionCard from './SectionCard';

function WinRateRing({ rate }) {
  const r = 50;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (rate / 100) * circumference;

  return (
    <div className="win-rate-ring" style={{ '--circumference': circumference, '--offset': offset }}>
      <svg viewBox="0 0 120 120">
        <circle className="ring-bg" cx="60" cy="60" r={r} />
        <circle className="ring-fill" cx="60" cy="60" r={r} />
      </svg>
      <div className="ring-label">
        <div>
          <p className="font-display text-2xl font-bold tabular-nums tracking-tight">{rate}%</p>
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Win rate</p>
        </div>
      </div>
    </div>
  );
}

export default function PlayerMatchRecord({ summary, entries }) {
  const wins = summary?.wins ?? 0;
  const losses = summary?.losses ?? 0;
  const played = wins + losses;
  const winRate = played ? Math.round(wins / played * 100) : 0;
  const recentEntries = entries.filter(entry => entry.matches?.length);

  return (
    <SectionCard title="Match record" subtitle="All-time tournament results"
      viewAll={{ to: '/player/history?tab=record', label: 'Full record' }} revealIndex={8}>
      {!played ? <p className="py-4 text-sm text-muted-foreground">Your match record will appear after your first tournament result.</p> : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(230px,1fr)_minmax(0,1.7fr)]">
            <div className="dashboard-insight space-y-3 p-3 sm:p-4">
              <div className="flex items-center gap-4">
                <WinRateRing rate={winRate} />
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">{played.toLocaleString()} decided {played === 1 ? 'match' : 'matches'}</p>
                  <div className="flex flex-col gap-1.5 text-sm tabular-nums">
                    <span className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-[var(--arena-ink)]" aria-hidden="true" />
                      <span className="text-[var(--arena-ink)]">{wins.toLocaleString()} won</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-muted-foreground/40" aria-hidden="true" />
                      <span className="text-muted-foreground">{losses.toLocaleString()} lost</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <div className="min-w-0 space-y-2">
              <h2 className="text-sm">Recent entries with results</h2>
              {recentEntries.length === 0 ? <p className="text-sm text-muted-foreground">Open your full record to see earlier results.</p>
                : recentEntries.map((entry, entryIndex) => (
                  <details key={`${entry.tournament.id}-${entryIndex}`} className="dashboard-chart-details rounded-lg border border-border px-3">
                    <summary className="w-full gap-2 py-2">
                      <ChevronDown size={15} className="shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-foreground">{entry.tournament.name}</span>
                        <span className="block break-words text-xs text-muted-foreground">{entry.category}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{entry.wins}W · {entry.losses}L</span>
                    </summary>
                    <ul className="divide-y divide-border border-t border-border">
                      {entry.matches.map((match, index) => (
                        <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-2 text-sm" key={index}>
                          <span className={match.result === 'W' ? 'text-[var(--arena-ink)]' : 'text-muted-foreground'}>{match.result === 'W' ? 'Won' : match.result === 'L' ? 'Lost' : 'Played'}</span>
                          <span className="min-w-0 flex-1 break-words">{match.opponent?.name ?? match.round ?? 'Match'}</span>
                          <span className="text-xs tabular-nums text-muted-foreground">{match.games?.join(', ') || match.outcomeType?.replaceAll('_', ' ')}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
            </div>
          </div>
        )}
    </SectionCard>
  );
}
