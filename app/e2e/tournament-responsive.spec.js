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
