import { z } from 'zod';

export const id = z.string().regex(/^[a-f\d]{24}$/i, 'Expected a MongoDB ObjectId');
export const text = z.string().trim().min(1).max(2000);
export const date = z.iso.datetime({ offset: true }).transform(value => new Date(value));
