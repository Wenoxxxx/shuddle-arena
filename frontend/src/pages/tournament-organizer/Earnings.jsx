import { ArrowUpRight, BadgeDollarSign, Download, FileText, Wallet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const weeklyRevenue = [
  { day: 'Mon', value: 38 },
  { day: 'Tue', value: 52 },
  { day: 'Wed', value: 46 },
  { day: 'Thu', value: 70 },
  { day: 'Fri', value: 64 },
  { day: 'Sat', value: 90 },
  { day: 'Sun', value: 58 },
];

const eventRevenue = [
  { label: 'Metro Open 2026', detail: '32 entries × ₱750', amount: '₱24,000', tone: 'success' },
  { label: 'Northside Doubles Cup', detail: '18 entries × ₱1,200', amount: '₱21,600', tone: 'info' },
  { label: 'Junior Smash Series', detail: '12 entries × ₱500', amount: '₱6,000', tone: 'warning' },
];

export default function EarningsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Finance"
        title="Earnings"
        description="Registration revenue and analytics per event."
        actions={<><Button variant="outline" className="w-fit"><Download size={16} /> Export</Button><Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><FileText size={16} /> Generate report</Button></>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total registration revenue" value="₱51,600" icon={BadgeDollarSign} trend="+18%" trendLabel="vs last event" />
        <StatCard title="Collected this week" value="₱19,200" icon={Wallet} trend="+11%" trendLabel="vs last week" />
        <StatCard title="Outstanding fees" value="₱4,800" icon={FileText} trendLabel="9 unpaid entries" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Revenue this week</CardTitle>
            <CardDescription>Registration fees collected daily.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-end justify-between gap-2 border-b border-border pb-4 pt-6">
              {weeklyRevenue.map((bar) => (
                <div key={bar.day} className="flex h-40 flex-1 flex-col items-center gap-2">
                  <div className="flex h-full w-full items-end rounded-t-sm bg-brand-accent/5">
                    <div className="w-full rounded-t-sm bg-brand-accent" style={{ height: `${bar.value}%` }} />
                  </div>
                  <span className="text-[10px] font-medium text-muted-foreground">{bar.day}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-2 text-sm text-brand-accent">
              <ArrowUpRight size={16} /><span>18.2% growth this week</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Revenue by event</CardTitle>
            <CardDescription>Where registration income comes from.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {eventRevenue.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/20 p-4">
                <div>
                  <p className="text-sm font-semibold text-foreground">{row.label}</p>
                  <p className="text-xs text-muted-foreground">{row.detail}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-foreground">{row.amount}</p>
                  <StatusPill tone={row.tone} className="mt-1 inline-block">Collected</StatusPill>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
