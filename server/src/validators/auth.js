import { z } from 'zod';

export const email = z.email().trim().toLowerCase().max(254);
// Version of the Terms of Service the user accepted; stored with the acceptance timestamp as proof of consent.
export const termsVersion = z.string().trim().min(1).max(40);
const COMMON_PINS = new Set(['121212', '112233', '123123', '696969', '000001', '102030']);
/** True for PINs that are trivially guessed: one repeated digit, a straight run up or down, or a well-known pattern. */
export function weakPin(pin) {
  const digits = [...pin].map(Number);
  const step = digits[1] - digits[0];
  const straight = Math.abs(step) <= 1 && digits.every((digit, index) => index === 0 || digit - digits[index - 1] === step);
  return straight || COMMON_PINS.has(pin);
}
/** A new superadmin PIN: exactly 6 digits and not trivially guessed. */
export const adminPin = z.string().regex(/^\d{6}$/, 'Enter exactly 6 digits')
  .refine(value => !weakPin(value), 'Choose a PIN that is not a repeated digit, a sequence, or a common pattern');
// Same rules as the signup checklist in app/src/lib/password-rules.js.
export const password = z.string().min(8, 'Password must be at least 8 characters')
  .refine(value => Buffer.byteLength(value) <= 72, 'Password must be at most 72 UTF-8 bytes')
  .refine(value => /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value),
    'Password needs an uppercase letter, a lowercase letter, a number, and a symbol');
