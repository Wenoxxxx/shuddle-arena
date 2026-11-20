import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import PlayerSettings from './Settings';

vi.mock('../../lib/api', () => ({
  recoveryApi: { mine: () => Promise.resolve({ data: [] }), submit: () => Promise.resolve({}) },
}));

vi.mock('../../components/shared/DatePicker', () => ({ default: () => null }));
vi.mock('../../components/profile/SuffixField', () => ({ default: () => null }));

describe('player settings recover account tab', () => {
  it('opens the recovery form inside Settings', async () => {
    render(
      <MemoryRouter initialEntries={['/player/settings?tab=recovery']}>
        <PlayerSettings />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('tab', { name: 'Recover account' })).toBeTruthy();
    expect(await screen.findByText('Recovery form')).toBeTruthy();
  });
});
