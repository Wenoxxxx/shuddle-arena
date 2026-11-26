import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Building2, CalendarDays, DollarSign, ShieldCheck, Trophy, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DashboardTrend from '../../components/dashboard/DashboardTrend';
import SectionCard from '../../components/dashboard/SectionCard';
import ListItemCard, { EmptyState } from '../../components/dashboard/ListItemCard';
import DashboardDonut from '../../components/dashboard/DashboardDonut';
import { ChartSkeleton, ListRowsSkeleton } from '../../components/dashboard/SkeletonBlocks';
import PageHeader from '../../components/shared/PageHeader';
import Page from '../../components/shared/Page';
import { adminApi, integrationApi, problemApi } from '../../lib/api';
import { integrationIcon, integrationKeys, integrationLabel } from '../../lib/integrations';
import { shiftDateKey } from '../../lib/calendar-date';

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 });
const trendMetrics = [
  { key: 'revenue', label: 'Paid revenue', format: peso.format, decimals: true },
  { key: 'bookings', label: 'Bookings', format: value => Number(value).toLocaleString('en-PH') },
];
const trendRanges = [7, 30, 90].map(days => ({ key: days, label: `${days} days` }));

function ActivitySkeleton() {
  return <ListRowsSkeleton label="Loading recent administration activity" rows={6} />;
}

/** Hidden final content holds the exact card height, so real data does not shift the page. */
function ChartPlaceholder({ label, children }) {
  return <div className="relative">
    <div className="invisible" aria-hidden="true" inert>{children}</div>
    <div className="absolute inset-0 overflow-hidden"><ChartSkeleton label={label} /></div>
  </div>;
}

function AccountTotals({ total, segments }) {
  return <div className="space-y-4">
    <div role="status">
      <p className="font-display text-3xl tabular-nums tracking-tight">{total.toLocaleString()}</p>
      <p className="text-xs text-muted-foreground">Total accounts</p>
    </div>
    <DashboardDonut pie segments={segments} />
  </div>;
}

