import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { apiRequest } from '../../lib/api';
import ReviewsPage from './Reviews';

vi.mock('../../lib/api', () => ({ apiRequest: vi.fn() }));
vi.mock('../../components/ui/FormSelect', () => ({
  FormSelect: ({ label, value, onValueChange, options }) => (
    <select aria-label={label} value={value} onChange={event => onValueChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  ),
}));

beforeEach(() => {
  apiRequest.mockReset();
  apiRequest.mockImplementation(async (path, options) => {
    if (options?.method) return { data: {} };
    if (path.startsWith('/reviews/bookings')) {
      return { data: [{ _id: 'booking', courtId: 'court', courtName: 'Court 1', startAt: '2026-11-27T02:00:00.000Z' }] };
    }
    return { data: [{ _id: 'review', bookingId: 'previous-booking', courtName: 'Court 2', rating: 3, comment: 'Good lighting', createdAt: '2026-11-26T02:00:00.000Z' }] };
  });
});

afterEach(cleanup);

it('publishes a rating only after confirmation and lets the player edit a review', async () => {
  render(<MemoryRouter><ReviewsPage /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Completed booking'), { target: { value: 'booking' } });
  fireEvent.click(screen.getByRole('button', { name: 'Rate 5 stars' }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit review' }));
  let dialog = await screen.findByRole('dialog', { name: 'Publish this review?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep' }));
  expect(apiRequest.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Submit review' }));
  dialog = await screen.findByRole('dialog', { name: 'Publish this review?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Publish review' }));
  await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/reviews', { method: 'POST', body: { bookingId: 'booking', rating: 5 } }));

  fireEvent.click(await screen.findByRole('button', { name: 'Edit review' }));
  expect(screen.getByLabelText('Comment (optional)').value).toBe('Good lighting');
  fireEvent.click(screen.getByRole('button', { name: 'Rate 4 stars' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save review' }));
  dialog = await screen.findByRole('dialog', { name: 'Save review changes?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save review' }));
  await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/reviews/review', { method: 'PATCH', body: { rating: 4, comment: 'Good lighting' } }));
});
