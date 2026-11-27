import { expect, test } from '@playwright/test';
import { manilaDate } from '../../shared/booking-calendar.mjs';

const day = manilaDate(new Date(), 1);
const at = hour => `${day}T${String(hour).padStart(2, '0')}:00:00.000Z`;
const longName = 'TEST DATA - Northern Mindanao Invitational Badminton Championship';
const side = (name, team) => ({ names: [name, 'Maria Cristina Villanueva-Santos'], rosterNames: [name, 'Maria Cristina Villanueva-Santos'], team });
const match = (id, status) => ({
  id, categoryId: 'c1', category: 'Mixed Doubles · Open', round: 'Semifinals', status, court: 'Court 1', scheduledAt: at(2), gamesPerMatch: 3,
  sides: [side('Alexander Dominic Fernandez', 'Shuttle Smashers Club'), side('Juan Dela Cruz', 'None')],
  scores: status === 'live' ? [{ a: 21, b: 18 }, { a: 7, b: 11 }] : [], score: [{ a: 21, b: 18 }, { a: 7, b: 11 }], currentGame: 2, mySide: 0, winnerSide: null,
});
const tournament = {
  _id: 't1', id: 't1', name: longName, venue: 'Cagayan de Oro City Sports Complex', status: 'open', startsAt: at(1), endsAt: at(9),
  registrationClosesAt: at(1), registrationOpen: true, schedulePublishedAt: at(1), perPlayerCategoryLimit: 2, sport: 'pickleball',
  contactPerson: { name: 'Test Organizer', phone: '0917 000 0000', email: 'organizer.with.long.address@example.test' },
  categories: [
    { _id: 'c1', type: 'doubles', gender: 'mixed', ageGroup: 'Open', levelLabel: 'Intermediate', entryFee: 1500, slotLimit: 16, slotsRemaining: 4, drawStatus: 'locked' },
    { _id: 'c2', type: 'singles', gender: 'mens', ageGroup: '18+', levelLabel: 'Beginner', entryFee: 800, slotLimit: 32, slotsRemaining: 0 },
  ],
};
const entry = (id, status, extra) => ({
  _id: id, status, tournament, category: tournament.categories[0], players: [{ name: 'Test Player' }, { name: 'Partner Player' }],
  amount: 1500, paymentStatus: 'unpaid', entryCode: 'ENT-TEST01', paymentDeadline: at(9), submittedAt: at(1), teamName: 'Shuttle Smashers', ...extra,
});
const booking = (id, status, paymentStatus) => ({ _id: id, courtId: 'court0000001', courtName: 'Court 1', startAt: at(2), endAt: at(4), amount: 900, status, paymentStatus });
const record = {
  player: { name: 'Test Player', own: true, team: 'Smashers' }, summary: { tournaments: 4, entries: 6, wins: 9, losses: 3 }, meta: { total: 1 },
  data: [{
    tournament: { id: 't1', name: longName, startsAt: at(1), status: 'completed' }, category: 'Mixed Doubles', partner: 'Partner Player', team: 'Smashers', wins: 2, losses: 1, status: 'active',
    placement: { rank: 1, label: 'Champion' }, matches: [{ result: 'W', round: 'Final', opponent: { name: 'Juan Dela Cruz' }, games: ['21-18', '21-11'] }],
  }],
};
const courts = Array.from({ length: 4 }, (_, i) => ({
  _id: String(i), name: `Court ${i + 1}`, sport: 'badminton', type: 'standard', hourlyRate: 450, openTime: '08:00', closeTime: '22:00',
  slots: Array.from({ length: 24 }, (_, hour) => ({ state: hour < 8 || hour >= 22 ? 'closed' : hour === 9 ? 'booked' : 'open' })),
}));

