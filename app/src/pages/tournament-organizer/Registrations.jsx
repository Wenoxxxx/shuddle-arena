import { ClipboardList, Hourglass, RefreshCw, UserCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/skeleton';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import DataTable from '../../components/shared/DataTable';
import Pager from '../../components/shared/Pager';
import SubTabs from '../../components/shared/SubTabs';
import { useUrlParams } from '../../hooks/use-url-params';
import { registrationApi } from '../../lib/api';
import { useConfirm } from '../../hooks/use-confirm';
import { useCurrentTournament } from '../../app/current-tournament';
import WithdrawalsPanel from './WithdrawalsPanel';
import {
  AWAITING_STATUSES, ENTRY_STATUS_TONES, PAYMENT_TONES,
  categoryLabel, entryName, statusLabel,
} from '../../lib/registrations';

const PAGE_SIZE = 20;
// Every entry status appears in exactly one tab, so no entry disappears.
const TABS = [
  { value: 'pending', label: 'Pending review', statuses: AWAITING_STATUSES },
  { value: 'approved', label: 'Approved', statuses: ['approved', 'payment_submitted', 'active', 'confirmed'] },
  { value: 'waitlisted', label: 'Waitlisted', statuses: ['waitlisted'] },
  { value: 'rejected', label: 'Rejected', statuses: ['rejected'] },
  { value: 'cancelled', label: 'Cancelled', statuses: ['cancelled', 'withdrawn', 'expired', 'disqualified'] },
];
const TAB_BY_VALUE = Object.fromEntries(TABS.map(tab => [tab.value, tab]));

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

const REGISTRATION_PARAMS = { q: '', tab: 'pending', page: 0 };

export default function RegistrationsPage() {
  const navigate = useNavigate();
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  const [registrations, setRegistrations] = useState(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [{ q: query, tab, page }, setParams] = useUrlParams(REGISTRATION_PARAMS);
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingPartnerCount, setPendingPartnerCount] = useState(0);
  const [hidingId, setHidingId] = useState('');
  const [requestConfirm, confirmDialog] = useConfirm();

  useEffect(() => {
    if (!tournamentId) return undefined;
    let active = true;
    registrationApi.organizer({ tournamentId, limit: 100 })
      .then((res) => {
        if (!active) return;
        setRegistrations(res?.data ?? []);
        setTotal(res?.meta?.total ?? 0);
        setPendingPartnerCount(res?.meta?.pendingPartnerCount ?? 0);
        setError('');
      })
      .catch((e) => {
        if (!active) return;
        setRegistrations([]);
        setError(e.message);
      });
    return () => { active = false; };
  }, [reloadKey, tournamentId]);

  function retry() {
    setRegistrations(null);
    setError('');
    setReloadKey(key => key + 1);
  }

  async function hideCancelledEntry(entry) {
    if (!await requestConfirm({ title: 'Hide this entry?', message: 'Remove this cancelled entry from the organizer list? Its record and history will remain.', confirmLabel: 'Hide', tone: 'danger' })) return;
    setHidingId(entry._id);
    try {
      await registrationApi.archive(entry._id);
      setRegistrations(current => current?.filter(item => String(item._id) !== String(entry._id)) ?? []);
      setTotal(current => Math.max(0, current - 1));
      toast.success('Cancelled entry hidden. Its record and history remain.');
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setHidingId('');
    }
  }

  const activeTab = TAB_BY_VALUE[tab] ?? TABS[0];
  const showWithdrawals = tab === 'withdrawals';

  const counts = useMemo(() => {
    const byStatus = new Map();
    for (const entry of registrations ?? []) {
      byStatus.set(entry.status, (byStatus.get(entry.status) ?? 0) + 1);
    }
    return Object.fromEntries(TABS.map(t => [
      t.value,
      t.statuses.reduce((sum, status) => sum + (byStatus.get(status) ?? 0), 0),
    ]));
  }, [registrations]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (registrations ?? []).filter((entry) => {
      if (!activeTab.statuses.includes(entry.status)) return false;
      if (!needle) return true;
      return [
        entryName(entry),
        entry.teamName,
        entry.tournament?.name,
        categoryLabel(entry.category),
        ...(entry.players ?? []).map(player => player.email),
      ].filter(Boolean).some(value => String(value).toLowerCase().includes(needle));
    });
  }, [registrations, query, activeTab]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const awaiting = counts.pending ?? 0;
  const confirmed = counts.approved ?? 0;

  if (!current?.tournament && !current?.loading) {
    return (
      <Page>
        <PageHeader title="Registrations" description="Players who registered for your current tournament." />
        <p className="text-sm text-muted-foreground">Choose a current tournament on the Dashboard to review its registrations.</p>
      </Page>
    );
  }

  return (
    <Page>
      {confirmDialog}
      <PageHeader
        title="Registrations"
        description="Players who registered for your current tournament."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total entries" value={String(total)} icon={ClipboardList} />
        <StatCard title="Awaiting review" value={String(awaiting)} icon={Hourglass} trendLabel="needs attention" />
        <StatCard title="Confirmed" value={String(confirmed)} icon={UserCheck} trendLabel="approved or active" />
      </div>

      {pendingPartnerCount > 0 && (
        <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          {pendingPartnerCount} doubles {pendingPartnerCount === 1 ? 'entry is' : 'entries are'} hidden while waiting for partner confirmation.
        </p>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-2">
              <CardTitle>{showWithdrawals ? 'Withdrawals' : activeTab.label}</CardTitle>
              <CardDescription>
                {registrations === null
                  ? 'Loading entries…'
                  : `${filtered.length} ${filtered.length === 1 ? 'entry' : 'entries'}${total > (registrations?.length ?? 0) ? ` · first ${registrations?.length} of ${total} loaded` : ''}`}
              </CardDescription>
            </div>
            <SearchInput placeholder="Search player or team" value={query} onChange={e => setParams({ q: e.target.value, page: 0 })} />
          </div>
          <SubTabs
            tabs={[...TABS.map(t => ({ value: t.value, label: t.label, count: counts[t.value] ?? 0 })), { value: 'withdrawals', label: 'Withdrawals' }]}
            value={showWithdrawals ? 'withdrawals' : activeTab.value}
            onChange={value => setParams({ tab: value, page: 0 })}
            label="Registration status"
          />
        </CardHeader>
        <CardContent>
          {showWithdrawals ? <WithdrawalsPanel /> : error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-sm">
              <p className="text-destructive">{error}</p>
              <Button size="sm" variant="outline" onClick={retry}><RefreshCw size={14} /> Retry</Button>
            </div>
          ) : registrations === null ? (
            <Skeleton role="status" aria-label="Loading registrations" className="h-32 w-full" />
          ) : visible.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              {registrations.length === 0
                ? 'No registrations yet. Entries appear here once players register for your published tournaments.'
                : 'No registrations match your search or filter.'}
            </p>
          ) : (
            <DataTable headers={['Entry', 'Tournament', 'Category', 'Status', 'Payment', { label: 'Actions', align: 'right' }]}>
              {visible.map((entry) => (
                <tr key={entry._id} className="align-middle">
                  <td className="max-w-[16rem] px-3 py-3.5">
                    <p className="break-words font-semibold text-foreground">{entryName(entry)}</p>
                    <p className="break-words text-xs text-muted-foreground">
                      {entry.teamName ? `${entry.teamName} · ` : ''}Submitted {fmtDate(entry.submittedAt ?? entry.createdAt)}
                    </p>
                  </td>
                  <td className="max-w-[14rem] px-3 py-3.5 text-foreground break-words">{entry.tournament?.name ?? '—'}</td>
                  <td className="max-w-[12rem] px-3 py-3.5 text-muted-foreground break-words">{categoryLabel(entry.category)}</td>
                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <StatusPill tone={ENTRY_STATUS_TONES[entry.status] ?? 'neutral'} className="capitalize">
                      {statusLabel(entry.status)}
                    </StatusPill>
                  </td>
                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      <StatusPill tone={PAYMENT_TONES[entry.paymentStatus] ?? 'neutral'} className="capitalize">
                        {entry.paymentStatus ?? 'unpaid'}
                      </StatusPill>
                      {entry.amount != null && (
                        <span className="text-xs text-muted-foreground">₱{Number(entry.amount).toLocaleString()}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                      {entry.status === 'cancelled' && <Button
                        size="sm"
                        variant="outline"
                        disabled={Boolean(hidingId)}
                        onClick={() => hideCancelledEntry(entry)}
                      >
                        {hidingId === entry._id ? 'Removing…' : 'Remove'}
                      </Button>}
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-brand-accent"
                        onClick={() => navigate(`/organizer/registrations/${entry._id}`)}
                      >
                        Review
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          {filtered.length > PAGE_SIZE && (
            <div className="mt-4 flex justify-end">
              <Pager
                page={safePage}
                pageCount={pageCount}
                label={`Page ${safePage + 1} of ${pageCount}`}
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
