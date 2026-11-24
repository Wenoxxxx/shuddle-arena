import { useState } from 'react';
import { BadgeDollarSign, Download, ExternalLink, FileText, RotateCcw, Wallet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import DashboardBars from '../../components/dashboard/DashboardBars';
import DashboardTrend from '../../components/dashboard/DashboardTrend';
import SectionCard from '../../components/dashboard/SectionCard';
import { ChartSkeleton } from '../../components/dashboard/SkeletonBlocks';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DatePicker from '../../components/shared/DatePicker';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import ReportNotice from '../../components/shared/ReportNotice';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { dateKey } from '../../lib/calendar-date';
import { useReportDownload } from '../../lib/use-report-download';

const peso = value => `₱${Number(value ?? 0).toLocaleString()}`;
const label = value => String(value).replaceAll('_', ' ');
const trendMetrics = [
  { key: 'revenue', label: 'Collected', format: peso, decimals: true },
  { key: 'bookings', label: 'Paid bookings', format: value => Number(value).toLocaleString() },
];
// Fixed order so the breakdown reads the same every month, even when a status has no bookings.
const paymentRows = [
  { status: 'paid', label: 'Paid', tone: 'green' },
  { status: 'pending', label: 'Pending', tone: 'amber' },
  { status: 'unpaid', label: 'Unpaid', tone: 'red' },
  { status: 'refunded', label: 'Refunded', tone: 'gray' },
  { status: 'partially_refunded', label: 'Partially refunded', tone: 'purple' },
];
const reportStatusTones = { ready: 'success', queued: 'neutral', processing: 'info', failed: 'danger' };

const previousMonth = month => {
  const [year, number] = month.split('-').map(Number);
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
};
/** Last day of a YYYY-MM month as a date key. */
const monthEnd = month => {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};
const monthName = month => new Date(`${month}-01T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' });
const change = (current, before) => (before ? `${current >= before ? '+' : ''}${Math.round(((current - before) / before) * 100)}%` : undefined);

export default function EarningsPage() {
  const thisMonth = dateKey(new Date()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const revenue = useApiQuery(`/bookings/revenue?month=${month}`);
  const before = useApiQuery(`/bookings/revenue?month=${previousMonth(month)}`);
  const reports = useApiQuery('/reports?limit=10');
  const { requestDownload, saveToDrive, notice, dialog } = useReportDownload();

  const loading = revenue.loading;
  // Bookings can be paid ahead of their date, so keep the whole month in view.
  const chartEnd = monthEnd(month);
  const data = loading ? {} : revenue.data;
  const payments = paymentRows.map(row => ({ ...row, count: 0, amount: 0, ...data.payments?.find(item => item.status === row.status) }));
  const paymentTotal = payments.reduce((sum, row) => sum + row.amount, 0);
  const paidCount = payments[0].count;
  const outstandingCount = payments[1].count + payments[2].count;

  const report = {
    type: 'revenue',
    title: 'Earnings report',
    subtitle: 'Booking revenue and payment status for your courts.',
    period: `Period: ${monthName(month)}`,
    summary: [
      { label: 'Collected', value: peso(data.collected) },
      { label: 'Outstanding', value: peso(data.outstanding) },
      { label: 'Refunded', value: peso(data.refunded) },
    ],
    tables: [
      {
        title: 'Payment status',
        columns: [{ label: 'Status', weight: 2 }, { label: 'Bookings' }, { label: 'Amount', align: 'right' }],
        rows: payments.map(row => [row.label, String(row.count), peso(row.amount)]),
      },
      {
        title: 'Daily collections',
        columns: [{ label: 'Date', weight: 2 }, { label: 'Paid bookings' }, { label: 'Collected', align: 'right' }],
        rows: (data.days ?? []).map(day => [day.date, String(day.bookings), peso(day.revenue)]),
      },
    ],
    filename: `earnings-report-${month}`,
  };
  const generate = () => saveToDrive(report).then(reports.reload);

  return (
    <Page>
      <PageHeader
        title="Earnings"
        description="Booking revenue, payment status, and saved reports for your arena."
        actions={<>
          <div className="w-44"><DatePicker mode="month" required label="Month" value={month} max={thisMonth} onChange={setMonth} /></div>
          <Button variant="outline" className="w-fit" disabled={loading || Boolean(revenue.error)} onClick={() => requestDownload(report)}><Download size={16} aria-hidden="true" /> Export PDF</Button>
          <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" disabled={loading || Boolean(revenue.error)} onClick={generate}><FileText size={16} aria-hidden="true" /> Generate report</Button>
        </>}
      />
      <ReportNotice notice={notice} />
      {dialog}
      {revenue.error && <p role="alert" className="text-sm text-destructive">{revenue.error}</p>}

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Revenue statistics">
        {loading ? [['Collected', BadgeDollarSign], ['Outstanding', Wallet], ['Refunded', RotateCcw]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
          <StatCard title={`Collected · ${monthName(month)}`} value={peso(data.collected)} icon={BadgeDollarSign} trend={before.loading ? undefined : change(data.collected, before.data.collected)} trendLabel={before.data.collected ? 'vs last month' : `${paidCount} paid bookings`} />
          <StatCard title="Outstanding" value={peso(data.outstanding)} icon={Wallet} accent="amber" trendLabel={`${outstandingCount} unpaid or pending`} />
          <StatCard title="Refunded" value={peso(data.refunded)} icon={RotateCcw} accent="blue" trendLabel={`${payments[3].count + payments[4].count} bookings`} />
        </>}
      </section>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <SectionCard title="Revenue" subtitle={`Paid bookings per day, ${monthName(month)}`}>
          {loading ? <ChartSkeleton label="Loading revenue" /> : data.days?.length
            ? <DashboardTrend rows={data.days} from={`${month}-01`} to={chartEnd} metrics={trendMetrics} />
            : <p className="py-10 text-center text-sm text-muted-foreground">No paid bookings in {monthName(month)}.</p>}
        </SectionCard>

        <SectionCard title="Payment status" subtitle={`Where booking money stands, ${monthName(month)}`}>
          {loading ? <ChartSkeleton label="Loading payment status" /> : (
            <div className="space-y-4">
              <div role="status">
                <p className="font-display text-3xl tabular-nums tracking-tight">{peso(paymentTotal)}</p>
                <p className="text-xs text-muted-foreground">Total booking value</p>
              </div>
              <DashboardBars format={peso} rows={payments
                .filter(row => row.count || ['paid', 'pending', 'unpaid'].includes(row.status))
                .map(row => ({ label: row.label, value: row.amount, total: paymentTotal, tone: row.tone, detail: `${row.count} ${row.count === 1 ? 'booking' : 'bookings'}` }))} />
            </div>
          )}
        </SectionCard>
      </div>

      <Card size="sm">
        <CardHeader>
          <CardTitle>Generated reports</CardTitle>
          <CardDescription>Reports you saved to Google Drive, newest first</CardDescription>
          <CardAction><Button variant="ghost" size="sm" className="gap-1 text-brand-accent" disabled={loading || Boolean(revenue.error)} onClick={generate}><FileText size={14} aria-hidden="true" /> New report</Button></CardAction>
        </CardHeader>
        <CardContent>
          {reports.error && <p role="alert" className="text-sm text-destructive">{reports.error}</p>}
          {reports.loading ? <div role="status" aria-label="Loading reports" className="space-y-2">{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)}</div> : reports.data.length ? (
            <ol className="divide-y divide-border">
              {reports.data.map(item => (
                <li key={item._id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent"><FileText size={16} aria-hidden="true" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium capitalize">{label(item.type)} report</p>
                    <p className="text-xs text-muted-foreground"><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time>{item.format ? ` · ${item.format.toUpperCase()}` : ''}</p>
                  </div>
                  <StatusPill tone={reportStatusTones[item.status] ?? 'neutral'} className="capitalize">{item.status}</StatusPill>
                  {item.fileUrl && <Button nativeButton={false} render={<a href={item.fileUrl} target="_blank" rel="noreferrer" />} variant="ghost" size="sm" className="gap-1 text-brand-accent">Open <ExternalLink size={14} aria-hidden="true" /><span className="sr-only">(opens Google Drive in a new tab)</span></Button>}
                </li>
              ))}
            </ol>
          ) : <p className="py-6 text-center text-sm text-muted-foreground">No reports yet. Generate one to save it to Google Drive.</p>}
        </CardContent>
      </Card>
    </Page>
  );
}
