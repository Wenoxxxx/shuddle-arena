import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/auth/me')
      ? { id: 'p', email: 'player@example.test', label: 'Player', roles: ['player'], profile: { firstName: 'Player' } }
      : [];
    return route.fulfill({ json: { data } });
  });
});

test('desktop categories fold, and the rail opens a flyout', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto('/player/pickleball-rules');
  const nav = page.getByRole('navigation', { name: 'Sidebar navigation' });
  await expect(nav.getByRole('link', { name: 'Book a Court' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Matches' })).toBeHidden();

  await nav.getByRole('button', { name: 'Compete' }).click();
  await expect(nav.getByRole('link', { name: 'Matches' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Book a Court' })).toBeHidden();
  await nav.getByRole('link', { name: 'Matches' }).click();
  await expect(page).toHaveURL(/\/player\/matches$/);
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath('desktop.png') });

  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await nav.getByRole('button', { name: 'Community' }).hover();
  const flyoutLink = page.getByRole('dialog').getByRole('link', { name: 'Reviews' });
  await expect(flyoutLink).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: testInfo.outputPath('rail.png') });
  await flyoutLink.click();
  await expect(page).toHaveURL(/\/player\/reviews$/);
  await expect(flyoutLink).toBeHidden();
});

test('mobile drawer keeps its account menu on screen', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto('/player/pickleball-rules');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const sidebar = page.getByRole('complementary', { name: 'Main navigation' });
  await sidebar.getByRole('button', { name: /^Account menu/ }).click();
  await expect(sidebar.getByRole('menu')).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: testInfo.outputPath('mobile.png') });
});
