export default function PageHeader({ eyebrow, title, description, actions, center = false }) {
  return (
    <div className={center
      ? 'flex flex-col items-center gap-4 text-center'
      : 'flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between'
    }>
      <div className={center ? 'flex flex-col items-center' : ''}>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">{eyebrow}</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">{title}</h1>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex w-fit gap-2">{actions}</div>}
    </div>
  );
}
