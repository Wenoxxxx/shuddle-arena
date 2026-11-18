import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { reportsApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';

const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;

function Metric({ label, value }) {
  return <div className="min-w-0 rounded-xl border border-border bg-card p-3">
    <p className="text-xs text-muted-foreground">{label}</p>
    <p className="break-words text-lg font-semibold tabular-nums text-foreground">{value}</p>
  </div>;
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

  return (
    <Page>
      <PageHeader eyebrow="Insights" title="Tournament reports" description="Live registration, payment, refund, schedule and result totals for your current tournament." />
      {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={retry}>Retry</Button></p>}
      {!current?.tournament && !current?.loading ? <p className="text-sm text-muted-foreground">Choose a current tournament in Settings to see its report.</p>
        : !report && !error ? <p role="status" className="text-sm text-muted-foreground">Loading report…</p>
          : report && (
            <>
              <p className="text-sm text-muted-foreground">{current.tournament.name}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                <Metric label="Net revenue" value={money(report.totals.net)} />
                <Metric label="Confirmed payments" value={money(report.totals.collected)} />
                <Metric label="Refunded" value={money(report.totals.refunded)} />
                <Metric label="Paid entries" value={report.totals.paid} />
                <Metric label="Unpaid entries" value={report.totals.unpaid} />
                <Metric label="Results complete" value={`${report.totals.matchesCompleted}/${report.totals.matches}`} />
              </div>
              <Card className="border-0 bg-card shadow-sm">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0"><CardTitle className="break-words">{report.tournament.name}</CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">Schedule: {report.totals.matchesScheduled}/{report.totals.matches} · Categories complete: {report.totals.categoriesCompleted}/{report.categories.length}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => exportCsv('masterlist')}>Masterlist CSV</Button>
                    <Button size="sm" variant="outline" onClick={() => exportCsv('payments')}>Payments CSV</Button>
                    <Button size="sm" variant="outline" onClick={() => exportCsv('results')}>Results CSV</Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {report.categories.length === 0 ? <p className="text-sm text-muted-foreground">No categories yet.</p>
                    : report.categories.map(category => (
                      <section key={category.id} className="min-w-0 rounded-xl border border-border p-3">
                        <h2 className="break-words font-semibold text-foreground">{category.label}</h2>
                        <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                          <Metric label="Registrations" value={Object.values(category.registrations).reduce((sum, count) => sum + count, 0)} />
                          <Metric label="Paid / to verify / unpaid" value={`${category.paid} / ${category.toVerify} / ${category.unpaid}`} />
                          <Metric label="Net revenue" value={money(category.net)} />
                          <Metric label="Refunds pending / done / denied" value={`${category.refunds.pending} / ${category.refunds.refunded} / ${category.refunds.denied}`} />
                          <Metric label="Scheduled matches" value={`${category.matches.scheduled}/${category.matches.total}`} />
                          <Metric label="Results" value={category.completed ? 'Complete' : `${category.matches.completed}/${category.matches.total}`} />
                        </div>
                      </section>
                    ))}
                </CardContent>
              </Card>
            </>
          )}
    </Page>
  );
}
