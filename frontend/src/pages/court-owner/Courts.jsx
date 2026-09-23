import { Clock3, Home, MapPin, Pencil, Plus, Wrench } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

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

const statusTones = { Available: 'success', Booked: 'info', Maintenance: 'warning', Inactive: 'neutral' };

export default function CourtsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Facility"
        title="My Courts"
        description="Manage your facility details and every court in it."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><Plus size={16} /> Add a court</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total courts" value="4" icon={Home} trend="+1" trendLabel="this quarter" />
        <StatCard title="Available now" value="2" icon={Clock3} trendLabel="live status" />
        <StatCard title="Under maintenance" value="1" icon={Wrench} trendLabel="back Sep 08" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <CardTitle className="font-display text-xl text-foreground">{facility.name}</CardTitle>
              <CardDescription className="mt-1 flex items-center gap-1.5">
                <MapPin size={14} /> {facility.address} · {facility.city}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <StatusPill tone="success">{facility.status}</StatusPill>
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
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="font-display text-lg text-foreground">{court.name}</CardTitle>
                <StatusPill tone={statusTones[court.status]}>{court.status}</StatusPill>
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
    </Page>
  );
}
