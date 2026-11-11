/** Circular ‹ › pager buttons. Use for every paged list. */
export default function Pager({ page, pageCount, onPrev, onNext, label }) {
  return <span className="inline-flex items-center gap-2">
    {label != null && <span className="text-xs tabular-nums text-muted-foreground">{label}</span>}
    <span className="inline-flex gap-1.5">
      <button type="button" aria-label="Previous page" disabled={page <= 0} onClick={onPrev} className="grid size-8 place-items-center rounded-full border border-border bg-card text-sm transition-colors hover:border-brand-accent/60 hover:text-brand-accent disabled:cursor-not-allowed disabled:opacity-40">‹</button>
      <button type="button" aria-label="Next page" disabled={page >= pageCount - 1} onClick={onNext} className="grid size-8 place-items-center rounded-full border border-border bg-card text-sm transition-colors hover:border-brand-accent/60 hover:text-brand-accent disabled:cursor-not-allowed disabled:opacity-40">›</button>
    </span>
  </span>;
}
