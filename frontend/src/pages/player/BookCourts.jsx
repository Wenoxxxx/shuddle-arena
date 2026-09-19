import { Clock3, MapPin, Star } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import SearchInput from '../../components/shared/SearchInput';
import FilterChips from '../../components/shared/FilterChips';

const courts = [
  { facility: 'Northside Smash Arena', court: 'Court 01', meta: 'Standard · Quezon City', rate: 450, rating: '4.9', slots: '6 slots open today', status: 'Available' },
  { facility: 'Northside Smash Arena', court: 'Court 02', meta: 'Standard · Quezon City', rate: 450, rating: '4.8', slots: '4 slots open today', status: 'Available' },
  { facility: 'Skyline Sports Hub', court: 'Court A', meta: 'Tournament · Makati', rate: 800, rating: '4.7', slots: '2 slots open today', status: 'Available' },
  { facility: 'Harbor Courts', court: 'VIP 01', meta: 'VIP · Pasig', rate: 1200, rating: '4.9', slots: 'Fully booked today', status: 'Full' },
];

export default function BookCourtsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Play"
        title="Book a Court"
        description="Find an open court and lock in your session."
        actions={<SearchInput placeholder="Search facility or area" className="sm:w-64" />}
      />

      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Courts near you" value="12" icon={MapPin} trendLabel="within 5 km" />
        <StatCard title="Open right now" value="7" icon={Clock3} trendLabel="book instantly" />
        <StatCard title="Top rated" value="4.9" icon={Star} trendLabel="Northside Smash Arena" />
      </div>

      <FilterChips options={['All', 'Standard', 'Tournament', 'VIP']} />

      <div className="grid gap-3.5 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {courts.map((court) => (
          <Card key={`${court.facility}-${court.court}`} className="border-0 bg-card shadow-sm transition-shadow duration-150 hover:shadow-md">
            <CardHeader className="p-4 pb-2 sm:p-5 sm:pb-2">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="font-display text-base sm:text-lg text-foreground">{court.court}</CardTitle>
                <StatusPill tone={court.status === 'Available' ? 'success' : 'neutral'} className="shrink-0 text-[11px]">{court.status}</StatusPill>
              </div>
              <CardDescription className="text-xs sm:text-sm">{court.facility}</CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0 space-y-3">
              <p className="text-xs text-muted-foreground">{court.meta}</p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Star size={13} className="fill-amber-400 text-amber-400 shrink-0" /> {court.rating} · {court.slots}
              </p>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <span className="text-sm font-bold text-foreground">₱{court.rate}<span className="text-xs font-normal text-muted-foreground">/hr</span></span>
                <Button size="sm" className="h-8 rounded-full bg-brand-accent px-3 text-xs font-semibold text-white hover:bg-[#094d12]" disabled={court.status !== 'Available'}>
                  Book
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </Page>
  );
}
