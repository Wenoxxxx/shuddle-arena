import { useEffect, useState } from 'react';
import { BarChart3, Download, FileText } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { adminApi } from '../../lib/api';

export default function ReportsPage() {
  const [filters, setFilters] = useState({ from: '', to: '', facilityId: '', status: '' });
  const [report, setReport] = useState(null);
  const [facilities, setFacilities] = useState([]);
  const [error, setError] = useState('');
  const query = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));

  useEffect(() => { adminApi.facilities().then(({ data }) => setFacilities(data)).catch(failure => setError(failure.message)); }, []);
  const load = () => adminApi.reports(query).then(({ data }) => { setReport(data); setError(''); }).catch(failure => setError(failure.message));
  useEffect(() => { adminApi.reports({}).then(({ data }) => setReport(data)).catch(failure => setError(failure.message)); }, []);
  const exportCsv = async () => {
    try {
      const response = await fetch(adminApi.reportUrl(query), { credentials: 'include' });
      if (!response.ok) throw new Error('Could not export report');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = url; link.download = 'platform-payments.csv'; link.click();
      URL.revokeObjectURL(url);
    } catch (failure) { setError(failure.message); }
  };
  const peakBookings = Math.max(1, ...(report?.daily ?? []).map(day => day.bookings));
  const peakRevenue = Math.max(1, ...(report?.daily ?? []).map(day => day.revenue));
  return <Page>
    <PageHeader eyebrow="Insights" title="Reports" description="Live platform bookings and recorded payment activity." actions={<Button variant="outline" onClick={exportCsv}><Download size={16} /> Export CSV</Button>} />
     <Card><CardContent className="grid gap-4 pt-5 sm:grid-cols-2 xl:grid-cols-5">
      <label className="grid gap-1 text-sm">From<input type="date" className="rounded-lg border border-border bg-background p-2" value={filters.from} onChange={event => setFilters({ ...filters, from: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">To<input type="date" className="rounded-lg border border-border bg-background p-2" value={filters.to} onChange={event => setFilters({ ...filters, to: event.target.value })} /></label>
      <label className="grid gap-1 text-sm">Venue<select className="rounded-lg border border-border bg-background p-2" value={filters.facilityId} onChange={event => setFilters({ ...filters, facilityId: event.target.value })}><option value="">All venues</option>{facilities.map(facility => <option key={facility._id} value={facility._id}>{facility.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Payment status<select className="rounded-lg border border-border bg-background p-2" value={filters.status} onChange={event => setFilters({ ...filters, status: event.target.value })}><option value="">All statuses</option>{['pending', 'paid', 'failed', 'refunded', 'partially_refunded'].map(status => <option key={status}>{status}</option>)}</select></label>
      <Button className="self-end" onClick={load}>Apply filters</Button>
    </CardContent></Card>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="grid gap-4 sm:grid-cols-3"><StatCard title="Bookings" value={String(report?.bookings ?? '—')} icon={FileText} /><StatCard title="Payments" value={String(report?.paymentCount ?? '—')} icon={BarChart3} />{report?.paidTotals.length ? report.paidTotals.map(total => <StatCard key={total.currency} title={`Paid (${total.currency})`} value={`${total.currency} ${total.amount.toLocaleString()}`} icon={BarChart3} />) : <StatCard title="Paid amount" value={report ? '0' : '—'} icon={BarChart3} />}</div>
     <Card><CardHeader><CardTitle>Activity by day</CardTitle></CardHeader><CardContent className="space-y-4">
       {report?.daily.length ? report.daily.map(day => <div key={day.date} className="grid grid-cols-[95px_1fr] items-center gap-3 text-xs"><span className="text-muted-foreground">{day.date}</span><div className="space-y-2"><div className="h-3 overflow-hidden rounded-full bg-muted/70"><div className="h-full rounded-full bg-brand-accent" style={{ width: `${day.bookings / peakBookings * 100}%` }} title={`${day.bookings} bookings`} /></div><div className="h-3 overflow-hidden rounded-full bg-muted/70"><div className="h-full rounded-full bg-green-300 dark:bg-green-400" style={{ width: `${day.revenue / peakRevenue * 100}%` }} title={`${day.revenue} revenue`} /></div></div></div>) : <p className="text-sm text-muted-foreground">No activity in selected period.</p>}
      <p className="text-xs text-muted-foreground">Dark green: bookings · Light green: paid revenue (PHP). Each series scaled independently.</p>
    </CardContent></Card>
  </Page>;
}
