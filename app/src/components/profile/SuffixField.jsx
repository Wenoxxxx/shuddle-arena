import { useId } from 'react';
import { FormSelect } from '../ui/FormSelect';
import { NAME_SUFFIXES } from '../../../../shared/player-name.mjs';

// The select shows option values as text, so "None" is both the label and the stand-in for no suffix.
const NONE = 'None';
const options = [NONE, ...NAME_SUFFIXES].map(suffix => ({ value: suffix, label: suffix }));

/** Name suffix dropdown; pass `hint={null}` where the surrounding form already explains it. Calls onChange with an input-like event. */
export default function SuffixField({ value, onChange, disabled = false, hint = "As shown on the player's ID.", sheet = false }) {
  const id = useId();
  return <div className="suffix-field grid gap-1 text-sm font-medium">
    <label htmlFor={id}>Suffix</label>
    <FormSelect id={id} label="Suffix" value={value || NONE} disabled={disabled} sheet={sheet} describedBy={hint ? `${id}-hint` : undefined}
      onValueChange={next => onChange({ target: { name: 'suffix', value: next === NONE ? '' : next } })} options={options} />
    {hint && <span id={`${id}-hint`} className="text-xs font-normal text-muted-foreground">{hint}</span>}
  </div>;
}
