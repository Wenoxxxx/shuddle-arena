import { describe, expect, it } from 'vitest';
import { pageCategory } from './role-config';

describe('pageCategory', () => {
  it.each([
    ['/player/history', 'Compete'],
    ['/player/history/abc', 'Compete'],
    ['/player/tournaments', 'Compete'],
    ['/player/reviews', 'Community'],
    ['/court-owner/courts', 'Facility'],
    ['/superadmin/dashboard', 'Overview'],
    ['/organizer/registrations/1', 'Events'],
    ['/staff/settings', 'Account'],
    ['/player/unknown', undefined],
    ['/', undefined],
  ])('%s is %s', (path, label) => expect(pageCategory(path)).toBe(label));
});
