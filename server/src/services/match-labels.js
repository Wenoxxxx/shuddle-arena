/**
 * Labels shown on match cards, brackets and PDF reports. A known entry's label is derived from the entry
 * (players and team); an unknown slot keeps its draw placeholder ("Winner of G3", "Bracket A - Top 1",
 * "BYE"), stored per slot in match_entries.placeholderLabel. Keep these strings stable: the app compares them.
 */
export function entryLabel(entry) {
  if (!entry) return 'TBD';
  return `${entry.name}${entry.team && entry.team !== 'None' ? ` · ${entry.team}` : ''}`;
}

/** Label of one side of a match: the entry when it is known, else its placeholder, else TBD. */
export function slotLabel(registrationId, placeholder, entriesById) {
  if (registrationId) return entryLabel(entriesById.get(String(registrationId)) ?? { name: 'Entry', team: 'None' });
  return placeholder || 'TBD';
}
