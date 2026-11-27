import { expect, test } from '@playwright/test';

const TOURNAMENT = { _id: 't1', name: 'TEST DATA - Back Cup', status: 'open', venue: 'TEST Hall', categories: [] };

function mockApi(page, { roles, extra = () => null }) {
  return page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let payload = extra(path, url, route.request()) ?? { data: [], meta: { page: 1, limit: 20, total: 0 } };
    if (path.endsWith('/auth/me')) {
      payload = { data: { id: 'TEST-USER', email: 'user@example.test', label: 'Test User', roles, profile: { firstName: 'Test', lastName: 'User' } } };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
}

test('player Back returns to the tournament list with its filters', async ({ page }) => {
  await mockApi(page, {
    roles: ['player'],
    extra: path => {
      if (path.endsWith('/tournaments/t1')) return { data: TOURNAMENT };
      if (path.endsWith('/tournaments')) return { data: [TOURNAMENT], meta: { page: 1, limit: 20, total: 1 } };
      return null;
    },
  });

  await page.goto('/player/tournaments');
  await page.getByText('Open', { exact: true }).click();
  await page.getByText('Doubles', { exact: true }).click();
  await expect(page).toHaveURL(/status=open/);
  await page.getByRole('button', { name: /View details/ }).click();
  await expect(page.getByRole('heading', { name: 'TEST DATA - Back Cup' })).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/player\/tournaments\?(?=.*status=open)(?=.*type=doubles)/);
  await expect(page.getByText('Open', { exact: true })).toHaveClass(/bg-brand-accent/);
});

test('player Back on a directly opened tournament stays in the app', async ({ page }) => {
  await mockApi(page, {
    roles: ['player'],
    extra: path => (path.endsWith('/tournaments/t1') ? { data: TOURNAMENT } : null),
  });

  await page.goto('/player/tournaments/t1');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/player\/tournaments$/);
  await expect(page.getByRole('heading', { name: 'Tournaments' })).toBeVisible();
});

function organizerTournaments(page, tournaments, onRequest = () => null) {
  return mockApi(page, {
    roles: ['player', 'tournament_organizer'],
    extra: (path, url, request) => {
      const handled = onRequest(path, url, request);
      if (handled) return handled;
      if (path.endsWith('/tournaments/mine')) return { data: tournaments };
      if (path.endsWith('/organizer/current-tournament')) return { data: { tournament: null, tournaments: [] } };
      return null;
    },
  });
}

const tab = (page, name) => page.getByRole('tab', { name });

test('organizer Back and Forward step through the tournament page tabs, then leave it', async ({ page }) => {
  await organizerTournaments(page, [{ _id: 't1', name: 'TEST DATA - Tab Cup', status: 'draft', sport: 'badminton' }]);
  await page.goto('/organizer/tournaments');
  await page.getByRole('button', { name: 'Manage' }).click();
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Categories').click();
  await tab(page, 'Entries').click();

  await page.goBack();
  await expect(tab(page, 'Categories')).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await page.goForward();
  await expect(tab(page, 'Categories')).toHaveAttribute('aria-selected', 'true');

  // A refresh keeps the tab, and Back still steps through the tabs before leaving the tournament.
  await page.reload();
  await expect(tab(page, 'Categories')).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Manage' })).toBeVisible();
});

test('organizer All tournaments skips the tabs visited and lands on the list once', async ({ page }) => {
  await organizerTournaments(page, [{ _id: 't1', name: 'TEST DATA - Skip Cup', status: 'draft', sport: 'badminton' }]);
  await page.goto('/player/dashboard');
  await page.goto('/organizer/tournaments');
  await page.getByRole('button', { name: 'Manage' }).click();
  await tab(page, 'Categories').click();
  await tab(page, 'Entries').click();

  await page.getByRole('button', { name: 'All tournaments' }).click();
  await expect(page).toHaveURL(/\/organizer\/tournaments$/);
  await expect(page.getByRole('button', { name: 'Manage' })).toBeVisible();
  // The list is where Back would have led anyway: one more Back leaves the tournaments page.
  await page.goBack();
  await expect(page).toHaveURL(/\/player\/dashboard/);
});

test('organizer Back closes the edit form, and Cancel or Save do not leave a step behind', async ({ page }) => {
  await organizerTournaments(page, [{ _id: 't1', name: 'TEST DATA - Edit Cup', status: 'draft', sport: 'badminton' }]);
  await page.goto('/organizer/tournaments');
  await page.getByRole('button', { name: 'Manage' }).click();

  await page.getByRole('button', { name: 'Edit details' }).first().click();
  await expect(page).toHaveURL(/edit=details/);
  await expect(page.getByRole('button', { name: 'Cancel edit' })).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/edit=/);
  await expect(page.getByRole('button', { name: 'Cancel edit' })).toHaveCount(0);
  await expect(tab(page, 'Details')).toBeVisible();

  // Cancel steps back off the form's entry, so the next Back leaves the tournament instead of reopening the form.
  await page.getByRole('button', { name: 'Edit details' }).first().click();
  await page.getByRole('button', { name: 'Cancel edit' }).click();
  await expect(page).not.toHaveURL(/edit=/);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Manage' })).toBeVisible();
});