export default function Dashboard() {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [integrations, setIntegrations] = useState(null);
  const [integrationHistory, setIntegrationHistory] = useState([]);
  const [integrationError, setIntegrationError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [integrationsLoading, setIntegrationsLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [report, setReport] = useState(null);
  const [to] = useState(() => new Date().toISOString().slice(0, 10));
  const from = shiftDateKey(to, -89);
  const [reportLoading, setReportLoading] = useState(true);
  const [audience, setAudience] = useState(null);
  const [audienceLoading, setAudienceLoading] = useState(true);
  const [openProblems, setOpenProblems] = useState(null);
  useEffect(() => {
    let active = true;
    problemApi.list().then(({ data }) => { if (active) setOpenProblems(data.filter(item => ['pending', 'open', 'in_progress'].includes(item.status)).length); })
      .catch(() => { if (active) setOpenProblems(null); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    adminApi.overview().then(({ data }) => { if (active) setOverview(data); }).catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setOverviewLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    integrationApi.list().then(({ data }) => { if (active) setIntegrations(data); })
      .catch(failure => { if (active) setIntegrationError(failure.message); })
      .finally(() => { if (active) setIntegrationsLoading(false); });
    integrationApi.history().then(({ data }) => { if (active) setIntegrationHistory(data); })
      .catch(failure => { if (active) setHistoryError(failure.message); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    adminApi.reports({ from, to })
      .then(({ data }) => { if (active) setReport(data); })
      .catch(() => { if (active) setReport(null); })
      .finally(() => { if (active) setReportLoading(false); });
    adminApi.userStats().then(({ data }) => { if (active) setAudience(data); })
      .catch(() => { if (active) setAudience(null); })
      .finally(() => { if (active) setAudienceLoading(false); });
    return () => { active = false; };
  }, [from, to]);
  const paidCount = overview ? overview.paymentTotals.reduce((sum, item) => sum + item.count, 0) : null;
  const paidRevenue = overview ? overview.paymentTotals.filter(item => item._id === 'PHP').reduce((sum, item) => sum + item.amount, 0) : null;
  const audienceData = [
    { label: 'Players', value: audience?.players ?? 0, tone: 'green' },
    { label: 'Owners', value: audience?.owners ?? 0, tone: 'blue' },
    { label: 'Organizers', value: audience?.organizers ?? 0, tone: 'purple' },
    { label: 'Staff', value: audience?.staff ?? 0, tone: 'amber' },
  ].sort((a, b) => b.value - a.value);
  return <Page className="admin-dashboard dashboard-overview">
    <PageHeader overview title="Platform overview" description="A live snapshot of accounts, venues, bookings, and administrative activity."
      actions={<Button nativeButton={false} render={<Link to="/superadmin/reports" />} variant="outline" className="gap-2">View reports <ArrowUpRight size={16} aria-hidden="true" /></Button>} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {overviewLoading && <span role="status" className="sr-only">Loading platform overview…</span>}
    <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(260px,1fr)]" aria-label="Platform statistics" aria-busy={overviewLoading} aria-live="polite">
      <div className="grid min-w-0 auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-2 xl:grid-cols-6 [&_[data-slot=card]]:h-full">
        {overviewLoading ? [["Users", Users], ["Bookings", CalendarDays], ["Paid revenue (PHP)", DollarSign, true], ["Tournaments", Trophy], ["Courts", Building2], ["Open problems", ShieldCheck]].map(([title, icon, trend]) => <StatSkeleton key={title} title={title} icon={icon} trend={trend} />) : <>
        <StatCard title="Users" value={String(overview?.users ?? '—')} icon={Users} accent="green" revealIndex={0} />
        <StatCard title="Bookings" value={String(overview?.bookings ?? '—')} icon={CalendarDays} accent="blue" revealIndex={1} />
        <StatCard title="Paid revenue (PHP)" value={paidRevenue == null ? '—' : `₱${paidRevenue.toLocaleString()}`} icon={DollarSign} trend={paidCount == null ? undefined : `${paidCount} paid`} accent="amber" revealIndex={2} />
        <StatCard title="Tournaments" value={String(overview?.tournaments ?? '—')} icon={Trophy} accent="purple" revealIndex={3} />
        <StatCard title="Courts" value={String(overview?.courts ?? '—')} icon={Building2} accent="teal" revealIndex={4} />
        <Link to="/superadmin/problems" className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"><StatCard title="Open problems" value={openProblems == null ? '—' : String(openProblems)} icon={ShieldCheck} accent="red" revealIndex={5} /></Link>
        </>}
      </div>
      <SectionCard title="Revenue and bookings" subtitle="Daily activity by creation date (UTC)"
        viewAll={{ to: '/superadmin/reports', label: 'Full report' }} revealIndex={6}>
          {reportLoading ? <ChartPlaceholder label="Loading revenue overview"><DashboardTrend rows={[{ date: to, revenue: 1 }]} from={from} to={to} metrics={trendMetrics} ranges={trendRanges} defaultRange={30} /></ChartPlaceholder>
            : report ? <DashboardTrend rows={report.daily ?? []} from={from} to={to} metrics={trendMetrics} ranges={trendRanges} defaultRange={30} />
              : <p className="py-10 text-center text-sm text-muted-foreground">Revenue overview unavailable.</p>}
      </SectionCard>
      <SectionCard title="Accounts by role" subtitle="Accounts can hold more than one role"
        viewAll={{ to: '/superadmin/users', label: 'Manage users' }} revealIndex={7}>
          {audienceLoading ? <ChartPlaceholder label="Loading account totals"><AccountTotals total={0} segments={audienceData} /></ChartPlaceholder>
            : audience ? <AccountTotals total={audience.total} segments={audienceData} /> : <p className="py-8 text-center text-sm text-muted-foreground">Account totals are unavailable.</p>}
        <p className="mt-3 border-t border-border/70 pt-3 text-xs text-muted-foreground">{overview?.courts ?? '—'} courts · <Link to="/superadmin/courts" className="font-medium text-brand-accent hover:underline">Courts</Link></p>
      </SectionCard>
    </div>
    <div className="admin-dashboard-primary grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
      <SectionCard title="Recent administration activity" subtitle="Latest decisions recorded across the platform"
        viewAll={{ to: '/superadmin/audit', label: 'Audit history' }} revealIndex={8}>
        <div className="h-[380px] overflow-y-auto lg:h-[400px]">
          {overviewLoading ? <ActivitySkeleton /> : overview?.recent.length ? <ol className="space-y-1">{overview.recent.map((entry, index) => <li key={entry._id} className="reveal" style={{ '--reveal-index': Math.min(index, 5) }}>
            <ListItemCard
              icon={ShieldCheck}
              title={entry.reason}
              titleHref="/superadmin/audit"
              meta={`${entry.action.replaceAll('_', ' ')} · ${entry.targetType} · ${new Date(entry.createdAt).toLocaleDateString()}`}
            />
          </li>)}</ol> : <EmptyState icon={ShieldCheck} title={error ? 'Administration activity unavailable.' : 'No administration activity yet.'} />}
        </div>
      </SectionCard>
      <div className="grid min-w-0 content-stretch gap-4">
      <SectionCard title="Integrations" viewAll={{ to: '/superadmin/settings', label: 'Manage' }} revealIndex={9}>
          {integrationsLoading ? <ListRowsSkeleton label="Loading integrations" rows={3} /> : integrations ? <div className="flex flex-wrap gap-2">{integrationKeys(integrations).map(key => {
            const service = integrations[key];
            return <span key={key} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs"><span className={`size-1.5 rounded-full ${service?.enabled ? 'bg-brand-accent' : 'bg-muted-foreground/40'}`} />{integrationLabel(key)} · {service?.enabled ? 'On' : service?.configured ? 'Off' : 'Setup needed'}</span>;
          })}</div> : <p className="text-sm text-muted-foreground">{integrationError ? 'Integration status unavailable.' : 'No integration status available.'}</p>}
          {historyLoading ? <ListRowsSkeleton label="Loading integration history" rows={2} /> : integrationHistory.length ? <ol className="space-y-1 border-t border-border/70 pt-4">{integrationHistory.slice(0, 2).map(entry => {
            const Icon = integrationIcon(entry.key === 'google_auth' ? 'google' : entry.key);
            return <li key={entry._id}><ListItemCard
              icon={Icon}
              title={integrationLabel(entry.key === 'google_auth' ? 'google' : entry.key)}
              meta={new Date(entry.changedAt).toLocaleDateString()}
              right={<span className={`inline-flex items-center gap-1 text-xs font-medium ${entry.enabled ? 'text-brand-accent' : 'text-muted-foreground'}`}><span className={`size-1.5 rounded-full ${entry.enabled ? 'bg-brand-accent' : 'bg-muted-foreground/50'}`} />{entry.enabled ? 'Enabled' : 'Disabled'}</span>}
            /></li>;
          })}</ol> : <p className="text-xs text-muted-foreground">{historyError ? 'History unavailable.' : 'No changes recorded.'}</p>}
      </SectionCard>
      </div>
    </div>
  </Page>;
}
