import { ClipboardList, Hourglass, RefreshCw, UserCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import DataTable from '../../components/shared/DataTable';
import FilterChips from '../../components/shared/FilterChips';
import { registrationApi } from '../../lib/api';
import {
  AWAITING_STATUSES, CONFIRMED_STATUSES, ENTRY_STATUS_TONES, PAYMENT_TONES,
  categoryLabel, entryName, statusLabel,
} from '../../lib/registrations';

const FILTERS = ['All', 'Awaiting review', 'Confirmed', 'Waitlisted', 'Closed'];
const CLOSED_STATUSES = ['cancelled', 'withdrawn', 'rejected', 'expired', 'disqualified'];

function matchesFilter(entry, filter) {
  if (filter === 'All') return true;
  if (filter === 'Awaiting review') return AWAITING_STATUSES.includes(entry.status);
  if (filter === 'Confirmed') return CONFIRMED_STATUSES.includes(entry.status);
  if (filter === 'Waitlisted') return entry.status === 'waitlisted';
  if (filter === 'Closed') return CLOSED_STATUSES.includes(entry.status);
  return true;
}

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function RegistrationsPage() {
  const navigate = useNavigate();
  const [registrations, setRegistrations] = useState(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingPartnerCount, setPendingPartnerCount] = useState(0);

  useEffect(() => {
    let active = true;
    registrationApi.organizer({ limit: 100 })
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
  }, [reloadKey]);

  function retry() {
    setRegistrations(null);
    setError('');
    setReloadKey(key => key + 1);
  }

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (registrations ?? []).filter((entry) => {
      if (!matchesFilter(entry, FILTERS[filter])) return false;
      if (!needle) return true;
      return [
        entryName(entry),
        entry.teamName,
        entry.tournament?.name,
        categoryLabel(entry.category),
        ...(entry.players ?? []).map(player => player.email),
      ].filter(Boolean).some(value => String(value).toLowerCase().includes(needle));
    });
  }, [registrations, query, filter]);

  const awaiting = (registrations ?? []).filter(entry => AWAITING_STATUSES.includes(entry.status)).length;
  const confirmed = (registrations ?? []).filter(entry => CONFIRMED_STATUSES.includes(entry.status)).length;

  return (
    <Page>
      <PageHeader
        eyebrow="Entries"
        title="Registrations"
        description="Players who registered across the tournaments you manage."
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

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <CardTitle className="font-display text-xl text-foreground">All registrations</CardTitle>
              <CardDescription>
                {registrations === null ? 'Loading entries…' : `${visible.length} shown${total > (registrations?.length ?? 0) ? ` · first ${registrations?.length} of ${total}` : ''}`}
              </CardDescription>
            </div>
            <SearchInput placeholder="Search player or team" value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          <FilterChips options={FILTERS} active={filter} onChange={setFilter} />
        </CardHeader>
        <CardContent>
          {error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-sm">
              <p className="text-destructive">{error}</p>
              <Button size="sm" variant="outline" onClick={retry}><RefreshCw size={14} /> Retry</Button>
            </div>
          ) : registrations === null ? (
            <p className="py-6 text-sm text-muted-foreground">Loading registrations…</p>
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
                  <td className="px-3 py-3.5">
                    <p className="font-semibold text-foreground">{entryName(entry)}</p>
                    <p className="text-xs text-muted-foreground">
                      {entry.teamName ? `${entry.teamName} · ` : ''}Submitted {fmtDate(entry.submittedAt ?? entry.createdAt)}
                    </p>
                  </td>
                  <td className="px-3 py-3.5 text-foreground">{entry.tournament?.name ?? '—'}</td>
                  <td className="px-3 py-3.5 text-muted-foreground">{categoryLabel(entry.category)}</td>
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
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-brand-accent"
                      onClick={() => navigate(`/organizer/registrations/${entry._id}`)}
                    >
                      Review
                    </Button>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </CardContent>
      </Card>
    </Page>
  );
}