test('organizer Back closes the postpone panel and a confirmation dialog without leaving the tournament', async ({ page }) => {
  let postponed = false;
  await organizerTournaments(page, [{ _id: 't1', name: 'TEST DATA - Panel Cup', status: 'open', sport: 'badminton', startsAt: '2027-03-01T01:00:00.000Z', endsAt: '2027-03-02T09:00:00.000Z' }], path => {
    if (path.endsWith('/tournaments/t1/postpone')) { postponed = true; return { data: {} }; }
    return null;
  });
  await page.goto('/organizer/tournaments');
  await page.getByRole('button', { name: 'Manage' }).click();

  await page.getByRole('button', { name: 'Postpone', exact: true }).click();
  await expect(page).toHaveURL(/action=postpone/);
  await page.goBack();
  await expect(page).not.toHaveURL(/action=/);
  await expect(page.getByRole('heading', { name: 'TEST DATA - Panel Cup' })).toBeVisible();

  await page.getByRole('button', { name: 'Postpone', exact: true }).click();
  await page.getByRole('button', { name: 'Postpone tournament' }).click();
  const dialog = page.getByRole('dialog', { name: 'Postpone the tournament?' });
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/action=postpone/);
  expect(postponed).toBe(false);
});

test('organizer Close registration adds no history step to loop back into', async ({ page }) => {
  let status = 'open';
  await organizerTournaments(page, [], (path, url, request) => {
    if (path.endsWith('/tournaments/t1') && request.method() === 'PATCH') { status = 'closed'; return { data: { _id: 't1', status } }; }
    if (path.endsWith('/tournaments/mine')) return { data: [{ _id: 't1', name: 'TEST DATA - Close Cup', status, sport: 'badminton' }] };
    return null;
  });
  await page.goto('/organizer/tournaments');
  await page.getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('button', { name: 'Close registration' }).click();
  // Confirmation dialogs (where a branch adds them) answer through their own history entry, so accept any shown.
  for (let i = 0; i < 2 && status === 'open'; i += 1) {
    const confirm = page.getByRole('dialog').getByRole('button').first();
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
  }
  await expect(page.getByRole('heading', { name: 'TEST DATA - Close Cup' })).toBeVisible();
  await expect.poll(() => status).toBe('closed');

  await page.goBack();
  await expect(page.getByRole('button', { name: 'Manage' })).toBeVisible();
});

test('organizer ignores an unknown tab, and an edit link for a tournament that is no longer a draft', async ({ page }) => {
  await organizerTournaments(page, [{ _id: 't1', name: 'TEST DATA - Stale Cup', status: 'open', sport: 'badminton' }]);
  await page.goto('/organizer/tournaments?view=detail&id=t1&tab=nonsense&edit=details');
  await expect(page.getByRole('heading', { name: 'TEST DATA - Stale Cup' })).toBeVisible();
  await expect(tab(page, 'Details')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Cancel edit' })).toHaveCount(0);
  // Opened from a link, there is no list entry behind it: All tournaments goes to the list in place.
  await page.getByRole('button', { name: 'All tournaments' }).click();
  await expect(page).toHaveURL(/\/organizer\/tournaments$/);
});

test('organizer All tournaments, and the browser Back, return to the list page left', async ({ page }) => {
  const tournaments = Array.from({ length: 13 }, (_, index) => ({
    _id: `t${index + 1}`, name: `TEST DATA - Cup ${index + 1}`, status: 'draft', sport: 'badminton',
  }));
  await mockApi(page, {
    roles: ['player', 'tournament_organizer'],
    extra: path => {
      if (path.endsWith('/tournaments/mine')) return { data: tournaments };
      if (path.endsWith('/organizer/current-tournament')) return { data: { tournament: null, tournaments: [] } };
      return null;
    },
  });

  // 13 tournaments at 10 per page: page 2 shows Cup 11 to 13.
  await page.goto('/organizer/tournaments');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('TEST DATA - Cup 11')).toBeVisible();
  await page.getByRole('button', { name: 'Manage' }).first().click();
  await expect(page).toHaveURL(/(?=.*view=detail)(?=.*id=t11)/);

  await page.getByRole('button', { name: 'All tournaments' }).click();
  await expect(page).toHaveURL(/\/organizer\/tournaments$/);
  await expect(page.getByText('TEST DATA - Cup 11')).toBeVisible();

  // The browser's own Back gesture works the same way.
  await page.getByRole('button', { name: 'Manage' }).first().click();
  await expect(page).toHaveURL(/view=detail/);
  await page.goBack();
  await expect(page).toHaveURL(/\/organizer\/tournaments$/);
  await expect(page.getByText('TEST DATA - Cup 11')).toBeVisible();
});
