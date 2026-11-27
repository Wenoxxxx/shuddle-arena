import { expect, test } from '@playwright/test';

// Headless Chromium hides scrollbars by default.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] }, viewport: { width: 1280, height: 700 } });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/auth/me')
      ? { id: 'p', email: 'player@example.test', label: 'Player', roles: ['player'], profile: { firstName: 'Player' } }
      : [];
    return route.fulfill({ json: { data } });
  });
});

test('the page scrollbar shows only while the pane can scroll', async ({ page }) => {
  await page.goto('/player/pickleball-rules');
  const bar = page.locator('main.dashboard-shell + .floating-scrollbar');
  const main = page.locator('main.dashboard-shell');
  await expect(bar).toHaveClass(/is-visible/);

  await main.evaluate(element => { element.firstElementChild.style.cssText = 'height:100px;overflow:hidden'; });
  await expect(bar).not.toHaveClass(/is-visible/);

  // A route change replaces the pane's content; the new content must be tracked too.
  await main.evaluate(element => {
    const next = document.createElement('div');
    next.style.height = '2000px';
    element.append(next);
  });
  await expect(bar).toHaveClass(/is-visible/);
});

test('native scrollbars use the shared thin style and take no space without overflow', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', `
    <div id="box" style="position:fixed;inset:0 auto auto 0;z-index:99999;width:200px;height:200px;overflow:auto;background:#fff">
      <div id="inner" style="height:800px"></div>
    </div>`));
  const box = page.locator('#box');
  const gutter = () => box.evaluate(element => element.offsetWidth - element.clientWidth);
  expect(await gutter()).toBe(12);
  await page.locator('#inner').evaluate(element => { element.style.height = '50px'; });
  expect(await gutter()).toBe(0);
});
