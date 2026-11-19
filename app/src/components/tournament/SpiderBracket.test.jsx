import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import SpiderBracket from './SpiderBracket';

it('keeps full doubles names and suffixes in the bracket image', () => {
  const label = 'Juan de los Santos Jr. / Ramon de la Cruz III';
  const match = { id: 'final', sides: [{ label }, { label: 'BYE', bye: true }], status: 'bye' };
  const view = render(<SpiderBracket rounds={[{ roundNo: 1, name: 'Final', matches: [match] }]}
    champion={{ name: label }} />);
  const svg = screen.getByRole('img', { name: 'Knockout bracket' });
  expect([...svg.querySelectorAll('text')].filter(node => node.textContent === label)).toHaveLength(2);
  view.unmount();
});
