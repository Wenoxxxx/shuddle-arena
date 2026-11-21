import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

export function FormSelect({ value, onValueChange, options, label, portalContainer, className, id, disabled, describedBy }) {
  // items lets Select.Value show the option label instead of the raw value (ids, PSGC codes).
  return <Select items={options} value={value} onValueChange={onValueChange} disabled={disabled}>
    <SelectTrigger id={id} aria-label={label} aria-describedby={describedBy} className={`w-full rounded-xl border-border bg-background shadow-xs hover:border-primary/50 ${className ?? ''}`}>
      <SelectValue />
    </SelectTrigger>
    <SelectContent portalContainer={portalContainer} alignItemWithTrigger={false} className="rounded-xl border border-border bg-popover p-1.5 shadow-xl">
      {options.map(option => <SelectItem key={option.value} value={option.value} className="min-h-10 rounded-lg px-3 py-2.5 font-medium text-popover-foreground data-selected:bg-primary/10 data-selected:text-primary focus:bg-muted focus:text-foreground">{option.label}</SelectItem>)}
    </SelectContent>
  </Select>;
}
