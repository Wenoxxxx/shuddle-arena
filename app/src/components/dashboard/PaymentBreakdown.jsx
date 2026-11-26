import { CircleAlert, CircleCheck, Clock3, RotateCcw, Undo2 } from 'lucide-react';

// Fixed order and color per status, so a month without one status never recolors the others.
const STATUSES = [
  { status: 'paid', icon: CircleCheck },
  { status: 'pending', icon: Clock3 },
  { status: 'unpaid', icon: CircleAlert },
  { status: 'refunded', icon: RotateCcw },
  { status: 'partially_refunded', icon: Undo2 },
];
const color = status => `var(--payment-${status.replaceAll('_', '-')})`;
const shareText = (amount, total) => {
  const percent = total ? amount / total * 100 : 0;
  // Rounding must not hide a real amount or claim that everything is in.
  if (percent > 0 && percent < 1) return '<1%';
  if (percent > 99 && percent < 100) return '>99%';
  return `${Math.round(percent)}%`;
};

/**
 * How much of a period's booking value is paid: a headline, one bar split by status, and a row per status.
 * rows: [{ status, label, count, amount }]; `format` prints money.
 */
export default function PaymentBreakdown({ rows, format }) {
  const shown = STATUSES.map(item => ({ count: 0, amount: 0, ...item, ...rows.find(row => row.status === item.status) }))
    .filter(row => row.count || ['paid', 'pending', 'unpaid'].includes(row.status));
  const total = shown.reduce((sum, row) => sum + row.amount, 0);
  const paid = shown[0].amount;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <span className="block font-display text-3xl tabular-nums tracking-tight">{format(paid)}</span>
          <p className="text-xs text-muted-foreground">paid of {format(total)} booked</p>
        </div>
        <p className="text-sm font-medium tabular-nums">{shareText(paid, total)} paid</p>
      </div>

      {/* The rows below carry every value as text, so the bar stays out of the accessibility tree. */}
      <div aria-hidden="true" className="payment-bar mt-4">
        {shown.filter(row => row.amount > 0).map(row => (
          <span key={row.status} title={`${row.label}: ${format(row.amount)} (${shareText(row.amount, total)})`} style={{ flexGrow: row.amount, background: color(row.status) }} />
        ))}
      </div>

      <ul className="mt-4 divide-y divide-border/70">
        {shown.map(({ status, label, count, amount, icon: Icon }) => (
          <li key={status} className={`flex items-center gap-3 py-2.5 ${count ? '' : 'text-muted-foreground'}`}>
            <Icon size={18} aria-hidden="true" className="shrink-0" style={{ color: count ? color(status) : undefined }} />
            <div className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{label}</span>
              <p className="text-xs tabular-nums text-muted-foreground">{count} {count === 1 ? 'booking' : 'bookings'}</p>
            </div>
            <div className="shrink-0 text-right tabular-nums">
              <span className="block text-sm font-semibold">{format(amount)}</span>
              <p className="text-xs text-muted-foreground">{shareText(amount, total)}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
