import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { useBack } from './use-back';

function Detail() {
  const goBack = useBack('/list');
  return <button type="button" onClick={goBack}>Back</button>;
}

function List() {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate('/detail')}>Open detail</button>;
}

const renderAt = path => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/list" element={<List />} />
      <Route path="/filtered" element={<p>Filtered list</p>} />
      <Route path="/detail" element={<Detail />} />
    </Routes>
  </MemoryRouter>,
);

afterEach(cleanup);

describe('useBack', () => {
  it('returns to the previous in-app page', () => {
    render(
      <MemoryRouter initialEntries={['/filtered', '/detail']} initialIndex={1}>
        <Routes>
          <Route path="/filtered" element={<p>Filtered list</p>} />
          <Route path="/detail" element={<Detail />} />
        </Routes>
      </MemoryRouter>,
    );
    // A pre-seeded entry has a real key, like a page reached by clicking a link.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Filtered list')).toBeTruthy();
  });

  it('goes back after navigating within the app', () => {
    renderAt('/list');
    fireEvent.click(screen.getByRole('button', { name: 'Open detail' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Open detail' })).toBeTruthy();
  });

  it('falls back to its page when the link was opened directly', () => {
    renderAt('/detail');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Open detail' })).toBeTruthy();
  });
});
