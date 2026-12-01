import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, HardDrive, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Label } from '../../components/ui/label';
import { Skeleton } from '../../components/ui/skeleton';
import { TableCell, TableRow } from '../../components/ui/table';
import StatCard from '../../components/dashboard/StatCard';
import DataTable from '../../components/shared/DataTable';
import DatePicker from '../../components/shared/DatePicker';
import DriveFolderButton from '../../components/shared/DriveFolderButton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import ReportNotice from '../../components/shared/ReportNotice';
import { useApiQuery } from '../../hooks/use-api-query';
import { driveApi, staffReportApi } from '../../lib/api';
import { arenaDateKey, shiftDateKey } from '../../lib/calendar-date';
import { useReportDownload } from '../../lib/use-report-download';
import ReportIssueDialog from './ReportIssueDialog';

const PAGE_SIZE = 15;
const REVENUE_DAYS = 31;
const options = values => values.map(value => ({ value, label: value }));
const reportTypes = {
  revenue: {
    label: 'Daily and weekly revenue', driveType: 'revenue', dateHint: 'payment date', statusLabel: 'Payment method', all: 'All methods',
    description: 'Court payments collected in the last 31 days, before refunds.', statuses: options(['cash', 'gcash', 'maya', 'card', 'bank', 'other']),
  },
  tournaments: {
    label: 'Tournaments', driveType: 'tournament', dateHint: 'start date', statusLabel: 'Tournament status', all: 'All statuses',
    description: 'Published tournaments and their entries.', statuses: options(['open', 'closed', 'ongoing', 'completed', 'postponed', 'cancelled']),
  },
  organizers: {
    label: 'Organizers', driveType: 'user_activity', dateHint: 'join date', statusLabel: 'Account status', all: 'All accounts',
    description: 'Organizers and the tournaments they run.', statuses: options(['active', 'suspended']),
  },
  players: {
    label: 'Players', driveType: 'user_activity', dateHint: 'booking or entry date', statusLabel: 'Activity', all: 'All activity',
    description: 'Player bookings, visits and tournament entries.', statuses: [{ value: 'booked', label: 'Booked a court' }, { value: 'entered', label: 'Joined a tournament' }],
  },
};
const groups = [{ value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }];
const emptyFilters = { from: '', to: '', status: '', group: 'day' };
const capitalized = ['Sport', 'Status', 'Account status'];
const show = value => typeof value === 'number' ? value.toLocaleString() : value || '—';
const toQuery = (type, { group, ...filters }) => ({
  ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
  ...(type === 'revenue' && { group }),
});

/** Google Drive connect button, or a link to the reports folder once connected. */
function DriveActions({ refreshKey }) {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let active = true;
    driveApi.status().then(({ data }) => { if (active) setStatus(data); })
      .catch(() => { /* No Drive status means no Drive button; reports still download locally. */ });
    return () => { active = false; };
  }, [refreshKey]);
  if (status?.configured && !status.connected) {
    return <Button variant="outline" onClick={() => { window.location.href = driveApi.connectUrl; }}><HardDrive size={16} aria-hidden="true" /> Connect Google Drive</Button>;
  }
  return <DriveFolderButton status={status} />;
}

