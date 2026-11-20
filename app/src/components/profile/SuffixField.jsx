import { useId } from 'react';
import { NAME_SUFFIXES } from '../../../../shared/player-name.mjs';

/** Name suffix select; pass `hint={null}` where the surrounding form already explains it. */
export default function SuffixField({ value, onChange, disabled = false, hint = "As shown on the player's ID." }) {
  const id = useId();
  return <div className="grid gap-1 text-sm font-medium">
    <label htmlFor={id}>Suffix</label>
    <select id={id} aria-describedby={hint ? `${id}-hint` : undefined} name="suffix" autoComplete="honorific-suffix" value={value} onChange={onChange} disabled={disabled}
      className="h-9 rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50">
      <option value="">None</option>
      {NAME_SUFFIXES.map(suffix => <option key={suffix}>{suffix}</option>)}
    </select>
    {hint && <span id={`${id}-hint`} className="text-xs font-normal text-muted-foreground">{hint}</span>}
  </div>;
}
