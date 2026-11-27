import { expect, test } from '@playwright/test';

test('organizer reports fit phone and desktop viewports', async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let payload = { data: [], meta: { page: 1, limit: 20, total: 0 } };
    if (path.endsWith('/auth/me')) {
      payload = { data: {
        id: 'TEST-ORGANIZER', email: 'organizer@example.test', label: 'Test Organizer',
        roles: ['player', 'tournament_organizer'], profile: { firstName: 'Test', lastName: 'Organizer' },
      } };
    } else if (path.endsWith('/organizer/current-tournament')) {
      // Reports only load for the organizer's current tournament.
      payload = { data: {
        tournament: { id: 't1', name: 'TEST DATA - Responsive Cup', status: 'ongoing' },
        tournaments: [{ _id: 't1', name: 'TEST DATA - Responsive Cup' }],
      } };
    } else if (path.endsWith('/organizer/dashboard')) {
      payload = { data: { tournaments: [{ id: 't1', name: 'TEST DATA - Responsive Cup' }] } };
    } else if (path.endsWith('/tournaments/t1/report')) {
      payload = { data: {
        tournament: { id: 't1', name: 'TEST DATA - Responsive Cup', status: 'ongoing' },
        totals: {
          net: 900, collected: 1000, refunded: 100, paid: 2, unpaid: 1,
          matches: 4, matchesScheduled: 4, matchesCompleted: 2, categoriesCompleted: 0,
        },
        categories: [{
          id: 'c1', label: "Men's Singles", registrations: { active: 2, approved: 1 },
          paid: 2, toVerify: 0, unpaid: 1, net: 900,
          refunds: { pending: 0, refunded: 1, denied: 0 },
          matches: { total: 4, scheduled: 4, completed: 2 }, completed: false,
        }],
      } };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/organizer/reports?tournament=t1');
  await expect(page.getByRole('heading', { name: 'Tournament reports' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Masterlist CSV' })).toBeVisible();

  for (const viewport of [{ width: 360, height: 800 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(viewport);
    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(widths.document).toBeLessThanOrEqual(widths.viewport);
  }
});

test('umpire score controls stay visible and large on phone', async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let payload = { data: [] };
    if (path.endsWith('/auth/me')) {
      payload = { data: {
        id: 'TEST-UMPIRE', email: 'umpire@example.test', label: 'Test Umpire',
        roles: ['player'], profile: { firstName: 'Test', lastName: 'Umpire' },
      } };
    } else if (path.endsWith('/umpire/assignments')) {
      payload = { data: [{ id: 'a1', tournamentName: 'TEST DATA - Cup', court: 'Court 1', day: '2026-11-17', status: 'active' }] };
    } else if (path.endsWith('/umpire/unlock')) {
      payload = { data: {
        tournament: 'TEST DATA - Cup',
        assignment: { court: 'Court 1', day: '2026-11-17' },
        matches: [{
          id: 'm1', round: 'Final', matchNumber: 'G1', status: 'live', scoreSequence: 0,
          sides: [
            { names: ['Player A'], team: 'TEST A', players: [{ id: 'p1', name: 'Player A' }] },
            { names: ['Player B'], team: 'TEST B', players: [{ id: 'p2', name: 'Player B' }] },
          ],
          scoreState: {
            serverSide: 'A', serverPlayerId: 'p1', receiverPlayerId: 'p2',
            games: [{ a: 1, b: 0 }], currentGame: 1,
          },
        }],
      } };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/player/umpire');
  await page.getByLabel('Your name').fill('Test Umpire');
  await page.getByLabel('Six-digit court code').fill('123456');
  await page.getByRole('button', { name: 'Unlock court' }).click();
  const addPoint = page.getByRole('button', { name: '+ Side A' });
  await expect(addPoint).toBeVisible();
  expect((await addPoint.boundingBox()).height).toBeGreaterThanOrEqual(80);
  const widths = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
});

test('player standings show played, wins, losses, points earned/lost and difference', async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let payload = { data: [] };
    if (path.endsWith('/auth/me')) {
      payload = { data: {
        id: 'TEST-PLAYER', email: 'player@example.test', label: 'Test Player',
        roles: ['player'], profile: { firstName: 'Test', lastName: 'Player' },
      } };
    } else if (path.endsWith('/tournaments/t1/categories/c1/results')) {
      payload = { data: {
        tournament: { id: 't1', name: 'TEST DATA - Mid Cup' },
        category: { id: 'c1', label: 'Mixed Doubles · Mid', format: 'round_robin', qualifyPerGroup: 1 },
        brackets: [{
          key: 'B', label: 'Bracket B', complete: false, provisional: true, standings: [{
            rank: 1, name: 'TEST Pair', team: 'TEST Club', played: 2, won: 2, lost: 0,
            pointsFor: 42, pointsAgainst: 18, pointDifference: 24, mine: true,
          }],
        }],
        knockout: { rounds: [], champion: null },
        placements: null, manager: false, resultsRevision: 1,
      } };
    } else if (path.endsWith('/tournaments/t1/results')) {
      payload = { data: {
        tournament: { id: 't1', name: 'TEST DATA - Mid Cup' },
        categories: [{ id: 'c1', label: 'Mixed Doubles · Mid', drawStatus: 'locked' }],
      } };
    } else if (path.endsWith('/tournaments/t1/draw')) {
      payload = { data: { matches: [] } };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/player/tournaments/t1/draw?categoryId=c1&tab=standings');
  for (const label of ['Matches played', 'Won', 'Lost', 'Points earned', 'Points lost', 'Point difference']) {
    await expect(page.getByRole('columnheader', { name: label, exact: true })).toBeVisible();
  }
  const widths = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
});

test('organizer can record an in-person cash payment', async ({ page }) => {
  let recordedBody;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let payload = { data: [], meta: { page: 1, limit: 20, total: 0 } };
    if (path.endsWith('/auth/me')) {
      payload = { data: {
        id: 'TEST-ORGANIZER', email: 'organizer@example.test', label: 'Test Organizer',
        roles: ['player', 'tournament_organizer'], profile: { firstName: 'Test', lastName: 'Organizer' },
      } };
    } else if (path.endsWith('/organizer/current-tournament')) {
      payload = { data: {
        tournament: { id: 't1', name: 'TEST DATA - Cash Cup', status: 'open' },
        tournaments: [{ _id: 't1', name: 'TEST DATA - Cash Cup' }],
      } };
    } else if (path.endsWith('/organizer/payments/manual')) {
      recordedBody = route.request().postDataJSON();
      payload = { data: { status: 'paid', method: 'cash', manual: true } };
    } else if (path.endsWith('/organizer/payments')) {
      const paid = Boolean(recordedBody);
      payload = { data: paid ? [] : [{
        id: 'entry-1', entryCode: 'ENT-TEST01', players: ['Player TEST DATA'],
        category: "Men's Singles", categoryId: 'category-1',
        tournamentName: 'TEST DATA - Cash Cup', amount: 500, status: 'unpaid',
        reference: '', submittedAt: null, paymentId: null,
      }], meta: {
        page: 1, limit: 20, total: paid ? 0 : 1,
        totals: { collected: paid ? 500 : 0, paidCount: paid ? 1 : 0, toVerify: 0, toVerifyCount: 0, unpaid: 0, unpaidCount: 0 },
        perCategory: [], categories: [],
      } };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  page.on('dialog', dialog => dialog.type() === 'prompt' ? dialog.accept('CASH-TEST-01') : dialog.accept());
  await page.goto('/organizer/payments?tab=unpaid');
  await page.getByRole('button', { name: 'Record cash' }).click();
  // The reference is still a native prompt; the final confirmation is the in-app dialog.
  await page.getByRole('dialog', { name: 'Record cash payment?' }).getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByRole('button', { name: 'Record cash' })).toHaveCount(0);
  expect(recordedBody).toEqual({ registrationId: 'entry-1', reference: 'CASH-TEST-01' });
});

test('organizer can hide cancelled entries without deleting them', async ({ page }) => {
  let archived = false;
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let payload = { data: [], meta: { page: 1, limit: 100, total: 0 } };
    if (path.endsWith('/auth/me')) {
      payload = { data: {
        id: 'TEST-ORGANIZER', email: 'organizer@example.test', label: 'Test Organizer',
        roles: ['player', 'tournament_organizer'], profile: { firstName: 'Test', lastName: 'Organizer' },
      } };
    } else if (path.endsWith('/tournaments/mine')) {
      payload = { data: [{ _id: 't1', name: 'TEST DATA - Archive Cup', status: 'open' }] };
    } else if (path.endsWith('/organizer/registrations/e1/archive')) {
      archived = true;
      payload = { data: { id: 'e1', hiddenAt: new Date().toISOString() } };
    } else if (path.endsWith('/organizer/registrations')) {
      payload = { data: archived ? [] : [{
        _id: 'e1', tournamentId: 't1', categoryId: 'c1', playerIds: ['p1'],
        players: [{ name: 'Cancelled Player', email: 'cancelled@example.test' }],
        status: 'cancelled', paymentStatus: 'unpaid', teamName: 'TEST Club',
        category: { _id: 'c1', type: 'singles', gender: 'mens' }, createdAt: new Date().toISOString(),
      }], meta: { page: 1, limit: 100, total: archived ? 0 : 1, pendingPartnerCount: 0 } };
    } else if (path.endsWith('/tournaments/t1/categories')) {
      payload = { data: [{ _id: 'c1', type: 'singles', gender: 'mens', slotLimit: 10 }] };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  page.on('dialog', dialog => dialog.accept());

  await page.goto('/organizer/tournaments?tab=entries');
  await page.getByRole('button', { name: 'Manage' }).click();
  await expect(page.getByRole('tab', { name: 'Entries' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Cancelled Player')).toBeVisible();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('dialog', { name: 'Hide this entry?' }).getByRole('button', { name: 'Hide' }).click();
  await expect(page.getByText('No registrations yet.', { exact: true })).toBeVisible();
  expect(archived).toBe(true);
});
