import { playerInitials } from '../../lib/initials';

export default function InitialsAvatar({ name, profile, className = 'size-6 text-[10px]' }) {
  const names = profile ? [name] : (name ?? '').split(/\s+[&/]\s+/);
  return <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-0.5 align-middle">
    {names.map((part, index) => <span key={index} className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted font-semibold leading-none text-muted-foreground ${className}`}>
      {playerInitials(part, profile)}
    </span>)}
  </span>;
}
