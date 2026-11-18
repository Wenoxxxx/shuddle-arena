import { useState } from 'react';
import { BadgeDollarSign, Download, ExternalLink, FileText, RotateCcw, Wallet } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../../components/ui/chart';
import { Input } from '../../components/ui/input';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import ReportNotice from '../../components/shared/ReportNotice';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { dateKey } from '../../lib/calendar-date';
import { useReportDownload } from '../../lib/use-report-download';

const peso = value => `₱${Number(value ?? 0).toLocaleString()}`;
const label = value => String(value).replaceAll('_', ' ');
const chartConfig = { revenue: { label: 'Collected', theme: { light: '#0c6017', dark: '#8cd797' } } };
// Fixed order so the breakdown reads the same every month, even when a status has no bookings.
const paymentRows = [
  { status: 'paid', label: 'Paid', tone: 'success', bar: 'bg-brand-accent' },
  { status: 'pending', label: 'Pending', tone: 'warning', bar: 'bg-amber-500' },
  { status: 'unpaid', label: 'Unpaid', tone: 'danger', bar: 'bg-red-500' },
  { status: 'refunded', label: 'Refunded', tone: 'neutral', bar: 'bg-muted-foreground/50' },
  { status: 'partially_refunded', label: 'Partially refunded', tone: 'neutral', bar: 'bg-muted-foreground/30' },
];
const reportStatusTones = { ready: 'success', queued: 'neutral', processing: 'info', failed: 'danger' };

const previousMonth = month => {
  const [year, number] = month.split('-').map(Number);
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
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
        eyebrow="Finance"
        title="Earnings"
        description="Booking revenue, payment status, and saved reports for your arena."
        actions={<>
          <Input type="month" aria-label="Month" value={month} max={thisMonth} onChange={event => event.target.value && setMonth(event.target.value)} className="w-fit" />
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

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(260px,1fr)]">
        <Card size="sm">
          <CardHeader>
            <CardTitle>Revenue</CardTitle>
            <CardDescription>Paid bookings per day, {monthName(month)}</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? <div role="status" aria-label="Loading revenue"><Skeleton className="h-64 w-full" /></div> : data.days?.length ? (
              <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
                <BarChart data={data.days} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} tickFormatter={value => String(value).slice(8)} minTickGap={12} />
                  <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={value => peso(value)} />
                  <ChartTooltip content={<ChartTooltipContent labelFormatter={value => new Date(`${value}T00:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' })} formatter={value => peso(value)} />} />
                  <Bar dataKey="revenue" fill="var(--color-revenue)" radius={[6, 6, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ChartContainer>
            ) : <p className="py-10 text-center text-sm text-muted-foreground">No paid bookings in {monthName(month)}.</p>}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>Payment status</CardTitle>
            <CardDescription>Where this month's booking money stands</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? <div role="status" aria-label="Loading payment status" className="space-y-3">{Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-9 w-full" />)}</div> : <>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                {paymentTotal > 0 && payments.map(row => <div key={row.status} className={row.bar} style={{ width: `${(row.amount / paymentTotal) * 100}%` }} />)}
              </div>
              <ol className="divide-y divide-border">
                {payments.filter(row => row.count || ['paid', 'pending', 'unpaid'].includes(row.status)).map(row => (
                  <li key={row.status} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${row.bar}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{row.label}</p>
                      <p className="text-xs text-muted-foreground"><span className="tabular-nums">{row.count}</span> {row.count === 1 ? 'booking' : 'bookings'}</p>
                    </div>
                    <p className="text-sm font-semibold tabular-nums">{peso(row.amount)}</p>
                  </li>
                ))}
              </ol>
            </>}
          </CardContent>
        </Card>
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
