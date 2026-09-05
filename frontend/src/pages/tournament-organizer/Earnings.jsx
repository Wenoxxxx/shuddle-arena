import { ArrowUpRight, BadgeDollarSign, Download, FileText, Wallet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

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
  { label: 'Metro Open 2026', detail: '32 entries × ₱750', amount: '₱24,000', style: 'bg-green-100 text-green-700' },
  { label: 'Northside Doubles Cup', detail: '18 entries × ₱1,200', amount: '₱21,600', style: 'bg-blue-100 text-blue-700' },
  { label: 'Junior Smash Series', detail: '12 entries × ₱500', amount: '₱6,000', style: 'bg-amber-100 text-amber-700' },
];

export default function EarningsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Finance</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Earnings</h1>
          <p className="mt-2 text-sm text-muted-foreground">Registration revenue and analytics per event.</p>
        </div>
        <div className="flex w-fit gap-2">
          <Button variant="outline" className="w-fit"><Download size={16} /> Export</Button>
          <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><FileText size={16} /> Generate report</Button>
        </div>
      </div>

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
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${row.style}`}>
                    Collected
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
