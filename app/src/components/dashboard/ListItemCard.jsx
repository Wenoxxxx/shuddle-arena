import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

/** List row: circular icon/avatar, title, meta, right-side pill or value. */
export default function ListItemCard({ icon: Icon, avatar, title, titleHref, meta, right, revealIndex, to }) {
  const content = (
    <>
      {avatar ?? (Icon && <span className="stat-badge shrink-0" aria-hidden="true"><Icon size={16} /></span>)}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        {meta && <span className="block truncate text-xs text-muted-foreground">{meta}</span>}
      </span>
      {right && <span className="shrink-0">{right}</span>}
    </>
  );
  const classes = 'reveal flex w-full min-w-0 items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-transform duration-200 hover:-translate-y-px';
  const style = revealIndex !== undefined ? { '--reveal-index': revealIndex } : undefined;
  if (to || titleHref) return <Link to={to ?? titleHref} className={classes} style={style}>{content}</Link>;
  return <div className={classes} style={style}>{content}</div>;
}

/** Friendly empty state with an icon and an action link. Replaces plain "nothing" text. */
export function EmptyState({ icon: Icon, title, action }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  useLayoutEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const node = ref.current;
    if (!node) return undefined;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="grid justify-items-center gap-2 px-4 py-10 text-center">
      {Icon && <span className={`stat-badge !size-11 ${visible ? 'cross-fade' : 'opacity-0'}`} aria-hidden="true"><Icon size={20} /></span>}
      <p className="max-w-60 text-sm text-muted-foreground">{title}</p>
      {action && <Link to={action.to} className="text-sm font-medium text-brand-accent hover:underline">{action.label}</Link>}
    </div>
  );
}
