import { AlertTriangle, ArrowUpRight, Banknote, ClipboardList, Radio, Trophy, Undo2, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Label } from '../../components/ui/label';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { reportsApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';

const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;
const manilaTime = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '';
const manilaDate = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' }).format(new Date(value)) : '—';
const STATUS_TONES = { draft: 'neutral', open: 'info', closed: 'warning', ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger' };
const STAT_TILES = [
  ['Registrations to review', ClipboardList], ['Payments to verify', Wallet], ['Refunds pending', Banknote],
  ['Withdrawal requests', Undo2], ['Schedule conflicts', AlertTriangle], ['Live matches', Radio],
];

// Payment states run settled to waiting, so they take one brand-green ramp dark to light (ordinal, not categorical).
// The light step is under 3:1 on the card, so every chart using it also shows a legend with counts and a tooltip.
const PAYMENT_SERIES = [
  { key: 'paid', label: 'Paid', color: '#0c6017' },
  { key: 'toVerify', label: 'To verify', color: '#4f9d58' },
  { key: 'unpaid', label: 'Unpaid', color: '#b5dcb9' },
];
const shortLabel = label => label.length > 22 ? `${label.slice(0, 21)}…` : label;

function PaymentLegend({ totals }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
      {PAYMENT_SERIES.map(series => (
        <li key={series.key} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: series.color }} />
          <span className="text-muted-foreground">{series.label}</span>
          <span className="font-semibold tabular-nums text-foreground">{totals[series.key].toLocaleString()}</span>
        </li>
      ))}
    </ul>
  );
}

