import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { pageCategory } from '../../app/role-config';

/**
 * Page title block; the green label defaults to the page's sidebar category.
 * Inside a dashboard the title sticks and condenses to a bar (arena-dashboard.css, section 4).
 */
export default function PageHeader({ eyebrow, title, description, actions, center = false }) {
  const { pathname } = useLocation();
  const sentinelRef = useRef(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    // jsdom has no IntersectionObserver; the header then just stays expanded.
    if (center || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => setStuck(!entries.at(-1).isIntersecting));
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [center]);

  const category = eyebrow ?? pageCategory(pathname);
  const label = category && <p className="mb-1 text-xs font-semibold text-brand-accent sm:text-[13px]">{category}</p>;
  const heading = <h1 className="min-w-0 break-words font-display text-lg font-semibold tracking-tight text-brand-accent sm:text-xl">{title}</h1>;
  const lead = description && <p className="page-header-lead max-w-2xl break-words text-xs leading-relaxed text-muted-foreground sm:text-[13px]">{description}</p>;

  if (center) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex min-w-0 flex-col items-center gap-1.5">{label}{heading}{lead}</div>
        {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto md:max-w-full">{actions}</div>}
      </div>
    );
  }

  return (
    <>
      {/* Outside the sticky box, so the label scrolls away and only the title stays. */}
      {label}
      <span ref={sentinelRef} aria-hidden="true" className="absolute" />
      <div data-page-header data-stuck={stuck || undefined} className="flex flex-col">
        {/* Below md the row dissolves so the lead can sit between title and actions. */}
        <div className="page-header-row max-md:contents md:flex md:items-center md:justify-between md:gap-4">
          <div className="page-header-title min-w-0">{heading}</div>
          {actions && <div className="page-header-actions flex w-full min-w-0 flex-wrap items-center gap-2 max-md:order-last max-md:mt-2 md:w-auto md:max-w-full md:justify-end">{actions}</div>}
        </div>
        {lead}
      </div>
    </>
  );
}
