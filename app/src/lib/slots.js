/** Open slots in a category: slotLimit minus entries holding a slot (one per team in doubles), never below 0. */
export function availableSlots(category) {
  const limit = Number(category?.slotLimit) || 0;
  const remaining = category?.slotsRemaining ?? limit - (Number(category?.entryCount) || 0);
  return Math.max(0, Number(remaining) || 0);
}

/** "1 available slot", "5 available slots". */
export function availableSlotsLabel(count) {
  return `${count} available slot${count === 1 ? '' : 's'}`;
}
