export default function PageHeader({ eyebrow, title, description, actions, center = false }) {
  return (
    <div className={center
      ? 'flex flex-col items-center gap-4 text-center'
      : 'flex flex-col gap-4 md:flex-row md:items-end md:justify-between'
    }>
      <div className={center ? 'flex min-w-0 flex-col items-center gap-2' : 'min-w-0 space-y-2'}>
        {eyebrow && <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">{eyebrow}</p>}
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-brand-text">{title}</h1>
        {description && <p className="text-xs leading-relaxed sm:text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto md:max-w-full md:justify-end">{actions}</div>}
    </div>
  );
}
