import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Check, Clock3, UserPlus, UserRound, Users, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DataTable from '../../components/shared/DataTable';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { TableCell, TableRow } from '../../components/ui/table';
import { useApiQuery } from '../../hooks/use-api-query';
import { apiRequest } from '../../lib/api';
import { sportLabel } from '../../lib/sports';

const requestTones = { pending: 'warning', approved: 'success', rejected: 'danger' };
const PAGE_SIZE = 10;

export default function MembersPage() {
  return <MembersBoard />;
}

function MembersBoard() {
  const [requests, setRequests] = useState(null);
  const [requestsError, setRequestsError] = useState('');
  const [actionId, setActionId] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const bookings = useApiQuery('/bookings?limit=100');
  const loading = bookings.loading;

  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/organizer-requests?limit=100', { signal: controller.signal })
      .then(({ data }) => { setRequests(data); setRequestsError(''); })
      .catch(failure => { if (!controller.signal.aborted) setRequestsError(failure.message); });
    return () => controller.abort();
  }, []);

  const reviewRequest = async (id, approved) => {
    // Cancel on the prompt keeps the request pending; an empty answer rejects without a reason.
    const reason = approved ? '' : window.prompt('Reason for rejecting (optional). The player will see it.', '');
    if (reason === null) return;
    setActionId(id);
    try {
      await apiRequest(`/organizer-requests/${id}`, {
        method: 'PATCH',
        body: { status: approved ? 'approved' : 'rejected', ...(reason.trim() ? { reason: reason.trim().slice(0, 500) } : {}) },
      });
      const { data } = await apiRequest('/organizer-requests?limit=100');
      setRequests(data);
    } catch (failure) {
      setRequestsError(failure.message);
    } finally {
      setActionId('');
    }
  };

  const names = new Map();
  for (const booking of bookings.data) {
    if (booking.playerId && !names.has(String(booking.playerId))) names.set(String(booking.playerId), booking.playerName);
  }
  const pending = (requests ?? []).filter(request => request.status === 'pending');
  const members = [...names.entries()].map(([playerId, name]) => {
    const played = bookings.data.filter(booking => String(booking.playerId) === playerId);
    const last = played.map(booking => new Date(booking.startAt).getTime()).sort((a, b) => b - a)[0];
    return { playerId, name, bookings: played.length, lastVisit: last ? new Date(last).toLocaleDateString() : '—' };
  }).filter(member => member.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.bookings - a.bookings);
  const pageTotal = Math.max(1, Math.ceil(members.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageTotal);
  const pageMembers = members.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const firstPlayer = members.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0;
  const lastPlayer = Math.min(currentPage * PAGE_SIZE, members.length);
  const orderedRequests = [...(requests ?? [])].sort((a, b) =>
    Number(b.status === 'pending') - Number(a.status === 'pending') || new Date(b.createdAt) - new Date(a.createdAt));

  return (
    <Page>
      <PageHeader
        title="Members"
        description="Players and clubs who play at the arena."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><Link to="/staff/schedule" className="flex items-center gap-2"><CalendarPlus size={16} /> New walk-in</Link></Button>}
      />
      {requestsError && <p role="alert" className="text-sm text-destructive">{requestsError}</p>}
      {bookings.error && <p role="alert" className="text-sm text-destructive">{bookings.error}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {loading || requests === null ? [["Total players", Users], ["Bookings recorded", UserRound], ["Pending requests", Clock3]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
        <StatCard title="Total players" value={members.length} icon={Users} accent="green" trendLabel="from recorded bookings" />
        <StatCard title="Bookings recorded" value={bookings.data.length} icon={UserRound} accent="blue" trendLabel="latest 100" />
        <StatCard title="Pending requests" value={pending.length} icon={UserPlus} accent="amber" trendLabel={pending.length ? 'needs review' : 'all clear'} />
        </>}
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader className="flex-col items-stretch gap-3 pb-4">
          <div>
            <CardTitle>Organizer requests</CardTitle>
            <CardDescription className="mt-1">Review player requests for tournament organizer access.</CardDescription>
          </div>
          <CardAction><span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium tabular-nums text-amber-700"><span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />{pending.length} pending</span></CardAction>
        </CardHeader>
        <CardContent className="space-y-3">
          {requests === null ? <div role="status" aria-label="Loading organizer requests" className="space-y-3">{Array.from({ length: 2 }, (_, index) => <div key={index} className="rounded-2xl border border-border p-4"><div className="space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /><Skeleton className="h-3 w-full" /></div></div>)}</div> : orderedRequests.length ? orderedRequests.map(request => {
            const playerName = names.get(String(request.playerId)) ?? `Player ${String(request.playerId).slice(-6)}`;
            return <div key={request._id} className="grid gap-4 rounded-2xl border border-border bg-muted/20 p-4 transition-colors hover:border-brand-accent/40 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="flex min-w-0 items-start gap-3">
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-accent/10 text-xs font-semibold uppercase text-brand-accent">{playerName.slice(0, 2)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-all text-sm font-semibold text-foreground">{playerName}</p>
                    <StatusPill tone={requestTones[request.status] ?? 'neutral'}>{request.status}</StatusPill>
                    <StatusPill tone="neutral">{sportLabel(request.sport)}</StatusPill>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">Submitted {new Date(request.createdAt).toLocaleDateString()}</p>
                  {request.message && <p className="mt-3 rounded-xl bg-background/80 px-3 py-2 text-sm leading-relaxed text-muted-foreground">{request.message}</p>}
                </div>
              </div>
              {request.status === 'pending' && <div className="flex gap-2 sm:justify-end">
                <Button variant="outline" size="sm" disabled={actionId === request._id} onClick={() => reviewRequest(request._id, true)} className="border-brand-accent/30 text-brand-accent hover:bg-brand-accent/5"><Check aria-hidden="true" />{actionId === request._id ? 'Saving…' : 'Approve'}</Button>
                <Button variant="destructive" size="sm" disabled={actionId === request._id} onClick={() => reviewRequest(request._id, false)}><X aria-hidden="true" />Reject</Button>
              </div>}
            </div>;
          }) : <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">No organizer requests yet.</p>}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div>
            <CardTitle>All players</CardTitle>
            <CardDescription className="mt-1">{members.length} players from recorded bookings · showing {firstPlayer}–{lastPlayer}</CardDescription>
          </div>
          <CardAction><Pager page={currentPage - 1} pageCount={pageTotal} label={`Page ${currentPage} of ${pageTotal}`} name="players page" onPrev={() => setPage(currentPage - 1)} onNext={() => setPage(currentPage + 1)} /></CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
          <SearchInput label="Search players" placeholder="Search players" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} className="sm:max-w-md" />
          {loading ? <div role="status" aria-label="Loading players" className="space-y-2">{Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-3"><Skeleton className="h-10 w-10 shrink-0 rounded-full" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-1/5" /></div></div>)}</div> : members.length ? <DataTable headers={['Player', 'Bookings', 'Last visit']}>
            {pageMembers.map(member => (
              <TableRow key={member.playerId} className="hover:bg-brand-accent/5">
                <TableCell className="px-3"><div className="flex items-center gap-3"><span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-accent/10 text-xs font-semibold uppercase text-brand-accent">{member.name.slice(0, 2)}</span><span className="text-sm font-semibold text-foreground">{member.name}</span></div></TableCell>
                <TableCell className="px-3 font-display text-base font-bold tabular-nums text-foreground">{member.bookings}</TableCell>
                <TableCell className="px-3 text-sm tabular-nums text-muted-foreground">{member.lastVisit}</TableCell>
              </TableRow>
            ))}
          </DataTable> : <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">{bookings.data.length === 0 ? 'No recorded bookings yet.' : 'No players match this search.'}</p>}
        </CardContent>
      </Card>
    </Page>
  );
}
