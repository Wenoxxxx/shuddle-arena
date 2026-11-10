import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Building2, CalendarDays, DollarSign, ShieldCheck, Trophy, Users } from 'lucide-react';
import { Area, CartesianGrid, Cell, AreaChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import PageHeader from '../../components/shared/PageHeader';
import Page from '../../components/shared/Page';
import { adminApi, integrationApi } from '../../lib/api';
import { integrationIcon, integrationKeys, integrationLabel } from '../../lib/integrations';

const DONUT_COLORS = ['#0c6017', '#17842a', '#6fbf73', '#b4e9bb'];

function StatSkeleton({ title, icon: Icon }) {
  return <Card size="sm" className="min-w-0"><CardHeader className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2"><p className="text-xs font-medium text-muted-foreground">{title}</p><Icon className="size-4 text-muted-foreground" aria-hidden="true" /></CardHeader><CardContent><Skeleton className="h-7 w-16" /></CardContent></Card>;
}

function timeAgo(date) {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(date).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(date).toLocaleDateString();
}

function ActivitySkeleton() {
  return <ol aria-hidden="true" className="divide-y divide-border">{Array.from({ length: 3 }, (_, index) => <li key={index} className="space-y-2 py-4 first:pt-0 last:pb-0"><div className="flex items-center justify-between gap-4"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-24" /></div><Skeleton className="h-3 w-3/4" /></li>)}</ol>;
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
  const [reportLoading, setReportLoading] = useState(true);
  const [audience, setAudience] = useState(null);
  const [audienceLoading, setAudienceLoading] = useState(true);
  const [openDisputes, setOpenDisputes] = useState(null);
  useEffect(() => {
    let active = true;
    adminApi.disputes().then(({ data }) => { if (active) setOpenDisputes(data.filter(item => ['pending', 'open', 'in_progress'].includes(item.status)).length); })
      .catch(() => { if (active) setOpenDisputes(null); });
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
    const today = new Date();
    const from = new Date(today);
    from.setUTCDate(from.getUTCDate() - 89);
    adminApi.reports({ from: from.toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) })
      .then(({ data }) => { if (active) setReport(data); })
      .catch(() => { if (active) setReport(null); })
      .finally(() => { if (active) setReportLoading(false); });
    adminApi.userStats().then(({ data }) => { if (active) setAudience(data); })
      .catch(() => { if (active) setAudience(null); })
      .finally(() => { if (active) setAudienceLoading(false); });
    return () => { active = false; };
  }, []);
  const daily = (report?.daily ?? []).slice(-90).map(day => ({ ...day, label: day.date.slice(5) }));
  const paidCount = overview ? overview.paymentTotals.reduce((sum, item) => sum + item.count, 0) : null;
  const paidRevenue = overview ? overview.paymentTotals.filter(item => item._id === 'PHP').reduce((sum, item) => sum + item.amount, 0) : null;
  const audienceData = audience ? [
    { name: 'Players', value: audience.players },
    { name: 'Owners', value: audience.owners },
    { name: 'Organizers', value: audience.organizers },
    { name: 'Staff', value: audience.staff },
  ].filter(entry => entry.value > 0) : [];
  return <Page className="admin-dashboard">
    <PageHeader title="Dashboard" description="A live snapshot of accounts, venues, bookings, and administrative activity."
      actions={<Button nativeButton={false} render={<Link to="/superadmin/reports" />} variant="outline" className="gap-2">View reports <ArrowUpRight size={16} aria-hidden="true" /></Button>} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {overviewLoading && <span role="status" className="sr-only">Loading platform overview…</span>}
    {overview && overview.pendingFacilities > 0 ? <p className="rounded-xl border border-brand-accent/25 bg-brand-accent/5 px-4 py-3 text-sm"><Link to="/superadmin/courts" className="font-semibold text-brand-accent hover:underline">{overview.pendingFacilities} {overview.pendingFacilities === 1 ? 'facility awaits' : 'facilities await'} review</Link><span className="text-muted-foreground"> — clear the queue to unlock bookings.</span></p> : null}
    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,360px)_minmax(0,3fr)_minmax(0,2fr)]" aria-label="Platform statistics">
      <div className="grid min-w-0 h-full auto-rows-fr grid-cols-2 gap-3 xl:grid-cols-2 [&_[data-slot=card]]:h-full">
        {overviewLoading ? [["Users", Users], ["Bookings", CalendarDays], ["Paid revenue", DollarSign], ["Tournaments", Trophy], ["Courts", Building2], ["Disputes", ShieldCheck]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
        <StatCard title="Users" value={String(overview?.users ?? '—')} icon={Users} accent="green" />
        <StatCard title="Bookings" value={String(overview?.bookings ?? '—')} icon={CalendarDays} accent="blue" />
        <StatCard title="Paid revenue (PHP)" value={paidRevenue == null ? '—' : `₱${paidRevenue.toLocaleString()}`} icon={DollarSign} trend={paidCount == null ? undefined : `${paidCount} paid`} accent="amber" />
        <StatCard title="Tournaments" value={String(overview?.tournaments ?? '—')} icon={Trophy} accent="purple" />
        <StatCard title="Courts" value={String(overview?.courts ?? '—')} icon={Building2} accent="teal" />
        <Link to="/superadmin/disputes" className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"><StatCard title="Open disputes" value={openDisputes == null ? '—' : String(openDisputes)} icon={ShieldCheck} accent="red" /></Link>
        </>}
      </div>
      <Card size="sm" className="h-[380px]"><CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3"><div><CardTitle>Revenue and bookings</CardTitle><p className="mt-1 text-xs text-muted-foreground">Paid PHP revenue and bookings per day, last 90 days</p></div><Link to="/superadmin/reports" className="admin-dashboard-link">Full report <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader><CardContent className="flex min-h-0 flex-1 flex-col">
        {reportLoading ? <div role="status" aria-label="Loading revenue overview" className="min-h-0 flex-1"><Skeleton className="h-full w-full" /></div> : daily.length ? <div className="mt-2 min-h-0 w-full min-w-0 flex-1 overflow-hidden"><ResponsiveContainer width="100%" height="100%"><AreaChart data={daily} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}><defs><linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0c6017" stopOpacity={0.35} /><stop offset="100%" stopColor="#0c6017" stopOpacity={0.02} /></linearGradient><linearGradient id="bookingsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6fbf73" stopOpacity={0.35} /><stop offset="100%" stopColor="#6fbf73" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" opacity={0.4} /><XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} /><YAxis yAxisId="left" width={40} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} /><YAxis yAxisId="right" orientation="right" width={40} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} /><Tooltip formatter={(value, name) => [Number(value).toLocaleString(), name === 'revenue' ? 'Revenue (PHP)' : 'Bookings']} labelFormatter={label => `Day ${label}`} /><Area yAxisId="left" type="monotone" dataKey="revenue" name="revenue" stroke="#0c6017" strokeWidth={2} fill="url(#revenueFill)" /><Area yAxisId="right" type="monotone" dataKey="bookings" name="bookings" stroke="#17842a" strokeWidth={2} strokeDasharray="6 3" fill="url(#bookingsFill)" /></AreaChart></ResponsiveContainer></div> : <p className="py-10 text-center text-sm text-muted-foreground">{report ? 'No paid activity in the last 90 days.' : 'Revenue overview unavailable.'}</p>}
      </CardContent></Card>
      <Card size="sm"><CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3"><div><CardTitle>Users</CardTitle><p className="mt-1 text-xs text-muted-foreground">Accounts by role from live user stats</p></div><Link to="/superadmin/users" className="admin-dashboard-link">Manage users <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader><CardContent>
        {audienceLoading ? <Skeleton className="h-56 w-full" /> : audience && audienceData.length ? <div className="flex h-56 items-center gap-4"><div className="h-full min-w-0 flex-1"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={audienceData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={3} strokeWidth={0}>{audienceData.map((entry, index) => <Cell key={entry.name} fill={DONUT_COLORS[index % DONUT_COLORS.length]} />)}</Pie><Tooltip formatter={value => [Number(value).toLocaleString(), 'Accounts']} /></PieChart></ResponsiveContainer></div><ol className="w-28 shrink-0 space-y-2 text-xs">{audienceData.map((entry, index) => <li key={entry.name} className="flex items-center gap-2"><span className="size-2.5 shrink-0 rounded-sm" style={{ background: DONUT_COLORS[index % DONUT_COLORS.length] }} /><span className="min-w-0 flex-1 truncate text-muted-foreground">{entry.name}</span><span className="font-semibold tabular-nums">{entry.value.toLocaleString()}</span></li>)}</ol></div> : <p className="py-8 text-center text-sm text-muted-foreground">Audience overview unavailable.</p>}
        {overview && !overviewLoading ? <p className="mt-3 border-t border-border/70 pt-3 text-xs text-muted-foreground">{overview.facilities} facilities · {overview.courts} courts{overview.pendingFacilities ? ` · ${overview.pendingFacilities} pending review` : ''} · <Link to="/superadmin/courts" className="admin-dashboard-link">Courts</Link></p> : null}
      </CardContent></Card>
    </div>
    <div className="admin-dashboard-primary grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
      <Card className="flex h-[420px] min-h-0 flex-col overflow-hidden lg:h-[480px]"><CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-3"><div><CardTitle>Recent administration activity</CardTitle><p className="mt-1 text-xs text-muted-foreground">Latest decisions recorded across the platform</p></div><Link to="/superadmin/audit" className="admin-dashboard-link">Audit history <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader>
        <CardContent className="min-h-0 flex-1 overflow-y-auto">
          {overviewLoading ? <div role="status" aria-label="Loading recent administration activity"><ActivitySkeleton /></div> : overview?.recent.length ? <ol className="divide-y divide-border">{overview.recent.map(entry => <li key={entry._id} className="group flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="size-1.5 shrink-0 rounded-full bg-brand-accent/60 transition-colors group-hover:bg-brand-accent" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-foreground" title={entry.reason}>{entry.reason}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground"><span className="capitalize">{entry.action.replaceAll('_', ' ')}</span> · {entry.targetType} · <time dateTime={entry.createdAt} title={new Date(entry.createdAt).toLocaleString()} className="tabular-nums">{timeAgo(entry.createdAt)}</time></p>
            </div>
            <Link to="/superadmin/audit" aria-label={`View ${entry.reason} in audit history`} className="shrink-0 rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"><ArrowUpRight size={14} aria-hidden="true" /></Link>
          </li>)}</ol> : <p className="py-8 text-center text-sm text-muted-foreground">{error ? 'Administration activity unavailable.' : 'No administration activity yet.'}</p>}
        </CardContent></Card>
      <div className="grid min-w-0 content-stretch gap-4">
      <Card className="flex h-[420px] min-h-0 flex-col overflow-hidden lg:h-[480px]"><CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-3"><div><CardTitle>Integrations</CardTitle></div><Link to="/superadmin/settings" className="admin-dashboard-link">Manage <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader>
        <CardContent className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          {integrationsLoading ? <Skeleton className="h-10 w-full" /> : integrations ? <div className="flex flex-wrap gap-2">{integrationKeys(integrations).map(key => {
            const service = integrations[key];
            return <span key={key} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs"><span className={`size-1.5 rounded-full ${service?.enabled ? 'bg-brand-accent' : 'bg-muted-foreground/40'}`} />{integrationLabel(key)} · {service?.enabled ? 'On' : service?.configured ? 'Off' : 'Setup needed'}</span>;
          })}</div> : <p className="text-sm text-muted-foreground">{integrationError ? 'Integration status unavailable.' : 'No integration status available.'}</p>}
          {historyLoading ? <Skeleton className="h-8 w-full" /> : integrationHistory.length ? <ol className="space-y-2 border-t border-border/70 pt-3">{integrationHistory.slice(0, 2).map(entry => {
            const Icon = integrationIcon(entry.key === 'google_auth' ? 'google' : entry.key);
            return <li key={entry._id} className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2"><span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand-accent/10 text-brand-accent"><Icon size={15} aria-hidden="true" /></span><span className="min-w-0 flex-1 text-xs"><span className="block truncate font-medium text-foreground">{integrationLabel(entry.key === 'google_auth' ? 'google' : entry.key)}</span><span className={`mt-0.5 inline-flex items-center gap-1 font-medium ${entry.enabled ? 'text-brand-accent' : 'text-muted-foreground'}`}><span className={`size-1.5 rounded-full ${entry.enabled ? 'bg-brand-accent' : 'bg-muted-foreground/50'}`} />{entry.enabled ? 'Enabled' : 'Disabled'}</span></span><time dateTime={entry.changedAt} className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{new Date(entry.changedAt).toLocaleDateString()}</time></li>;
          })}</ol> : <p className="text-xs text-muted-foreground">{historyError ? 'History unavailable.' : 'No changes recorded.'}</p>}
        </CardContent></Card>
      </div>
    </div>
  </Page>;
}
