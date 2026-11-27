import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { TableCell, TableRow } from '../../components/ui/table';
import DataTable from '../../components/shared/DataTable';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { formatArenaTime } from '../../lib/calendar-date';

const PAGE_SIZE = 10;
const paymentTone = { unpaid: 'neutral', pending: 'warning', paid: 'success', refunded: 'neutral', partially_refunded: 'neutral' };
const day = value => new Date(value).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' });

/** Cancelled bookings on every date with the reason given, latest booking date first. */
export function CancellationsBoard() {
  const [page, setPage] = useState(1);
  const bookings = useApiQuery(`/bookings?status=cancelled&page=${page}&limit=${PAGE_SIZE}`);
  const total = bookings.meta?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-baseline gap-2">Cancellations <span className="font-display text-base font-medium tabular-nums text-muted-foreground">{total}</span></CardTitle>
        <CardDescription>Cancelled bookings and the reason given. Latest booking date first.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {bookings.error ? <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{bookings.error}<Button size="sm" variant="outline" onClick={bookings.reload}>Retry</Button></p>
          : bookings.loading ? <Skeleton role="status" aria-label="Loading cancellations" className="h-48 w-full" />
          : bookings.data.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No cancelled bookings.</p>
          : <DataTable headers={['Player', 'Court', 'Date & time', 'Payment', 'Reason']} minWidth={760}>
            {bookings.data.map(booking => <TableRow key={booking._id}>
              <TableCell className="px-3 text-sm font-semibold">{booking.playerName}</TableCell>
              <TableCell className="px-3 text-sm text-muted-foreground">{booking.courtName}</TableCell>
              <TableCell className="px-3 text-sm tabular-nums">{day(booking.startAt)}<span className="block text-xs text-muted-foreground">{formatArenaTime(booking.startAt)}–{formatArenaTime(booking.endAt)}</span></TableCell>
              <TableCell className="px-3"><StatusPill tone={paymentTone[booking.paymentStatus]} className="capitalize">{String(booking.paymentStatus).replaceAll('_', ' ')}</StatusPill></TableCell>
              <TableCell className="max-w-sm min-w-48 px-3 text-sm whitespace-pre-wrap break-words">{booking.cancellationReason || 'No reason recorded'}</TableCell>
            </TableRow>)}
          </DataTable>}
        <div className="flex justify-end"><Pager page={page - 1} pageCount={pages} label={`Page ${page} of ${pages}`} name="cancellations page" onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} /></div>
      </CardContent>
    </Card>
  );
}
