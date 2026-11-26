import { useEffect, useRef, useState } from 'react';

/** Page title block. Inside a dashboard it sticks and condenses to a title bar (arena-dashboard.css, section 4). */
export default function PageHeader({ title, description, actions, center = false }) {
  const sentinelRef = useRef(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    // jsdom has no IntersectionObserver; the header then just stays expanded.
    if (center || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => setStuck(!entries.at(-1).isIntersecting));
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [center]);

  const heading = <h1 className="min-w-0 break-words font-display text-lg font-semibold tracking-tight text-brand-accent sm:text-xl">{title}</h1>;
  const lead = description && <p className="page-header-lead max-w-2xl break-words text-xs leading-relaxed text-muted-foreground sm:text-[13px]">{description}</p>;

  if (center) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex min-w-0 flex-col items-center gap-1.5">{heading}{lead}</div>
        {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto md:max-w-full">{actions}</div>}
      </div>
    );
  }

  return (
    <>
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
