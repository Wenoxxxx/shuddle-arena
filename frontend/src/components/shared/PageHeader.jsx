export default function PageHeader({ eyebrow, title, description, actions, center = false }) {
  return (
    <div className={center
      ? 'flex flex-col items-center gap-3 text-center'
      : 'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'
    }>
      <div className={center ? 'flex flex-col items-center' : ''}>
        <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">{eyebrow}</p>
        <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-brand-text">{title}</h1>
        {description && <p className="mt-1 sm:mt-1.5 text-xs sm:text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex w-full sm:w-auto items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">{actions}</div>}
    </div>
  );
}
