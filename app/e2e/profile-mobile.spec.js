/* global process */
import { expect, test } from '@playwright/test';

const list = name => ({ data: [{ code: '1', name }, ...Array.from({ length: 30 }, (_, i) => ({ code: `x${i}`, name: `${name} ${i}` }))] });
const me = {
  id: 'p', email: 'alexander.fernandez@example.test', label: 'Test Player', roles: ['player'],
  profile: { firstName: 'Alexander', lastName: 'Fernandez', birthdate: '2003-09-25', sex: 'female', phone: '09171234567', address: { regionCode: '1', provinceCode: '1', cityCode: '1' } },
};
const replies = [
  [/barangays/, list('Barangay Nazareth')],
  [/cities/, list('Cagayan de Oro City')],
  [/provinces/, list('Misamis Oriental')],
  [/regions/, list('Region X (Northern Mindanao)')],
  [/documents/, { data: [{ kind: 'valid_id', originalName: 'my-id-photo.jpg', size: 99999 }] }],
  [/verification/, { data: { status: 'none' } }],
  [/picture/, { data: { url: null } }],
  [/\/(auth\/me|profile)$/, { data: me }],
];

for (const width of [320, 390]) {
  test(`profile forms are compact on a ${width}px phone`, async ({ page }) => {
    const shot = async name => {
      if (!process.env.SHOTS) return;
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${process.env.SHOTS}/${width}-${name}.png` });
    };
    await page.route('**/api/**', route => {
      const { pathname } = new URL(route.request().url());
      const reply = replies.find(([pattern]) => pattern.test(pathname));
      return route.fulfill({ json: reply ? reply[1] : { data: [], meta: { total: 0 } } });
    });
    await page.setViewportSize({ width, height: 780 });
    await page.goto('/player/profile');

    const first = await page.getByLabel('First name').boundingBox();
    const last = await page.getByLabel('Last name').boundingBox();
    expect(last.y).toBe(first.y);
    // The save bar is on screen before any scrolling to the end of the form.
    await page.getByLabel('Contact number').scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeInViewport();
    await shot('form');

    await page.getByRole('combobox', { name: 'Barangay' }).click();
    await expect(page.getByRole('option', { name: 'Barangay Nazareth', exact: true })).toBeVisible();
    await shot('sheet');
    await expect.poll(async () => {
      const sheet = await page.locator('.select-sheet').boundingBox();
      return [Math.round(sheet.width), Math.round(sheet.y + sheet.height)];
    }).toEqual([width, 780]);
    await page.getByRole('option', { name: 'Barangay Nazareth', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Barangay' })).toContainText('Barangay Nazareth');

    if (process.env.SHOTS) await page.setViewportSize({ width, height: 1900 });
    await shot('details');
    for (const name of ['Tournament', 'Documents']) {
      await page.getByRole('tab', { name }).click();
      await shot(name);
      expect(await page.locator('main.dashboard-shell').evaluate(main => main.scrollWidth - main.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
}
