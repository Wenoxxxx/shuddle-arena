import { Clock3, MapPin, Search, Star } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const filters = ['All', 'Standard', 'Tournament', 'VIP'];

const courts = [
  { facility: 'Northside Smash Arena', court: 'Court 01', meta: 'Standard · Quezon City', rate: 450, rating: '4.9', slots: '6 slots open today', status: 'Available' },
  { facility: 'Northside Smash Arena', court: 'Court 02', meta: 'Standard · Quezon City', rate: 450, rating: '4.8', slots: '4 slots open today', status: 'Available' },
  { facility: 'Skyline Sports Hub', court: 'Court A', meta: 'Tournament · Makati', rate: 800, rating: '4.7', slots: '2 slots open today', status: 'Available' },
  { facility: 'Harbor Courts', court: 'VIP 01', meta: 'VIP · Pasig', rate: 1200, rating: '4.9', slots: 'Fully booked today', status: 'Full' },
];

export default function BookCourtsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Play</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Book a Court</h1>
          <p className="mt-2 text-sm text-muted-foreground">Find an open court and lock in your session.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} />
          <input
            className="w-full rounded-full border border-border bg-muted/30 py-2 pl-9 pr-4 text-sm outline-none focus:border-brand-accent"
            placeholder="Search facility or area"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Courts near you" value="12" icon={MapPin} trendLabel="within 5 km" />
        <StatCard title="Open right now" value="7" icon={Clock3} trendLabel="book instantly" />
        <StatCard title="Top rated" value="4.9" icon={Star} trendLabel="Northside Smash Arena" />
      </div>

      <div className="flex flex-wrap gap-2">
        {filters.map((filter, index) => (
          <span
            key={filter}
            className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold ${
              index === 0 ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
            }`}
          >
            {filter}
          </span>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {courts.map((court) => (
          <Card key={`${court.facility}-${court.court}`} className="border-0 bg-card shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="font-display text-lg text-foreground">{court.court}</CardTitle>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${court.status === 'Available' ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}`}>
                  {court.status}
                </span>
              </div>
              <CardDescription>{court.facility}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">{court.meta}</p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Star size={13} className="fill-amber-400 text-amber-400" /> {court.rating} · {court.slots}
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
    </div>
  );
}
