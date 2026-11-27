import { Banknote, Clock, RefreshCw, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/skeleton';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import DataTable from '../../components/shared/DataTable';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import StatusPill from '../../components/shared/StatusPill';
import SubTabs from '../../components/shared/SubTabs';
import { useUrlParams } from '../../hooks/use-url-params';
import { paymentApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';
import PromptDialog from '../../components/shared/PromptDialog';
import { PAYMENT_BUCKETS, paymentTone } from '../../lib/payments';
import RefundsPanel from './RefundsPanel';

const PAGE_SIZE = 20;
const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;
const fmtDate = value => (value ? new Date(value).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const BUCKET_LABELS = { unpaid: 'Unpaid', to_verify: 'To verify', paid: 'Paid', expired: 'Expired' };
const PAYMENT_PARAMS = { tab: 'all', category: '', q: '', page: 0 };

export default function PaymentsPage() {
  const navigate = useNavigate();
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');
  const [{ tab, category: categoryId, q: search, page }, setParams] = useUrlParams(PAYMENT_PARAMS);
  const bucket = PAYMENT_BUCKETS.find(item => (item.value || 'all') === tab) ?? PAYMENT_BUCKETS[0];
  const [query, setQuery] = useState(search);
  const [reloadKey, setReloadKey] = useState(0);
  const [manualBusyId, setManualBusyId] = useState('');
  const [cashTarget, setCashTarget] = useState(null);

  useEffect(() => {
    // Skip when the box already matches the URL, so a page restored by Back is not reset to the first page.
    if (query.trim() === search) return undefined;
    const timer = setTimeout(() => setParams({ q: query.trim(), page: 0 }), 300);
    return () => clearTimeout(timer);
  }, [query, search, setParams]);

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    const params = {
      page: page + 1, limit: PAGE_SIZE, tournamentId,
      ...(bucket.value ? { status: bucket.value } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(search ? { q: search } : {}),
    };
    paymentApi.organizer(params)
      .then(res => {
        if (!active) return;
        setRows(res?.data ?? []);
        setMeta(res?.meta ?? null);
        setError('');
      })
      .catch(failure => {
        if (!active) return;
        setRows([]);
        setError(failure.message);
      });
    return () => { active = false; };
  }, [bucket.value, categoryId, search, page, reloadKey, tournamentId]);

  const totals = meta?.totals;
  const pageCount = Math.max(1, Math.ceil((meta?.total ?? 0) / PAGE_SIZE));
  const categoryOptions = [{ value: '', label: 'All categories' }, ...(meta?.categories ?? []).map(category => ({ value: category.id, label: category.label }))];
  async function recordCash(row, reference) {
    setManualBusyId(row.id);
    try {
      await paymentApi.recordManualCash({
        registrationId: row.id,
        ...(reference ? { reference } : {}),
      });
      setCashTarget(null);
      toast.success('Cash payment recorded. Entry activated and players notified.');
      setRows(null);
      setReloadKey(key => key + 1);
    } catch (failure) {
      toast.error(failure.message);
      if (failure.status === 409) {
        setRows(null);
        setReloadKey(key => key + 1);
      }
    } finally {
      setManualBusyId('');
    }
  }
  const statusTabs = [
    ...PAYMENT_BUCKETS.map(item => ({
      value: item.value || 'all',
      label: item.label,
      count: item.value === 'unpaid' ? totals?.unpaidCount
        : item.value === 'to_verify' ? totals?.toVerifyCount
          : item.value === 'paid' ? totals?.paidCount
            : undefined,
    })),
    { value: 'refunds', label: 'Refunds' },
  ];

  if (tab === 'refunds') {
    return (
      <Page>
        <PageHeader title="Payments" description="Record manual refunds for withdrawn, left-out or cancelled entries. Decisions are final." />
        <SubTabs tabs={statusTabs} value="refunds" onChange={value => setParams({ tab: value, page: 0 })} label="Payment sections" />
        <RefundsPanel />
      </Page>
    );
  }

  if (!current?.tournament && !current?.loading) {
    return (
      <Page>
        <PageHeader title="Payments" description="Verify entry payments for your current tournament." />
        <p className="text-sm text-muted-foreground">Choose a current tournament on the Dashboard to review its payments.</p>
      </Page>
    );
  }

  return (
    <Page>
      {cashTarget && (
        <PromptDialog
          title="Record cash payment?"
          message={`Confirm receiving ${money(cashTarget.amount)} cash in person for ${cashTarget.entryCode || cashTarget.players.join(' & ')}? This marks the entry paid and cannot be undone.`}
          fieldLabel="Cash receipt / reference"
          placeholder="Optional"
          confirmLabel="Record payment"
          busy={Boolean(manualBusyId)}
          onClose={() => { if (!manualBusyId) setCashTarget(null); }}
          onConfirm={reference => recordCash(cashTarget, reference)}
        />
      )}
      <PageHeader
        title="Payments"
        description="Verify entry payments for your current tournament. Only confirmed payments count toward collected totals."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Collected" value={money(totals?.collected)} icon={Wallet} trendLabel={`${totals?.paidCount ?? 0} paid entries`} />
        <StatCard title="To verify" value={money(totals?.toVerify)} icon={Clock} trendLabel={`${totals?.toVerifyCount ?? 0} proofs waiting`} />
        <StatCard title="Unpaid" value={money(totals?.unpaid)} icon={Banknote} trendLabel={`${totals?.unpaidCount ?? 0} approved, not yet paid`} />
        <StatCard title="Paid vs unpaid" value={`${totals?.paidCount ?? 0} / ${totals?.unpaidCount ?? 0}`} icon={Wallet} trendLabel="paid / unpaid" />
      </div>

      {(meta?.perCategory ?? []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>By category</CardTitle>
          </CardHeader>
          <CardContent>
            <DataTable headers={['Category', 'Collected', 'To verify', 'Unpaid', 'Paid / unpaid']}>
              {meta.perCategory.map(bucket => (
                <tr key={bucket.categoryId} className="align-middle">
                  <td className="px-3 py-3 text-foreground">{meta.categories.find(category => category.id === bucket.categoryId)?.label ?? '—'}</td>
                  <td className="px-3 py-3">{money(bucket.collected)}</td>
                  <td className="px-3 py-3">{money(bucket.toVerify)}</td>
                  <td className="px-3 py-3">{money(bucket.unpaid)}</td>
                  <td className="px-3 py-3">{bucket.paidCount} / {bucket.unpaidCount}</td>
                </tr>
              ))}
            </DataTable>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Entries</CardTitle>
            <SearchInput placeholder="Search entry code or player" value={query} onChange={event => setQuery(event.target.value)} />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SubTabs
              tabs={statusTabs}
              value={bucket.value || 'all'}
              onChange={value => setParams({ tab: value, page: 0 })}
              label="Payment status"
            />
            <div className="w-full sm:w-64">
              <FormSelect
                label="Category"
                value={categoryId}
                onValueChange={value => setParams({ category: value, page: 0 })}
                options={categoryOptions}
              />
            </div>
          </div>
          <CardDescription>
            {rows === null ? 'Loading payments…' : `${meta?.total ?? 0} entries · page ${page + 1} of ${pageCount}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-sm">
              <p className="text-destructive">{error}</p>
              <Button size="sm" variant="outline" onClick={() => { setError(''); setRows(null); setReloadKey(key => key + 1); }}>
                <RefreshCw size={14} /> Retry
              </Button>
            </div>
          ) : rows === null ? (
            <Skeleton role="status" aria-label="Loading payments" className="h-32 w-full" />
          ) : rows.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No entries match these filters.</p>
          ) : (
            <DataTable headers={['Entry', 'Category', 'Amount', 'Status', 'Reference', 'Submitted', { label: 'Actions', align: 'right' }]}>
              {rows.map(row => (
                <tr key={row.id} className="align-middle">
                  <td className="max-w-[16rem] px-3 py-3.5">
                    <p className="font-mono text-xs text-muted-foreground">{row.entryCode || '—'}</p>
                    <p className="break-words font-semibold text-foreground">{row.players.join(' & ')}</p>
                    <p className="break-words text-xs text-muted-foreground">{row.tournamentName}</p>
                  </td>
                  <td className="max-w-[12rem] px-3 py-3.5 text-muted-foreground break-words">{row.category}</td>
                  <td className="px-3 py-3.5 whitespace-nowrap">{money(row.amount)}</td>
                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <StatusPill tone={paymentTone(row.status)} className="capitalize">
                      {BUCKET_LABELS[row.status] ?? row.status}
                    </StatusPill>
                  </td>
                  <td className="max-w-[12rem] px-3 py-3.5 text-muted-foreground break-words">{row.reference || '—'}</td>
                  <td className="px-3 py-3.5 whitespace-nowrap text-muted-foreground">{fmtDate(row.submittedAt)}</td>
                  <td className="px-3 py-3.5 text-right whitespace-nowrap">
                    <div className="flex flex-col items-end gap-1 sm:flex-row sm:justify-end">
                      {row.status === 'unpaid' && <Button
                        size="sm" variant="outline" disabled={Boolean(manualBusyId)}
                        onClick={() => setCashTarget(row)}
                      >
                        {manualBusyId === row.id ? 'Recording…' : 'Record cash'}
                      </Button>}
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!row.paymentId}
                        title={row.paymentId ? undefined : 'No payment proof has been sent yet'}
                        onClick={() => navigate(`/organizer/payments/${row.paymentId}`)}
                      >
                        Review payment
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          {meta && meta.total > PAGE_SIZE && (
            <div className="flex justify-end">
              <Pager
                page={page}
                pageCount={pageCount}
                label={`Page ${page + 1} of ${pageCount}`}
                onPrev={() => setParams(current => ({ page: Math.max(0, current.page - 1) }))}
                onNext={() => setParams(current => ({ page: Math.min(pageCount - 1, current.page + 1) }))}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </Page>
  );
}
