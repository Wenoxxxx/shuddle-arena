import { expect, test } from '@playwright/test';

const payloads = {
  '/auth/me': { id: 'TEST-ADMIN', email: 'admin@example.test', label: 'Test Admin', roles: ['superadmin'], profile: { firstName: 'Test', lastName: 'Admin' } },
  '/admin/overview': {
    users: 120, bookings: 340, tournaments: 6, courts: 8, paymentTotals: [{ _id: 'PHP', count: 25, amount: 48250 }],
    recent: Array.from({ length: 10 }, (_, index) => ({ _id: `a${index}`, reason: 'Updated a court', action: 'court_updated', targetType: 'court', createdAt: '2026-11-25T08:00:00Z' })),
  },
  '/admin/users/stats': { total: 120, players: 90, owners: 10, organizers: 12, staff: 8 },
  '/admin/reports': { daily: [{ date: '2026-11-20', revenue: 3200, bookings: 12 }] },
};

for (const viewport of [{ width: 360, height: 1600 }, { width: 1024, height: 1400 }, { width: 1440, height: 1400 }]) {
  test(`admin dashboard loads without layout shift at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      window.shifts = [];
      new PerformanceObserver(list => window.shifts.push(...list.getEntries().map(entry => ({
        value: entry.value, at: Math.round(entry.startTime),
        sources: entry.sources.map(source => `${source.node?.className ?? source.node?.nodeName} ${JSON.stringify(source.previousRect)} > ${JSON.stringify(source.currentRect)}`),
      })))).observe({ type: 'layout-shift', buffered: true });
    });
    const dashboardCalls = [];
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      const key = Object.keys(payloads).find(item => path.endsWith(item));
      if (path.includes('/admin/')) {
        dashboardCalls.push(path);
        await new Promise(resolve => { setTimeout(resolve, 600 + 400 * dashboardCalls.length); });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: key ? payloads[key] : [] }) });
    });

    await page.goto('/superadmin/dashboard');
    const primary = page.locator('.admin-dashboard-primary');
    await expect(primary).toBeVisible();
    const before = await primary.evaluate(node => node.offsetTop);
    await expect(page.getByText('₱48,250', { exact: true })).toBeVisible();
    await expect(page.getByText('₱3,200.00', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Total accounts')).toBeVisible();
    await page.waitForTimeout(800);
    expect(await primary.evaluate(node => node.offsetTop)).toBe(before);
    const shifts = await page.evaluate(() => window.shifts);
    expect(shifts.reduce((sum, entry) => sum + entry.value, 0), JSON.stringify(shifts, null, 1)).toBeLessThan(0.01);
  });
}
