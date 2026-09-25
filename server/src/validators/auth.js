import { z } from 'zod';

export const email = z.email().trim().toLowerCase().max(254);
export const password = z.string().min(8).refine(value => Buffer.byteLength(value) <= 72, 'Password must be at most 72 UTF-8 bytes');