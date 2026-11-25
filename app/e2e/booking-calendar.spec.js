import { expect, test } from '@playwright/test';
import { manilaDate } from '../../shared/booking-calendar.mjs';

test('a player reviews a range on mobile and keeps the date after a conflict', async ({ page }) => {
  const date = manilaDate(new Date(), 1);
  const requests = [];
  let taken = false;
  const courts = Array.from({ length: 5 }, (_, i) => ({
    _id: String(i), name: 'Court ' + i, sport: 'pickleball', type: 'standard', hourlyRate: 450,
    openTime: '08:00', closeTime: '22:00',
  }));
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    let data = [];
    if (url.pathname.endsWith('/auth/me')) data = { id: 'p', roles: ['player'], profile: { firstName: 'Player' } };
    if (url.pathname.endsWith('/bookings/availability')) {
      requests.push(url.search);
      data = courts.map(court => ({ ...court, slots: Array.from({ length: 24 }, (_, hour) =>
        ({ state: hour < 8 || hour >= 22 ? 'closed' : taken && hour === 10 ? 'booked' : 'open' })) }));
    }
    if (url.pathname.endsWith('/bookings') && route.request().method() === 'POST') {
      taken = true;
      const { slots } = route.request().postDataJSON();
      expect(slots.map(slot => [slot.courtId, slot.startAt])).toEqual([
        ['0', date + 'T02:00:00.000Z'],
        ['0', date + 'T05:00:00.000Z'],
        ['1', date + 'T02:00:00.000Z'],
      ]);
      return route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Taken' } } });
    }
    return route.fulfill({ json: { data, ongoingTournaments: [{ _id: 'cup', name: 'Arena Cup' }] } });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/player/book');
  const dayLabel = options => new Date(date + 'T00:00:00').toLocaleDateString('en-US', options);
  const picker = page.getByLabel('Date', { exact: true });
  await picker.click();
  if (date.slice(0, 7) !== manilaDate().slice(0, 7)) await page.getByRole('button', { name: '›', exact: true }).click();
  await page.getByRole('button', { name: dayLabel({ month: 'long', day: 'numeric', year: 'numeric' }) }).click();
  await page.getByLabel('Filter courts').click();
  await page.getByRole('option', { name: 'Court 3' }).click();
  await expect(page.getByRole('button', { name: /^Court 0/ })).toHaveCount(0);
  await page.getByLabel('Filter courts').click();
  await page.getByRole('option', { name: 'All courts' }).click();
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeDisabled();
  await page.getByRole('button', { name: 'Show earlier times' }).click();
  await page.getByRole('button', { name: 'Next day' }).click();
  const court = name => page.getByRole('heading', { level: 3 }).getByRole('button', { name });
  await expect(court(/^Court 0/)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('heading', { name: 'TOURNAMENT ONGOING' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Arena Cup' })).toHaveAttribute('href', '/player/tournaments/cup');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Court 0, 10 am – 11 am, open' }).click();
  await page.getByRole('button', { name: 'Court 0, 11 am – 12 pm, open' }).click();
  await page.getByRole('button', { name: 'Court 0, 1 pm – 2 pm, open' }).click();
  await court(/^Court 1/).click();
  await expect(court(/^Court 0/)).toContainText('3 selected');
  await page.getByRole('button', { name: /^Court 1, 10 am.*open$/ }).click();
  await page.getByRole('button', { name: 'Request booking' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('1,800.00');
  await dialog.getByRole('button', { name: 'Request booking' }).click();
  await expect(page.getByText('This time was just taken')).toBeVisible();
  await court(/^Court 0/).click();
  await expect(page.getByRole('button', { name: 'Court 0, 10 am – 11 am, booked' })).toBeDisabled();
  await expect(picker).toContainText(dayLabel({ month: 'short', day: 'numeric', year: 'numeric' }));
  expect(requests.at(-1)).toBe('?date=' + date);
});
