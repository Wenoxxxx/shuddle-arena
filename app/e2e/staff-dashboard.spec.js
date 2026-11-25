import { expect, test } from '@playwright/test';

test('staff manage a queued arrival from the dashboard', async ({ page }) => {
  await page.clock.install({ time: '2026-11-25T08:10:00Z' });
  const booking = { _id: 'b1', courtId: 'c1', playerName: 'Test Player', courtName: 'Court 01', startAt: '2026-11-25T08:00:00Z', endAt: '2026-11-25T09:00:00Z', durationMinutes: 60, status: 'confirmed', paymentStatus: 'unpaid', amount: 300 };
  const bookings = [booking, { ...booking, _id: 'b2', playerName: 'Later Player', startAt: '2026-11-25T09:00:00Z', endAt: '2026-11-25T10:00:00Z', status: 'pending' }];
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    let data = [];
    if (url.pathname.endsWith('/auth/me')) data = { id: 'TEST-STAFF', email: 'staff@example.test', label: 'Test Staff', roles: ['staff'], profile: { firstName: 'Test', lastName: 'Staff' } };
    else if (url.pathname.endsWith('/courts/all')) data = [{ _id: 'c1', name: 'Court 01', status: 'available', hourlyRate: 300, openTime: '08:00', closeTime: '22:00' }];
    else if (url.pathname.endsWith('/bookings/summary')) data = [{ date: '2026-11-18', bookings: 4, bookedMinutes: 360 }, { date: '2026-11-25', bookings: 2, bookedMinutes: 120 }];
    else if (url.pathname.endsWith('/bookings')) data = bookings;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data, meta: { page: 1, limit: 100, total: 2 } }) });
  });

  for (const viewport of [{ width: 360, height: 800 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/staff/dashboard');
    await expect(page.getByText('All courts · 2 to arrive · 0 checked in')).toBeVisible();
    await expect(page.getByText('10 min late')).toBeVisible();
    await expect(page.getByText('8 hr', { exact: true })).toBeVisible();
    expect(await page.locator('main').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.getByText('10 min late').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/staff-dashboard-${viewport.width}.png` });
    await page.getByRole('button', { name: 'Manage Test Player' }).click();
    await expect(page.getByRole('button', { name: 'Check in', exact: true })).toBeVisible();
  }
});
