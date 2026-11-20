// Mirrors the server `password` validator in server/src/validators/auth.js.
export const PASSWORD_RULES = [
  { label: 'At least 8 characters', short: '8+ characters', test: value => value.length >= 8 },
  { label: 'One uppercase letter', short: 'A–Z', test: value => /[A-Z]/.test(value) },
  { label: 'One lowercase letter', short: 'a–z', test: value => /[a-z]/.test(value) },
  { label: 'One number', short: '0–9', test: value => /\d/.test(value) },
  { label: 'One symbol (e.g. ! @ # $)', short: '!@#', test: value => /[^A-Za-z0-9]/.test(value) },
];

/** True when a password meets every signup rule. */
export const isStrongPassword = value => PASSWORD_RULES.every(rule => rule.test(value));
