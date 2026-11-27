import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const api = vi.hoisted(() => ({ partnerSearch: vi.fn(), create: vi.fn(), mine: vi.fn() }));
// Route the search request to partnerSearch(q, { categoryId, signal }) so assertions read naturally.
const apiRequest = vi.hoisted(() => vi.fn((path, { signal } = {}) => {
  const params = new URL(path, 'http://x').searchParams;
  return api.partnerSearch(params.get('q'), { categoryId: params.get('categoryId'), signal });
}));
vi.mock('../../lib/api', () => ({ entryApi: api, apiRequest }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import EntryForm from './EntryForm';

const JUAN = { id: 'u2', name: 'Juan Dela Cruz', age: 28, city: 'Quezon City', team: 'Smash Club', verificationStatus: 'verified' };
const tournament = { _id: 't1', name: 'Cup' };
const doubles = { _id: 'c1', type: 'doubles', gender: 'mens' };

const renderForm = () => render(<EntryForm tournament={tournament} category={doubles} onClose={vi.fn()} onSubmitted={vi.fn()} />);
const searchBox = () => screen.getByRole('combobox');
const type = value => fireEvent.change(searchBox(), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  api.partnerSearch.mockResolvedValue({ data: [JUAN], meta: { notices: [] } });
});
afterEach(cleanup);

describe('doubles partner search', () => {
  it('searches from the first doubles step and lists verified matches for a partial name', async () => {
    renderForm();
    type('jua');
    const option = await screen.findByRole('option', { name: /Juan Dela Cruz/ });
    expect(within(option).getByRole('img', { name: 'Verified' })).toBeTruthy();
    expect(option.textContent).toContain('Smash Club');
    expect(api.partnerSearch).toHaveBeenCalledWith('jua', expect.objectContaining({ categoryId: 'c1' }));
  });

  it('waits for 3 characters and debounces typing into one request', async () => {
    renderForm();
    type('j');
    type('ju');
    expect(screen.getByText(/at least 3 characters/)).toBeTruthy();
    type('jua');
    type('juan');
    await screen.findByRole('option');
    expect(api.partnerSearch).toHaveBeenCalledTimes(1);
    expect(api.partnerSearch).toHaveBeenCalledWith('juan', expect.anything());
  });

  it('cancels a stale request so its results never replace newer ones', async () => {
    let firstSignal;
    api.partnerSearch.mockImplementationOnce((_q, { signal }) => {
      firstSignal = signal;
      return new Promise(() => {});
    });
    renderForm();
    type('jua');
    await waitFor(() => expect(firstSignal).toBeTruthy());
    type('juan');
    expect(firstSignal.aborted).toBe(true);
    await screen.findByRole('option', { name: /Juan/ });
  });

  it('shows the empty and error states', async () => {
    api.partnerSearch.mockResolvedValueOnce({ data: [], meta: {} });
    renderForm();
    type('zzz');
    expect(await screen.findByText('No verified players found.')).toBeTruthy();
    api.partnerSearch.mockRejectedValueOnce(new Error('Too many searches'));
    type('zzzz');
    expect((await screen.findByRole('alert')).textContent).toBe('Too many searches');
  });

  it('selects with the keyboard, shows the partner chip, and removing it clears the pick', async () => {
    renderForm();
    type('jua');
    await screen.findByRole('option');
    fireEvent.keyDown(searchBox(), { key: 'ArrowDown' });
    expect(screen.getByRole('option').getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(searchBox(), { key: 'Enter' });
    const chip = screen.getByTestId('picked-player');
    expect(chip.textContent).toContain('Juan Dela Cruz');
    expect(screen.queryByRole('combobox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Remove Juan Dela Cruz' }));
    expect(screen.queryByTestId('picked-player')).toBeNull();
    expect(searchBox().value).toBe('');
  });

  it('shows the name plus the Tournament Player ID that matched', async () => {
    api.partnerSearch.mockResolvedValueOnce({ data: [{ ...JUAN, tournamentPlayerId: 'TP-ABCD2345' }], meta: {} });
    renderForm();
    type('TP-ABCD2345');
    const option = await screen.findByRole('option', { name: /Juan Dela Cruz/ });
    expect(option.textContent).toContain('Tournament Player ID · TP-ABCD2345');
  });

  it('shows the name plus the typed email, never an email from the API', async () => {
    api.partnerSearch.mockResolvedValueOnce({ data: [{ ...JUAN, email: 'leaked@example.com' }], meta: {} });
    renderForm();
    type('Juan@Example.com');
    const option = await screen.findByRole('option', { name: /Juan Dela Cruz/ });
    expect(option.textContent).toContain('Email · juan@example.com');
    expect(option.textContent).not.toContain('leaked');
  });

  it('treats a lowercase Tournament Player ID as an ID search', async () => {
    api.partnerSearch.mockResolvedValueOnce({ data: [{ ...JUAN, tournamentPlayerId: 'TP-ABCD2345' }], meta: {} });
    renderForm();
    type('tp-abcd2345');
    const option = await screen.findByRole('option', { name: /Juan Dela Cruz/ });
    expect(option.textContent).toContain('Tournament Player ID · TP-ABCD2345');
  });

  it('explains why a matching player is not listed, and never lets them be picked', async () => {
    api.partnerSearch.mockResolvedValueOnce({
      data: [],
      meta: { unavailable: [{ id: 'u3', name: 'Ana Reyes', reason: 'Ana Reyes needs a complete address (region, province, city, barangay) on their profile before entering' }] },
    });
    renderForm();
    type('ana');
    expect(await screen.findByText(/Ana Reyes needs a complete address/)).toBeTruthy();
    expect(screen.getByText('No players you can enter with.')).toBeTruthy();
    expect(screen.queryByRole('option')).toBeNull();
    fireEvent.keyDown(searchBox(), { key: 'ArrowDown' });
    fireEvent.keyDown(searchBox(), { key: 'Enter' });
    expect(screen.queryByTestId('picked-player')).toBeNull();
  });

  it('adds no match line for a name search', async () => {
    renderForm();
    type('jua');
    const option = await screen.findByRole('option');
    expect(option.textContent).not.toMatch(/Email ·|Tournament Player ID ·/);
  });

  it('titles the form with the real category', () => {
    render(<EntryForm tournament={tournament} category={{ _id: 'c2', type: 'doubles', gender: 'womens', ageGroup: 'U18' }} onClose={vi.fn()} onSubmitted={vi.fn()} />);
    expect(screen.getByText("Enter Women's · Doubles · U18")).toBeTruthy();
  });

  it('closes the list on Escape', async () => {
    renderForm();
    type('jua');
    await screen.findByRole('option');
    fireEvent.keyDown(searchBox(), { key: 'Escape' });
    expect(screen.queryByRole('option')).toBeNull();
  });

  it('sends the picked partner id on submit', async () => {
    api.create.mockResolvedValue({ data: { status: 'pending_partner' } });
    renderForm();
    type('jua');
    fireEvent.click(await screen.findByRole('option'));
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    const confirm = await screen.findByRole('dialog', { name: 'Send this entry invitation?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Send invitation' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith('t1', { categoryId: 'c1', partnerId: 'u2' }));
  });
});
