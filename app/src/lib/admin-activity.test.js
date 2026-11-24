import { expect, it } from 'vitest';
import { groupActivity } from './admin-activity';

const now = new Date(2026, 10, 24, 15);
const entry = (day, hour, actorId = 'a', action = 'signed_in') => ({ actorId, action, reason: action, createdAt: new Date(2026, 10, day, hour).toISOString() });

it('groups by day and merges repeats only within the same day, actor and action', () => {
  const groups = groupActivity([entry(24, 14), entry(24, 13), entry(24, 12, 'b'), entry(23, 23, 'b'), entry(20, 9, null), entry(20, 8, null)], { now });
  expect(groups.map(group => [group.day, group.rows.map(row => row.count)])).toEqual([
    ['Today', [2, 1]], ['Yesterday', [1]], ['Nov 20, 2026', [1, 1]],
  ]);
});

it('stops at maxRows but still counts repeats of the last row', () => {
  const groups = groupActivity([entry(24, 14), entry(24, 13, 'b'), entry(24, 12, 'b'), entry(24, 11, 'c')], { now, maxRows: 2 });
  expect(groups[0].rows.map(row => row.count)).toEqual([1, 2]);
});