/** Summary, chart and paged table of one report; remounted for every new filter set. */
function ReportResults({ type, filters, requestDownload, onExported }) {
  const config = reportTypes[type];
  const query = toQuery(type, filters);
  const { data: report, loading, error, reload } = useApiQuery(staffReportApi.path(type, query));
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  if (loading) return <Skeleton role="status" aria-label="Loading report" className="h-72 w-full" />;
  if (error) return <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={reload}>Retry</Button></p>;

  const from = report.from ?? filters.from;
  const to = report.to ?? filters.to;
  const pages = Math.max(1, Math.ceil(report.rows.length / PAGE_SIZE));
  const exportCsv = async () => {
    setExporting(true);
    setExportError('');
    try {
      const url = URL.createObjectURL(await staffReportApi.csv(type, query));
      const link = document.createElement('a');
      link.href = url;
      link.download = `staff-${type}-report.csv`;
      link.click();
      URL.revokeObjectURL(url);
      onExported();
    } catch (failure) { setExportError(failure.message); }
    finally { setExporting(false); }
  };
  const savePdf = () => requestDownload({
    type: config.driveType,
    title: `${config.label} report`,
    subtitle: config.description,
    period: [from || to ? `Period: ${from || 'Start'} to ${to || 'Today'}` : 'Period: All dates', filters.status && `${config.statusLabel}: ${filters.status}`].filter(Boolean).join(' | '),
    summary: report.summary.map(item => ({ label: item.label, value: show(item.value) })),
    tables: [{ title: config.label, columns: report.columns, rows: report.rows.map(row => row.map(show)) }],
    filename: `staff-${type}-${from || 'start'}-to-${to || 'today'}`,
  });

  return <>
    <div className="grid gap-4 sm:grid-cols-3">{report.summary.map(item => <StatCard key={item.label} title={item.label} value={show(item.value)} icon={FileText} accent="green" />)}</div>
    {type === 'revenue' && <Card className="min-w-0">
      <CardHeader><CardTitle>Collections</CardTitle><CardDescription>{filters.group === 'week' ? 'Per week' : 'Per day'}, in PHP.</CardDescription></CardHeader>
      <CardContent><div className="h-64 w-full min-w-0"><ResponsiveContainer width="100%" height="100%">
        <BarChart data={[...report.rows].reverse().map(([label, , amount]) => ({ label, amount }))} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.4} />
          <XAxis dataKey="label" tickFormatter={value => value.slice(5, 10)} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} minTickGap={16} />
          <YAxis width={56} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} tickFormatter={value => value.toLocaleString()} />
          <Tooltip formatter={value => [`PHP ${Number(value).toLocaleString()}`, 'Collected']} />
          <Bar dataKey="amount" fill="var(--arena-ink)" radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer></div></CardContent>
    </Card>}
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{config.label}</CardTitle>
        <CardDescription>{report.total.toLocaleString()} {report.total === 1 ? 'row' : 'rows'}{report.truncated ? ` · only the first ${report.rows.length.toLocaleString()} are included, narrow the filters` : ''}</CardDescription>
        <div className="flex flex-wrap gap-2">
          <Button onClick={savePdf}><HardDrive size={16} aria-hidden="true" /> Download and save to Drive</Button>
          <Button variant="outline" disabled={exporting} onClick={exportCsv}><Download size={16} aria-hidden="true" /> {exporting ? 'Exporting…' : 'Export CSV'}</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {exportError && <p role="alert" className="text-sm text-destructive">{exportError}</p>}
        {report.rows.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">Nothing matches these filters.</p> : <>
          <DataTable headers={report.columns} minWidth={report.columns.length * 110}>
            {report.rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((row, index) => <TableRow key={page * PAGE_SIZE + index}>
              {report.columns.map((column, cell) => <TableCell key={column.label} className={`px-3 text-sm ${column.align === 'right' ? 'text-right tabular-nums' : ''} ${capitalized.includes(column.label) ? 'capitalize' : ''}`}>{show(row[cell])}</TableCell>)}
            </TableRow>)}
          </DataTable>
          <div className="flex justify-end"><Pager page={page} pageCount={pages} label={`Page ${page + 1} of ${pages}`} name="report page" onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} /></div>
        </>}
      </CardContent>
    </Card>
  </>;
}

/** The staff member's own saved reports. */
function GeneratedReports() {
  const reports = useApiQuery('/reports?limit=10');
  return <Card>
    <CardHeader><CardTitle>Generated reports</CardTitle><CardDescription>Your last 10 Drive reports and CSV exports, newest first.</CardDescription></CardHeader>
    <CardContent>
      {reports.error ? <p role="alert" className="text-sm text-destructive">{reports.error}</p>
        : reports.loading ? <Skeleton role="status" aria-label="Loading generated reports" className="h-24 w-full" />
        : reports.data.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No reports yet.</p>
        : <ol className="divide-y divide-border">{reports.data.map(item => <li key={item._id} className="flex flex-wrap items-center gap-3 py-2.5">
          <FileText size={16} className="text-brand-accent" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium capitalize">{item.type.replaceAll('_', ' ')} report</p>
            <p className="text-xs text-muted-foreground"><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}</time>{item.format ? ` · ${item.format.toUpperCase()}` : ''}</p>
          </div>
          {item.fileUrl && <Button nativeButton={false} render={<a href={item.fileUrl} target="_blank" rel="noreferrer" />} variant="ghost" size="sm">Open <ExternalLink size={14} aria-hidden="true" /><span className="sr-only">(opens Google Drive in a new tab)</span></Button>}
        </li>)}</ol>}
    </CardContent>
  </Card>;
}

