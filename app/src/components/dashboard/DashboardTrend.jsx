import { useId, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ChevronDown } from 'lucide-react';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../ui/chart';
import { shiftDateKey } from '../../lib/calendar-date';
import DashboardChoices from './DashboardChoices';

const shortDate = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-PH', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const compact = new Intl.NumberFormat('en-PH', { notation: 'compact', maximumFractionDigits: 1 });
const formatDate = (date, formatter) => formatter.format(new Date(`${date}T00:00:00Z`));

/** Daily trend with total and peak. variant "bar" suits separate daily counts and adds a daily average. */
export default function DashboardTrend({ rows, from, to, metrics, ranges, defaultRange, variant = 'area' }) {
  const [metricKey, setMetric] = useState(metrics[0].key);
  const [range, setRange] = useState(defaultRange);
  const gradient = `dashboard-trend-${useId().replace(/[^a-z0-9_-]/gi, '')}`;
  const metric = metrics.find(item => item.key === metricKey);
  const first = range ? shiftDateKey(to, 1 - range) : from;
  const start = first > from ? first : from;
  const byDate = new Map(rows.map(row => [row.date, row]));
  const points = [];
  for (let date = start; date <= to; date = shiftDateKey(date, 1)) {
    points.push({ date, value: byDate.get(date)?.[metricKey] ?? 0 });
  }
  const Chart = variant === 'bar' ? BarChart : AreaChart;
  const total = points.reduce((sum, point) => sum + point.value, 0);
  const peak = points.reduce((max, point) => point.value > max.value ? point : max, { value: 0 });
  const config = { value: { label: metric.label, color: 'var(--arena-ink)' } };

  return (
    <div className="space-y-3">
      {(metrics.length > 1 || ranges) && <div className="flex flex-wrap items-center gap-2">
        {metrics.length > 1 && <DashboardChoices label="Trend metric" choices={metrics} value={metricKey} onChange={setMetric} />}
        {ranges && <DashboardChoices label="Date range" choices={ranges} value={range} onChange={setRange} />}
      </div>}
      <div className="dashboard-insight">
        <div className="flex flex-wrap items-end justify-between gap-2 px-3 pt-3">
          <div role="status">
            <div className="text-xs font-medium text-muted-foreground">{metric.label} · {formatDate(start, shortDate)} – {formatDate(to, shortDate)}</div>
            <div className="font-display text-[clamp(1.55rem,2.3vw,2.1rem)] leading-tight tabular-nums tracking-tight">{metric.format(total)}</div>
          </div>
          {peak.value > 0 && <p className="text-xs text-muted-foreground">{variant === 'bar' && <>Average <strong className="font-medium text-foreground">{metric.format(total / points.length)}</strong> a day · </>}Peak {formatDate(peak.date, shortDate)} · <strong className="font-medium text-foreground">{metric.format(peak.value)}</strong></p>}
        </div>
        <ChartContainer config={config} className="aspect-auto h-44 w-full min-w-0 sm:h-48">
          <Chart accessibilityLayer data={points} margin={{ top: 13, right: 14, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.27} />
                <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" minTickGap={20} tickMargin={8} tickLine={false} axisLine={false} tickFormatter={date => formatDate(date, shortDate)} />
            <YAxis width={37} tickCount={4} allowDecimals={metric.decimals ?? false} domain={[0, max => Math.max(1, max)]}
              tickLine={false} axisLine={false} tickFormatter={value => compact.format(value)} />
            <ChartTooltip content={<ChartTooltipContent labelFormatter={date => formatDate(date, fullDate)}
              formatter={value => <span className="tabular-nums">{metric.format(value)}</span>} />} />
            {variant === 'bar' ? <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={true} />
              : <Area type="monotone" dataKey="value" stroke="var(--color-value)" strokeWidth={2} fill={`url(#${gradient})`}
              dot={points.length === 1} activeDot={{ r: 4 }} isAnimationActive={true} />}
          </Chart>
        </ChartContainer>
      </div>
      <details className="dashboard-chart-details group">
        <summary><ChevronDown size={14} aria-hidden="true" /> Daily values</summary>
        <div className="max-h-52 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0"><tr><th scope="col" className="px-3 py-2 text-left">Date</th><th scope="col" className="px-3 py-2 text-right">{metric.label}</th></tr></thead>
            <tbody className="divide-y divide-border">
              {points.slice().reverse().map(point => (
                <tr key={point.date}><th scope="row" className="px-3 py-1.5 text-left font-normal">{formatDate(point.date, fullDate)}</th>
                  <td className="px-3 py-1.5 text-right tabular-nums">{metric.format(point.value)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
