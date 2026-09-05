import { PenLine, Star } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const myReviews = [
  { court: 'Court 01 · Northside Smash Arena', rating: 5, comment: 'Perfect grip and lighting. Best court in the area.', date: 'Sep 03, 2026' },
  { court: 'Court A · Skyline Sports Hub', rating: 4, comment: 'Great tournament setup, parking gets tight on weekends.', date: 'Aug 27, 2026' },
];

function Stars({ value }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={15}
          className={star <= value ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}
        />
      ))}
    </div>
  );
}

export default function ReviewsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Feedback</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Reviews</h1>
          <p className="mt-2 text-sm text-muted-foreground">Rate the courts you play on and read your history.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Reviews written" value="8" icon={Star} trend="+2" trendLabel="this month" />
        <StatCard title="Average given" value="4.7" icon={Star} trendLabel="across all courts" />
        <StatCard title="Helpful votes" value="21" icon={Star} trendLabel="from other players" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Rate your last session</CardTitle>
          <CardDescription>Court 01 · Northside Smash Arena · Today 18:00</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-1.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <button key={star} type="button" aria-label={`Rate ${star} stars`} className="rounded-md p-1 transition-transform hover:scale-110">
                <Star size={26} className={star <= 5 ? 'fill-amber-400 text-amber-400' : 'text-gray-300'} />
              </button>
            ))}
          </div>
          <textarea
            rows={3}
            placeholder="How was the court, lighting, and facilities?"
            className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm text-brand-text placeholder:text-gray-400 focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
          />
          <div className="flex justify-end">
            <Button className="bg-brand-accent text-white hover:bg-[#094d12]">
              <PenLine size={16} /> Submit review
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">My reviews</CardTitle>
          <CardDescription>What you have shared with the community.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {myReviews.map((review) => (
            <div key={`${review.court}-${review.date}`} className="rounded-2xl border border-border bg-muted/20 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-semibold text-foreground">{review.court}</p>
                <Stars value={review.rating} />
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{review.comment}</p>
              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs text-muted-foreground">{review.date}</p>
                <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Edit</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
