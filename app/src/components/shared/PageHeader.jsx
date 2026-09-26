export default function PageHeader({ eyebrow, title, description, actions, center = false }) {
  return (
    <div className={center
      ? 'flex flex-col items-center gap-3 text-center'
      : 'flex flex-col gap-2.5 md:flex-row md:items-end md:justify-between'
    }>
      <div className={center ? 'flex min-w-0 flex-col items-center gap-1.5' : 'min-w-0 space-y-1.5'}>
        {eyebrow && <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand-accent sm:text-[11px]">{eyebrow}</p>}
        <h1 className="font-display text-lg font-bold tracking-tight text-brand-text sm:text-xl">{title}</h1>
        {description && <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">{description}</p>}
      </div>
      {actions && <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto md:max-w-full md:justify-end">{actions}</div>}
    </div>
  );
}
