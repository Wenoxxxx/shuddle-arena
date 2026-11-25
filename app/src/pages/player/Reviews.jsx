import { PenLine, Star } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';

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
    <Page>
      <PageHeader
        eyebrow="Community"
        title="Reviews"
        description="Rate the courts you play on and read your history."
      />

      <div className="grid grid-cols-2 gap-3 max-sm:[&>:last-child]:col-span-2 sm:grid-cols-3">
        <StatCard title="Reviews written" value="8" icon={Star} trend="+2" trendLabel="this month" />
        <StatCard title="Average given" value="4.7" icon={Star} trendLabel="across all courts" />
        <StatCard title="Helpful votes" value="21" icon={Star} trendLabel="from other players" />
      </div>

      <Card size="sm" className="bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="text-base font-semibold text-foreground">Rate your last session</CardTitle>
          <CardDescription>Court 01 · Northside Smash Arena · Today 18:00</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button key={star} type="button" aria-label={`Rate ${star} stars`} className="rounded-md p-2 transition-colors duration-150 hover:text-amber-500">
                <Star size={22} className="fill-amber-400 text-amber-400" />
              </button>
            ))}
          </div>
          <textarea
            rows={3}
            placeholder="How was the court, lighting, and facilities?"
            className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50"
          />
          <div className="flex justify-end">
            <Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]">
              <PenLine size={16} /> Submit review
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card size="sm" className="bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="text-base font-semibold text-foreground">My reviews</CardTitle>
          <CardDescription>What you have shared with the community.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {myReviews.map((review) => (
            <div key={`${review.court}-${review.date}`} className="rounded-lg border border-border bg-muted/20 p-3">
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
    </Page>
  );
}
