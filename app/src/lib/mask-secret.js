const BULLET = '\u2022';
const VISIBLE_PREFIX = 3;

/** Keep the first three characters readable and censor the rest. */
export function maskSecret(value) {
  if (value.length <= VISIBLE_PREFIX) return value;
  return value.slice(0, VISIBLE_PREFIX) + BULLET.repeat(value.length - VISIBLE_PREFIX);
}
