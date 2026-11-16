const MANILA_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
});

function manilaParts(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(MANILA_DATE.formatToParts(date)
    .filter(part => part.type !== 'literal')
    .map(part => [part.type, Number(part.value)]));
  return { year: parts.year, month: parts.month, day: parts.day };
}

function utcParts(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

/** Birthdates are stored as UTC midnight; compare calendar parts in Manila. */
export function ageOn(birthdate, at = new Date()) {
  const born = utcParts(birthdate);
  const today = manilaParts(at);
  if (!born || !today) return null;
  let age = today.year - born.year;
  if (today.month < born.month || (today.month === born.month && today.day < born.day)) age -= 1;
  return age;
}

export const isUnder18 = birthdate => {
  const age = ageOn(birthdate);
  return age !== null && age < 18;
};

/** Parse the manager's free-text age label into a comparable range. */
export function parseAgeGroup(ageGroup) {
  const value = String(ageGroup ?? '').trim();
  if (!value) return null;
  const under = value.match(/^u-?\s*(\d+)$/i);
  if (under) return { min: null, maxExclusive: Number(under[1]), label: value };
  const over = value.match(/^(\d+)\s*\+$/);
  if (over) return { min: Number(over[1]), maxExclusive: null, label: value };
  const range = value.match(/^(\d+)\s*-\s*(\d+)$/);
  if (range) return { min: Number(range[1]), maxExclusive: Number(range[2]) + 1, label: value };
  return null;
}

export function ageEligibility(ageGroup, birthdate) {
  const range = parseAgeGroup(ageGroup);
  if (!range) return null;
  const age = ageOn(birthdate);
  if (age === null) return 'Add a birthdate to your profile before entering this age group';
  if (range.min !== null && age < range.min) return `This category is for ages ${range.label}`;
  if (range.maxExclusive !== null && age >= range.maxExclusive) return `This category is for ages ${range.label}`;
  return null;
}

export const manilaDateKey = date => MANILA_DATE.format(date instanceof Date ? date : new Date(date));
