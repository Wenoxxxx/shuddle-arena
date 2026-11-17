import { useEffect, useState } from 'react';
import { BarChart3, CalendarDays, Download, FileText, RotateCcw, TrendingUp, Trophy, X } from 'lucide-react';
import Calendar from 'react-calendar';
import { Popover } from '@base-ui/react/popover';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import DataTable from '../../components/shared/DataTable';
import { adminApi } from '../../lib/api';
import ReportNotice from '../../components/shared/ReportNotice';
import { useReportDownload } from '../../lib/use-report-download';
import { dateKey } from '../../lib/calendar-date';
import '../../components/shared/court-calendar.css';

const emptyFilters = { from: '', to: '', status: '' };
const paymentStatuses = ['pending', 'paid', 'failed', 'refunded', 'partially_refunded'];
const BOOKINGS_COLOR = '#6fbf73';
const REVENUE_COLOR = '#0c6017';
// Report dates are plain YYYY-MM-DD; parse at local midnight so the day never shifts by timezone.
const dayOf = date => new Date(`${date}T00:00:00`);
const shortDay = date => dayOf(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const longDay = date => dayOf(date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const php = value => `PHP ${Number(value).toLocaleString()}`;

/** One highlight tile under the chart. */
function Highlight({ icon: Icon, label, value, detail }) {
  return <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-accent/10 text-brand-accent"><Icon size={16} aria-hidden="true" /></span>
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="truncate text-sm font-semibold tabular-nums text-foreground">{value}</p>
      {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
    </div>
  </div>;
}

const filterLabels = { from: 'From', to: 'To', status: 'Status' };
const fieldClass = 'h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition-shadow focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20';

/** Date field opening a themed month calendar (house court-calendar style) in a popover. */
function DateField({ label, value, min, max, onChange }) {
  const [open, setOpen] = useState(false);
  const pick = next => { onChange(next); setOpen(false); };
  return <div className="grid gap-1.5 text-xs font-medium text-muted-foreground">
    <span>{label}</span>
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={`${label} date${value ? `, ${longDay(value)}` : ''}`}
        className={`${fieldClass} flex items-center gap-2 text-left data-[popup-open]:border-brand-accent/60 data-[popup-open]:ring-2 data-[popup-open]:ring-brand-accent/20`}>
        <CalendarDays size={15} aria-hidden="true" className="shrink-0 text-brand-accent" />
        <span className={`truncate ${value ? 'text-foreground' : 'text-muted-foreground'}`}>{value ? longDay(value) : 'Any date'}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="start" className="z-50">
          <Popover.Popup className="w-72 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-xl outline-none">
            <Calendar className="court-calendar" value={value ? dayOf(value) : null}
              minDate={min ? dayOf(min) : undefined} maxDate={max ? dayOf(max) : undefined}
              minDetail="year" onChange={date => pick(dateKey(date))} />
            <div className="mt-2 flex justify-between border-t border-border pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => pick(dateKey(new Date()))}
                disabled={Boolean((min && dateKey(new Date()) < min) || (max && dateKey(new Date()) > max))}>Today</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => pick('')} disabled={!value}>Clear</Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}

const toQuery = filters => Object.fromEntries(Object.entries(filters).filter(([, value]) => value));

export default function ReportsPage() {
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { requestDownload, notice, dialog } = useReportDownload();

  useEffect(() => {
    let active = true;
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
    try {
      const period = applied.from || applied.to ? `Period: ${applied.from || 'Start'} to ${applied.to || 'Today'}` : 'Period: All dates';
      const paid = report.paidTotals.length
        ? report.paidTotals.map(total => ({ label: `Paid (${total.currency})`, value: `${total.currency} ${total.amount.toLocaleString()}` }))
        : [{ label: 'Paid (PHP)', value: 'PHP 0' }];
      requestDownload({
        type: 'platform',
        title: 'Platform payments report',
        subtitle: 'Bookings and recorded payment activity at the arena.',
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
      });
      setError('');
    } catch (failure) { setError(failure.message); }
  };
  const daily = report?.daily ?? [];
  const totals = daily.reduce((sum, day) => ({ bookings: sum.bookings + day.bookings, revenue: sum.revenue + day.revenue }), { bookings: 0, revenue: 0 });
  const busiest = daily.reduce((best, day) => (day.bookings > best.bookings ? day : best), daily[0]);
  const topRevenue = daily.reduce((best, day) => (day.revenue > best.revenue ? day : best), daily[0]);
  const filtered = Object.values(applied).some(Boolean);
  const pending = !report && !error;

  return <Page>
    <PageHeader title="Reports" description="Explore platform bookings and recorded payment activity." actions={<><Button variant="outline" disabled={!report || exporting} onClick={exportCsv}><Download size={16} /> {exporting ? 'Exporting…' : 'Export CSV'}</Button><Button variant="outline" disabled={!report} onClick={exportPdf}><Download size={16} /> Download PDF</Button></>} />
    <ReportNotice notice={notice} />
    {dialog}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{pending ? [["Bookings", CalendarDays], ["Payments", FileText], ["Paid amount (PHP)", BarChart3]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <><StatCard title="Bookings" value={report?.bookings.toLocaleString() ?? '—'} icon={CalendarDays} accent="blue" /><StatCard title="Payments" value={report?.paymentCount.toLocaleString() ?? '—'} icon={FileText} accent="green" />{report?.paidTotals.length ? report.paidTotals.map(total => <StatCard key={total.currency} title={`Paid (${total.currency})`} value={`${total.currency} ${total.amount.toLocaleString()}`} icon={BarChart3} accent="amber" />) : <StatCard title="Paid amount (PHP)" value={report ? 'PHP 0' : '—'} icon={BarChart3} accent="amber" />}</>}</div>
    <Card><CardHeader><CardTitle>Report filters</CardTitle><p className="text-sm text-muted-foreground">Pick a period and payment status, then apply.</p></CardHeader><CardContent className="space-y-3">
      <form onSubmit={event => { event.preventDefault(); load(filters); }} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
        <DateField label="From" value={filters.from} max={filters.to || undefined} onChange={from => setFilters(current => ({ ...current, from }))} />
        <DateField label="To" value={filters.to} min={filters.from || undefined} onChange={to => setFilters(current => ({ ...current, to }))} />
        <div className="grid gap-1.5 text-xs font-medium text-muted-foreground"><span>Payment status</span><FormSelect label="Payment status" value={filters.status || 'all'} onValueChange={value => setFilters(current => ({ ...current, status: value === 'all' ? '' : value }))} options={[{ value: 'all', label: 'All statuses' }, ...paymentStatuses.map(status => ({ value: status, label: status.replaceAll('_', ' ') }))]} /></div>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
          <Button type="submit" disabled={loading} className="h-10 flex-1 bg-brand-accent text-white hover:bg-[#094d12] lg:flex-none">{loading ? 'Loading…' : 'Apply'}</Button>
          <Button type="button" variant="outline" className="h-10 flex-1 hover:border-brand-accent/60 hover:text-brand-accent lg:flex-none" disabled={loading} onClick={() => { setFilters(emptyFilters); load(emptyFilters); }}><RotateCcw size={15} aria-hidden="true" /> Reset</Button>
        </div>
      </form>
      <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
        {filtered ? Object.entries(applied).filter(([, value]) => value).map(([key, value]) => (
          <span key={key} className="inline-flex items-center gap-1 rounded-full bg-brand-accent/10 py-1 pl-3 pr-1 text-xs font-semibold text-brand-accent">
            {filterLabels[key]}: <span className="capitalize">{key === 'status' ? value.replaceAll('_', ' ') : longDay(value)}</span>
            <button type="button" disabled={loading} aria-label={`Remove ${filterLabels[key]} filter`}
              onClick={() => { const next = { ...applied, [key]: '' }; setFilters(next); load(next); }}
              className="grid size-5 place-items-center rounded-full transition-colors hover:bg-brand-accent/20 disabled:opacity-50"><X size={12} aria-hidden="true" /></button>
          </span>
        )) : <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">All activity</span>}
      </div>
    </CardContent></Card>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="min-w-0 lg:col-span-3"><CardHeader><CardTitle>Daily activity</CardTitle><p className="text-sm text-muted-foreground">Bookings per day against paid revenue.</p></CardHeader><CardContent className="space-y-4">
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: BOOKINGS_COLOR }} /> Bookings (left axis)</span><span className="flex items-center gap-2"><span className="h-0.5 w-4 rounded-full" style={{ background: REVENUE_COLOR }} /> Paid revenue, PHP (right axis)</span></div>
        {pending ? <Skeleton role="status" aria-label="Loading daily activity" className="h-72 w-full" />
          : daily.length ? <div className="h-72 w-full min-w-0"><ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={daily} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.4} />
              <XAxis dataKey="date" tickFormatter={shortDay} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} minTickGap={16} />
              <YAxis yAxisId="bookings" allowDecimals={false} width={32} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
              <YAxis yAxisId="revenue" orientation="right" width={56} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} tickFormatter={value => Number(value).toLocaleString()} />
              <Tooltip labelFormatter={longDay} formatter={(value, name) => name === 'revenue' ? [php(value), 'Paid revenue'] : [Number(value).toLocaleString(), 'Bookings']} />
              <Bar yAxisId="bookings" dataKey="bookings" name="bookings" fill={BOOKINGS_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Line yAxisId="revenue" type="monotone" dataKey="revenue" name="revenue" stroke={REVENUE_COLOR} strokeWidth={2} dot={daily.length <= 31} />
            </ComposedChart>
          </ResponsiveContainer></div>
          : <p className="py-16 text-center text-sm text-muted-foreground">No activity in selected period.</p>}
        {!!daily.length && <div className="grid gap-3 sm:grid-cols-3">
          <Highlight icon={Trophy} label="Busiest day" value={`${busiest.bookings.toLocaleString()} bookings`} detail={longDay(busiest.date)} />
          <Highlight icon={TrendingUp} label="Top revenue day" value={php(topRevenue.revenue)} detail={longDay(topRevenue.date)} />
          <Highlight icon={CalendarDays} label="Daily average" value={`${(totals.bookings / daily.length).toFixed(1)} bookings`} detail={`${php(Math.round(totals.revenue / daily.length))} per day`} />
        </div>}
      </CardContent></Card>
      <Card className="min-w-0 lg:col-span-2"><CardHeader><CardTitle>Daily results</CardTitle><p className="text-sm text-muted-foreground">Exact figures, newest day first.</p></CardHeader><CardContent>
        {pending ? <div role="status" aria-label="Loading daily results" className="space-y-2">{Array.from({ length: 6 }, (_, index) => <div key={index} className="flex items-center justify-between gap-3"><Skeleton className="h-3 w-28" /><Skeleton className="h-3 w-10" /><Skeleton className="h-3 w-20" /></div>)}</div>
          : daily.length ? <div className="max-h-[26rem] overflow-y-auto"><DataTable headers={['Date', { label: 'Bookings', align: 'right' }, { label: 'Paid (PHP)', align: 'right' }]} minWidth={360}>
            {[...daily].reverse().map(day => <tr key={day.date}>
              <td className="px-3 py-2.5"><time dateTime={day.date}>{longDay(day.date)}</time></td>
              <td className="px-3 py-2.5 text-right tabular-nums">{day.bookings.toLocaleString()}</td>
              <td className={`px-3 py-2.5 text-right tabular-nums ${day.revenue ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>{day.revenue.toLocaleString()}</td>
            </tr>)}
            <tr className="bg-brand-accent/5 font-semibold">
              <td className="px-3 py-2.5">Total · {daily.length} {daily.length === 1 ? 'day' : 'days'}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{totals.bookings.toLocaleString()}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{totals.revenue.toLocaleString()}</td>
            </tr>
          </DataTable></div>
          : <p className="py-16 text-center text-sm text-muted-foreground">No daily results in selected period.</p>}
      </CardContent></Card>
    </div>
  </Page>;
}
