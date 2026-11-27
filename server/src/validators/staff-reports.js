import { z } from 'zod';

const filters = {
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  format: z.enum(['csv']).optional(),
};
/** Staff report filters, per report; drafts and deleted accounts are not selectable. */
export const staffReportQuery = {
  tournaments: z.object({ ...filters, status: z.enum(['open', 'closed', 'ongoing', 'completed', 'postponed', 'cancelled']).optional() }).strict(),
  organizers: z.object({ ...filters, status: z.enum(['active', 'suspended']).optional() }).strict(),
  players: z.object({ ...filters, status: z.enum(['booked', 'entered']).optional() }).strict(),
  revenue: z.object({ ...filters, status: z.enum(['gcash', 'maya', 'card', 'cash', 'bank', 'other']).optional(), group: z.enum(['day', 'week']).default('day') }).strict(),
};
export const staffReportType = z.enum(Object.keys(staffReportQuery));
