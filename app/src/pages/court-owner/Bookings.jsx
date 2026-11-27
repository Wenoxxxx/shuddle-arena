import { useState } from 'react';
import { CalendarDays, CalendarRange, Clock, ListChecks } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { FormSelect } from '../../components/ui/FormSelect';
import { Badge } from '../../components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { TableCell, TableRow } from '../../components/ui/table';
import { Skeleton } from '../../components/ui/skeleton';
import SearchInput from '../../components/shared/SearchInput';
import DatePicker from '../../components/shared/DatePicker';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import DataTable from '../../components/shared/DataTable';
import { useApiQuery } from '../../hooks/use-api-query';
import { dateKey } from '../../lib/calendar-date';

const PAGE_SIZE = 10;
const statusOptions = ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'].map(value => ({ value, label: value.replaceAll('_', ' ') }));
const paymentOptions = ['unpaid', 'pending', 'paid', 'refunded', 'partially_refunded'].map(value => ({ value, label: value.replaceAll('_', ' ') }));
const statusTone = { pending: 'warning', confirmed: 'info', checked_in: 'success', completed: 'neutral', cancelled: 'neutral', no_show: 'danger' };
const paymentTone = { unpaid: 'danger', pending: 'warning', paid: 'success', refunded: 'neutral', partially_refunded: 'neutral' };
const time = value => new Date(value).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });

export default function BookingsPage() {
  const [page, setPage] = useState(1);
  const [date, setDate] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [payment, setPayment] = useState('all');
  const today = dateKey(new Date());
  const bookings = useApiQuery(`/bookings?page=${page}&limit=${PAGE_SIZE}${date ? `&date=${date}` : ''}`);
  const summary = useApiQuery(`/bookings/summary?month=${today.slice(0, 7)}`);

  const total = bookings.meta?.total ?? 0;
  const pageTotal = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visible = bookings.data.filter(booking => (status === 'all' || booking.status === status)
    && (payment === 'all' || booking.paymentStatus === payment)
    && `${booking.playerName} ${booking.courtName}`.toLowerCase().includes(query.trim().toLowerCase()));
  const todaySummary = summary.data.find(day => day.date === today);
  const monthBookings = summary.data.reduce((sum, day) => sum + day.bookings, 0);
  const monthHours = Math.round(summary.data.reduce((sum, day) => sum + day.bookedMinutes, 0) / 6) / 10;
  const pickDate = value => { setDate(value ?? ''); setPage(1); };
  const statsLoading = summary.loading || (bookings.loading && !bookings.meta);

  return <Page>
    <PageHeader title="Bookings" description="Review every reservation across your courts. Staff handle confirmations and check-ins." />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {statsLoading ? [['Total bookings', ListChecks], ['Today', CalendarDays], ['This month', CalendarRange], ['Booked hours this month', Clock]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
        <StatCard title={date ? 'Bookings on date' : 'Total bookings'} value={total.toLocaleString()} icon={ListChecks} accent="green" />
        <StatCard title="Today" value={(todaySummary?.bookings ?? 0).toLocaleString()} icon={CalendarDays} accent="blue" trendLabel="active bookings" />
        <StatCard title="This month" value={monthBookings.toLocaleString()} icon={CalendarRange} accent="purple" trendLabel="active bookings" />
        <StatCard title="Booked hours this month" value={monthHours.toLocaleString()} icon={Clock} accent="teal" />
      </>}
    </div>
    {(bookings.error || summary.error) && <p role="alert" className="text-sm text-destructive">{bookings.error || summary.error}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Booking directory</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">{date ? `Bookings on ${date}, in start order.` : 'Newest bookings first.'} <Badge variant="secondary" className="tabular-nums">{total.toLocaleString()} bookings</Badge></CardDescription>
        <CardAction><Pager page={page - 1} pageCount={pageTotal} label={`Page ${page} of ${pageTotal}`} name="bookings page" onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} /></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput label="Search bookings on this page" placeholder="Search this page…" type="search" value={query} onChange={event => setQuery(event.target.value)} className="flex-1 basis-48 sm:max-w-xs" />
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <div className="w-40"><DatePicker id="booking-date" value={date} onChange={pickDate} placeholder="Any date" /></div>
            {date && <Button variant="ghost" size="sm" onClick={() => pickDate('')}>Clear date</Button>}
            <div className="w-36"><FormSelect label="Filter bookings on this page by status" value={status} onValueChange={setStatus} options={[{ value: 'all', label: 'All statuses' }, ...statusOptions]} /></div>
            <div className="w-40"><FormSelect label="Filter bookings on this page by payment" value={payment} onValueChange={setPayment} options={[{ value: 'all', label: 'All payments' }, ...paymentOptions]} /></div>
          </div>
        </div>
        <DataTable headers={['Player', 'Court', 'Date & time', 'Status', 'Payment', { label: 'Amount', align: 'right' }]} minWidth={760}>
          {bookings.loading ? Array.from({ length: PAGE_SIZE }, (_, index) => <TableRow key={index} aria-hidden="true" className="hover:bg-transparent">
            <TableCell className="px-3"><div className="flex items-center gap-3"><Skeleton className="size-9 rounded-full" /><Skeleton className="h-4 w-32" /></div></TableCell>
            <TableCell className="px-3"><Skeleton className="h-3 w-16" /></TableCell><TableCell className="px-3"><Skeleton className="h-3 w-28" /></TableCell><TableCell className="px-3"><Skeleton className="h-6 w-20 rounded-full" /></TableCell><TableCell className="px-3"><Skeleton className="h-6 w-16 rounded-full" /></TableCell><TableCell className="px-3"><Skeleton className="ml-auto h-3 w-14" /></TableCell>
          </TableRow>) : visible.map(booking => <TableRow key={booking._id} className="hover:bg-brand-accent/5">
            <TableCell className="px-3"><div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-accent/10 text-xs font-semibold uppercase text-brand-accent">{String(booking.playerName).slice(0, 2)}</span>
              <div className="min-w-0"><p className="text-sm font-semibold text-card-foreground">{booking.playerName}</p>{booking.guestName && <p className="text-xs text-muted-foreground">Walk-in guest</p>}</div>
            </div></TableCell>
            <TableCell className="px-3 text-sm text-muted-foreground">{booking.courtName}</TableCell>
            <TableCell className="px-3 text-sm tabular-nums"><time dateTime={booking.startAt}>{new Date(booking.startAt).toLocaleDateString()}</time><span className="block text-xs text-muted-foreground">{time(booking.startAt)}–{time(booking.endAt)}</span></TableCell>
            <TableCell className="px-3"><StatusPill tone={statusTone[booking.status] ?? 'neutral'} className="capitalize">{booking.status.replaceAll('_', ' ')}</StatusPill>{booking.cancellationReason && <p className="mt-1 max-w-56 text-xs whitespace-normal break-words text-muted-foreground">Reason: {booking.cancellationReason}</p>}</TableCell>
            <TableCell className="px-3"><StatusPill tone={paymentTone[booking.paymentStatus] ?? 'neutral'} className="capitalize">{String(booking.paymentStatus).replaceAll('_', ' ')}</StatusPill>{booking.status === 'cancelled' && booking.paymentStatus === 'paid' && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Refund due</p>}</TableCell>
            <TableCell className="px-3 text-right text-sm tabular-nums">{booking.amount == null ? '—' : `₱${Number(booking.amount).toLocaleString()}`}</TableCell>
          </TableRow>)}
        </DataTable>
        {!bookings.loading && visible.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{bookings.data.length === 0 ? (date ? 'No bookings on this date.' : 'No bookings yet.') : 'No bookings match filters on this page.'}</p>}
      </CardContent>
    </Card>
  </Page>;
}
