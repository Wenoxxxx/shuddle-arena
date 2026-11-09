import { expect, test } from '@playwright/test';

/** Smoke: the dev server serves the app shell, so the harness is wired correctly. */
test('app loads the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();
});
