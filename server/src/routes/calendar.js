import { Router } from 'express';
import { z } from 'zod';
import { roles } from '../middleware/require-role.js';
import { calendarEvents, createCalendarBooking } from '../services/calendar.js';

const query = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();
const booking = z.object({
  startAt: z.coerce.date(),
  endAt: z.coerce.date(),
}).strict().superRefine((value, context) => {
  const duration = value.endAt.getTime() - value.startAt.getTime();
  if (duration !== 60 * 60000) context.addIssue({ code: 'custom', path: ['endAt'], message: 'Calendar bookings must be one hour.' });
  if (value.startAt <= new Date()) context.addIssue({ code: 'custom', path: ['startAt'], message: 'Calendar bookings must start in the future.' });
});

export function calendarRouter(models, config, auth) {
  const router = Router();
  router.get('/calendar/events', auth, roles('staff', 'court_owner'), async (req, res) => {
    const { date } = query.parse(req.query);
    res.json({ data: await calendarEvents(models, config, date) });
  });
  router.post('/calendar/bookings', auth, roles('player', 'court_owner'), async (req, res) => {
    const input = booking.parse(req.body);
    const data = await createCalendarBooking(models, config, req.user, {
      startAt: input.startAt,
      durationMinutes: 60,
      bookingId: `calendar-${req.user._id}`,
      court: { _id: 'calendar', name: 'Court session' },
      facility: { _id: 'calendar', name: 'Shuddle Arena' },
    });
    res.status(201).json({ data });
  });
  return router;
}
