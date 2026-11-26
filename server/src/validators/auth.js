import { z } from 'zod';

export const email = z.email().trim().toLowerCase().max(254);
// Version of the Terms of Service the user accepted; stored with the acceptance timestamp as proof of consent.
export const termsVersion = z.string().trim().min(1).max(40);
// Same rules as the signup checklist in app/src/lib/password-rules.js.
export const password = z.string().min(8, 'Password must be at least 8 characters')
  .refine(value => Buffer.byteLength(value) <= 72, 'Password must be at most 72 UTF-8 bytes')
  .refine(value => /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value),
    'Password needs an uppercase letter, a lowercase letter, a number, and a symbol');
