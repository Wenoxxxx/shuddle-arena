import { expect, test } from '@playwright/test';

test('staff filter reports, connect Drive and save a PDF', async ({ page }) => {
  const requested = [];
  let drive = { configured: true, connected: false, folderUrl: null };
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    let payload = { data: [], meta: { page: 1, limit: 10, total: 0 } };
    if (url.pathname.endsWith('/auth/me')) {
      payload = { data: { id: 'TEST-STAFF', email: 'staff@example.test', label: 'Test Staff', roles: ['staff'], profile: { firstName: 'Test', lastName: 'Staff' } } };
    } else if (url.pathname.endsWith('/drive/status')) {
      payload = { data: drive };
    } else if (url.pathname.endsWith('/drive/reports')) {
      payload = { data: { folderUrl: 'https://drive.google.com/drive/folders/test' } };
    } else if (url.pathname.endsWith('/staff/reports/revenue')) {
      requested.push(url.search);
      payload = { data: { columns: [{ label: 'Date' }, { label: 'Payments', align: 'right' }, { label: 'Collected (PHP)', align: 'right' }], rows: [['2026-11-25', 2, 900], ['2026-11-24', 1, 450]], summary: [{ label: 'Collected before refunds (PHP)', value: 1350 }, { label: 'Payments', value: 3 }, { label: 'Average per day (PHP)', value: 675 }], total: 2, truncated: false, from: '2026-11-24', to: '2026-11-25' } };
    } else if (url.pathname.endsWith('/staff/reports/tournaments')) {
      requested.push(url.search);
      payload = { data: { columns: ['Tournament', 'Sport', 'Status', 'Venue', 'Starts', 'Ends', 'Entries', 'Active entries'].map(label => ({ label })), rows: [['TEST DATA - Cup', 'badminton', 'open', 'Arena', '2026-12-01', '2026-12-02', 4, 2]], summary: [{ label: 'Tournaments', value: 1 }, { label: 'Entries', value: 4 }, { label: 'Active entries', value: 2 }], total: 1, truncated: false } };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  const fits = async () => expect(await page.locator('main').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  const choose = async (name, option) => {
    await page.getByRole('combobox', { name, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };

  for (const viewport of [{ width: 360, height: 900 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/staff/reports');
    await expect(page.getByRole('cell', { name: '2026-11-24' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeVisible();
    await fits();
  }

  await choose('Group by', 'Weekly');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(() => requested.at(-1)).toContain('group=week');
  await choose('Report', 'Tournaments');
  await expect(page.getByRole('cell', { name: 'TEST DATA - Cup' })).toBeVisible();
  await choose('Tournament status', 'open');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(() => requested.at(-1)).toContain('status=open');
  await page.getByRole('button', { name: 'Remove Tournament status filter' }).click();
  await expect.poll(() => requested.at(-1)).not.toContain('status');

  drive = { configured: true, connected: true, folderUrl: 'https://drive.google.com/drive/folders/test' };
  await page.reload();
  await expect(page.getByText('Open Drive folder')).toBeVisible();
  await page.getByRole('button', { name: 'Download and save to Drive' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Download and save to Drive' }).click();
  await download;
  await expect(page.getByText('Saved to Google Drive and downloaded.')).toBeVisible();
});
