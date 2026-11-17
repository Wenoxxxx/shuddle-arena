import { Banknote, Clock, RefreshCw, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import DataTable from '../../components/shared/DataTable';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import StatusPill from '../../components/shared/StatusPill';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { paymentApi } from '../../lib/api';
import { PAYMENT_BUCKETS, paymentTone } from '../../lib/payments';
import RefundsPanel from './RefundsPanel';

const PAGE_SIZE = 20;
const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;
const fmtDate = value => (value ? new Date(value).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const BUCKET_LABELS = { unpaid: 'Unpaid', to_verify: 'To verify', paid: 'Paid', expired: 'Expired' };

export default function PaymentsPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useTabParam('tab', 'all');
  const bucket = PAYMENT_BUCKETS.find(item => (item.value || 'all') === tab) ?? PAYMENT_BUCKETS[0];
  const [categoryId, setCategoryId] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(query.trim()); setPage(0); }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    const params = {
      page: page + 1, limit: PAGE_SIZE,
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
  }, [bucket.value, categoryId, search, page, reloadKey]);

  const totals = meta?.totals;
  const pageCount = Math.max(1, Math.ceil((meta?.total ?? 0) / PAGE_SIZE));
  const categoryOptions = [{ value: '', label: 'All categories' }, ...(meta?.categories ?? []).map(category => ({ value: category.id, label: category.label }))];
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
        <PageHeader eyebrow="Entries" title="Payments" description="Record manual refunds for withdrawn, left-out or cancelled entries. Decisions are final." />
        <SubTabs tabs={statusTabs} value="refunds" onChange={value => { setTab(value); setPage(0); }} label="Payment sections" />
        <RefundsPanel />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader
        eyebrow="Entries"
        title="Payments"
        description="Verify entry payments for the tournaments you manage. Only confirmed payments count toward collected totals."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Collected" value={money(totals?.collected)} icon={Wallet} trendLabel={`${totals?.paidCount ?? 0} paid entries`} />
        <StatCard title="To verify" value={money(totals?.toVerify)} icon={Clock} trendLabel={`${totals?.toVerifyCount ?? 0} proofs waiting`} />
        <StatCard title="Unpaid" value={money(totals?.unpaid)} icon={Banknote} trendLabel={`${totals?.unpaidCount ?? 0} approved, not yet paid`} />
        <StatCard title="Paid vs unpaid" value={`${totals?.paidCount ?? 0} / ${totals?.unpaidCount ?? 0}`} icon={Wallet} trendLabel="paid / unpaid" />
      </div>

      {(meta?.perCategory ?? []).length > 0 && (
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-lg text-foreground">By category</CardTitle>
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

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="font-display text-xl text-foreground">Entries</CardTitle>
            <SearchInput placeholder="Search entry code or player" value={query} onChange={event => setQuery(event.target.value)} />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SubTabs
              tabs={statusTabs}
              value={bucket.value || 'all'}
              onChange={value => { setTab(value); setPage(0); }}
              label="Payment status"
            />
            <div className="w-full sm:w-64">
              <FormSelect
                label="Category"
                value={categoryId}
                onValueChange={value => { setCategoryId(value); setPage(0); }}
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
            <p className="py-6 text-sm text-muted-foreground">Loading payments…</p>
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
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!row.paymentId}
                      title={row.paymentId ? undefined : 'No payment proof has been sent yet'}
                      onClick={() => navigate(`/organizer/payments/${row.paymentId}`)}
                    >
                      Review payment
                    </Button>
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
                onPrev={() => setPage(current => Math.max(0, current - 1))}
                onNext={() => setPage(current => Math.min(pageCount - 1, current + 1))}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </Page>
  );
}
