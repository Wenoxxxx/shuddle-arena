const DAY_MS = 24 * 60 * 60 * 1000;

export function manilaDateTime(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw new TypeError('Use a Manila date and HH:mm time');
  }
  const result = new Date(`${date}T${time}:00+08:00`);
  if (Number.isNaN(result.getTime())) throw new TypeError('Invalid Manila date or time');
  if (manilaDayKey(result) !== date) throw new TypeError('Invalid Manila date or time');
  const parts = manilaParts(result);
  if (`${parts.hour}:${parts.minute}` !== time) throw new TypeError('Invalid Manila date or time');
  return result;
}

export function manilaDayKey(value) {
  const shifted = new Date(new Date(value).getTime() + 8 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function nextManilaMidnight(value) {
  const day = manilaDayKey(value);
  const next = new Date(`${day}T00:00:00+08:00`);
  return new Date(next.getTime() + DAY_MS);
}

export function manilaParts(value) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value));
  return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
}
