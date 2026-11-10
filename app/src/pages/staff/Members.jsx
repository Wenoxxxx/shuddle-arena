import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, Clock3, UserPlus, UserRound, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DataTable from '../../components/shared/DataTable';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { apiRequest } from '../../lib/api';

const requestTones = { pending: 'warning', approved: 'success', rejected: 'danger' };

export default function MembersPage() {
  return <MembersBoard />;
}

function MembersBoard() {
  const [requests, setRequests] = useState(null);
  const [requestsError, setRequestsError] = useState('');
  const [actionId, setActionId] = useState('');
  const [query, setQuery] = useState('');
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
    setActionId(id);
    try {
      await apiRequest(`/organizer-requests/${id}`, { method: 'PATCH', body: { status: approved ? 'approved' : 'rejected' } });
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
          <div><CardTitle>Organizer requests</CardTitle><p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{pending.length} pending</p></div>
        </CardHeader>
        <CardContent className="space-y-3">
          {requests === null ? <div role="status" aria-label="Loading organizer requests" className="space-y-3">{Array.from({ length: 2 }, (_, index) => <div key={index} className="rounded-2xl border border-border p-4"><div className="space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /><Skeleton className="h-3 w-full" /></div></div>)}</div> : requests.length ? requests.map(request => (
            <div key={request._id} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 transition-colors hover:border-brand-accent/40 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{names.get(String(request.playerId)) ?? `Player ${String(request.playerId).slice(-6)}`}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{new Date(request.createdAt).toLocaleDateString()}</p>
                {request.message && <p className="mt-1.5 text-sm text-muted-foreground">{request.message}</p>}
              </div>
              <StatusPill tone={requestTones[request.status] ?? 'neutral'}>{request.status}</StatusPill>
              {request.status === 'pending' && (
                <div className="flex w-fit gap-3">
                  <Button variant="link" size="sm" disabled={actionId === request._id} onClick={() => reviewRequest(request._id, true)} className="h-auto p-0 text-brand-accent">{actionId === request._id ? 'Saving…' : 'Approve'}</Button>
                  <Button variant="link" size="sm" disabled={actionId === request._id} onClick={() => reviewRequest(request._id, false)} className="h-auto p-0 text-destructive">Reject</Button>
                </div>
              )}
            </div>
          )) : <p className="py-6 text-center text-sm text-muted-foreground">No organizer requests.</p>}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader className="flex-col items-stretch gap-3 pb-4">
          <div><CardTitle>All players</CardTitle><p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{members.length} players · from bookings</p></div>
          <label className="relative block max-w-md"><span className="sr-only">Search players</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search players" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20" /></label>
        </CardHeader>
        <CardContent>
          {loading ? <div role="status" aria-label="Loading players" className="space-y-2">{Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-3"><Skeleton className="h-10 w-10 shrink-0 rounded-full" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-1/5" /></div></div>)}</div> : members.length ? <DataTable headers={['Player', 'Bookings', 'Last visit']}>
            {members.map(member => (
              <tr key={member.playerId} className="transition-colors hover:bg-brand-accent/5">
                <td className="px-3 py-3 text-sm font-semibold text-foreground">{member.name}</td>
                <td className="px-3 py-3 font-display text-base font-bold tabular-nums text-foreground">{member.bookings}</td>
                <td className="px-3 py-3 text-sm tabular-nums text-muted-foreground">{member.lastVisit}</td>
              </tr>
            ))}
          </DataTable> : <p className="py-8 text-center text-sm text-muted-foreground">{bookings.data.length === 0 ? 'No recorded bookings yet.' : 'No players match this search.'}</p>}
        </CardContent>
      </Card>
    </Page>
  );
}
