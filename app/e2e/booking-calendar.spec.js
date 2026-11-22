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
      expect(slots.map(slot => slot.courtId)).toEqual(['0', '1']);
      expect(slots[0].startAt).toBe(date + 'T02:00:00.000Z');
      return route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Taken' } } });
    }
    return route.fulfill({ json: { data, ongoingTournaments: [{ _id: 'cup', name: 'Arena Cup' }] } });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/player/book');
  await expect(page.getByRole('button', { name: 'Calendar', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Date', { exact: true }).fill(date);
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await page.getByRole('button', { name: 'Choose time' }).first().click();
  await expect(page.getByRole('group', { name: 'Sport', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'TOURNAMENT ONGOING' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Arena Cup' })).toHaveAttribute('href', '/player/tournaments/cup');
  const scroll = page.getByRole('region', { name: 'Hourly court availability' });
  await expect(scroll).toBeVisible();
  expect(await scroll.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Court 0, 10 am – 11 am, open' }).click();
  await page.getByRole('button', { name: 'Court 0, 11 am – 12 pm, open' }).click();
  await page.getByRole('button', { name: /^Court 1, 10 am.*open$/ }).click();
  await page.getByRole('button', { name: 'Request booking' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('1,350.00');
  await dialog.getByRole('button', { name: 'Request booking' }).click();
  await expect(page.getByText('This time was just taken')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Court 0, 10 am – 11 am, booked' })).toBeDisabled();
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue(date);
  expect(requests.at(-1)).toBe('?date=' + date);
});
