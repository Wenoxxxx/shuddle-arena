import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { useConfirm } from './use-confirm';

function Page() {
  const [requestConfirm, confirmDialog] = useConfirm();
  const [answer, setAnswer] = useState('none');
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      {confirmDialog}
      <p data-testid="answer">{answer}</p>
      <p data-testid="depth">{location.state?.inPageDepth ?? 0}</p>
      <button type="button" onClick={async () => setAnswer(String(await requestConfirm({ title: 'Close registration?' })))}>Ask</button>
      <button type="button" onClick={() => navigate(-1)}>Browser back</button>
    </div>
  );
}

const renderPage = () => render(<MemoryRouter initialEntries={['/organizer/tournaments?view=detail']}><Page /></MemoryRouter>);
const click = async name => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };
const answer = () => screen.getByTestId('answer').textContent;

afterEach(cleanup);

describe('useConfirm', () => {
  it('opens the dialog on its own history entry', async () => {
    renderPage();
    await click('Ask');
    expect(screen.getByRole('dialog', { name: 'Close registration?' })).toBeTruthy();
    expect(screen.getByTestId('depth').textContent).toBe('1');
  });

  it('closes as "Keep" when Back is pressed, staying on the page', async () => {
    renderPage();
    await click('Ask');
    await act(async () => { fireEvent.click(screen.getByText('Browser back')); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(answer()).toBe('false');
    expect(screen.getByTestId('depth').textContent).toBe('0');
  });

  it('answers only after stepping off its entry, so nothing is left to Back into', async () => {
    renderPage();
    await click('Ask');
    await click('Confirm');
    expect(answer()).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('depth').textContent).toBe('0');
  });

  it('answers false from the Keep button', async () => {
    renderPage();
    await click('Ask');
    await click('Keep');
    expect(answer()).toBe('false');
  });
});
