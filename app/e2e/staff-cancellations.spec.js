import { expect, test } from '@playwright/test';

test('staff see cancellation reasons without the page overflowing', async ({ page }) => {
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    let payload = { data: [], meta: { page: 1, limit: 10, total: 0 } };
    if (url.pathname.endsWith('/auth/me')) {
      payload = { data: { id: 'TEST-STAFF', email: 'staff@example.test', label: 'Test Staff', roles: ['staff'], profile: { firstName: 'Test', lastName: 'Staff' } } };
    } else if (url.pathname.endsWith('/bookings') && url.searchParams.get('status') === 'cancelled') {
      payload = {
        data: [{ _id: 'b1', playerName: 'Test Player', courtName: 'Court 2', startAt: '2026-11-22T11:00:00Z', endAt: '2026-11-22T13:00:00Z', status: 'cancelled', paymentStatus: 'unpaid', cancellationReason: 'Injured ankle during practice' }],
        meta: { page: 1, limit: 10, total: 1 },
      };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });

  for (const viewport of [{ width: 360, height: 800 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/staff/schedule');
    await page.getByRole('tab', { name: 'Cancelled' }).click();
    await expect(page.getByText('Injured ankle during practice')).toBeVisible();
    await expect(page.getByText('Test Player')).toBeVisible();
    const tabs = page.getByRole('tablist', { name: 'Schedule views' });
    expect(await tabs.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await page.locator('main').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
});
