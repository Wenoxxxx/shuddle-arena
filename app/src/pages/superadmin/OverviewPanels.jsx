import { Activity, Building2, CalendarDays, CreditCard, FileText, LogIn, PlugZap, Trophy, UserRound } from 'lucide-react';
import { playerName } from '../../../../shared/player-name.mjs';
import { groupActivity } from '../../lib/admin-activity';
import { integrationDisplayKeys, integrationIcon, integrationLabel } from '../../lib/integrations';
import { humanize, timeAgo } from './ReviewParts';

const TARGET_ICONS = {
  user: UserRound, staff: UserRound, booking: CalendarDays, payment: CreditCard, court: Building2,
  tournament: Trophy, registration: FileText, integration: PlugZap,
};
const actionIcon = entry => entry.action === 'signed_in' ? LogIn : TARGET_ICONS[entry.targetType] ?? Activity;
const actorName = entry => playerName(entry.actorUser?.profile) || entry.actorUser?.email || (entry.actorId ? 'Deleted account' : 'System');

/** Audit entries on a timeline, split by day. */
export function ActivityTimeline({ entries }) {
  return <div className="space-y-4">{groupActivity(entries).map(({ day, rows }) => <section key={day} aria-label={day}>
    <h3 className="mb-1 text-xs font-medium text-muted-foreground">{day}</h3>
    <ol>{rows.map(({ entry, count }, index) => {
      const Icon = actionIcon(entry);
      const action = humanize(entry.action);
      return <li key={entry._id} className="relative flex gap-3 py-2">
        {index < rows.length - 1 && <span aria-hidden="true" className="absolute top-10 -bottom-2 left-4 w-px bg-border" />}
        <span aria-hidden="true" className="relative grid size-8 shrink-0 place-items-center rounded-md bg-muted text-(--arena-ink)"><Icon size={15} /></span>
        <div className="min-w-0 flex-1">
          <div className="break-words text-sm leading-snug">
            <span className="font-medium text-foreground">{actorName(entry)}</span>{' '}
            <span className="text-muted-foreground">{action}{count > 1 && ` ${count} times`}</span>
          </div>
          {/* Many actions save their own name as the reason; do not print it twice. */}
          {entry.reason && entry.reason !== action && <p className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">{entry.reason}</p>}
        </div>
        <time dateTime={entry.createdAt} title={new Date(entry.createdAt).toLocaleString()} className="shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">
          {new Date(entry.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
        </time>
      </li>;
    })}</ol>
  </section>)}</div>;
}

const changeText = change => `${change.action === 'credentials_updated' ? 'Credentials updated' : change.enabled ? 'Enabled' : 'Disabled'} ${timeAgo(change.changedAt)}`;

/** One row per integration: status plus its latest change. History is newest first. */
export function IntegrationList({ integrations, history }) {
  const keys = integrationDisplayKeys(integrations);
  const on = keys.filter(key => integrations[key]?.enabled).length;
  return <>
    <div className="flex items-baseline gap-2">
      <span className="font-display text-3xl tabular-nums tracking-tight">{on}<span className="text-lg text-muted-foreground"> / {keys.length}</span></span>
      <span className="text-xs text-muted-foreground">services on</span>
    </div>
    <div aria-hidden="true" className="mt-2 flex gap-1">{keys.map(key =>
      <span key={key} className={`h-1.5 flex-1 rounded-full ${integrations[key]?.enabled ? 'bg-(--arena-ink)' : 'bg-muted-foreground/25'}`} />)}</div>
    <ul className="mt-3 divide-y divide-border/70">{keys.map(key => {
      const Icon = integrationIcon(key);
      const service = integrations[key];
      const change = history.find(item => (item.key === 'google_auth' ? 'google' : item.key) === key);
      const status = service?.enabled ? 'On' : service?.configured ? 'Off' : 'Setup needed';
      const tone = { On: 'text-(--arena-ink)', Off: 'text-muted-foreground' }[status] ?? 'text-amber-700 dark:text-amber-400';
      return <li key={key} className="flex items-center gap-3 py-2">
        <Icon size={16} aria-hidden="true" className={`shrink-0 ${service?.enabled ? 'text-(--arena-ink)' : 'text-muted-foreground'}`} />
        <div className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{integrationLabel(key)}</span>
          {change && <p className="truncate text-xs text-muted-foreground" title={new Date(change.changedAt).toLocaleString()}>{changeText(change)}</p>}
        </div>
        <span className={`shrink-0 text-xs font-medium ${tone}`}>{status}</span>
      </li>;
    })}</ul>
  </>;
}
