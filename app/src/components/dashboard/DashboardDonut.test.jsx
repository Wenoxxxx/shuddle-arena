import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import DashboardDonut from './DashboardDonut';

afterEach(cleanup);

const segment = (label, value, tone) => ({ label, value, tone });

it('draws pie slices as closed wedges from the center instead of thick strokes', () => {
  const { container } = render(<DashboardDonut pie segments={[
    segment('Players', 17, 'green'), segment('Organizers', 4, 'purple'), segment('Staff', 3, 'amber'), segment('Owners', 1, 'blue'),
  ]} />);
  const slices = [...container.querySelectorAll('path')].map(path => path.getAttribute('d'));
  expect(slices).toHaveLength(4);
  for (const d of slices) expect(d).toMatch(/^M60 60L.+A57 57 0 [01] 1 .+Z$/);
  // Only the 17 of 25 slice spans more than half the pie.
  expect(slices.map(d => d.match(/A57 57 0 ([01])/)[1])).toEqual(['1', '0', '0', '0']);
  expect(container.querySelectorAll('circle[stroke-width="57"]')).toHaveLength(0);
});

it('draws a single full slice as a whole disc', () => {
  const { container } = render(<DashboardDonut pie segments={[segment('Players', 5, 'green'), segment('Owners', 0, 'blue')]} />);
  const slices = container.querySelectorAll('path');
  expect(slices).toHaveLength(1);
  expect(slices[0].getAttribute('d')).toBe('M3 60A57 57 0 1 1 117 60A57 57 0 1 1 3 60Z');
});
