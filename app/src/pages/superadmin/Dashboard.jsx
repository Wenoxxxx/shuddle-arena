import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Building2, CalendarDays, DollarSign, FileText, Mail, MapPinned, PlugZap, ShieldCheck, Trophy, Users } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/Button';
import StatCard from '../../components/dashboard/StatCard';
import PageHeader from '../../components/shared/PageHeader';
import Page from '../../components/shared/Page';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi, integrationApi } from '../../lib/api';

const integrationLabels = { google: 'Google sign-in', leaflet: 'Leaflet map', resend: 'Resend recovery' };
const integrationIcons = { google: ShieldCheck, leaflet: MapPinned, resend: Mail };

export default function Dashboard() {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [integrations, setIntegrations] = useState(null);
  const [integrationHistory, setIntegrationHistory] = useState([]);
  const [integrationError, setIntegrationError] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  useEffect(() => {
    let active = true;
    adminApi.overview().then(({ data }) => { if (active) setOverview(data); }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    integrationApi.list().then(({ data }) => { if (active) setIntegrations(data); })
      .catch(failure => { if (active) setIntegrationError(failure.message); });
    integrationApi.history().then(({ data }) => { if (active) setIntegrationHistory(data); })
      .catch(failure => { if (active) setIntegrationError(failure.message); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []);
  return <Page className="admin-dashboard">
    <PageHeader eyebrow="Platform overview" title="Dashboard" description="A live snapshot of accounts, venues, bookings, and administrative activity."
      actions={<Button nativeButton={false} render={<Link to="/superadmin/reports" />} variant="outline" className="gap-2">View reports <ArrowUpRight size={16} aria-hidden="true" /></Button>} />
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {!overview && !error && <p role="status" className="text-sm">Loading platform overview…</p>}
    <div className="admin-dashboard-stats" aria-label="Platform statistics">
      <StatCard title="Users" value={String(overview?.users ?? '—')} icon={Users} />
      <StatCard title="Facilities" value={String(overview?.facilities ?? '—')} icon={Building2} />
      <StatCard title="Courts" value={String(overview?.courts ?? '—')} icon={Building2} />
      <StatCard title="Bookings" value={String(overview?.bookings ?? '—')} icon={CalendarDays} />
      <StatCard title="Tournaments" value={String(overview?.tournaments ?? '—')} icon={Trophy} />
      <StatCard title="Paid payments" value={String(overview ? overview.paymentTotals.reduce((sum, item) => sum + item.count, 0) : '—')} icon={DollarSign} />
    </div>
    <div className="admin-dashboard-primary grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
      <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3"><div><CardTitle>Recent administration activity</CardTitle><p className="mt-1 text-xs text-muted-foreground">Latest decisions recorded across the platform</p></div><Link to="/superadmin/audit" className="admin-dashboard-link">Audit history <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader>
        <CardContent>
          {overview?.recent.length ? <ol className="divide-y divide-border">{overview.recent.map(entry => <li key={entry._id} className="py-4 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2"><p className="text-sm font-semibold capitalize text-foreground">{entry.action.replaceAll('_', ' ')} · {entry.targetType}</p><time dateTime={entry.createdAt} className="text-xs text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</time></div>
            <p className="mt-1 break-words text-sm leading-relaxed text-muted-foreground">{entry.reason}</p>
          </li>)}</ol> : <p className="py-8 text-center text-sm text-muted-foreground">No administration activity yet.</p>}
        </CardContent></Card>
      <Card><CardHeader><CardTitle>Manage platform</CardTitle><p className="text-xs text-muted-foreground">Common oversight tasks</p></CardHeader><CardContent className="grid gap-2">
        {[[Users, 'Manage users', '/superadmin/users'], [Building2, 'Review venues', '/superadmin/courts'], [ShieldCheck, 'Resolve disputes', '/superadmin/disputes'], [FileText, 'View reports', '/superadmin/reports']].map(([Icon, label, to]) =>
          <Link key={to} to={to} className="admin-dashboard-shortcut"><span className="admin-dashboard-shortcut-icon"><Icon size={17} aria-hidden="true" /></span><span className="flex-1">{label}</span><ArrowUpRight size={16} aria-hidden="true" /></Link>)}
      </CardContent></Card>
    </div>
    <Card><CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3"><div><CardTitle className="flex items-center gap-2"><PlugZap size={18} className="text-brand-accent dark:text-green-300" aria-hidden="true" /> Integration status</CardTitle><p className="mt-1 text-xs text-muted-foreground">Service availability and recent configuration changes</p></div><Link to="/superadmin/settings" className="admin-dashboard-link">Manage integrations <ArrowUpRight size={15} aria-hidden="true" /></Link></CardHeader>
      <CardContent className="admin-dashboard-integrations grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="min-w-0" aria-label="Service status"><h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Services</h3>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
            {integrations ? Object.entries(integrationLabels).map(([key, label]) => {
              const Icon = integrationIcons[key];
              const service = integrations[key];
              return <div key={key} className="admin-dashboard-service"><span className="admin-dashboard-service-icon"><Icon size={18} aria-hidden="true" /></span><span className="min-w-0 flex-1 text-sm font-medium">{label}</span><StatusPill tone={service?.enabled ? 'success' : 'neutral'}>{service?.enabled ? 'Enabled' : service?.configured ? 'Disabled' : 'Not configured'}</StatusPill></div>;
            }) : <p role="status" className="py-4 text-sm text-muted-foreground">{integrationError ? 'Integration status unavailable.' : 'Loading integration status…'}</p>}
          </div>
        </section>
        <section className="min-w-0" aria-label="Integration history"><h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Recent changes</h3>
          {integrationHistory.length ? <ol className="admin-dashboard-history">{integrationHistory.slice(0, 3).map(entry => <li key={entry._id} className="relative pb-4 pl-6 last:pb-0"><span className="admin-dashboard-history-dot" aria-hidden="true" /><div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1"><p className="text-sm font-medium">{integrationLabels[entry.key === 'google_auth' ? 'google' : entry.key] ?? entry.key} <span className="font-normal text-muted-foreground">{entry.enabled ? 'enabled' : 'disabled'}</span></p><time className="text-xs text-muted-foreground" dateTime={entry.changedAt}>{new Date(entry.changedAt).toLocaleDateString()}</time></div><p className="mt-1 text-xs text-muted-foreground">By {entry.changedByName || 'Administrator'}</p></li>)}</ol> : <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">{historyLoading ? 'Loading recent changes…' : integrationError ? 'Integration history unavailable.' : 'No integration changes recorded.'}</p>}
        </section>
      </CardContent></Card>
  </Page>;
}
