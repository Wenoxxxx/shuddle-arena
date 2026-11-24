import { expect, test } from '@playwright/test';

test('a page opens at the top, even with a dialog, and integration activity is paged', async ({ page }) => {
  const history = Array.from({ length: 12 }, (_, index) => ({
    _id: `h${index}`, key: 'google', action: 'enabled_changed', enabled: true,
    changedAt: '2026-11-01T00:00:00Z', changedByName: `Admin ${index}`, changedByEmail: 'admin@example.test',
  }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/auth/me') ? { id: 'a', email: 'admin@example.test', label: 'Admin', roles: ['superadmin'], profile: { firstName: 'Admin' } }
      : path.endsWith('/integrations/history') ? history
      : path.endsWith('/integrations/request-otp') ? { email: 'a***@example.test' }
      : path.endsWith('/auth/integrations') ? {}
      : [];
    return route.fulfill({ json: { data, meta: { page: 1, total: 0 } } });
  });
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto('/superadmin/settings');
  const main = page.locator('main.dashboard-shell');
  const scrollTop = () => main.evaluate(element => element.scrollTop);

  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByText('Admin 0 (')).toBeVisible();
  // The dialog covers the window rather than the page, so focusing it cannot scroll the pane.
  expect(await page.locator('.popup-scrim').evaluate(element => element.getBoundingClientRect().height)).toBe(700);
  expect(await scrollTop()).toBe(0);
  await page.keyboard.press('Escape');

  const rows = page.locator('ol > li');
  await expect(rows).toHaveCount(10);
  await page.getByRole('button', { name: 'Next integration activity page' }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole('button', { name: 'Previous integration activity page' }).click();

  await main.evaluate(element => element.scrollTo({ top: 400, behavior: 'instant' }));
  await expect.poll(scrollTop).toBeGreaterThan(0);
  await page.locator('a[href="/superadmin/audit"]').first().click();
  await expect(page).toHaveURL(/audit/);
  await expect.poll(scrollTop).toBe(0);
});
