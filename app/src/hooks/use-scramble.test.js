import { expect, test } from 'vitest';
import { scrambleText } from './use-scramble';

test('scrambleText keeps the shape, settles left to right and ends on the real text', () => {
  expect(scrambleText('₱12,345.60', 0)).toMatch(/^₱\d{2},\d{3}\.\d{2}$/);
  expect(scrambleText('123456', 0.5)).toMatch(/^123\d{3}$/);
  expect(scrambleText('₱12,345.60', 1)).toBe('₱12,345.60');
});
