import { Clock3, Home, MapPin, Pencil, Plus, Wrench } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const facility = {
  name: 'Northside Smash Arena',
  address: '48 Court Avenue',
  city: 'Quezon City',
  amenities: ['Parking', 'Locker rooms', 'Pro shop', 'Cafeteria'],
  status: 'Active',
};

const courts = [
  { name: 'Court 01', courtNumber: '01', type: 'Standard', hourlyRate: 450, status: 'Available', statusNote: 'Open for walk-ins' },
  { name: 'Court 02', courtNumber: '02', type: 'Standard', hourlyRate: 450, status: 'Booked', statusNote: 'Booked until 6:00 PM' },
  { name: 'Court 03', courtNumber: '03', type: 'Tournament', hourlyRate: 800, status: 'Available', statusNote: 'Tournament-grade flooring' },
  { name: 'Court 04', courtNumber: '04', type: 'VIP', hourlyRate: 1200, status: 'Maintenance', statusNote: 'Net replacement until Sep 08' },
];

const statusStyles = {
  Available: 'bg-green-100 text-green-700',
  Booked: 'bg-blue-100 text-blue-700',
  Maintenance: 'bg-amber-100 text-amber-700',
  Inactive: 'bg-gray-200 text-gray-600',
};

export default function CourtsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Facility</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">My Courts</h1>
          <p className="mt-2 text-sm text-muted-foreground">Manage your facility details and every court in it.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <Plus size={16} /> Add a court
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total courts" value="4" icon={Home} trend="+1" trendLabel="this quarter" />
        <StatCard title="Available now" value="2" icon={Clock3} trendLabel="live status" />
        <StatCard title="Under maintenance" value="1" icon={Wrench} trendLabel="back Sep 08" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="font-display text-xl text-foreground">{facility.name}</CardTitle>
              <CardDescription className="mt-1 flex items-center gap-1.5">
                <MapPin size={14} /> {facility.address} · {facility.city}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-green-100 px-2.5 py-1 text-[10px] font-semibold text-green-700">{facility.status}</span>
              <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">
                <Pencil size={14} /> Edit facility
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {facility.amenities.map((amenity) => (
              <span key={amenity} className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                {amenity}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {courts.map((court) => (
          <Card key={court.name} className="border-0 bg-card shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="font-display text-lg text-foreground">{court.name}</CardTitle>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[court.status]}`}>
                  {court.status}
                </span>
              </div>
              <CardDescription>
                {court.type} · No. {court.courtNumber}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">{court.statusNote}</p>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <span className="text-sm font-bold text-foreground">₱{court.hourlyRate}<span className="text-xs font-normal text-muted-foreground">/hr</span></span>
                <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Edit</Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