const replies = [
  [/\/auth\/me$/, { data: { id: 'p', email: 'player@example.test', label: 'Test Player', roles: ['player'], profile: { firstName: 'Alexander', lastName: 'Fernandez' } } }],
  [/\/notifications\/unread-count$/, { data: { count: 2 } }],
  [/\/my\/matches$/, { data: { nextMatch: { tournament: longName, opponent: ['Juan Dela Cruz', 'Pedro Santos'], opponentTeam: 'Smashers', court: 'Court 1', scheduledAt: at(2) } } }],
  [/\/players\/.+\/record$/, record],
  [/\/entries\/mine$/, { data: [
    entry('e1', 'approved', { canPay: true, canCancel: true }),
    entry('e2', 'pending_partner', { canRespond: true, partner: { name: 'Partner Player', status: 'pending', expiresAt: at(9) } }),
    entry('e3', 'active', { paymentStatus: 'paid' }),
  ] }],
  [/\/entries\/e1\/payment$/, { data: {
    entry: { entryCode: 'ENT-TEST01', tournamentName: longName, category: 'Mixed Doubles', teamName: 'Smashers', players: ['Test Player', 'Partner Player'], amount: 1500, paymentDeadline: at(9), status: 'unpaid' },
    payment: { bankDetails: 'TEST BANK 0000-0000-0000' }, jerseyOption: true, jerseyPlayers: [{ playerId: 'p', name: 'Test Player' }, { playerId: 'q', name: 'Partner Player' }], canSubmit: true, submissions: [],
  } }],
  [/\/bookings\/availability$/, { data: courts }],
  [/\/bookings$/, { data: [booking('b1', 'confirmed', 'paid'), booking('b2', 'pending', 'unpaid'), booking('b3', 'cancelled', 'partially_refunded')], meta: { page: 1, limit: 20, total: 3 } }],
  [/\/tournaments\/t1\/schedule\/player$/, {
    data: [match('m1', 'live'), match('m2', 'scheduled')], days: [{ date: day, label: 'Day 1 · Sat' }, { date: manilaDate(new Date(), 2), label: 'Day 2 · Sun' }], hasEntry: true,
    filters: { categories: [{ id: 'c1', name: 'Mixed Doubles · Open' }], courts: [{ id: 'x', name: 'Court 1' }] }, meta: { total: 2 },
  }],
  [/\/tournaments\/t1\/live$/, { data: [match('m1', 'live')] }],
  [/\/tournaments\/t1\/official-players$/, { data: [{ category: 'Mixed Doubles', team: 'Smashers', players: [{ firstName: 'Alexander', lastName: 'Fernandez' }, { firstName: 'Maria', lastName: 'Villanueva' }] }], meta: { visible: true } }],
  [/\/tournaments\/t1$/, { data: tournament }],
  [/\/history\/tournaments$/, { data: [{ id: 't1', name: longName, series: { id: 's', name: longName, edition: 2 }, endsAt: at(9), venue: tournament.venue, categories: [{ label: 'Mixed Doubles', champion: { name: 'Fernandez / Villanueva-Santos' } }] }], meta: { total: 1 } }],
  [/\/tournaments$/, { data: [tournament, { ...tournament, _id: 't2', status: 'ongoing' }], meta: { total: 2 } }],
  [/\/umpire\/assignments$/, { data: [{ id: 'a1', tournamentName: longName, court: 'Court 1', day, status: 'invited' }] }],
];

async function mockApi(page) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const reply = replies.find(([pattern]) => pattern.test(path));
    return route.fulfill({ json: reply ? reply[1] : { data: [], meta: { total: 0 } } });
  });
}

const pages = [
  'dashboard', 'book', 'bookings', 'tournaments', 'tournaments/t1', 'tournaments/t1/players', 'entries', 'entries/e1/payment',
  'matches', 'live', 'history', 'history?tab=record', 'organizer', 'umpire', 'reviews', 'settings', 'profile', 'pickleball-rules',
];

for (const width of [320, 390]) {
  for (const path of pages) {
    test(`/player/${path} fits a ${width}px phone`, async ({ page }) => {
      await mockApi(page);
      await page.setViewportSize({ width, height: 780 });
      await page.goto(`/player/${path}`);
      await expect(page.locator('main h1').first()).toBeVisible();
      await page.waitForTimeout(1000);
      const wide = await page.locator('main.dashboard-shell').evaluate(main => ({
        page: document.documentElement.scrollWidth - innerWidth, main: main.scrollWidth - main.clientWidth,
      }));
      expect(wide.page).toBeLessThanOrEqual(0);
      expect(wide.main).toBeLessThanOrEqual(0);
    });
  }
}

test('booking filters and cancel work on a phone', async ({ page }) => {
  const queries = [];
  await mockApi(page);
  page.on('request', request => { const url = new URL(request.url()); if (url.pathname.endsWith('/bookings') && url.pathname.includes('/api/')) queries.push(url.search); });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/player/bookings');
  await page.getByLabel('Filter by status').click();
  await page.getByRole('option', { name: 'Confirmed' }).click();
  await expect.poll(() => queries.at(-1)).toContain('status=confirmed');
  await page.getByRole('region', { name: 'Upcoming' }).locator('summary').first().click();
  await page.getByRole('button', { name: /^Cancel booking on/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Cancellation reason')).toBeVisible();
  await expect.poll(async () => { const box = await dialog.boundingBox(); return Math.round(box.y + box.height); }).toBe(740);
});

test('bottom tabs navigate on a phone and hide on desktop', async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/player/dashboard');
  const tabs = page.getByRole('navigation', { name: 'Quick navigation' });
  await tabs.getByRole('link', { name: 'Book' }).click();
  await expect(page).toHaveURL(/\/player\/book$/);
  await expect(tabs.getByRole('link', { name: 'Book' })).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(tabs).toBeHidden();
  await expect(page.getByRole('region', { name: 'Hourly court availability' })).toBeVisible();
});
