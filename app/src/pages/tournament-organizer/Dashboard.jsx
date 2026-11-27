import { AlertTriangle, Banknote, ClipboardList, Radio, Trophy, Undo2, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '../../components/ui/Button';
import { FormSelect } from '../../components/ui/FormSelect';
import { Label } from '../../components/ui/label';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import PillTabs from '../../components/dashboard/PillTabs';
import SectionCard from '../../components/dashboard/SectionCard';
import ListItemCard, { EmptyState } from '../../components/dashboard/ListItemCard';
import DashboardBars from '../../components/dashboard/DashboardBars';
import { ChartSkeleton, ListRowsSkeleton } from '../../components/dashboard/SkeletonBlocks';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { reportsApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';
import { tournamentBadgeStatus } from '../../../../shared/tournament-status.mjs';
import { useSkeletonTiming } from '../../hooks/use-skeleton-timing';

const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;
const manilaTime = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '';
const manilaDate = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' }).format(new Date(value)) : '—';
const STATUS_TONES = { draft: 'neutral', open: 'info', closed: 'warning', ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger' };

function TournamentStatus({ tournament }) {
  const status = tournamentBadgeStatus(tournament);
  return <StatusPill tone={STATUS_TONES[status]} className="shrink-0 capitalize">{status}</StatusPill>;
}
const STAT_TILES = [
  ['Registrations to review', ClipboardList], ['Payments to verify', Wallet], ['Refunds pending', Banknote],
  ['Withdrawal requests', Undo2], ['Schedule conflicts', AlertTriangle], ['Live matches', Radio],
];

// Payment states run settled to waiting, so they take one brand-green ramp dark to light (ordinal, not categorical).
// The light step is under 3:1 on the card, so every chart using it also shows a legend with counts and a tooltip.
const PAYMENT_SERIES = [
  { key: 'paid', label: 'Paid', color: 'var(--dashboard-payment-paid)' },
  { key: 'toVerify', label: 'To verify', color: 'var(--dashboard-payment-verify)' },
  { key: 'unpaid', label: 'Unpaid', color: 'var(--dashboard-payment-unpaid)' },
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

function CategoryPayments({ categories, totals }) {
  const [filter, setFilter] = useState('all');
  const series = filter === 'all' ? PAYMENT_SERIES : PAYMENT_SERIES.filter(item => item.key === filter);
  const choices = [{ key: 'all', label: 'All' }, ...PAYMENT_SERIES.map(item => ({
    key: item.key, label: `${item.label} · ${totals[item.key].toLocaleString()}`,
  }))];

  return (
    <div className="space-y-3">
      <PillTabs label="Category payment status" choices={choices} value={filter} onChange={setFilter} />
      <div className="dashboard-insight w-full min-w-0" style={{ height: Math.max(160, categories.length * 38 + 38) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer data={categories} layout="vertical" margin={{ top: 8, right: 12, bottom: 0, left: 2 }} barCategoryGap={10}>
            <CartesianGrid horizontal={false} stroke="var(--arena-line)" />
            <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} />
            <YAxis type="category" dataKey="label" width={120} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} tickFormatter={shortLabel} />
            <Tooltip cursor={{ fill: 'var(--muted)' }} contentStyle={{ background: 'var(--card)', borderColor: 'var(--arena-line)', color: 'var(--foreground)' }}
              formatter={(value, key) => [Number(value).toLocaleString(), PAYMENT_SERIES.find(item => item.key === key)?.label ?? key]} />
            {series.map((item, index) => (
              <Bar key={item.key} dataKey={item.key} stackId="entries" fill={item.color} isAnimationActive={true}
                radius={index === series.length - 1 ? [0, 4, 4, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// Same tile as superadmin's linked "Open problems" card; amber marks work waiting on the organizer.
function ActionStat({ to, title, value, icon, hint, accent, revealIndex }) {
  return (
    <Link to={to} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <StatCard title={title} value={String(value)} icon={icon} trendLabel={hint} accent={value > 0 ? accent : 'green'} revealIndex={revealIndex} />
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
  const skeleton = useSkeletonTiming(loading);
  const reportSkeleton = useSkeletonTiming(reportLoading);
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
    <Page className="dashboard-overview">
      <PageHeader overview title="Tournament overview" description="Entries, payments, and match progress for your current tournament."
        actions={current?.tournaments?.length > 0 && <TournamentSwitcher current={current} />} />
      {loading && <span role="status" className="sr-only">Loading dashboard…</span>}
      {/* auto-rows-fr plus full-height links and cards keep every tile the same height, even when a label wraps or a tile has a hint. */}
      <div className="grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6 [&_[data-slot=card]]:h-full" aria-label="Work waiting on you">
        {skeleton ? STAT_TILES.map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : !loading && data && <>
          <ActionStat to="/organizer/registrations?tab=pending" title="Registrations to review" value={data.counts.registrationsAwaiting} icon={ClipboardList} accent="amber" revealIndex={0} />
          <ActionStat to="/organizer/payments?tab=to_verify" title="Payments to verify" value={data.counts.paymentsToVerify} icon={Wallet} accent="amber" revealIndex={1} />
          <ActionStat to="/organizer/payments?tab=refunds" title="Refunds pending" value={data.counts.refundsPending} icon={Banknote} hint={money(data.counts.refundsPendingAmount)} accent="amber" revealIndex={2} />
          <ActionStat to="/organizer/registrations?tab=withdrawals" title="Withdrawal requests" value={data.counts.withdrawalRequests} icon={Undo2} accent="amber" revealIndex={3} />
          <ActionStat to="/organizer/schedule" title="Schedule conflicts" value={data.counts.scheduleConflicts} icon={AlertTriangle} accent="red" revealIndex={4}
            hint={data.conflicts.map(item => `${item.name}: ${item.conflicts}`).join(' · ')} />
          <ActionStat to="/organizer/matches" title="Live matches" value={data.counts.liveMatches} icon={Radio} accent="blue" revealIndex={5} />
        </>}
      </div>
      {current?.error && <p role="alert" className="text-sm text-destructive">{current.error}</p>}
      {current?.loading ? <ChartSkeleton label="Loading current tournament" />
        : !tournament ? (
          <SectionCard title="No current tournament" subtitle="Create a tournament to start managing entries, payments, draws and results." variant="highlight" revealIndex={6}>
            <EmptyState icon={Trophy} title="No tournament selected yet." action={{ to: '/organizer/tournaments', label: 'Create tournament' }} />
          </SectionCard>
        ) : (
          <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,320px)_minmax(0,1fr)_minmax(0,300px)]">
            <SectionCard title={tournament.name} subtitle="Current tournament"
              viewAll={{ to: '/organizer/tournaments', label: 'All tournaments' }} variant="green" revealIndex={6}>
              <div className="mb-3"><TournamentStatus tournament={tournament} /></div>
                {reportSkeleton ? <div className="space-y-4" aria-hidden="true">{[0, 1, 2].map(index => <ChartSkeleton key={index} label="Loading tournament progress" />)}</div>
                  : totals ? <div className="space-y-4">
                    <DashboardBars rows={[
                      { label: 'Matches scheduled', value: totals.matchesScheduled, total: totals.matches, tone: 'green' },
                      { label: 'Results in', value: totals.matchesCompleted, total: totals.matches, tone: 'blue' },
                      { label: 'Categories finished', value: totals.categoriesCompleted, total: shown.data.categories.length, tone: 'purple' },
                    ]} />
                    <dl className="grid grid-cols-2 gap-3 border-t border-border/70 pt-4">
                      <div><dt className="text-xs text-muted-foreground">Collected</dt><dd className="font-display text-xl font-bold tabular-nums text-brand-accent">{money(totals.collected)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Net after refunds</dt><dd className="font-display text-xl font-bold tabular-nums text-foreground">{money(totals.net)}</dd></div>
                    </dl>
                  </div> : <p className="text-sm text-muted-foreground">{shown.error ? 'Tournament progress is unavailable right now.' : 'No progress to show yet.'}</p>}
            </SectionCard>

            <SectionCard title="Entries by category" subtitle="Compare categories or focus on one payment status"
              viewAll={{ to: '/organizer/reports', label: 'Full report' }} revealIndex={7}>
                {reportSkeleton ? <ChartSkeleton label="Loading entries by category" />
                  : !categories.length ? <EmptyState icon={ClipboardList} title="No categories yet." action={{ to: '/organizer/tournaments', label: 'Add categories' }} />
                  : <CategoryPayments key={tournamentId} categories={categories} totals={paymentTotals} />}
            </SectionCard>

            <SectionCard title="Payment status" subtitle="All entries in this tournament"
              viewAll={{ to: '/organizer/payments', label: 'Payments' }} revealIndex={8}>
                {reportSkeleton ? <ChartSkeleton label="Loading payment status" />
                  : !entryTotal ? <p className="py-10 text-center text-sm text-muted-foreground">No entries yet.</p>
                  : <div className="space-y-3">
                    <div className="relative h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={donut} dataKey="value" nameKey="label" innerRadius={58} outerRadius={84} paddingAngle={2} stroke="var(--card)" strokeWidth={2} isAnimationActive={true}>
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
            </SectionCard>
          </div>
        )}
      {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={load}>Retry</Button></p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title="Today’s matches" subtitle="Live and upcoming, Manila time"
          viewAll={{ to: '/organizer/matches', label: 'Matches' }} revealIndex={9}>
            {skeleton ? <ListRowsSkeleton label="Loading today’s matches" rows={4} /> : !data?.today.length ? <EmptyState icon={Radio} title="No live or upcoming matches today." />
              : <ol className="space-y-1">{data.today.map((match, index) => (
                <li key={match.id} className="reveal" style={{ '--reveal-index': Math.min(index, 5) }}>
                  <ListItemCard
                    title={`${match.sides.join(' vs ')}`}
                    meta={`${match.tournament} · ${match.round} · ${match.court}`}
                    right={match.status === 'live' ? <StatusPill tone="danger">Live</StatusPill> : <span className="text-sm tabular-nums">{manilaTime(match.scheduledAt)}</span>}
                  />
                </li>
              ))}</ol>}
        </SectionCard>
        <SectionCard title="My tournaments" subtitle="Open one to see its report"
          viewAll={{ to: '/organizer/tournaments', label: 'All tournaments' }} revealIndex={10}>
            {skeleton ? <ListRowsSkeleton label="Loading tournaments" rows={4} /> : !data?.tournaments.length ? <EmptyState icon={Trophy} title="No tournaments yet." action={{ to: '/organizer/tournaments', label: 'Create one' }} />
              : <ol className="space-y-1">{data.tournaments.slice(0, 8).map((item, index) => (
                <li key={item.id} className="reveal" style={{ '--reveal-index': Math.min(index, 5) }}>
                  <ListItemCard
                    to={`/organizer/reports?tournament=${item.id}`}
                    title={item.name}
                    meta={`${manilaDate(item.startsAt)}${item.schedulePublished ? ' · schedule published' : ''}`}
                    right={<TournamentStatus tournament={item} />}
                  />
                </li>
              ))}</ol>}
        </SectionCard>
      </div>
    </Page>
  );
}
