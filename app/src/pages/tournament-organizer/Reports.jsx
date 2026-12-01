import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { CircleCheck, Coins, Download, Hourglass, ReceiptText, Undo2, Wallet } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { TableCell, TableRow } from '../../components/ui/table';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DataTable from '../../components/shared/DataTable';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import DriveFolderButton from '../../components/shared/DriveFolderButton';
import ReportNotice from '../../components/shared/ReportNotice';
import { useReportDownload } from '../../lib/use-report-download';
import { reportsApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';

const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;

const TOTAL_TILES = [['Net revenue', Coins], ['Confirmed payments', Wallet], ['Refunded', Undo2], ['Paid entries', ReceiptText], ['Unpaid entries', Hourglass], ['Results complete', CircleCheck]];
const sum = counts => Object.values(counts).reduce((total, count) => total + count, 0);
// The PDF font (Helvetica) has no peso glyph, so money is written as PHP, as in the superadmin report.
const php = value => `PHP ${Number(value ?? 0).toLocaleString('en-PH')}`;

/** Options for the shared report PDF: the same totals and category table shown on screen. */
function tournamentReportPdf(report) {
  const { totals, categories, tournament } = report;
  return {
    type: 'tournament',
    title: 'Tournament report',
    filename: `${tournament.name} report`,
    subtitle: tournament.name,
    period: `Status: ${tournament.status ?? 'unknown'}. Schedule ${totals.matchesScheduled}/${totals.matches}, categories complete ${totals.categoriesCompleted}/${categories.length}.`,
    summary: [
      { label: 'Net revenue', value: php(totals.net) },
      { label: 'Confirmed payments', value: php(totals.collected) },
      { label: 'Refunded', value: php(totals.refunded) },
      { label: 'Paid entries', value: String(totals.paid) },
      { label: 'Unpaid entries', value: String(totals.unpaid) },
      { label: 'Results complete', value: `${totals.matchesCompleted}/${totals.matches}` },
    ],
    tables: [{
      title: 'Categories',
      columns: [
        { label: 'Category', weight: 2.4 }, { label: 'Entries', align: 'right' }, { label: 'Paid / verify / unpaid', weight: 1.6 },
        { label: 'Net revenue', align: 'right', weight: 1.3 }, { label: 'Refunds p / d / x', weight: 1.3 },
        { label: 'Scheduled', align: 'right' }, { label: 'Results', align: 'right' },
      ],
      rows: categories.map(category => [
        category.label, String(sum(category.registrations)), `${category.paid} / ${category.toVerify} / ${category.unpaid}`,
        php(category.net), `${category.refunds.pending} / ${category.refunds.refunded} / ${category.refunds.denied}`,
        `${category.matches.scheduled}/${category.matches.total}`,
        category.completed ? 'Complete' : `${category.matches.completed}/${category.matches.total}`,
      ]),
    }],
  };
}

export default function ReportsPage() {
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    async function load() {
      setReportError('');
      try {
        const result = await reportsApi.tournament(tournamentId);
        if (active) setReport(result?.data ?? null);
      } catch (failure) {
        if (active) setReportError(failure.message);
      }
    }
    void load();
    return () => { active = false; };
  }, [tournamentId, reloadKey]);

  const error = reportError;
  const retry = () => { setReportError(''); setReloadKey(value => value + 1); };
  const exportCsv = kind => { window.location.assign(reportsApi.exportUrl(tournamentId, kind)); };
  const { requestDownload, notice, dialog } = useReportDownload();


  return (
    <Page>
      <PageHeader title="Tournament reports" description="Live registration, payment, refund, schedule and result totals for your current tournament."
        actions={report && <>
          <DriveFolderButton size="sm" connectPath="/organizer/profile" refreshKey={notice?.at} />
          <Button size="sm" variant="outline" onClick={() => exportCsv('masterlist')}>Masterlist CSV</Button>
          <Button size="sm" variant="outline" onClick={() => exportCsv('payments')}>Payments CSV</Button>
          <Button size="sm" variant="outline" onClick={() => exportCsv('results')}>Results CSV</Button>
          <Button size="sm" onClick={() => requestDownload(tournamentReportPdf(report))}><Download size={16} aria-hidden="true" /> Download PDF</Button>
        </>} />
      <ReportNotice notice={notice} />
      {dialog}
      {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={retry}>Retry</Button></p>}
      {!current?.tournament && !current?.loading ? <p className="py-8 text-center text-sm text-muted-foreground">Choose a current tournament on the Dashboard to see its report.</p>
        : !report && !error ? <>
          <span role="status" className="sr-only">Loading report…</span>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">{TOTAL_TILES.map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />)}</div>
        </> : report && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" aria-label="Tournament totals">
              <StatCard title="Net revenue" value={money(report.totals.net)} icon={Coins} accent="green" />
              <StatCard title="Confirmed payments" value={money(report.totals.collected)} icon={Wallet} accent="blue" />
              <StatCard title="Refunded" value={money(report.totals.refunded)} icon={Undo2} accent="amber" />
              <StatCard title="Paid entries" value={String(report.totals.paid)} icon={ReceiptText} accent="teal" />
              <StatCard title="Unpaid entries" value={String(report.totals.unpaid)} icon={Hourglass} accent="red" />
              <StatCard title="Results complete" value={`${report.totals.matchesCompleted}/${report.totals.matches}`} icon={CircleCheck} accent="purple" />
            </div>
            <Card>
              <CardHeader>
                <CardTitle className="break-words">{report.tournament.name}</CardTitle>
                <CardDescription>Schedule: {report.totals.matchesScheduled}/{report.totals.matches} · Categories complete: {report.totals.categoriesCompleted}/{report.categories.length}</CardDescription>
              </CardHeader>
              <CardContent>
                {report.categories.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No categories yet.</p> : (
                  <DataTable headers={['Category', 'Registrations', 'Paid / verify / unpaid', 'Net revenue', 'Refunds pending / done / denied', 'Scheduled', { label: 'Results', align: 'right' }]} minWidth={860}>
                    {report.categories.map(category => (
                      <TableRow key={category.id} className="hover:bg-brand-accent/5">
                        <TableCell className="px-3 whitespace-normal text-sm font-semibold text-card-foreground">{category.label}</TableCell>
                        <TableCell className="px-3 tabular-nums">{sum(category.registrations)}</TableCell>
                        <TableCell className="px-3 tabular-nums">{category.paid} / {category.toVerify} / {category.unpaid}</TableCell>
                        <TableCell className="px-3 tabular-nums">{money(category.net)}</TableCell>
                        <TableCell className="px-3 tabular-nums">{category.refunds.pending} / {category.refunds.refunded} / {category.refunds.denied}</TableCell>
                        <TableCell className="px-3 tabular-nums">{category.matches.scheduled}/{category.matches.total}</TableCell>
                        <TableCell className="px-3 text-right tabular-nums">{category.completed ? 'Complete' : `${category.matches.completed}/${category.matches.total}`}</TableCell>
                      </TableRow>
                    ))}
                  </DataTable>
                )}
              </CardContent>
            </Card>
          </>
        )}
    </Page>
  );
}
