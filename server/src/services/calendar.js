import { integrationState } from './integrations.js';
import { fail } from '../utils/http.js';

function headers(state, version, json = false) {
  return {
    Authorization: `Bearer ${state.credentials.apiKey}`,
    'cal-api-version': version,
    Accept: 'application/json',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function requestCalcom(url, options, operation) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000), ...options });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    fail(502, 'CALENDAR_ERROR', payload?.error?.message || `Cal.com ${operation} returned ${response.status}`);
  }
  return payload?.data ?? null;
}

/**
 * Read-only Cal.com bookings for one day. Uses the v2 bookings API with an
 * account API key; the version header is required by Cal.com.
 * shortcut: UTC day boundaries, upgrade to the account timezone if bookings cross midnight.
 */
export async function calendarEvents(models, config, date) {
  const state = await integrationState(models, config, 'calcom');
  if (!state.enabled) return { enabled: false, events: [] };
  const start = new Date(`${date}T00:00:00Z`);
  const end = new Date(start.getTime() + 86400000);
  const url = new URL('https://api.cal.com/v2/bookings');
  url.searchParams.set('afterStart', start.toISOString());
  url.searchParams.set('beforeEnd', end.toISOString());
  url.searchParams.set('limit', '100');
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: headers(state, '2026-05-01'),
  });
  if (!response.ok) throw new Error(`Cal.com returned ${response.status}`);
  const { data = [] } = await response.json();
  return {
    enabled: true,
    events: data.filter(booking => booking.status !== 'cancelled').map(booking => ({
      id: booking.uid || String(booking.id),
      title: booking.title || 'Untitled booking',
      start: booking.start,
      end: booking.end,
      location: [booking.attendees?.[0]?.name, booking.location].filter(Boolean).join(' · '),
    })),
  };
}

/** Create a Cal.com booking linked to the app reservation. */
export async function createCalendarBooking(models, config, user, { startAt, durationMinutes, bookingId, court, facility }) {
  const state = await integrationState(models, config, 'calcom');
  const eventTypeId = Number(state.credentials.eventTypeId);
  if (!state.enabled || !Number.isInteger(eventTypeId) || eventTypeId <= 0) {
    fail(503, 'CALENDAR_UNAVAILABLE', 'Cal.com scheduling is not configured.');
  }
  return requestCalcom('https://api.cal.com/v2/bookings', {
    method: 'POST',
    headers: headers(state, '2026-02-25', true),
    body: JSON.stringify({
      start: new Date(startAt).toISOString(),
      eventTypeId,
      lengthInMinutes: durationMinutes,
      title: `${facility.name} · ${court.name}`,
      attendee: {
        name: [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ') || user.email,
        email: user.email,
        timeZone: 'Asia/Manila',
      },
      metadata: { source: 'shuddle-arena', bookingId: String(bookingId), courtId: String(court._id), facilityId: String(facility._id) },
    }),
  }, 'booking creation');
}

export async function rescheduleCalendarBooking(models, config, bookingUid, { startAt, durationMinutes }) {
  const state = await integrationState(models, config, 'calcom');
  if (!state.enabled) fail(503, 'CALENDAR_UNAVAILABLE', 'Cal.com scheduling is not enabled.');
  return requestCalcom(`https://api.cal.com/v2/bookings/${encodeURIComponent(bookingUid)}/reschedule`, {
    method: 'POST',
    headers: headers(state, '2026-02-25', true),
    body: JSON.stringify({ start: new Date(startAt).toISOString(), lengthInMinutes: durationMinutes }),
  }, 'rescheduling');
}

export async function cancelCalendarBooking(models, config, bookingUid, reason) {
  const state = await integrationState(models, config, 'calcom');
  if (!state.enabled) fail(503, 'CALENDAR_UNAVAILABLE', 'Cal.com scheduling is not enabled.');
  return requestCalcom(`https://api.cal.com/v2/bookings/${encodeURIComponent(bookingUid)}/cancel`, {
    method: 'POST',
    headers: headers(state, '2026-02-25', true),
    body: JSON.stringify({ cancellationReason: reason }),
  }, 'cancellation');
}
