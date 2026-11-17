import { AlertTriangle, Banknote, ClipboardList, Radio, Undo2, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { reportsApi } from '../../lib/api';

const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;
const manilaTime = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '';
const manilaDate = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' }).format(new Date(value)) : '—';
const STATUS_TONES = { draft: 'neutral', open: 'info', closed: 'warning', ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger' };

function ActionCard({ to, icon: Icon, label, value, hint, urgent }) {
  return (
    <Link to={to} className={`flex min-w-0 items-start gap-3 rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-brand-accent/60 ${urgent ? 'border-amber-500/40' : 'border-border'}`}>
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${urgent ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-brand-accent/10 text-brand-accent'}`}><Icon size={18} /></span>
      <span className="min-w-0">
        <span className="block text-2xl font-semibold tabular-nums text-foreground">{value}</span>
        <span className="block truncate text-sm font-medium text-foreground">{label}</span>
        {hint && <span className="block truncate text-xs text-muted-foreground">{hint}</span>}
      </span>
    </Link>
  );
}

/** What needs the organizer now, across every tournament they manage. Each card links to its page. */
export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const result = await reportsApi.dashboard();
      setData(result?.data ?? null);
      setError('');
    } catch (failure) { setError(failure.message); }
  }, []);
  useEffect(() => {
    const timer = setTimeout(load, 0);
    const poll = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => { clearTimeout(timer); clearInterval(poll); };
  }, [load]);

  return (
    <Page>
      <PageHeader eyebrow="Overview" title="Organizer dashboard" description="What needs you now, across the tournaments you manage." />
      {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={load}>Retry</Button></p>}
      {!data && !error ? <p role="status" className="text-sm text-muted-foreground">Loading dashboard…</p> : data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <ActionCard to="/organizer/registrations?tab=pending" icon={ClipboardList} label="Registrations to review" value={data.counts.registrationsAwaiting} urgent={data.counts.registrationsAwaiting > 0} />
            <ActionCard to="/organizer/payments?tab=to_verify" icon={Wallet} label="Payments to verify" value={data.counts.paymentsToVerify} urgent={data.counts.paymentsToVerify > 0} />
            <ActionCard to="/organizer/payments?tab=refunds" icon={Banknote} label="Refunds pending" value={data.counts.refundsPending} hint={money(data.counts.refundsPendingAmount)} urgent={data.counts.refundsPending > 0} />
            <ActionCard to="/organizer/registrations?tab=withdrawals" icon={Undo2} label="Withdrawal requests" value={data.counts.withdrawalRequests} urgent={data.counts.withdrawalRequests > 0} />
            <ActionCard to="/organizer/schedule" icon={AlertTriangle} label="Schedule conflicts" value={data.counts.scheduleConflicts}
              hint={data.conflicts.map(item => `${item.name}: ${item.conflicts}`).join(' · ')} urgent={data.counts.scheduleConflicts > 0} />
            <ActionCard to="/organizer/matches" icon={Radio} label="Live matches" value={data.counts.liveMatches} />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card size="sm" className="min-w-0 bg-card shadow-sm">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold text-foreground">Today’s matches (Manila)</CardTitle>
                  <Link to="/organizer/matches" className="text-sm font-medium text-brand-accent hover:underline">Matches</Link>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border">
                {data.today.length === 0 ? <p className="text-sm text-muted-foreground">No live or upcoming matches today.</p> : data.today.map(match => (
                  <div key={match.id} className="flex min-w-0 items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground" title={match.sides.join(' vs ')}>{match.sides.join(' vs ')}</p>
                      <p className="truncate text-xs text-muted-foreground" title={`${match.tournament} · ${match.round}`}>{match.tournament} · {match.round}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      {match.status === 'live' ? <StatusPill tone="danger">Live</StatusPill> : <p className="text-sm tabular-nums text-foreground">{manilaTime(match.scheduledAt)}</p>}
                      <p className="text-xs text-muted-foreground">{match.court}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card size="sm" className="min-w-0 bg-card shadow-sm">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base font-semibold text-foreground">My tournaments</CardTitle>
                  <Link to="/organizer/tournaments" className="text-sm font-medium text-brand-accent hover:underline">All tournaments</Link>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border">
                {data.tournaments.length === 0 ? <p className="text-sm text-muted-foreground">No tournaments yet. <Link to="/organizer/tournaments" className="text-brand-accent hover:underline">Create one</Link>.</p>
                  : data.tournaments.slice(0, 8).map(item => (
                    <Link key={item.id} to={`/organizer/reports?tournament=${item.id}`} className="flex min-w-0 items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground" title={item.name}>{item.name}</span>
                        <span className="block text-xs text-muted-foreground">{manilaDate(item.startsAt)}{item.schedulePublished ? ' · schedule published' : ''}</span>
                      </span>
                      <StatusPill tone={STATUS_TONES[item.status]} className="shrink-0 capitalize">{item.status}</StatusPill>
                    </Link>
                  ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </Page>
  );
}
