import { ArrowUpRight, Building2, DollarSign, FileText, Trophy, Users, Zap } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const recentActivities = [
  { id: 1, user: 'Juan dela Cruz', action: 'Registered as Player', time: '10 mins ago', status: 'Success' },
  { id: 2, user: 'Maria Clara', action: 'Booked Court #3', time: '2 hours ago', status: 'Pending' },
  { id: 3, user: 'Smashville Arena', action: 'Listed 5 new courts', time: '1 day ago', status: 'Success' },
  { id: 4, user: 'Summer Cup 2026', action: 'Tournament published', time: '2 days ago', status: 'Success' },
];

const topCourts = [
  { name: 'North Field Arena', bookings: '184 bookings', revenue: '$18.4K', fill: 'bg-brand-accent' },
  { name: 'Skyline Sports Hub', bookings: '146 bookings', revenue: '$15.7K', fill: 'bg-[#1f8f3b]' },
  { name: 'Harbor Courts', bookings: '98 bookings', revenue: '$10.9K', fill: 'bg-[#7dc77f]' },
];

const segmentData = [
  { label: 'Players', value: 58, color: 'bg-brand-accent' },
  { label: 'Owners', value: 27, color: 'bg-[#1f8f3b]' },
  { label: 'Organizers', value: 15, color: 'bg-[#a7d69b]' },
];

export default function Dashboard() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Platform overview</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Dashboard</h1>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 rounded-full border-border bg-background px-4 text-sm font-medium">
            Export Report
          </Button>
          <Button size="sm" className="h-9 rounded-full bg-brand-accent px-4 text-sm font-medium text-white shadow-sm hover:bg-[#094d12]">
            Generate Insights
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Total Users" value="52,489" icon={Users} trend="+12%" trendLabel="vs last month" />
        <StatCard title="Total Courts" value="1,204" icon={Building2} trend="+5%" trendLabel="vs last month" />
        <StatCard title="Active Tournaments" value="45" icon={Trophy} trend="+2" trendLabel="new this week" />
        <StatCard title="Platform Revenue" value="$124.5K" icon={DollarSign} trend="+18%" trendLabel="vs last month" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.55fr_0.95fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="font-display text-xl text-foreground">Revenue overview</CardTitle>
                <CardDescription>Performance across the last seven days</CardDescription>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full bg-brand-accent/10 px-2.5 py-1.5 text-xs font-medium text-brand-accent">
                <ArrowUpRight size={14} />
                18.2% increase
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-border bg-muted/30 p-4">
                <p className="text-xs text-muted-foreground">Gross revenue</p>
                <p className="mt-2 text-2xl font-bold text-foreground">$75.4K</p>
              </div>
              <div className="rounded-2xl border border-border bg-muted/30 p-4">
                <p className="text-xs text-muted-foreground">Bookings fulfilled</p>
                <p className="mt-2 text-2xl font-bold text-foreground">2,481</p>
              </div>
              <div className="rounded-2xl border border-border bg-muted/30 p-4">
                <p className="text-xs text-muted-foreground">Conversion rate</p>
                <p className="mt-2 text-2xl font-bold text-foreground">6.8%</p>
              </div>
            </div>

            <div className="h-64 pb-2 pt-6">
              <div className="flex h-full items-end justify-between gap-2 border-b border-border/80">
                {[38, 56, 42, 72, 58, 84, 65].map((height, i) => (
                  <div key={i} className="group relative flex h-full w-full items-end rounded-t-sm bg-brand-accent/5 transition-colors hover:bg-brand-accent/10">
                    <div className="w-full rounded-t-sm bg-brand-accent transition-all duration-500" style={{ height: `${height}%` }} />
                    <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 rounded bg-gray-900 px-2 py-1 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100">
                      ${height}k
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
              <span>Sun</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="font-display text-xl text-foreground">Recent activity</CardTitle>
            <CardDescription>Latest platform actions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {recentActivities.map((activity) => (
              <div key={activity.id} className="flex items-start gap-3 rounded-2xl border border-border bg-muted/20 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent">
                  <UserIcon />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{activity.user}</p>
                  <p className="truncate text-xs text-muted-foreground">{activity.action}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-muted-foreground">{activity.time}</p>
                  <span className={`mt-2 inline-block h-2.5 w-2.5 rounded-full ${activity.status === 'Success' ? 'bg-green-500' : 'bg-amber-500'}`} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="font-display text-xl text-foreground">Top courts</CardTitle>
                <CardDescription>Best performing facilities this month</CardDescription>
              </div>
              <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">
                View all
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {topCourts.map((court) => (
              <div key={court.name} className="rounded-2xl border border-border bg-muted/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-foreground">{court.name}</p>
                    <p className="text-xs text-muted-foreground">{court.bookings}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-foreground">{court.revenue}</p>
                    <p className="text-[11px] text-muted-foreground">this month</p>
                  </div>
                </div>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full ${court.fill}`} style={{ width: '72%' }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="font-display text-xl text-foreground">Audience mix</CardTitle>
            <CardDescription>User segments this month</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {segmentData.map((segment) => (
              <div key={segment.label}>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="text-foreground">{segment.label}</span>
                  <span className="font-medium text-muted-foreground">{segment.value}%</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full ${segment.color}`} style={{ width: `${segment.value}%` }} />
                </div>
              </div>
            ))}

            <div className="rounded-2xl border border-brand-accent/20 bg-brand-accent/5 p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-brand-accent">
                  <Zap size={16} />
                  <span className="text-sm font-medium">Platform health</span>
                </div>
                <span className="rounded-full bg-green-100 px-2 py-1 text-[10px] font-semibold text-green-700">Stable</span>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">System uptime is strong and all critical services are operating within target thresholds.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function UserIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

const quickMetrics = [
  { label: 'Bookings', value: '2.8K', change: '+14%', icon: FileText },
  { label: 'Revenue', value: '$124.5K', change: '+18%', icon: DollarSign },
];

quickMetrics;