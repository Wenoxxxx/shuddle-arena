import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { bookingApi } from '../../lib/api';
import BookingDialog from './BookingDialog';

const day = new Date(2026, 10, 20);
const at = hour => new Date(2026, 10, 20, hour).toISOString();

vi.mock('../../lib/api', () => ({
  bookingApi: { reschedule: vi.fn(() => Promise.resolve()), cancel: vi.fn(() => Promise.resolve()) },
  apiRequest: vi.fn(path => Promise.resolve(path.startsWith('/bookings?date=2026-11-20')
    ? { data: [{ _id: 'b1', courtId: 'c1', status: 'confirmed', guestName: 'Juan', startAt: at(7), endAt: at(8) }], meta: null }
    : { data: [], meta: null })),
}));

afterEach(cleanup);

const courts = [{ _id: 'c1', name: 'Court 1', status: 'available', hourlyRate: 200, openTime: '06:00', closeTime: '22:00' }];

describe('booking dialog slot conflicts', () => {
  it('warns and blocks a walk-in on a court that is already booked at that time', async () => {
    render(<BookingDialog day={day} courts={courts} initial={{ courtId: 'c1', hour: 7 }} onClose={vi.fn()} onSaved={vi.fn()} />);
    const alert = await screen.findByText(/Court 1 is already booked 7:00 am–8:00 am by Juan/);
    expect(alert.closest('[role="alert"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create booking' }).disabled).toBe(true);
  });

  it('manages a booking in the same layout and cancels on Enter without rescheduling', async () => {
    const booking = { _id: 'b1', courtId: 'c1', courtName: 'Court 1', playerName: 'Juan', status: 'confirmed', paymentStatus: 'unpaid', amount: 200, durationMinutes: 60, startAt: at(7), endAt: at(8) };
    const onSaved = vi.fn();
    render(<BookingDialog day={day} courts={courts} booking={booking} onClose={vi.fn()} onSaved={onSaved} />);
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Booking color' })).toBeTruthy();
    expect(screen.queryByText(/already booked/)).toBeNull();
    const reason = screen.getByLabelText('Cancel booking');
    fireEvent.change(reason, { target: { value: 'Rain' } });
    fireEvent.keyDown(reason, { key: 'Enter' });
    const confirmation = await screen.findByRole('dialog', { name: 'Cancel this booking?' });
    expect(bookingApi.cancel).not.toHaveBeenCalled();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(bookingApi.cancel).toHaveBeenCalledWith('b1', 'Rain'));
    expect(bookingApi.reschedule).not.toHaveBeenCalled();
  });

  it('allows the next free hour', async () => {
    render(<BookingDialog day={day} courts={courts} initial={{ courtId: 'c1', hour: 8 }} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Create booking' })).toBeTruthy();
    expect(screen.queryByText(/already booked/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Create booking' }).disabled).toBe(false);
  });
});
