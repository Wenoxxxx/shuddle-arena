import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { entryApi } from '../../lib/api';
import EntryForm from './EntryForm';

vi.mock('../../lib/api', async importOriginal => {
  const actual = await importOriginal();
  return { ...actual, entryApi: { ...actual.entryApi, partnerSearch: vi.fn() } };
});

afterEach(cleanup);

beforeEach(() => {
  entryApi.partnerSearch.mockReset();
  entryApi.partnerSearch.mockResolvedValue({
    data: [
      { id: 'u2', name: 'Juan Cruz', age: 30, city: 'Cebu', team: 'Shuddle Club' },
      { id: 'u3', name: 'Juan Cruz', age: 28, city: 'Davao', team: 'Smash Club' },
      { id: 'u4', name: 'Juan Dela Cruz', age: 25, city: 'Manila', team: 'Ace Club' },
    ],
    meta: { notices: [] },
  });
});

const renderDoubles = () => render(
  <EntryForm
    tournament={{ _id: 't1' }}
    category={{ _id: 'c1', type: 'doubles' }}
    onClose={vi.fn()}
    onSubmitted={vi.fn()}
  />,
);

describe('doubles partner search', () => {
  it('searches verified players from the partner step and shows every match', async () => {
    renderDoubles();
    fireEvent.change(screen.getByPlaceholderText('Search a verified player'), { target: { value: 'juan' } });

    await waitFor(() => expect(entryApi.partnerSearch).toHaveBeenCalledWith('juan', expect.anything()));
    expect(await screen.findByText('Juan Dela Cruz')).toBeTruthy();
    expect(screen.getAllByText(/^Juan Cruz$/)).toHaveLength(2);
    expect(screen.getByText('3 players found')).toBeTruthy();
  });

  it('does not search until at least 3 characters are typed', async () => {
    renderDoubles();
    fireEvent.change(screen.getByPlaceholderText('Search a verified player'), { target: { value: 'ju' } });

    await new Promise(resolve => setTimeout(resolve, 400));
    expect(entryApi.partnerSearch).not.toHaveBeenCalled();
  });
});
