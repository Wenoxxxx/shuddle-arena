export function manilaParts(value) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value)).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
}

export function manilaDateTimeInput(value) {
  if (!value) return '';
  const parts = manilaParts(value);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function manilaDateInput(value) {
  if (!value) return '';
  const parts = manilaParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function manilaDateTimeToIso(value) {
  if (!value) return undefined;
  return new Date(`${value}:00+08:00`).toISOString();
}

export function manilaDateToIso(value) {
  if (!value) return undefined;
  return new Date(`${value}T00:00:00+08:00`).toISOString();
}
