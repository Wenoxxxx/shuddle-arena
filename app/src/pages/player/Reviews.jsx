import { useState } from 'react';
import { Star } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Label } from '../../components/ui/label';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import { useApiQuery } from '../../hooks/use-api-query';
import { useConfirm } from '../../hooks/use-confirm';
import { apiRequest } from '../../lib/api';

const PAGE_SIZE = 20;
const date = value => new Date(value).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' });
const emptyForm = { bookingId: '', rating: 0, comment: '' };

export default function ReviewsPage() {
  const [page, setPage] = useState(0);
  const [bookingPage, setBookingPage] = useState(0);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  const bookings = useApiQuery(`/reviews/bookings?page=${bookingPage + 1}&limit=${PAGE_SIZE}`);
  const reviews = useApiQuery(`/reviews/mine?page=${page + 1}&limit=${PAGE_SIZE}`);

  const courtName = record => record.courtName || `Court #${String(record.courtId).slice(-6)}`;
  const options = bookings.data.map(booking => ({
    value: booking._id,
    label: `${courtName(booking)} · ${date(booking.startAt)}`,
  }));
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));

  function resetForm() {
    setEditing(null);
    setForm(emptyForm);
  }

  async function submit(event) {
    event.preventDefault();
    if (saving || !form.rating || !form.bookingId) return;
    if (!await requestConfirm(editing
      ? { title: 'Save review changes?', message: 'Update the rating and comment on your published court review.', confirmLabel: 'Save review' }
      : { title: 'Publish this review?', message: 'Your court rating and comment will be visible to other players.', confirmLabel: 'Publish review' })) return;
    setSaving(true);
    const body = { rating: form.rating, ...(form.comment.trim() ? { comment: form.comment.trim() } : {}) };
    try {
      if (editing) await apiRequest(`/reviews/${encodeURIComponent(editing._id)}`, { method: 'PATCH', body });
      else await apiRequest('/reviews', { method: 'POST', body: { ...body, bookingId: form.bookingId } });
      toast.success(editing ? 'Review updated' : 'Review published');
      resetForm();
      if (!editing) {
        if (bookingPage) setBookingPage(0);
        else bookings.reload();
      }
      if (editing || page === 0) reviews.reload();
      else setPage(0);
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page>
      {confirmDialog}
      <PageHeader eyebrow="Community" title="Reviews" description="Rate completed court bookings and manage your reviews." />
      {bookings.error && <p role="alert" className="text-sm text-destructive">{bookings.error} <Button size="sm" variant="outline" onClick={bookings.reload}>Retry bookings</Button></p>}
      <Card>
        <CardHeader>
          <CardTitle>{editing ? `Edit review for ${courtName(editing)}` : 'Review a completed booking'}</CardTitle>
        </CardHeader>
        <CardContent>
          {editing || options.length ? (
            <form className="space-y-3" onSubmit={submit}>
              {!editing && <FormSelect label="Completed booking" value={form.bookingId} onValueChange={value => update('bookingId', value)}
                options={[{ value: '', label: 'Choose a booking' }, ...options]} disabled={saving} />}
              {!editing && bookings.meta?.total > PAGE_SIZE && <Pager page={bookingPage} pageCount={Math.ceil(bookings.meta.total / PAGE_SIZE)}
                onPrev={() => { setBookingPage(value => value - 1); update('bookingId', ''); }}
                onNext={() => { setBookingPage(value => value + 1); update('bookingId', ''); }} name="completed bookings page" />}
              <div role="group" aria-label="Court rating" className="flex gap-1">
                {[1, 2, 3, 4, 5].map(rating => (
                  <Button key={rating} type="button" variant="ghost" size="icon" aria-label={`Rate ${rating} ${rating === 1 ? 'star' : 'stars'}`}
                    aria-pressed={form.rating === rating} disabled={saving} onClick={() => update('rating', rating)}>
                    <Star aria-hidden="true" className={rating <= form.rating ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground'} />
                  </Button>
                ))}
              </div>
              <Label className="grid gap-2">
                Comment (optional)
                <textarea rows={3} maxLength={2000} value={form.comment} onChange={event => update('comment', event.target.value)}
                  disabled={saving} className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm" />
              </Label>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saving || !form.bookingId || !form.rating}>{editing ? 'Save review' : 'Submit review'}</Button>
                {editing && <Button type="button" variant="outline" disabled={saving} onClick={resetForm}>Cancel edit</Button>}
              </div>
            </form>
          ) : <p className="text-sm text-muted-foreground">{bookings.loading || reviews.loading ? 'Loading completed bookings…' : 'You have no completed bookings available to review.'}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>My reviews</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {reviews.error && <p role="alert" className="text-sm text-destructive">{reviews.error} <Button size="sm" variant="outline" onClick={reviews.reload}>Retry reviews</Button></p>}
          {!reviews.loading && !reviews.error && reviews.data.length === 0 && <p className="text-sm text-muted-foreground">You haven’t published any reviews.</p>}
          {reviews.data.map(review => (
            <div key={review._id} className="rounded-lg border border-border bg-muted/20 p-3">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <p className="font-semibold">{courtName(review)}</p>
                <p className="flex items-center gap-1"><Star aria-hidden="true" size={15} className="fill-amber-400 text-amber-500" />{review.rating} / 5</p>
              </div>
              {review.comment && <p className="mt-2 break-words text-sm text-muted-foreground">{review.comment}</p>}
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{date(review.createdAt)}</p>
                <Button type="button" variant="link" size="sm" disabled={saving} onClick={() => {
                  setEditing(review);
                  setForm({ bookingId: review.bookingId, rating: review.rating, comment: review.comment ?? '' });
                }}>Edit review</Button>
              </div>
            </div>
          ))}
          {reviews.meta?.total > PAGE_SIZE && <Pager page={page} pageCount={Math.ceil(reviews.meta.total / PAGE_SIZE)}
            onPrev={() => setPage(value => value - 1)} onNext={() => setPage(value => value + 1)} name="reviews page" />}
        </CardContent>
      </Card>
    </Page>
  );
}
