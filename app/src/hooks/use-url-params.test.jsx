import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useUrlParams } from './use-url-params';

const DEFAULTS = { tab: 'all', q: '', page: 0 };

function Filters() {
  const [{ tab, q, page }, setParams] = useUrlParams(DEFAULTS);
  const { search } = useLocation();
  return (
    <div>
      <p data-testid="values">{JSON.stringify({ tab, q, page })}</p>
      <p data-testid="search">{search}</p>
      <button type="button" onClick={() => setParams({ tab: 'unpaid', page: 0 })}>Unpaid tab</button>
      <button type="button" onClick={() => { setParams({ tab: 'paid' }); setParams({ page: 0 }); }}>Paid tab, two calls</button>
      <button type="button" onClick={() => setParams(current => ({ page: current.page + 1 }))}>Next page</button>
      <button type="button" onClick={() => { setParams(current => ({ page: current.page + 1 })); setParams(current => ({ page: current.page + 1 })); }}>Skip a page</button>
      <button type="button" onClick={() => setParams({ tab: 'all', q: '' })}>Reset</button>
    </div>
  );
}

const values = () => JSON.parse(screen.getByTestId('values').textContent);
const search = () => screen.getByTestId('search').textContent;
const renderAt = url => render(<MemoryRouter initialEntries={[url]}><Filters /></MemoryRouter>);
// Updates are written after the handler finishes, so let the queued write run.
const click = async name => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };

afterEach(cleanup);

describe('useUrlParams', () => {
  it('reads values from the URL, parsing numbers and filling defaults', () => {
    renderAt('/payments?tab=paid&page=3');
    expect(values()).toEqual({ tab: 'paid', q: '', page: 3 });
  });

  it('ignores a page that is not a number', () => {
    renderAt('/payments?page=abc');
    expect(values().page).toBe(0);
  });

  it('changes several keys in one update and keeps the others', async () => {
    renderAt('/payments?page=4&q=juan');
    await click('Unpaid tab');
    expect(values()).toEqual({ tab: 'unpaid', q: 'juan', page: 0 });
    expect(search()).toBe('?q=juan&tab=unpaid');
  });

  it('merges separate updates made in the same event instead of keeping only the last', async () => {
    renderAt('/payments?page=4');
    await click('Paid tab, two calls');
    expect(values()).toEqual({ tab: 'paid', q: '', page: 0 });
  });

  it('applies functional updates to the latest values, including earlier ones in the same event', async () => {
    renderAt('/payments?page=1');
    await click('Next page');
    await click('Skip a page');
    expect(values().page).toBe(4);
  });

  it('leaves defaults out of the URL', async () => {
    renderAt('/payments?tab=paid&q=juan&other=kept');
    await click('Reset');
    expect(search()).toBe('?other=kept');
  });
});
