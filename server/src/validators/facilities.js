import { z } from 'zod';
import { text } from './common.js';

const imageReference = z.string().trim().max(2048).refine(
  value => value.startsWith('/') || value.startsWith('https://'),
  'Use an app-served asset path or an HTTPS image URL',
);

export const facilityInput = z.object({
  name: text.max(255), description: text.optional(),
  location: z.object({ address: text.max(255), city: text.max(100), latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional() }).strict(),
  contactPhone: text.max(50).optional(), openingHours: text.optional(),
  amenities: z.array(text.max(100)).max(30).optional(), coverImageUrl: z.url().optional(),
  gcashQrCodeUrl: imageReference.optional(),
}).strict();
export const courtInput = z.object({ name: text.max(255), courtNumber: text.max(50), type: z.enum(['standard', 'tournament', 'vip']), hourlyRate: z.number().min(0).max(1000000) }).strict();
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
export const courtHoursInput = z.object({ openTime: clock, closeTime: clock }).strict().refine(value => value.closeTime > value.openTime, 'Closing time must be after opening time');