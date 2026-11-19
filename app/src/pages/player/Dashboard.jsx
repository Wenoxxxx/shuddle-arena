import { playerName } from '../../../../shared/player-name.mjs';
import { CalendarDays, ClipboardList, History, Swords, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { useAuth } from '../../app/auth';
import { entryApi, historyApi, schedulingApi } from '../../lib/api';

const manila = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '';
const ACTION_STATUSES = new Set(['pending_partner', 'approved']);

/** Player home: next tournament match, entries that need action, and the player's real record. */
export default function Dashboard() {
  const { currentUser } = useAuth();
  const [state, setState] = useState({ loading: true, error: '', next: null, entries: [], summary: null });

  useEffect(() => {
    let active = true;
    Promise.all([
      schedulingApi.mine({ page: 1, limit: 1, section: 'upcoming' }),
      entryApi.mine({ limit: 50 }),
      historyApi.myRecord({ page: 1, limit: 1 }),
    ]).then(([matches, entries, record]) => {
      if (!active) return;
      setState({
        loading: false, error: '', next: matches?.data?.nextMatch ?? null,
        entries: entries?.data ?? [], summary: record?.summary ?? null,
      });
    }).catch(failure => { if (active) setState(current => ({ ...current, loading: false, error: failure.message })); });
    return () => { active = false; };
  }, []);

  const needsAction = state.entries.filter(entry => ACTION_STATUSES.has(entry.status) && (entry.canPay || entry.canRespond));
  const activeEntries = state.entries.filter(entry => entry.status === 'active').length;

  return (
    <Page>
      <PageHeader
        title={`Ready to play, ${playerName(currentUser.profile)}?`}
        description="Your next tournament match, entries that need you, and your record."
        actions={<Link to="/player/book"><Button size="sm" className="bg-brand-accent text-white shadow-sm hover:bg-[#094d12]">Book a court</Button></Link>}
      />
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
      {state.loading ? <p role="status" className="text-sm text-muted-foreground">Loading your dashboard…</p> : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatCard title="Active entries" value={String(activeEntries)} icon={ClipboardList} />
            <StatCard title="Tournaments joined" value={String(state.summary?.tournaments ?? 0)} icon={Trophy} />
            <StatCard title="Matches won" value={String(state.summary?.wins ?? 0)} icon={Swords} />
            <StatCard title="Matches lost" value={String(state.summary?.losses ?? 0)} icon={Swords} />
          </div>
          <div className="grid items-start gap-4 md:grid-cols-2">
            <Card size="sm" className="bg-card shadow-sm">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold text-foreground">Next match</CardTitle>
                  <Link to="/player/matches" className="text-sm font-medium text-brand-accent hover:underline">My matches</Link>
                </div>
              </CardHeader>
              <CardContent>
                {state.next ? (
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent"><CalendarDays size={17} /></div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground" title={state.next.tournament}>{state.next.tournament}</p>
                      <p className="break-words text-sm text-muted-foreground">vs {state.next.opponent.join(' / ') || 'opponent to be decided'} · {state.next.opponentTeam}</p>
                      <p className="text-xs text-muted-foreground">{state.next.court} · {manila(state.next.scheduledAt)} (Manila)</p>
                    </div>
                  </div>
                ) : <p className="text-sm text-muted-foreground">No upcoming tournament match. <Link to="/player/tournaments" className="text-brand-accent hover:underline">Browse tournaments</Link>.</p>}
              </CardContent>
            </Card>
            <Card size="sm" className="bg-card shadow-sm">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold text-foreground">Needs your action</CardTitle>
                  <Link to="/player/entries" className="text-sm font-medium text-brand-accent hover:underline">My entries</Link>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border">
                {needsAction.length === 0 ? <p className="text-sm text-muted-foreground">Nothing to do right now.</p>
                  : needsAction.slice(0, 5).map(entry => (
                    <div key={entry._id} className="min-w-0 py-2.5 first:pt-0 last:pb-0">
                      <p className="truncate text-sm font-medium text-foreground" title={entry.tournament?.name}>{entry.tournament?.name ?? 'Tournament'}</p>
                      <p className="text-xs text-muted-foreground">{entry.canRespond ? 'Partner invite waiting for your answer' : 'Payment due'}{entry.entryCode ? ` · ${entry.entryCode}` : ''}</p>
                    </div>
                  ))}
              </CardContent>
            </Card>
          </div>
          <Link to="/player/history" className="inline-flex items-center gap-2 text-sm font-medium text-brand-accent hover:underline"><History size={14} /> Tournament history and my record</Link>
        </>
      )}
    </Page>
  );
}
