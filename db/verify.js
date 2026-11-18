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
check('courts', db.courts.countDocuments({}), 4);
check('staff accounts', db.users.countDocuments({ staff: { $exists: true } }), 4);
check('staff role only while active', db.users.countDocuments({ $or: [{ roles: 'staff', 'staff.status': { $ne: 'active' } }, { roles: { $ne: 'staff' }, 'staff.status': 'active' }] }), 0);
check('bookings', db.bookings.countDocuments({}), 7);
check('payments', db.payments.countDocuments({}), 10);
check('refunds', db.refunds.countDocuments({}), 2);
check('tournaments', db.tournaments.countDocuments({}), 2);
check('tournament_registrations', db.tournament_registrations.countDocuments({}), 7);
check('organizer_requests', db.organizer_requests.countDocuments({}), 2);
check('organizer_invites', db.organizer_invites.countDocuments({}), 2);
check('tournament_organizers', db.tournament_organizers.countDocuments({}), 4);
check('matches', db.matches.countDocuments({}), 5);
check('court_reviews', db.court_reviews.countDocuments({}), 2);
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
check('pending refunds', db.refunds.countDocuments({ status: 'pending' }), 1);
check('pending organizer requests', db.organizer_requests.countDocuments({ status: 'pending' }), 1);
const demoInvite = db.organizer_invites.findOne({ code: '482916' });
check('demo invite 482916 active', demoInvite && demoInvite.status, 'active');
check('demo invite 482916 unexpired', demoInvite && demoInvite.expiresAt > new Date('2026-09-14T08:00:00Z'), true);
check('redeemed invite 731054', db.organizer_invites.findOne({ code: '731054' }).status, 'redeemed');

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

// paymentStatus is a read shortcut; this mirrors derivePaymentStatus in server/src/services/payments.js.
function derivedPaymentStatus(field, id, entry) {
  const payments = db.payments.find({ [field]: id }).toArray();
  const received = payments.filter((p) => ['paid', 'refunded', 'partially_refunded'].includes(p.status)).reduce((sum, p) => sum + Math.round(p.amount * 100), 0);
  const refunded = db.refunds.find({ [field]: id, status: { $in: ['processed', 'refunded'] } }).toArray()
    .reduce((sum, r) => sum + Math.round((r.status === 'processed' ? r.amount : r.refundedAmount || 0) * 100), 0);
  if (received > 0 && refunded > 0) return refunded >= received || entry ? 'refunded' : 'partially_refunded';
  if (received > 0) return 'paid';
  return payments.some((p) => p.status === 'pending') ? 'pending' : 'unpaid';
}
let drift = 0;
db.bookings.find().forEach((b) => { if (b.paymentStatus !== derivedPaymentStatus('bookingId', b._id, false)) drift += 1; });
db.tournament_registrations.find().forEach((r) => { if (r.paymentStatus !== derivedPaymentStatus('registrationId', r._id, true)) drift += 1; });
check('paymentStatus matches the payments ledger', drift, 0);

print(failures === 0 ? 'VERIFY COMPLETE — all green.' : 'VERIFY COMPLETE — ' + failures + ' failure(s).');