export default function ReportsPage() {
  const [type, setType] = useState('revenue');
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [reporting, setReporting] = useState(false);
  const [exports, setExports] = useState(0);
  const [error, setError] = useState('');
  const { requestDownload, notice, dialog } = useReportDownload();
  const config = reportTypes[type];
  const set = name => value => setFilters(current => ({ ...current, [name]: value }));
  const apply = next => {
    if (next.from && next.to && next.from > next.to) { setError('Start date must be before end date.'); return; }
    setError('');
    setFilters(next);
    setApplied(next);
  };
  const today = arenaDateKey(new Date());
  const bounds = type === 'revenue' ? { min: shiftDateKey(today, 1 - REVENUE_DAYS), max: today } : {};
  const chips = [['from', 'From'], ['to', 'To'], ['status', config.statusLabel]].filter(([key]) => applied[key]);

  return <Page>
    <PageHeader title="Reports" description="Filter and generate reports on collections, tournaments, organizers and players."
      actions={<><Button variant="outline" onClick={() => setReporting(true)}><TriangleAlert size={16} aria-hidden="true" /> Report issue</Button><DriveActions refreshKey={notice?.at} /></>} />
    <ReportNotice notice={notice} />
    {dialog}
    <Card>
      <CardHeader><CardTitle>Report filters</CardTitle><CardDescription>{config.description} Dates filter by {config.dateHint}.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={event => { event.preventDefault(); apply(filters); }} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="grid gap-2"><Label>Report</Label><FormSelect label="Report" value={type} onValueChange={value => { setType(value); apply(emptyFilters); }} options={Object.entries(reportTypes).map(([value, item]) => ({ value, label: item.label }))} /></div>
          <div className="grid gap-2"><Label htmlFor="staff-report-from">From</Label><DatePicker id="staff-report-from" value={filters.from} min={bounds.min} max={filters.to || bounds.max} onChange={set('from')} /></div>
          <div className="grid gap-2"><Label htmlFor="staff-report-to">To</Label><DatePicker id="staff-report-to" value={filters.to} min={filters.from || bounds.min} max={bounds.max} onChange={set('to')} /></div>
          <div className="grid gap-2"><Label>{config.statusLabel}</Label><FormSelect label={config.statusLabel} className="capitalize" value={filters.status || 'all'} onValueChange={value => set('status')(value === 'all' ? '' : value)} options={[{ value: 'all', label: config.all }, ...config.statuses]} /></div>
          {type === 'revenue' && <div className="grid gap-2"><Label>Group by</Label><FormSelect label="Group by" value={filters.group} onValueChange={set('group')} options={groups} /></div>}
          <div className="flex items-end gap-2">
            <Button type="submit" className="h-10 flex-1">Apply</Button>
            <Button type="button" variant="outline" className="h-10 flex-1" onClick={() => apply(emptyFilters)}><RotateCcw size={15} aria-hidden="true" /> Reset</Button>
          </div>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Active filters">
          {chips.length ? chips.map(([key, label]) => <Badge key={key} className="h-7 gap-1 bg-brand-accent/10 pr-0.5 pl-3 text-brand-accent">
            {label}: <span className="capitalize">{applied[key]}</span>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${label} filter`} onClick={() => apply({ ...applied, [key]: '' })} className="size-6 text-brand-accent hover:bg-brand-accent/20"><X aria-hidden="true" /></Button>
          </Badge>) : <Badge variant="secondary" className="h-7 px-3">{type === 'revenue' ? 'Last 7 days' : 'All dates'}</Badge>}
        </div>
      </CardContent>
    </Card>
    <ReportResults key={type + JSON.stringify(applied)} type={type} filters={applied} requestDownload={requestDownload} onExported={() => setExports(count => count + 1)} />
    <GeneratedReports key={`${notice?.at ?? ''}-${exports}`} />
    {reporting && <ReportIssueDialog onClose={() => setReporting(false)} />}
  </Page>;
}
