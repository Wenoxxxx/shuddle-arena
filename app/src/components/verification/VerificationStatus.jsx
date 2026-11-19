import { Badge } from '../ui/badge';
import { ShieldCheck } from 'lucide-react';

const LABELS = {
  none: 'Not verified',
  pending: 'Pending review',
  verified: 'Verified Tournament Player',
  rejected: 'Needs correction',
};

export default function VerificationStatus({ status, tournamentPlayerId, compact = false }) {
  if (!status || status === 'none') {
    return compact
      ? <Badge variant="outline">Not verified</Badge>
      : null;
  }
  const verified = status === 'verified';
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge
        variant={status === 'rejected' ? 'destructive' : 'outline'}
        className={verified ? 'border-transparent bg-brand-accent/10 text-brand-accent capitalize' : 'capitalize'}
      >
        <ShieldCheck aria-hidden="true" /> {LABELS[status] ?? status}
      </Badge>
      {verified && tournamentPlayerId && (
        <Badge variant="secondary" className="font-mono">{tournamentPlayerId}</Badge>
      )}
    </span>
  );
}
