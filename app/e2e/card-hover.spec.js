import { expect, test } from '@playwright/test';

test('only the innermost hovered surface is outlined', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: {
    data: new URL(route.request().url()).pathname.endsWith('/auth/me')
      ? { id: 'p', email: 'player@example.test', label: 'Player', roles: ['player'], profile: { firstName: 'Player' } }
      : [],
  } }));
  await page.goto('/player/pickleball-rules');
  await expect(page.locator('.route-fade [data-slot=card]').first()).toBeVisible();
  // Built by hand: which pages nest cards depends on live data.
  await page.locator('.route-fade').evaluate(element => {
    element.innerHTML = '<div data-slot="card" id="outer" style="padding:40px"><p id="text">Text</p><div data-slot="card" id="inner">Inner</div></div>';
  });
  const color = id => page.locator(id).evaluate(element => getComputedStyle(element).borderTopColor);
  const rest = await color('#outer');

  await page.locator('#text').hover();
  await expect.poll(() => color('#outer')).not.toBe(rest);
  expect(await color('#inner')).toBe(rest);

  await page.locator('#inner').hover();
  await expect.poll(() => color('#outer')).toBe(rest);
  await expect.poll(() => color('#inner')).not.toBe(rest);
});
