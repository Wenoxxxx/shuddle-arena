import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import './select-sheet.css';

/** Labeled dropdown; `sheet` opens the list as a bottom sheet on phones, `current` highlights the trigger. */
export function FormSelect({ value, onValueChange, options, label, portalContainer, className, id, disabled, describedBy, sheet = false, current = false }) {
  // items lets Select.Value show the option label instead of the raw value (ids, PSGC codes).
  return <Select items={options} value={value} onValueChange={onValueChange} disabled={disabled}>
    <SelectTrigger id={id} aria-label={label} aria-describedby={describedBy} data-current={current || undefined} className={`w-full rounded-xl border-border bg-background shadow-xs hover:border-primary/50 ${className ?? ''}`}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent portalContainer={portalContainer} alignItemWithTrigger={false} data-title={label} className={`rounded-xl border border-border bg-popover p-1.5 shadow-xl ${sheet ? 'select-sheet' : ''}`}>
      {options.map(option => <SelectItem key={option.value} value={option.value} className="min-h-10 rounded-lg px-3 py-2.5 font-medium text-popover-foreground data-selected:bg-primary/10 data-selected:text-primary focus:bg-muted focus:text-foreground">{option.label}</SelectItem>)}
    </SelectContent>
  </Select>;
}
