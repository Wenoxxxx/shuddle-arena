import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import BookingDialog from './BookingDialog';

const day = new Date(2026, 10, 20);
const at = hour => new Date(2026, 10, 20, hour).toISOString();

vi.mock('../../lib/api', () => ({
  bookingApi: {},
  apiRequest: vi.fn(path => Promise.resolve(path.startsWith('/bookings?date=2026-11-20')
    ? { data: [{ _id: 'b1', courtId: 'c1', status: 'confirmed', guestName: 'Juan', startAt: at(7), endAt: at(8) }], meta: null }
    : { data: [], meta: null })),
}));

afterEach(cleanup);

const courts = [{ _id: 'c1', name: 'Court 1', status: 'available', hourlyRate: 200, openTime: '06:00', closeTime: '22:00' }];

describe('booking dialog slot conflicts', () => {
  it('warns and blocks a walk-in on a court that is already booked at that time', async () => {
    render(<BookingDialog day={day} courts={courts} initial={{ courtId: 'c1', hour: 7 }} onClose={vi.fn()} onSaved={vi.fn()} />);
    const alert = await screen.findByText(/Court 1 is already booked 07:00–08:00 by Juan/);
    expect(alert.closest('[role="alert"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create booking' }).disabled).toBe(true);
  });

  it('allows the next free hour', async () => {
    render(<BookingDialog day={day} courts={courts} initial={{ courtId: 'c1', hour: 8 }} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Create booking' })).toBeTruthy();
    expect(screen.queryByText(/already booked/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Create booking' }).disabled).toBe(false);
  });
});
