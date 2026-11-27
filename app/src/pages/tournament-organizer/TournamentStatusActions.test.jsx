import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const api = vi.hoisted(() => ({ reopenRegistration: vi.fn(), postpone: vi.fn(), cancelTournament: vi.fn() }));
vi.mock('../../lib/api', () => ({ withdrawalApi: api, tournamentApi: { update: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// A plain input stands in for the calendar picker; the picker has its own tests.
vi.mock('../../components/shared/DateTimePicker', () => ({
  default: ({ id, label, value, onChange }) => <input id={id} aria-label={label} value={value} onChange={event => onChange(event.target.value)} />,
}));

import TournamentStatusActions from './TournamentStatusActions';

const DAY = 86400000;
const base = { _id: 't1', name: 'TEST DATA - Cup', startsAt: new Date(Date.now() + 10 * DAY).toISOString() };

beforeEach(() => { vi.clearAllMocks(); api.reopenRegistration.mockResolvedValue({ data: { status: 'open' } }); });
afterEach(cleanup);

describe('reopen registration', () => {
  it('reopens a closed tournament with the new Manila closing time after confirming', async () => {
    const onMutate = vi.fn();
    render(<TournamentStatusActions tournament={{ ...base, status: 'closed' }} onMutate={onMutate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reopen registration' }));
    fireEvent.change(screen.getByLabelText('Registration closes (Manila)'), { target: { value: '2030-01-05T18:00' } });
    fireEvent.submit(screen.getByLabelText('Registration closes (Manila)').closest('form'));

    expect(await screen.findByText('Reopen registration?')).toBeTruthy();
    expect(api.reopenRegistration).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reopen registration' }).at(-1));
    await vi.waitFor(() => expect(api.reopenRegistration).toHaveBeenCalledWith('t1', { registrationClosesAt: '2030-01-05T10:00:00.000Z' }));
    await vi.waitFor(() => expect(onMutate).toHaveBeenCalled());
  });

  it('offers reopening only while new entries could still be placed', () => {
    const past = new Date(Date.now() - DAY).toISOString();
    const future = new Date(Date.now() + DAY).toISOString();
    const cases = [
      [{ status: 'closed' }, true],
      [{ status: 'open', registrationClosesAt: past }, true],
      [{ status: 'open', registrationClosesAt: future }, false],
      [{ status: 'closed', schedulePublishedAt: past }, false],
      [{ status: 'ongoing' }, false],
    ];
    for (const [fields, shown] of cases) {
      render(<TournamentStatusActions tournament={{ ...base, ...fields }} onMutate={vi.fn()} />);
      expect(Boolean(screen.queryByRole('button', { name: 'Reopen registration' })), JSON.stringify(fields)).toBe(shown);
      cleanup();
    }
  });
});