/** One "done of total" figure; a bar reads faster than a chart for a single ratio. */
function ProgressMeter({ label, done, total }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-foreground">{done}<span className="font-normal text-muted-foreground"> / {total}</span></span>
      </div>
      <div className="h-2 overflow-hidden rounded-sm bg-muted" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={done}>
        <div className="h-full rounded-sm bg-brand-accent motion-safe:transition-[width]" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

// Same tile as superadmin's linked "Open problems" card; amber marks work waiting on the organizer.
function ActionStat({ to, title, value, icon, hint, accent }) {
  return (
    <Link to={to} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <StatCard title={title} value={String(value)} icon={icon} trendLabel={hint} accent={value > 0 ? accent : 'green'} />
    </Link>
  );
}

/** Picks the one tournament every organizer page works in; it used to live on a separate Settings page. */
function TournamentSwitcher({ current }) {
  const [busy, setBusy] = useState(false);
  async function switchTo(tournamentId) {
    if (!tournamentId || tournamentId === current.tournament?.id) return;
    setBusy(true);
    try {
      await current.setCurrent(tournamentId);
      toast.success('Current tournament changed');
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy(false);
    }
  }
  const options = [
    ...(current.tournament ? [] : [{ value: '', label: 'Choose a tournament' }]),
    ...current.tournaments.map(item => ({ value: String(item._id), label: item.name })),
  ];
  return (
    <div className="grid w-full gap-1.5 sm:w-72">
      <Label htmlFor="current-tournament">Current tournament</Label>
      <FormSelect id="current-tournament" label="Current tournament" value={current.tournament?.id ?? ''} disabled={busy} onValueChange={switchTo} options={options} />
    </div>
  );
}

function ListSkeleton() {
  return <ol aria-hidden="true" className="space-y-2">{Array.from({ length: 4 }, (_, index) => <li key={index} className="flex items-center justify-between gap-4 rounded-lg border border-border/60 px-2.5 py-2"><div className="w-2/3 space-y-1.5"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /></div><Skeleton className="h-5 w-14 rounded-full" /></li>)}</ol>;
}

function PanelHeader({ title, description, to, link }) {
  return (
    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
      <div><CardTitle>{title}</CardTitle><p className="mt-1 text-xs text-muted-foreground">{description}</p></div>
      <Link to={to} className="admin-dashboard-link">{link} <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </CardHeader>
  );
}

/** What needs the organizer now, across every tournament they manage. Each tile links to its page. */
export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const current = useCurrentTournament();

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

  const tournament = current?.tournament;
  const tournamentId = tournament?.id ?? '';
  const loading = !data && !error;
  const [report, setReport] = useState({ id: '', data: null, error: '' });

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    const fetchReport = () => reportsApi.tournament(tournamentId)
      .then(result => { if (active) setReport({ id: tournamentId, data: result?.data ?? null, error: '' }); })
      .catch(failure => { if (active) setReport({ id: tournamentId, data: null, error: failure.message }); });
    fetchReport();
    const poll = setInterval(() => { if (!document.hidden) fetchReport(); }, 30000);
    return () => { active = false; clearInterval(poll); };
  }, [tournamentId]);

  // Ignore a report left over from the previously selected tournament.
  const shown = report.id === tournamentId ? report : { data: null, error: '' };
  const reportLoading = Boolean(tournamentId) && !shown.data && !shown.error;
  const categories = (shown.data?.categories ?? []).map(category => ({
    label: category.label, paid: category.paid, toVerify: category.toVerify, unpaid: category.unpaid,
  }));
  const paymentTotals = categories.reduce((sum, row) => ({
    paid: sum.paid + row.paid, toVerify: sum.toVerify + row.toVerify, unpaid: sum.unpaid + row.unpaid,
  }), { paid: 0, toVerify: 0, unpaid: 0 });
  const entryTotal = paymentTotals.paid + paymentTotals.toVerify + paymentTotals.unpaid;
  const donut = PAYMENT_SERIES.map(series => ({ ...series, value: paymentTotals[series.key] })).filter(item => item.value > 0);
  const totals = shown.data?.totals;

  return (
    <Page>
      <PageHeader title="Dashboard" description="What needs you now in your current tournament. You work in one tournament at a time, and every organizer page follows the one you pick here."
        actions={current?.tournaments?.length > 0 && <TournamentSwitcher current={current} />} />
      {loading && <span role="status" className="sr-only">Loading dashboard…</span>}
      {/* auto-rows-fr plus full-height links and cards keep every tile the same height, even when a label wraps or a tile has a hint. */}
      <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6 [&_[data-slot=card]]:h-full" aria-label="Work waiting on you">
        {loading ? STAT_TILES.map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : data && <>
          <ActionStat to="/organizer/registrations?tab=pending" title="Registrations to review" value={data.counts.registrationsAwaiting} icon={ClipboardList} accent="amber" />
          <ActionStat to="/organizer/payments?tab=to_verify" title="Payments to verify" value={data.counts.paymentsToVerify} icon={Wallet} accent="amber" />
          <ActionStat to="/organizer/payments?tab=refunds" title="Refunds pending" value={data.counts.refundsPending} icon={Banknote} hint={money(data.counts.refundsPendingAmount)} accent="amber" />
          <ActionStat to="/organizer/registrations?tab=withdrawals" title="Withdrawal requests" value={data.counts.withdrawalRequests} icon={Undo2} accent="amber" />
          <ActionStat to="/organizer/schedule" title="Schedule conflicts" value={data.counts.scheduleConflicts} icon={AlertTriangle} accent="red"
            hint={data.conflicts.map(item => `${item.name}: ${item.conflicts}`).join(' · ')} />
          <ActionStat to="/organizer/matches" title="Live matches" value={data.counts.liveMatches} icon={Radio} accent="blue" />
        </>}
      </div>
      {current?.error && <p role="alert" className="text-sm text-destructive">{current.error}</p>}
      {current?.loading ? <Skeleton className="h-[74px] w-full" />
        : !tournament ? (
          <Card size="sm" className="border-dashed">
            <CardHeader>
              <CardTitle>No current tournament</CardTitle>
              <CardDescription>Create a tournament to start managing entries, payments, draws and results.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button size="sm" nativeButton={false} render={<Link to="/organizer/tournaments" />}>Create tournament</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)_minmax(0,300px)]">
            <Card size="sm" className="h-full">
              <CardHeader className="flex flex-row items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-brand-accent/10 text-brand-accent"><Trophy size={17} aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">Current tournament</p>
                  <CardTitle className="break-words">{tournament.name}</CardTitle>
                </div>
                <StatusPill tone={STATUS_TONES[tournament.status]} className="shrink-0 capitalize">{tournament.status}</StatusPill>
              </CardHeader>
              <CardContent className="space-y-4">
                {reportLoading ? <div className="space-y-4" aria-hidden="true">{[0, 1, 2].map(index => <Skeleton key={index} className="h-8 w-full" />)}</div>
                  : totals ? <>
                    <ProgressMeter label="Matches scheduled" done={totals.matchesScheduled} total={totals.matches} />
                    <ProgressMeter label="Results in" done={totals.matchesCompleted} total={totals.matches} />
                    <ProgressMeter label="Categories finished" done={totals.categoriesCompleted} total={shown.data.categories.length} />
                    <dl className="grid grid-cols-2 gap-3 border-t border-border/70 pt-4">
                      <div><dt className="text-xs text-muted-foreground">Collected</dt><dd className="font-display text-xl font-bold tabular-nums text-brand-accent">{money(totals.collected)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Net after refunds</dt><dd className="font-display text-xl font-bold tabular-nums text-foreground">{money(totals.net)}</dd></div>
                    </dl>
                  </> : <p className="text-sm text-muted-foreground">{shown.error ? 'Tournament progress is unavailable right now.' : 'No progress to show yet.'}</p>}
              </CardContent>
            </Card>

            <Card size="sm" className="h-full min-w-0">
              <PanelHeader title="Entries by category" description="Each bar splits a category's entries by payment status" to="/organizer/reports" link="Full report" />
              <CardContent className="space-y-3">
                {reportLoading ? <Skeleton className="h-56 w-full" />
                  : !categories.length ? <p className="py-10 text-center text-sm text-muted-foreground">No categories yet. <Link to="/organizer/tournaments" className="admin-dashboard-link">Add categories</Link></p>
                  : <>
                    <PaymentLegend totals={paymentTotals} />
                    <div className="w-full min-w-0" style={{ height: Math.max(160, categories.length * 40 + 32) }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={categories} layout="vertical" margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barCategoryGap={10}>
                          <CartesianGrid horizontal={false} strokeDasharray="3 3" opacity={0.4} />
                          <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="label" width={140} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} tickFormatter={shortLabel} />
                          <Tooltip cursor={{ fill: 'var(--muted)' }} formatter={(value, name) => [Number(value).toLocaleString(), PAYMENT_SERIES.find(series => series.key === name)?.label ?? name]} />
                          {PAYMENT_SERIES.map((series, index) => (
                            <Bar key={series.key} dataKey={series.key} stackId="entries" fill={series.color} stroke="var(--card)" strokeWidth={2}
                              radius={index === PAYMENT_SERIES.length - 1 ? [0, 4, 4, 0] : 0} />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </>}
              </CardContent>
            </Card>

            <Card size="sm" className="h-full">
              <PanelHeader title="Payment status" description="All entries in this tournament" to="/organizer/payments" link="Payments" />
              <CardContent>
                {reportLoading ? <Skeleton className="h-56 w-full" />
                  : !entryTotal ? <p className="py-10 text-center text-sm text-muted-foreground">No entries yet.</p>
                  : <div className="space-y-3">
                    <div className="relative h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={donut} dataKey="value" nameKey="label" innerRadius={58} outerRadius={84} paddingAngle={2} stroke="var(--card)" strokeWidth={2}>
                            {donut.map(item => <Cell key={item.key} fill={item.color} />)}
                          </Pie>
                          <Tooltip formatter={value => [Number(value).toLocaleString(), 'Entries']} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                        <span className="font-display text-2xl font-bold tabular-nums text-foreground">{entryTotal.toLocaleString()}</span>
                        <span className="text-xs text-muted-foreground">entries</span>
                      </div>
                    </div>
                    <PaymentLegend totals={paymentTotals} />
                  </div>}
              </CardContent>
            </Card>
          </div>
        )}
      {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={load}>Retry</Button></p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card size="sm" className="min-w-0">
          <PanelHeader title="Today’s matches" description="Live and upcoming, Manila time" to="/organizer/matches" link="Matches" />
          <CardContent>
            {loading ? <ListSkeleton /> : !data?.today.length ? <p className="py-8 text-center text-sm text-muted-foreground">No live or upcoming matches today.</p>
              : <ol className="space-y-2">{data.today.map(match => (
                <li key={match.id} className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground" title={match.sides.join(' vs ')}>{match.sides.join(' vs ')}</p>
                    <p className="truncate text-xs text-muted-foreground" title={`${match.tournament} · ${match.round}`}>{match.tournament} · {match.round}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    {match.status === 'live' ? <StatusPill tone="danger">Live</StatusPill> : <p className="text-sm tabular-nums text-foreground">{manilaTime(match.scheduledAt)}</p>}
                    <p className="text-xs text-muted-foreground">{match.court}</p>
                  </div>
                </li>
              ))}</ol>}
          </CardContent>
        </Card>
        <Card size="sm" className="min-w-0">
          <PanelHeader title="My tournaments" description="Open one to see its report" to="/organizer/tournaments" link="All tournaments" />
          <CardContent>
            {loading ? <ListSkeleton /> : !data?.tournaments.length ? <p className="py-8 text-center text-sm text-muted-foreground">No tournaments yet. <Link to="/organizer/tournaments" className="admin-dashboard-link">Create one</Link></p>
              : <ol className="space-y-2">{data.tournaments.slice(0, 8).map(item => (
                <li key={item.id}>
                  <Link to={`/organizer/reports?tournament=${item.id}`} className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2 transition-colors hover:border-brand-accent/40 hover:bg-brand-accent/5">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-foreground" title={item.name}>{item.name}</span>
                      <span className="block text-xs text-muted-foreground">{manilaDate(item.startsAt)}{item.schedulePublished ? ' · schedule published' : ''}</span>
                    </span>
                    <StatusPill tone={STATUS_TONES[item.status]} className="shrink-0 capitalize">{item.status}</StatusPill>
                  </Link>
                </li>
              ))}</ol>}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
