import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 360, height: 700 }, { width: 1280, height: 700 }]) {
  test(`page header sticks and condenses without shifting content at ${viewport.width}px`, async ({ page }) => {
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const data = path.endsWith('/auth/me')
        ? { id: 'p', email: 'player@example.test', label: 'Player', roles: ['player'], profile: { firstName: 'Player' } }
        : [];
      return route.fulfill({ json: { data } });
    });
    await page.setViewportSize(viewport);
    await page.goto('/player/pickleball-rules');
    const header = page.locator('[data-page-header]');
    await expect(header).toBeVisible();
    await expect(header).not.toHaveAttribute('data-stuck');
    await page.evaluate(() => document.fonts.ready);
    const main = page.locator('main.dashboard-shell');
    const height = await main.evaluate(element => element.scrollHeight);

    await main.evaluate(element => element.scrollTo(0, 300));
    await expect(header).toHaveAttribute('data-stuck');
    await expect(header.locator('.page-header-lead')).toHaveCSS('opacity', '0');
    const gap = await header.evaluate(element => element.getBoundingClientRect().top - element.closest('main').getBoundingClientRect().top);
    expect(Math.abs(gap)).toBeLessThanOrEqual(1);
    expect(await main.evaluate(element => element.scrollHeight)).toBe(height);
    expect(await main.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);

    await main.evaluate(element => element.scrollTo(0, 0));
    await expect(header).not.toHaveAttribute('data-stuck');
  });
}
