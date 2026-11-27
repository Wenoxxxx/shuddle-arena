import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { useUrlStep } from './use-url-step';

function Panel() {
  const [step, open, close] = useUrlStep('action');
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <p data-testid="step">{step || 'none'}</p>
      <p data-testid="url">{location.search}</p>
      <p data-testid="depth">{location.state?.inPageDepth ?? 0}</p>
      <button type="button" onClick={() => open('postpone')}>Postpone</button>
      <button type="button" onClick={() => open('cancel')}>Cancel tournament</button>
      <button type="button" onClick={close}>Close</button>
      <button type="button" onClick={() => navigate(-1)}>Browser back</button>
    </div>
  );
}

const renderAt = (entries, index) => render(
  <MemoryRouter initialEntries={entries} initialIndex={index}><Panel /></MemoryRouter>,
);
const click = async name => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const text = id => screen.getByTestId(id).textContent;

afterEach(cleanup);

describe('useUrlStep', () => {
  it('opens a step in the URL as a new history entry that Back closes', async () => {
    renderAt(['/before', '/t?view=detail'], 1);
    await click('Postpone');
    expect(text('url')).toBe('?view=detail&action=postpone');
    expect(text('depth')).toBe('1');
    await click('Browser back');
    expect(text('step')).toBe('none');
    expect(text('url')).toBe('?view=detail');
  });

  it('closes by stepping back off its own entry, so Back does not reopen it', async () => {
    renderAt(['/t?view=detail'], 0);
    await click('Postpone');
    await click('Close');
    expect(text('step')).toBe('none');
    expect(text('depth')).toBe('0');
  });

  it('switching to another step replaces the open one, so one Back still closes it', async () => {
    renderAt(['/t'], 0);
    await click('Postpone');
    await click('Cancel tournament');
    expect(text('step')).toBe('cancel');
    expect(text('depth')).toBe('1');
    await click('Browser back');
    expect(text('step')).toBe('none');
  });

  it('closes a step opened from a link in place, without leaving the page', async () => {
    renderAt(['/before', '/t?action=postpone'], 1);
    expect(text('step')).toBe('postpone');
    await click('Close');
    expect(text('step')).toBe('none');
    expect(text('url')).toBe('');
  });
});
