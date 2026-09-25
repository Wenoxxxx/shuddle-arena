import { Building2, MapPin, Plus, Star } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const courts = [
  { name: 'North Field Arena', owner: 'Maria Clara', location: 'Quezon City', courts: 8, rating: '4.9', status: 'Verified' },
  { name: 'Skyline Sports Hub', owner: 'Paolo Santos', location: 'Makati', courts: 6, rating: '4.7', status: 'Verified' },
  { name: 'Harbor Courts', owner: 'Jamie Lim', location: 'Pasig', courts: 4, rating: '4.5', status: 'Review' },
];

export default function CourtsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Facility directory"
        title="Courts"
        description="Review every registered badminton facility."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><Plus size={16} /> Add court</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Registered courts" value="1,204" icon={Building2} trend="+5%" trendLabel="this month" />
        <StatCard title="Verified facilities" value="982" icon={Building2} trend="+24" trendLabel="this week" />
        <StatCard title="Awaiting review" value="18" icon={Building2} trendLabel="needs attention" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {courts.map((court) => (
          <Card key={court.name} className="border-0 bg-card shadow-sm">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="font-display text-lg text-foreground">{court.name}</CardTitle>
                <StatusPill tone={court.status === 'Verified' ? 'success' : 'warning'}>{court.status}</StatusPill>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">Owner: {court.owner}</p>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin size={15} /> {court.location}</p>
              <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
                <span>{court.courts} courts</span>
                <span className="flex items-center gap-1 font-semibold text-foreground">
                  <Star size={14} className="fill-amber-400 text-amber-400" /> {court.rating}
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </Page>
  );
}
