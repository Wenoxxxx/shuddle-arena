import { useEffect, useState } from 'react';
import { BarChart3, CalendarDays, Download, FileText, RotateCcw } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import DataTable from '../../components/shared/DataTable';
import { adminApi } from '../../lib/api';
import ReportNotice from '../../components/shared/ReportNotice';
import { saveReportToDrive } from '../../lib/report-drive';

const emptyFilters = { from: '', to: '', facilityId: '', status: '' };
const paymentStatuses = ['pending', 'paid', 'failed', 'refunded', 'partially_refunded'];
const toQuery = filters => Object.fromEntries(Object.entries(filters).filter(([, value]) => value));

export default function ReportsPage() {
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [report, setReport] = useState(null);
  const [facilities, setFacilities] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    adminApi.facilities().then(({ data }) => { if (active) setFacilities(data); }).catch(failure => { if (active) setError(failure.message); });
    adminApi.reports({}).then(({ data }) => { if (active) setReport(data); }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  const load = async next => {
    if (next.from && next.to && next.from > next.to) { setError('Start date must be before end date.'); return; }
    setLoading(true);
    try {
      const { data } = await adminApi.reports(toQuery(next));
      setReport(data); setApplied(next); setError('');
    } catch (failure) { setError(failure.message); }
    finally { setLoading(false); }
  };
  const exportCsv = async () => {
    setExporting(true);
    try {
      const response = await fetch(adminApi.reportUrl(toQuery(applied)), { credentials: 'include' });
      if (!response.ok) throw new Error('Could not export report');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = url; link.download = 'platform-payments.csv'; link.click();
      URL.revokeObjectURL(url);
      setError('');
    } catch (failure) { setError(failure.message); }
    finally { setExporting(false); }
  };
  const exportPdf = async () => {
    if (!report) return;
    setExportingPdf(true);
    try {
      const period = applied.from || applied.to ? `Period: ${applied.from || 'Start'} to ${applied.to || 'Today'}` : 'Period: All dates';
      const paid = report.paidTotals.length
        ? report.paidTotals.map(total => ({ label: `Paid (${total.currency})`, value: `${total.currency} ${total.amount.toLocaleString()}` }))
        : [{ label: 'Paid (PHP)', value: 'PHP 0' }];
      setNotice(await saveReportToDrive({
        type: 'platform',
        title: 'Platform payments report',
        subtitle: 'Bookings and recorded payment activity across all venues.',
        period,
        summary: [
          { label: 'Bookings', value: report.bookings.toLocaleString() },
          { label: 'Payments', value: report.paymentCount.toLocaleString() },
          ...paid,
        ],
        tables: [{
          title: 'Daily results',
          columns: [
            { label: 'Date' },
            { label: 'Bookings', align: 'right' },
            { label: 'Paid revenue (PHP)', align: 'right' },
          ],
          rows: report.daily.map(day => [day.date, day.bookings.toLocaleString(), day.revenue.toLocaleString()]),
        }],
        filename: `platform-payments-${applied.from || 'start'}-to-${applied.to || 'today'}`,
      }));
      setError('');
    } catch (failure) { setError(failure.message); }
    finally { setExportingPdf(false); }
  };
  const peakBookings = Math.max(1, ...(report?.daily ?? []).map(day => day.bookings));
  const peakRevenue = Math.max(1, ...(report?.daily ?? []).map(day => day.revenue));
  const filtered = Object.values(applied).some(Boolean);

  return <Page>
    <PageHeader eyebrow="Insights" title="Reports" description="Explore platform bookings and recorded payment activity." actions={<><Button variant="outline" disabled={!report || exporting} onClick={exportCsv}><Download size={16} /> {exporting ? 'Exporting…' : 'Export CSV'}</Button><Button variant="outline" disabled={!report || exportingPdf} onClick={exportPdf}><Download size={16} /> {exportingPdf ? 'Preparing…' : 'Download PDF'}</Button></>} />
    <ReportNotice notice={notice} />
    <Card><CardHeader><CardTitle >Report filters</CardTitle><p className="text-sm text-muted-foreground">Select period, venue, and payment status to update report.</p></CardHeader><CardContent>
      <form onSubmit={event => { event.preventDefault(); load(filters); }} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-2 text-sm font-medium">From<input type="date" max={filters.to || undefined} className="rounded-lg border border-border bg-background p-2.5" value={filters.from} onChange={event => setFilters(current => ({ ...current, from: event.target.value }))} /></label>
        <label className="grid gap-2 text-sm font-medium">To<input type="date" min={filters.from || undefined} className="rounded-lg border border-border bg-background p-2.5" value={filters.to} onChange={event => setFilters(current => ({ ...current, to: event.target.value }))} /></label>
        <div className="grid gap-2 text-sm font-medium"><span>Venue</span><FormSelect label="Venue" value={filters.facilityId || 'all'} onValueChange={value => setFilters(current => ({ ...current, facilityId: value === 'all' ? '' : value }))} options={[{ value: 'all', label: 'All venues' }, ...facilities.map(facility => ({ value: facility._id, label: facility.name }))]} /></div>
        <div className="grid gap-2 text-sm font-medium"><span>Payment status</span><FormSelect label="Payment status" value={filters.status || 'all'} onValueChange={value => setFilters(current => ({ ...current, status: value === 'all' ? '' : value }))} options={[{ value: 'all', label: 'All statuses' }, ...paymentStatuses.map(status => ({ value: status, label: status.replaceAll('_', ' ') }))]} /></div>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4"><Button type="submit" disabled={loading}>{loading ? 'Loading…' : 'Apply filters'}</Button><Button type="button" variant="outline" disabled={loading} onClick={() => { setFilters(emptyFilters); load(emptyFilters); }}><RotateCcw size={15} /> Reset</Button><span className="text-xs text-muted-foreground">{filtered ? 'Showing filtered results' : 'Showing all activity'}{applied.from || applied.to ? ` · ${applied.from || 'Start'} to ${applied.to || 'Today'}` : ''}</span></div>
      </form>
    </CardContent></Card>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><StatCard title="Bookings" value={report?.bookings.toLocaleString() ?? '—'} icon={CalendarDays} /><StatCard title="Payments" value={report?.paymentCount.toLocaleString() ?? '—'} icon={FileText} />{report?.paidTotals.length ? report.paidTotals.map(total => <StatCard key={total.currency} title={`Paid (${total.currency})`} value={`${total.currency} ${total.amount.toLocaleString()}`} icon={BarChart3} />) : <StatCard title="Paid amount (PHP)" value={report ? 'PHP 0' : '—'} icon={BarChart3} />}</div>
    <Card><CardHeader><CardTitle >Daily activity</CardTitle><p className="text-sm text-muted-foreground">Bookings and paid revenue in PHP. Bars scaled separately for each metric.</p></CardHeader><CardContent>
      <div className="mb-4 flex flex-wrap gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-brand-accent" /> Bookings</span><span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-green-300 dark:bg-green-400" /> Paid revenue</span></div>
      {report?.daily.length ? <div className="max-h-[32rem] space-y-4 overflow-y-auto pr-1">{report.daily.map(day => <div key={day.date} className="grid gap-2 border-b border-border/60 pb-4 last:border-0 sm:grid-cols-[110px_1fr] sm:items-center"><time dateTime={day.date} className="text-xs font-medium text-foreground">{day.date}</time><div className="grid gap-2"><div className="flex items-center gap-3"><div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-brand-accent" style={{ width: `${day.bookings / peakBookings * 100}%` }} /></div><span className="w-24 text-right text-xs text-muted-foreground">{day.bookings} bookings</span></div><div className="flex items-center gap-3"><div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-green-300 dark:bg-green-400" style={{ width: `${day.revenue / peakRevenue * 100}%` }} /></div><span className="w-24 text-right text-xs text-muted-foreground">PHP {day.revenue.toLocaleString()}</span></div></div></div>)}</div> : <p className="py-8 text-center text-sm text-muted-foreground">No activity in selected period.</p>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Daily results</CardTitle><p className="text-sm text-muted-foreground">Exact figures for the selected period.</p></CardHeader><CardContent>
      {!!report?.daily.length && <DataTable headers={['Date', { label: 'Bookings', align: 'right' }, { label: 'Paid revenue (PHP)', align: 'right' }]} minWidth={480}>
        {(report?.daily ?? []).map(day => <tr key={day.date}><td className="px-3 py-3"><time dateTime={day.date}>{day.date}</time></td><td className="px-3 py-3 text-right tabular-nums">{day.bookings.toLocaleString()}</td><td className="px-3 py-3 text-right tabular-nums">{day.revenue.toLocaleString()}</td></tr>)}
      </DataTable>}
      {!report?.daily.length && <p className="py-8 text-center text-sm text-muted-foreground">No daily results in selected period.</p>}
    </CardContent></Card>
  </Page>;
}
