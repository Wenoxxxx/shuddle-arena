import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../ui/Button';

/** Circular previous/next pager. Use for every paged list. */
export default function Pager({ page, pageCount, onPrev, onNext, label, name = 'page' }) {
  return <span className="inline-flex items-center gap-2">
    {label != null && <span className="text-xs tabular-nums text-muted-foreground">{label}</span>}
    <span className="inline-flex gap-1.5">
      <Button type="button" variant="outline" size="icon-sm" aria-label={`Previous ${name}`} disabled={page <= 0} onClick={onPrev} className="size-8 hover:border-brand-accent/60 hover:text-brand-accent"><ChevronLeft aria-hidden="true" /></Button>
      <Button type="button" variant="outline" size="icon-sm" aria-label={`Next ${name}`} disabled={page >= pageCount - 1} onClick={onNext} className="size-8 hover:border-brand-accent/60 hover:text-brand-accent"><ChevronRight aria-hidden="true" /></Button>
    </span>
  </span>;
}
