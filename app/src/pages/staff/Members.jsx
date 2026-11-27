import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Activity, CalendarPlus, Check, Clock3, UserPlus, Users, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Label } from '../../components/ui/label';
import { Skeleton } from '../../components/ui/skeleton';
import { Textarea } from '../../components/ui/textarea';
import { TableCell, TableRow } from '../../components/ui/table';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import DataTable from '../../components/shared/DataTable';
import FilterChips from '../../components/shared/FilterChips';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import VerificationStatus from '../../components/verification/VerificationStatus';
import InitialsAvatar from '../../components/profile/InitialsAvatar';
import { useApiQuery } from '../../hooks/use-api-query';
import { useConfirm } from '../../hooks/use-confirm';
import { apiRequest } from '../../lib/api';
import { sportLabel } from '../../lib/sports';

const requestTones = { pending: 'warning', approved: 'success', rejected: 'danger' };
const PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;
const dateFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' });
const shortDate = value => (value ? dateFormat.format(new Date(value)) : '—');

/** Staff view of arena players (derived from bookings) and the organizer-access review queue. */
export default function MembersPage() {
  const [requestConfirm, confirmDialog] = useConfirm();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [requestView, setRequestView] = useState(0);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [actionId, setActionId] = useState('');

  // Wait for typing to pause so each keystroke is not a request.
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(query.trim()); setPage(1); }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const members = useApiQuery(`/bookings/members?page=${page}&limit=${PAGE_SIZE}${search ? `&q=${encodeURIComponent(search)}` : ''}`);
  const totals = useApiQuery('/bookings/members?limit=1');
  const requests = useApiQuery('/organizer-requests?limit=100');

  const pending = requests.data.filter(request => request.status === 'pending');
  const resolved = requests.data.filter(request => request.status !== 'pending');
  const shownRequests = requestView === 0 ? pending : resolved;
  const total = members.meta?.total ?? 0;
  const pageTotal = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const first = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const last = Math.min(page * PAGE_SIZE, total);

  const review = async (request, approved, rejectReason = '') => {
    if (approved && !await requestConfirm({ title: `Approve ${request.playerName}?`, message: 'Grant this player access to create and manage tournaments for the requested sport.', confirmLabel: 'Approve request' })) return;
    setActionId(request._id);
    try {
      await apiRequest(`/organizer-requests/${request._id}`, {
        method: 'PATCH',
        body: { status: approved ? 'approved' : 'rejected', ...(rejectReason.trim() ? { reason: rejectReason.trim() } : {}) },
      });
      toast.success(approved ? `${request.playerName} can now run tournaments.` : `Request from ${request.playerName} rejected.`);
      setRejecting(null);
      requests.reload();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setActionId('');
    }
  };

  const openReject = request => { setReason(''); setRejecting(request); };

  return (
    <Page>
      {confirmDialog}
      <PageHeader
        title="Members"
        description="Players who book at the arena, and requests for organizer access."
        actions={<Button nativeButton={false} render={<Link to="/staff/schedule" state={{ newWalkIn: true }} />} className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><CalendarPlus size={16} aria-hidden="true" /> New walk-in</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {totals.loading || requests.loading ? [['Members', Users], ['Active members', Activity], ['Pending requests', Clock3]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
          <StatCard title="Members" value={totals.meta?.total ?? 0} icon={Users} accent="green" trendLabel="players with a booking" />
          <StatCard title="Active members" value={totals.meta?.active ?? 0} icon={Activity} accent="blue" trendLabel="visited in the last 30 days" />
          <StatCard title="Pending requests" value={pending.length} icon={UserPlus} accent="amber" trendLabel={pending.length ? 'needs review' : 'all clear'} />
        </>}
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader className="flex-col items-stretch gap-3 pb-4">
          <div>
            <CardTitle>Organizer requests</CardTitle>
            <CardDescription className="mt-1">Approving a request lets the player create and run tournaments.</CardDescription>
          </div>
          <FilterChips options={[`Pending (${pending.length})`, `Resolved (${resolved.length})`]} active={requestView} onChange={setRequestView} />
        </CardHeader>
        <CardContent className="space-y-3">
          {requests.error && <p role="alert" className="text-sm text-destructive">{requests.error}</p>}
          {requests.loading ? <div role="status" aria-label="Loading organizer requests" className="space-y-3">{Array.from({ length: 2 }, (_, index) => <div key={index} className="space-y-2 rounded-2xl border border-border p-4"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /><Skeleton className="h-3 w-full" /></div>)}</div>
            : shownRequests.length ? shownRequests.map(request => (
              <div key={request._id} className="grid gap-4 rounded-2xl border border-border bg-muted/20 p-4 transition-colors hover:border-brand-accent/40 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="flex min-w-0 items-start gap-3">
                  <InitialsAvatar name={request.playerName} className="size-10 text-xs" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words text-sm font-semibold text-foreground">{request.playerName}</p>
                      <StatusPill tone={requestTones[request.status] ?? 'neutral'}>{request.status}</StatusPill>
                      <StatusPill tone="neutral">{sportLabel(request.sport)}</StatusPill>
                      <VerificationStatus compact status={request.verificationStatus} tournamentPlayerId={request.tournamentPlayerId} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Submitted {shortDate(request.createdAt)}{request.resolvedAt && ` · ${request.status} ${shortDate(request.resolvedAt)}`}
                    </p>
                    {request.message && <p className="mt-3 rounded-xl bg-background/80 px-3 py-2 text-sm leading-relaxed text-muted-foreground">{request.message}</p>}
                    {request.rejectionReason && <p className="mt-2 text-xs text-muted-foreground">Reason given: {request.rejectionReason}</p>}
                  </div>
                </div>
                {request.status === 'pending' && <div className="flex gap-2 sm:justify-end">
                  <Button variant="outline" size="sm" disabled={actionId === request._id} onClick={() => review(request, true)} className="border-brand-accent/30 text-brand-accent hover:bg-brand-accent/5"><Check aria-hidden="true" />{actionId === request._id ? 'Saving…' : 'Approve'}</Button>
                  <Button variant="destructive" size="sm" disabled={actionId === request._id} onClick={() => openReject(request)}><X aria-hidden="true" />Reject</Button>
                </div>}
              </div>
            )) : <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">{requestView === 0 ? 'No requests waiting for review.' : 'No resolved requests yet.'}</p>}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div>
            <CardTitle>All members</CardTitle>
            <CardDescription className="mt-1">{total} {search ? 'matching' : ''} players · showing {first}–{last}</CardDescription>
          </div>
          <CardAction><Pager page={page - 1} pageCount={pageTotal} label={`Page ${page} of ${pageTotal}`} name="players page" onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} /></CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
          <SearchInput label="Search members" placeholder="Search by name" value={query} onChange={event => setQuery(event.target.value)} className="sm:max-w-md" />
          {members.error && <p role="alert" className="text-sm text-destructive">{members.error}</p>}
          {members.loading ? <div role="status" aria-label="Loading members" className="space-y-2">{Array.from({ length: 5 }, (_, index) => <div key={index} className="flex items-center gap-3"><Skeleton className="size-9 shrink-0 rounded-full" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-1/5" /></div></div>)}</div>
            : members.data.length ? <DataTable headers={['Player', 'Visits', 'Bookings', 'No-shows', 'Last visit', 'Next booking']}>
              {members.data.map(member => (
                <TableRow key={member.playerId} className="hover:bg-brand-accent/5">
                  <TableCell className="px-3"><div className="flex items-center gap-3"><InitialsAvatar name={member.name} className="size-9 text-xs" /><span className="text-sm font-semibold text-foreground">{member.name}</span></div></TableCell>
                  <TableCell className="px-3 font-display text-base font-bold tabular-nums text-foreground">{member.visits}</TableCell>
                  <TableCell className="px-3 text-sm tabular-nums text-muted-foreground">{member.bookings}</TableCell>
                  <TableCell className="px-3 text-sm tabular-nums">{member.noShows ? <StatusPill tone="danger">{member.noShows}</StatusPill> : <span className="text-muted-foreground">0</span>}</TableCell>
                  <TableCell className="px-3 text-sm tabular-nums text-muted-foreground">{shortDate(member.lastVisitAt)}</TableCell>
                  <TableCell className="px-3 text-sm tabular-nums text-muted-foreground">{shortDate(member.nextBookingAt)}</TableCell>
                </TableRow>
              ))}
            </DataTable> : <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">{search ? 'No members match this search.' : 'No player bookings yet.'}</p>}
        </CardContent>
      </Card>

      <Dialog open={Boolean(rejecting)} onOpenChange={open => { if (!open && !actionId) setRejecting(null); }}>
        <DialogContent className="max-w-md">
          {rejecting && <form onSubmit={event => { event.preventDefault(); review(rejecting, false, reason); }}>
            <DialogHeader>
              <DialogTitle>Reject request from {rejecting.playerName}?</DialogTitle>
              <DialogDescription>The player is notified and can send a new request later.</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <Label htmlFor="reject-reason">Reason (optional, shown to the player)</Label>
              <Textarea id="reject-reason" value={reason} maxLength={500} rows={3} onChange={event => setReason(event.target.value)} className="mt-2" />
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={Boolean(actionId)} onClick={() => setRejecting(null)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={Boolean(actionId)}>{actionId ? 'Rejecting…' : 'Reject request'}</Button>
            </DialogFooter>
          </form>}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
