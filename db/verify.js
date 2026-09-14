// Shuddle Arena — read-only DB check.
// Run AFTER db/schema.js (or db/compass-paste.js) + db/seed.js.
// CLI:    mongosh "mongodb://localhost:27017" db/verify.js
// Compass: paste this whole file into the bottom >_MONGOSH panel, press Enter.
// Makes zero writes. Every section prints PASS/FAIL against expected seed data.

db = db.getSiblingDB('shuddle_arena');

let failures = 0;
function check(label, actual, expected) {
  const ok = actual === expected;
  if (!ok) failures += 1;
  print((ok ? 'PASS' : 'FAIL') + ' | ' + label + ' | got ' + actual + ', want ' + expected);
}

// ---------------------------------------------------------------- 1. collection counts
print('--- counts ---');
check('users', db.users.countDocuments({}), 12);
check('facilities', db.facilities.countDocuments({}), 1);
check('courts', db.courts.countDocuments({}), 4);
check('facility_staff', db.facility_staff.countDocuments({}), 5);
check('bookings', db.bookings.countDocuments({}), 7);
check('payments', db.payments.countDocuments({}), 10);
check('refund_requests', db.refund_requests.countDocuments({}), 2);
check('tournaments', db.tournaments.countDocuments({}), 2);
check('tournament_registrations', db.tournament_registrations.countDocuments({}), 7);
check('organizer_requests', db.organizer_requests.countDocuments({}), 2);
check('organizer_invites', db.organizer_invites.countDocuments({}), 2);
check('tournament_organizers', db.tournament_organizers.countDocuments({}), 4);
check('matches', db.matches.countDocuments({}), 5);
check('court_reviews', db.court_reviews.countDocuments({}), 2);
check('player_rankings', db.player_rankings.countDocuments({}), 6);
check('issue_reports', db.issue_reports.countDocuments({}), 1);
check('reports', db.reports.countDocuments({}), 2);
check('notifications', db.notifications.countDocuments({}), 3);
check('password_resets', db.password_resets.countDocuments({}), 1);

// ---------------------------------------------------------------- 2. entries + fee revenue per tournament
print('--- entries + revenue per tournament ---');
db.tournaments.find({}).forEach((t) => {
  const regs = db.tournament_registrations.countDocuments({ tournamentId: t._id, status: 'confirmed' });
  const paid = db.payments.aggregate([
    { $match: { type: 'tournament', status: 'paid' } },
    { $lookup: { from: 'tournament_registrations', localField: 'registrationId', foreignField: '_id', as: 'reg' } },
    { $match: { 'reg.tournamentId': t._id } },
    { $group: { _id: null, total: { $sum: '$amount' } } }
  ]).toArray();
  print(t.name + ' | confirmed entries: ' + regs + ' | paid entry revenue PHP ' + (paid[0] ? paid[0].total : 0));
});

// ---------------------------------------------------------------- 3. upcoming bookings per court
print('--- upcoming bookings per court (confirmed + pending) ---');
db.courts.find({}).forEach((c) => {
  const n = db.bookings.countDocuments({ courtId: c._id, status: { $in: ['pending', 'confirmed'] } });
  print(c.name + ' | open bookings: ' + n);
});

// ---------------------------------------------------------------- 4. queues: refunds, organizer requests, active invites
print('--- ops queues ---');
check('pending refunds', db.refund_requests.countDocuments({ status: 'pending' }), 1);
check('pending organizer requests', db.organizer_requests.countDocuments({ status: 'pending' }), 1);
const demoInvite = db.organizer_invites.findOne({ code: '482916' });
check('demo invite 482916 active', demoInvite && demoInvite.status, 'active');
check('demo invite 482916 unexpired', demoInvite && demoInvite.expiresAt > new Date('2026-09-14T08:00:00Z'), true);
check('redeemed invite 731054', db.organizer_invites.findOne({ code: '731054' }).status, 'redeemed');

// ---------------------------------------------------------------- 5. leaderboard top 5
print('--- Open Singles leaderboard ---');
db.player_rankings.find({ category: 'Open Singles' }).sort({ rank: 1 }).limit(5).forEach((r) => {
  const u = db.users.findOne({ _id: r.playerId });
  print('#' + r.rank + ' ' + u.profile.firstName + ' ' + u.profile.lastName + ' | rating ' + r.rating + ' | ' + r.wins + 'W-' + r.losses + 'L');
});

// ---------------------------------------------------------------- 6. Metro Open bracket view
print('--- Metro Open 2026 bracket (scheduledAt order: QF -> SF -> F) ---');
const metro = db.tournaments.findOne({ name: 'Metro Open 2026' });
db.matches.find({ tournamentId: metro._id }).sort({ scheduledAt: 1 }).forEach((m) => {
  const names = m.registrationIds.map((id) => {
    const reg = db.tournament_registrations.findOne({ _id: id });
    return reg ? reg.teamName : '?';
  }).join(' vs ') || 'TBD vs TBD';
  print(m.matchNumber + ' | ' + m.round + ' | ' + names + ' | ' + m.status);
});

// ---------------------------------------------------------------- 7. organizer upgrade + payment coherence
print('--- organizer upgrade + payment coherence ---');
const alex = db.users.findOne({ email: 'alex@player.test' });
check('approved requester Alex carries organizer role', alex.roles.includes('tournament_organizer'), true);
const jamie = db.users.findOne({ email: 'jamie@player.test' });
check('co-organizer Jamie carries organizer role', jamie.roles.includes('tournament_organizer'), true);
const doubles = db.tournaments.findOne({ name: 'Northside Doubles Cup' });
check('Alex co-link on Doubles Cup', db.tournament_organizers.countDocuments({ tournamentId: doubles._id, userId: alex._id, role: 'co' }), 1);
let unpaid = 0;
db.bookings.find({ paymentStatus: 'paid' }).forEach((b) => {
  if (db.payments.countDocuments({ type: 'booking', bookingId: b._id, status: 'paid' }) === 0) unpaid += 1;
});
check('paid bookings all have paid payment docs', unpaid, 0);
let unpaidRegs = 0;
db.tournament_registrations.find({ paymentStatus: 'paid' }).forEach((r) => {
  if (db.payments.countDocuments({ type: 'tournament', registrationId: r._id, status: 'paid' }) === 0) unpaidRegs += 1;
});
check('paid registrations all have paid payment docs', unpaidRegs, 0);

print(failures === 0 ? 'VERIFY COMPLETE — all green.' : 'VERIFY COMPLETE — ' + failures + ' failure(s).');
