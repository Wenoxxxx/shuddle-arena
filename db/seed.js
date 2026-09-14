// Shuddle Arena — demo seed data, full court + tournament system (matches db/schema.js).
// Covers spec flows: bookings/check-in, refunds, reviews, organizer upgrade
// (staff-approved Main via organizer_requests, Co- via organizer_invites code).
// Run AFTER db/schema.js (or db/compass-paste.js).
// CLI:    mongosh "mongodb://localhost:27017" db/seed.js
// Compass: paste this whole file into the bottom >_MONGOSH panel, press Enter.
// Re-runnable: each collection is cleared before insert (demo data only).
// NOTE: passwordHash values are placeholders. Replace with real bcrypt hashes.

db = db.getSiblingDB('shuddle_arena');

// Fixed ids so cross-collection references stay stable on re-paste.
const U_SUPER = ObjectId('000000000000000000000001');
const U_OWNER = ObjectId('000000000000000000000002');
const U_RAMON = ObjectId('000000000000000000000003');
const U_LIZA = ObjectId('000000000000000000000004');
const U_ORG = ObjectId('000000000000000000000005');
const U_ALYSSA = ObjectId('000000000000000000000006');
const U_MARCO = ObjectId('000000000000000000000007');
const U_JAMIE = ObjectId('000000000000000000000008');
const U_DANA = ObjectId('000000000000000000000009');
const U_PAOLO = ObjectId('00000000000000000000000a');
const U_GRACE = ObjectId('00000000000000000000000b');
const U_ALEX = ObjectId('00000000000000000000000c');

const FAC_NORTHSIDE = ObjectId('100000000000000000000001');
const C01 = ObjectId('200000000000000000000001');
const C02 = ObjectId('200000000000000000000002');
const C03 = ObjectId('200000000000000000000003');
const C04 = ObjectId('200000000000000000000004');

const B1 = ObjectId('300000000000000000000001');
const B2 = ObjectId('300000000000000000000002');
const B3 = ObjectId('300000000000000000000003');
const B4 = ObjectId('300000000000000000000004');
const B5 = ObjectId('300000000000000000000005');
const B6 = ObjectId('300000000000000000000006');
const B7 = ObjectId('300000000000000000000007');

const P1 = ObjectId('400000000000000000000001');
const P2 = ObjectId('400000000000000000000002');
const P3 = ObjectId('400000000000000000000003');
const P4 = ObjectId('400000000000000000000004');
const P5 = ObjectId('400000000000000000000005');
const P6 = ObjectId('400000000000000000000006');
const P7 = ObjectId('400000000000000000000007');
const P8 = ObjectId('400000000000000000000008');
const P9 = ObjectId('400000000000000000000009');
const P10 = ObjectId('40000000000000000000000a');

const T_METRO = ObjectId('600000000000000000000001');
const T_DOUBLES = ObjectId('600000000000000000000002');

const R_ALYSSA = ObjectId('700000000000000000000001');
const R_JAMIE = ObjectId('700000000000000000000002');
const R_MARCO = ObjectId('700000000000000000000003');
const R_PAOLO = ObjectId('700000000000000000000004');
const R_GRACE = ObjectId('700000000000000000000005');
const R_DANA = ObjectId('700000000000000000000006');
const R_DUO = ObjectId('700000000000000000000007');

const M_QF1 = ObjectId('800000000000000000000001');
const M_QF2 = ObjectId('800000000000000000000002');
const M_SF1 = ObjectId('800000000000000000000003');
const M_SF2 = ObjectId('800000000000000000000004');
const M_F = ObjectId('800000000000000000000005');

const OREQ_MARCO = ObjectId('900000000000000000000001');
const OREQ_ALEX = ObjectId('900000000000000000000002');
const OINV_DOUBLES = ObjectId('a00000000000000000000001');
const OINV_METRO = ObjectId('a00000000000000000000002');

const NOW = ISODate('2026-09-14T08:00:00Z');
const DEMO_HASH = '$2b$10$DEMO_PLACEHOLDER_REPLACE_WITH_REAL_HASH';

// ---------------------------------------------------------------- users
db.users.deleteMany({});
db.users.insertMany([
  { _id: U_SUPER, email: 'admin@shuddle.test', passwordHash: DEMO_HASH, roles: ['superadmin'], profile: { firstName: 'Admin', lastName: 'User', phone: '+63 2 8555 0001', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_OWNER, email: 'owner@northside.test', passwordHash: DEMO_HASH, roles: ['court_owner'], profile: { firstName: 'Juan', lastName: 'Dela Cruz', phone: '+63 2 8555 0002', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_RAMON, email: 'ramon@northside.test', passwordHash: DEMO_HASH, roles: ['player', 'staff'], profile: { firstName: 'Ramon', lastName: 'Diaz', phone: '+63 917 111 0001', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_LIZA, email: 'liza@shuddle.test', passwordHash: DEMO_HASH, roles: ['staff'], profile: { firstName: 'Liza', lastName: 'Fernando', phone: '+63 917 111 0002', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_ORG, email: 'maria@organizer.test', passwordHash: DEMO_HASH, roles: ['player', 'tournament_organizer'], profile: { firstName: 'Maria', lastName: 'Santos', phone: '+63 917 222 0001', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_ALYSSA, email: 'alyssa@player.test', passwordHash: DEMO_HASH, roles: ['player'], profile: { firstName: 'Alyssa', lastName: 'Morgan', phone: '+63 917 333 0001', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_MARCO, email: 'marco@player.test', passwordHash: DEMO_HASH, roles: ['player'], profile: { firstName: 'Marco', lastName: 'Reyes', phone: '+63 917 333 0002', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_JAMIE, email: 'jamie@player.test', passwordHash: DEMO_HASH, roles: ['player', 'tournament_organizer'], profile: { firstName: 'Jamie', lastName: 'Santos', phone: '+63 917 333 0003', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_DANA, email: 'dana@player.test', passwordHash: DEMO_HASH, roles: ['player'], profile: { firstName: 'Dana', lastName: 'Cruz', phone: '+63 917 333 0004', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_PAOLO, email: 'paolo@player.test', passwordHash: DEMO_HASH, roles: ['player', 'staff'], profile: { firstName: 'Paolo', lastName: 'Aquino', phone: '+63 917 333 0005', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_GRACE, email: 'grace@player.test', passwordHash: DEMO_HASH, roles: ['player', 'staff'], profile: { firstName: 'Grace', lastName: 'Lim', phone: '+63 917 333 0006', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW },
  { _id: U_ALEX, email: 'alex@player.test', passwordHash: DEMO_HASH, roles: ['player', 'tournament_organizer'], profile: { firstName: 'Alex', lastName: 'Rivera', phone: '+63 917 333 0007', avatarUrl: '' }, status: 'active', emailVerifiedAt: NOW, lastLoginAt: NOW, createdAt: NOW, updatedAt: NOW }
]);

// ---------------------------------------------------------------- facilities + courts
db.facilities.deleteMany({});
db.facilities.insertOne({
  _id: FAC_NORTHSIDE,
  ownerId: U_OWNER,
  name: 'Northside Smash Arena',
  description: 'Flagship badminton hub in Quezon City with tournament-grade courts.',
  location: { address: '48 Court Avenue', city: 'Quezon City', latitude: 14.676, longitude: 121.0437 },
  contactPhone: '+63 (2) 8555 0100',
  openingHours: 'Mon-Sun · 7:00 AM – 10:00 PM',
  coverImageUrl: '',
  amenities: ['Parking', 'Locker rooms', 'Pro shop', 'Cafeteria'],
  status: 'active',
  createdAt: NOW,
  updatedAt: NOW
});

db.courts.deleteMany({});
db.courts.insertMany([
  { _id: C01, facilityId: FAC_NORTHSIDE, name: 'Court 01', courtNumber: '01', type: 'standard', hourlyRate: 450, status: 'available', statusNote: 'Open for walk-ins', createdAt: NOW, updatedAt: NOW },
  { _id: C02, facilityId: FAC_NORTHSIDE, name: 'Court 02', courtNumber: '02', type: 'standard', hourlyRate: 450, status: 'booked', statusNote: 'Booked until 6:00 PM', createdAt: NOW, updatedAt: NOW },
  { _id: C03, facilityId: FAC_NORTHSIDE, name: 'Court 03', courtNumber: '03', type: 'tournament', hourlyRate: 800, status: 'available', statusNote: 'Tournament-grade flooring', createdAt: NOW, updatedAt: NOW },
  { _id: C04, facilityId: FAC_NORTHSIDE, name: 'Court 04', courtNumber: '04', type: 'vip', hourlyRate: 1200, status: 'maintenance', statusNote: 'Net replacement until Sep 18', createdAt: NOW, updatedAt: NOW }
]);

// ---------------------------------------------------------------- facility staff (owner-created, never self-registered)
db.facility_staff.deleteMany({});
db.facility_staff.insertMany([
  { facilityId: FAC_NORTHSIDE, userId: U_RAMON, inviteEmail: 'ramon@northside.test', permissions: ['bookings', 'check_ins'], status: 'active', createdAt: ISODate('2026-08-12T08:00:00Z'), updatedAt: null },
  { facilityId: FAC_NORTHSIDE, userId: U_LIZA, inviteEmail: 'liza@shuddle.test', permissions: ['bookings', 'reports', 'issues'], status: 'active', createdAt: ISODate('2026-08-20T08:00:00Z'), updatedAt: null },
  { facilityId: FAC_NORTHSIDE, userId: U_PAOLO, inviteEmail: 'paolo@player.test', permissions: ['check_ins'], status: 'invited', createdAt: ISODate('2026-09-02T08:00:00Z'), updatedAt: null },
  { facilityId: FAC_NORTHSIDE, userId: U_GRACE, inviteEmail: 'grace@player.test', permissions: ['refunds', 'reports'], status: 'inactive', createdAt: ISODate('2026-07-30T08:00:00Z'), updatedAt: null },
  { facilityId: FAC_NORTHSIDE, userId: null, inviteEmail: 'newcoach@northside.test', permissions: ['check_ins'], status: 'invited', createdAt: NOW, updatedAt: null }
]);

// ---------------------------------------------------------------- bookings (amounts in PHP)
db.bookings.deleteMany({});
db.bookings.insertMany([
  { _id: B1, courtId: C01, facilityId: FAC_NORTHSIDE, playerId: U_ALEX, startAt: ISODate('2026-09-14T10:00:00Z'), endAt: ISODate('2026-09-14T11:00:00Z'), durationMinutes: NumberInt(60), amount: 450, status: 'confirmed', paymentStatus: 'paid', source: 'online', createdAt: NOW, updatedAt: NOW },
  { _id: B2, courtId: C02, facilityId: FAC_NORTHSIDE, playerId: U_ALEX, startAt: ISODate('2026-09-19T01:00:00Z'), endAt: ISODate('2026-09-19T02:00:00Z'), durationMinutes: NumberInt(60), amount: 450, status: 'confirmed', paymentStatus: 'paid', source: 'online', createdAt: NOW, updatedAt: NOW },
  { _id: B3, courtId: C03, facilityId: FAC_NORTHSIDE, playerId: U_MARCO, startAt: ISODate('2026-09-15T09:00:00Z'), endAt: ISODate('2026-09-15T11:00:00Z'), durationMinutes: NumberInt(120), amount: 1600, status: 'pending', paymentStatus: 'unpaid', source: 'online', createdAt: NOW, updatedAt: NOW },
  { _id: B4, courtId: C01, facilityId: FAC_NORTHSIDE, playerId: U_ALEX, startAt: ISODate('2026-09-02T02:00:00Z'), endAt: ISODate('2026-09-02T03:00:00Z'), durationMinutes: NumberInt(60), amount: 450, status: 'completed', paymentStatus: 'paid', source: 'counter', checkedInAt: ISODate('2026-09-02T02:05:00Z'), checkedOutAt: ISODate('2026-09-02T03:00:00Z'), createdAt: ISODate('2026-09-01T08:00:00Z'), updatedAt: NOW },
  { _id: B5, courtId: C02, facilityId: FAC_NORTHSIDE, playerId: U_DANA, startAt: ISODate('2026-09-20T00:00:00Z'), endAt: ISODate('2026-09-20T01:00:00Z'), durationMinutes: NumberInt(60), amount: 450, status: 'cancelled', paymentStatus: 'unpaid', source: 'online', cancellationReason: 'Schedule conflict', createdAt: NOW, updatedAt: NOW },
  { _id: B6, courtId: C01, facilityId: FAC_NORTHSIDE, playerId: U_GRACE, startAt: ISODate('2026-08-28T11:00:00Z'), endAt: ISODate('2026-08-28T12:00:00Z'), durationMinutes: NumberInt(60), amount: 450, status: 'cancelled', paymentStatus: 'refunded', source: 'online', cancellationReason: 'Duplicate booking', createdAt: ISODate('2026-08-27T08:00:00Z'), updatedAt: NOW },
  { _id: B7, courtId: C03, facilityId: FAC_NORTHSIDE, playerId: U_MARCO, startAt: ISODate('2026-08-27T08:00:00Z'), endAt: ISODate('2026-08-27T09:00:00Z'), durationMinutes: NumberInt(60), amount: 800, status: 'completed', paymentStatus: 'paid', source: 'walk_in', checkedInAt: ISODate('2026-08-27T08:02:00Z'), checkedOutAt: ISODate('2026-08-27T09:00:00Z'), createdAt: ISODate('2026-08-27T07:30:00Z'), updatedAt: NOW }
]);

// ---------------------------------------------------------------- payments (PHP, one per booking-or-registration)
db.payments.deleteMany({});
db.payments.insertMany([
  { _id: P1, userId: U_ALEX, type: 'booking', bookingId: B1, registrationId: null, amount: 450, currency: 'PHP', method: 'gcash', provider: 'gcash', providerReference: 'GC-2026-000001', status: 'paid', createdAt: NOW, paidAt: NOW },
  { _id: P2, userId: U_ALEX, type: 'booking', bookingId: B4, registrationId: null, amount: 450, currency: 'PHP', method: 'cash', provider: 'counter', providerReference: 'CASH-2026-000002', status: 'paid', createdAt: ISODate('2026-09-01T08:00:00Z'), paidAt: ISODate('2026-09-02T02:05:00Z') },
  { _id: P3, userId: U_ALYSSA, type: 'tournament', bookingId: null, registrationId: R_ALYSSA, amount: 750, currency: 'PHP', method: 'card', provider: 'card', providerReference: 'CARD-2026-000003', status: 'paid', createdAt: ISODate('2026-08-15T08:00:00Z'), paidAt: ISODate('2026-08-15T08:05:00Z') },
  { _id: P4, userId: U_ALEX, type: 'tournament', bookingId: null, registrationId: R_DUO, amount: 1200, currency: 'PHP', method: 'gcash', provider: 'gcash', providerReference: 'GC-2026-000004', status: 'paid', createdAt: NOW, paidAt: NOW },
  { _id: P5, userId: U_GRACE, type: 'booking', bookingId: B6, registrationId: null, amount: 450, currency: 'PHP', method: 'maya', provider: 'maya', providerReference: 'MAYA-2026-000005', status: 'refunded', createdAt: ISODate('2026-08-27T08:00:00Z'), paidAt: ISODate('2026-08-27T08:05:00Z') },
  { _id: P6, userId: U_MARCO, type: 'booking', bookingId: B7, registrationId: null, amount: 800, currency: 'PHP', method: 'cash', provider: 'counter', providerReference: 'CASH-2026-000006', status: 'paid', createdAt: ISODate('2026-08-27T07:30:00Z'), paidAt: ISODate('2026-08-27T08:02:00Z') },
  { _id: P7, userId: U_PAOLO, type: 'tournament', bookingId: null, registrationId: R_PAOLO, amount: 750, currency: 'PHP', method: 'maya', provider: 'maya', providerReference: 'MAYA-2026-000007', status: 'paid', createdAt: ISODate('2026-08-16T08:00:00Z'), paidAt: ISODate('2026-08-16T08:05:00Z') },
  { _id: P8, userId: U_ALEX, type: 'booking', bookingId: B2, registrationId: null, amount: 450, currency: 'PHP', method: 'gcash', provider: 'gcash', providerReference: 'GC-2026-000008', status: 'paid', createdAt: NOW, paidAt: NOW },
  { _id: P9, userId: U_JAMIE, type: 'tournament', bookingId: null, registrationId: R_JAMIE, amount: 750, currency: 'PHP', method: 'card', provider: 'card', providerReference: 'CARD-2026-000009', status: 'paid', createdAt: ISODate('2026-08-17T08:00:00Z'), paidAt: ISODate('2026-08-17T08:05:00Z') },
  { _id: P10, userId: U_GRACE, type: 'tournament', bookingId: null, registrationId: R_GRACE, amount: 750, currency: 'PHP', method: 'gcash', provider: 'gcash', providerReference: 'GC-2026-000010', status: 'paid', createdAt: ISODate('2026-08-18T08:00:00Z'), paidAt: ISODate('2026-08-18T08:05:00Z') }
]);

// ---------------------------------------------------------------- refund requests (pending + processed)
db.refund_requests.deleteMany({});
db.refund_requests.insertMany([
  { bookingId: B5, paymentId: null, requestedBy: U_DANA, reviewedBy: null, amount: 450, reason: 'Schedule conflict', status: 'pending', createdAt: NOW, resolvedAt: null },
  { bookingId: B6, paymentId: P5, requestedBy: U_GRACE, reviewedBy: U_OWNER, amount: 450, reason: 'Duplicate booking', adminNote: 'Verified duplicate, refund processed via Maya.', status: 'processed', createdAt: ISODate('2026-08-28T12:00:00Z'), resolvedAt: ISODate('2026-08-29T08:00:00Z') }
]);

// ---------------------------------------------------------------- tournaments
db.tournaments.deleteMany({});
db.tournaments.insertMany([
  {
    _id: T_METRO, organizerId: U_ORG, facilityId: FAC_NORTHSIDE,
    name: 'Metro Open 2026', description: 'Flagship open singles championship, single elimination, 8 seeds.',
    format: 'singles', category: 'Open', bracketType: 'single_elimination',
    rules: 'Best of 3 games to 21, rally scoring.', prizePool: 'PHP 50,000',
    registration: { opensAt: ISODate('2026-08-01T00:00:00Z'), closesAt: ISODate('2026-08-28T00:00:00Z'), fee: 750, capacity: NumberInt(32) },
    status: 'in_progress', startsAt: ISODate('2026-09-01T00:00:00Z'), endsAt: ISODate('2026-09-12T00:00:00Z'),
    createdAt: ISODate('2026-07-20T08:00:00Z'), updatedAt: NOW
  },
  {
    _id: T_DOUBLES, organizerId: U_ORG, facilityId: FAC_NORTHSIDE,
    name: 'Northside Doubles Cup', description: 'Intermediate doubles event.',
    format: 'doubles', category: 'Intermediate', bracketType: 'single_elimination',
    rules: 'Best of 3 games to 21, rally scoring.', prizePool: 'PHP 20,000',
    registration: { opensAt: ISODate('2026-08-20T00:00:00Z'), closesAt: ISODate('2026-09-10T00:00:00Z'), fee: 1200, capacity: NumberInt(24) },
    status: 'registration_open', startsAt: ISODate('2026-09-15T00:00:00Z'), endsAt: ISODate('2026-09-18T00:00:00Z'),
    createdAt: ISODate('2026-08-05T08:00:00Z'), updatedAt: NOW
  }
]);

// ---------------------------------------------------------------- registrations (1 id singles, 2 ids doubles)
db.tournament_registrations.deleteMany({});
db.tournament_registrations.insertMany([
  { _id: R_ALYSSA, tournamentId: T_METRO, playerIds: [U_ALYSSA], registeredBy: U_ALYSSA, teamName: 'Alyssa Morgan', seed: NumberInt(1), status: 'confirmed', paymentStatus: 'paid', createdAt: ISODate('2026-08-10T08:00:00Z'), updatedAt: null },
  { _id: R_JAMIE, tournamentId: T_METRO, playerIds: [U_JAMIE], registeredBy: U_JAMIE, teamName: 'Jamie Santos', seed: NumberInt(4), status: 'confirmed', paymentStatus: 'paid', createdAt: ISODate('2026-08-11T08:00:00Z'), updatedAt: null },
  { _id: R_MARCO, tournamentId: T_METRO, playerIds: [U_MARCO], registeredBy: U_MARCO, teamName: 'Marco Reyes', seed: NumberInt(3), status: 'pending', paymentStatus: 'unpaid', createdAt: ISODate('2026-08-20T08:00:00Z'), updatedAt: null },
  { _id: R_PAOLO, tournamentId: T_METRO, playerIds: [U_PAOLO], registeredBy: U_PAOLO, teamName: 'Paolo Aquino', seed: NumberInt(2), status: 'confirmed', paymentStatus: 'paid', createdAt: ISODate('2026-08-12T08:00:00Z'), updatedAt: null },
  { _id: R_GRACE, tournamentId: T_METRO, playerIds: [U_GRACE], registeredBy: U_GRACE, teamName: 'Grace Lim', seed: NumberInt(5), status: 'confirmed', paymentStatus: 'paid', createdAt: ISODate('2026-08-13T08:00:00Z'), updatedAt: null },
  { _id: R_DANA, tournamentId: T_METRO, playerIds: [U_DANA], registeredBy: U_DANA, teamName: 'Dana Cruz', seed: NumberInt(8), status: 'withdrawn', paymentStatus: 'refunded', createdAt: ISODate('2026-08-14T08:00:00Z'), updatedAt: NOW },
  { _id: R_DUO, tournamentId: T_DOUBLES, playerIds: [U_ALEX, U_MARCO], registeredBy: U_ALEX, teamName: 'Smash Duo (A. Rivera / M. Reyes)', seed: null, status: 'pending', paymentStatus: 'paid', createdAt: NOW, updatedAt: null }
]);

// ---------------------------------------------------------------- organizer upgrade: requests, invite codes, links
db.organizer_requests.deleteMany({});
db.organizer_requests.insertMany([
  { _id: OREQ_MARCO, playerId: U_MARCO, message: 'I run the weekend Smash Club and want to organize a U-18 series.', status: 'pending', reviewedBy: null, createdAt: NOW, resolvedAt: null },
  { _id: OREQ_ALEX, playerId: U_ALEX, message: 'Would like to co-run the Doubles Cup with Maria.', status: 'approved', reviewedBy: U_RAMON, createdAt: ISODate('2026-09-10T08:00:00Z'), resolvedAt: ISODate('2026-09-11T08:00:00Z') }
]);

db.organizer_invites.deleteMany({});
db.organizer_invites.insertMany([
  { _id: OINV_DOUBLES, tournamentId: T_DOUBLES, createdBy: U_ORG, code: '482916', status: 'active', redeemedBy: null, expiresAt: ISODate('2026-09-21T00:00:00Z'), createdAt: ISODate('2026-09-06T08:00:00Z'), redeemedAt: null },
  { _id: OINV_METRO, tournamentId: T_METRO, createdBy: U_ORG, code: '731054', status: 'redeemed', redeemedBy: U_JAMIE, expiresAt: ISODate('2026-09-01T00:00:00Z'), createdAt: ISODate('2026-08-25T08:00:00Z'), redeemedAt: ISODate('2026-08-26T08:00:00Z') }
]);

db.tournament_organizers.deleteMany({});
db.tournament_organizers.insertMany([
  { tournamentId: T_METRO, userId: U_ORG, role: 'main', createdAt: ISODate('2026-07-20T08:00:00Z') },
  { tournamentId: T_DOUBLES, userId: U_ORG, role: 'main', createdAt: ISODate('2026-08-05T08:00:00Z') },
  { tournamentId: T_METRO, userId: U_JAMIE, role: 'co', createdAt: ISODate('2026-08-26T08:00:00Z') },
  { tournamentId: T_DOUBLES, userId: U_ALEX, role: 'co', createdAt: ISODate('2026-09-11T08:00:00Z') }
]);

// ---------------------------------------------------------------- matches (QF done, SF scheduled, F TBD)
db.matches.deleteMany({});
db.matches.insertMany([
  { _id: M_QF1, tournamentId: T_METRO, round: 'Quarterfinal 1', matchNumber: 'QF1', courtId: C03, registrationIds: [R_ALYSSA, R_DANA], scheduledAt: ISODate('2026-09-05T01:00:00Z'), status: 'completed', score: { sets: [{ a: NumberInt(21), b: NumberInt(14) }, { a: NumberInt(21), b: NumberInt(17) }] }, winnerRegistrationId: R_ALYSSA, createdAt: ISODate('2026-08-29T08:00:00Z'), updatedAt: ISODate('2026-09-05T02:00:00Z') },
  { _id: M_QF2, tournamentId: T_METRO, round: 'Quarterfinal 2', matchNumber: 'QF2', courtId: C01, registrationIds: [R_JAMIE, R_GRACE], scheduledAt: ISODate('2026-09-05T01:00:00Z'), status: 'completed', score: { sets: [{ a: NumberInt(19), b: NumberInt(21) }, { a: NumberInt(21), b: NumberInt(16) }, { a: NumberInt(21), b: NumberInt(12) }] }, winnerRegistrationId: R_JAMIE, createdAt: ISODate('2026-08-29T08:00:00Z'), updatedAt: ISODate('2026-09-05T02:30:00Z') },
  { _id: M_SF1, tournamentId: T_METRO, round: 'Semifinal 1', matchNumber: 'SF1', courtId: C03, registrationIds: [R_ALYSSA, R_JAMIE], scheduledAt: ISODate('2026-09-14T02:00:00Z'), status: 'scheduled', createdAt: ISODate('2026-09-06T08:00:00Z'), updatedAt: null },
  { _id: M_SF2, tournamentId: T_METRO, round: 'Semifinal 2', matchNumber: 'SF2', courtId: C03, registrationIds: [R_MARCO, R_PAOLO], scheduledAt: ISODate('2026-09-14T03:30:00Z'), status: 'scheduled', createdAt: ISODate('2026-09-06T08:00:00Z'), updatedAt: null },
  { _id: M_F, tournamentId: T_METRO, round: 'Final', matchNumber: 'F', courtId: C01, registrationIds: [], scheduledAt: ISODate('2026-09-14T06:00:00Z'), status: 'scheduled', createdAt: ISODate('2026-09-06T08:00:00Z'), updatedAt: null }
]);

// ---------------------------------------------------------------- reviews (one per played booking)
db.court_reviews.deleteMany({});
db.court_reviews.insertMany([
  { courtId: C01, facilityId: FAC_NORTHSIDE, playerId: U_ALEX, bookingId: B4, rating: NumberInt(5), categoryRatings: { court: NumberInt(5), lighting: NumberInt(5), facilities: NumberInt(4) }, comment: 'Perfect grip and lighting. Best court in the area.', helpfulVotes: NumberInt(12), createdAt: ISODate('2026-09-03T08:00:00Z'), updatedAt: null },
  { courtId: C03, facilityId: FAC_NORTHSIDE, playerId: U_MARCO, bookingId: B7, rating: NumberInt(4), categoryRatings: { court: NumberInt(4), lighting: NumberInt(4), facilities: NumberInt(4) }, comment: 'Great tournament setup, parking gets tight on weekends.', helpfulVotes: NumberInt(9), createdAt: ISODate('2026-08-27T12:00:00Z'), updatedAt: null }
]);

// ---------------------------------------------------------------- rankings (Open Singles leaderboard)
db.player_rankings.deleteMany({});
db.player_rankings.insertMany([
  { playerId: U_ALYSSA, category: 'Open Singles', season: '2026', rating: NumberInt(1840), rank: NumberInt(1), matchesPlayed: NumberInt(20), wins: NumberInt(18), losses: NumberInt(2), updatedAt: NOW },
  { playerId: U_PAOLO, category: 'Open Singles', season: '2026', rating: NumberInt(1795), rank: NumberInt(2), matchesPlayed: NumberInt(19), wins: NumberInt(15), losses: NumberInt(4), updatedAt: NOW },
  { playerId: U_MARCO, category: 'Open Singles', season: '2026', rating: NumberInt(1762), rank: NumberInt(3), matchesPlayed: NumberInt(19), wins: NumberInt(14), losses: NumberInt(5), updatedAt: NOW },
  { playerId: U_ALEX, category: 'Open Singles', season: '2026', rating: NumberInt(1620), rank: NumberInt(4), matchesPlayed: NumberInt(15), wins: NumberInt(12), losses: NumberInt(3), updatedAt: NOW },
  { playerId: U_RAMON, category: 'Open Singles', season: '2026', rating: NumberInt(1588), rank: NumberInt(5), matchesPlayed: NumberInt(14), wins: NumberInt(10), losses: NumberInt(4), updatedAt: NOW },
  { playerId: U_GRACE, category: 'Open Singles', season: '2026', rating: NumberInt(1490), rank: NumberInt(6), matchesPlayed: NumberInt(10), wins: NumberInt(8), losses: NumberInt(2), updatedAt: NOW }
]);

// ---------------------------------------------------------------- ops: issues, reports, notifications, one reset token
db.issue_reports.deleteMany({});
db.issue_reports.insertOne({
  facilityId: FAC_NORTHSIDE, courtId: C04, reportedBy: U_RAMON, assignedTo: U_LIZA,
  title: 'Court 04 net needs replacement', description: 'Net sagging on the far side, affects tournament play.',
  priority: 'high', status: 'in_progress', createdAt: ISODate('2026-09-10T08:00:00Z'), resolvedAt: null
});

db.reports.deleteMany({});
db.reports.insertMany([
  {
    requestedBy: U_OWNER, facilityId: FAC_NORTHSIDE, tournamentId: null,
    type: 'revenue', period: { from: ISODate('2026-08-01T00:00:00Z'), to: ISODate('2026-08-31T00:00:00Z'), label: 'August 2026' },
    format: 'pdf', status: 'ready', fileUrl: '', createdAt: ISODate('2026-09-01T08:00:00Z')
  },
  {
    requestedBy: U_ORG, facilityId: null, tournamentId: T_METRO,
    type: 'tournament', period: { from: ISODate('2026-09-01T00:00:00Z'), to: ISODate('2026-09-12T00:00:00Z'), label: 'Metro Open 2026' },
    format: 'pdf', status: 'ready', fileUrl: '', createdAt: ISODate('2026-09-13T08:00:00Z')
  }
]);

db.notifications.deleteMany({});
db.notifications.insertMany([
  { userId: U_ALEX, type: 'booking', channel: 'in_app', title: 'Booking confirmed', message: 'Court 01 at Northside Smash Arena, Sep 14 6:00 PM – 7:00 PM.', related: { bookingId: B1, registrationId: null, tournamentId: null, matchId: null }, actionUrl: '/player/bookings', readAt: null, createdAt: NOW },
  { userId: U_ALEX, type: 'payment', channel: 'in_app', title: 'Entry fee paid', message: 'Northside Doubles Cup entry for Smash Duo, PHP 1,200 via GCash.', related: { bookingId: null, registrationId: R_DUO, tournamentId: T_DOUBLES, matchId: null }, actionUrl: '/player/tournaments', readAt: null, createdAt: NOW },
  { userId: U_ALYSSA, type: 'match', channel: 'push', title: 'Semifinal today', message: 'Metro Open 2026 SF1 vs Jamie Santos at 10:00.', related: { bookingId: null, registrationId: R_ALYSSA, tournamentId: T_METRO, matchId: M_SF1 }, actionUrl: '/player/live', readAt: null, createdAt: NOW }
]);

db.password_resets.deleteMany({});
db.password_resets.insertOne({
  userId: U_MARCO, tokenHash: 'DEMO_TOKEN_HASH_REPLACE_ME',
  expiresAt: ISODate('2026-09-15T08:00:00Z'), usedAt: null, createdAt: NOW
});

print('Shuddle Arena demo seed data inserted.');
print('Counts: ' + db.users.countDocuments({}) + ' users, '
  + db.facilities.countDocuments({}) + ' facilities, '
  + db.courts.countDocuments({}) + ' courts, '
  + db.facility_staff.countDocuments({}) + ' staff links, '
  + db.bookings.countDocuments({}) + ' bookings, '
  + db.payments.countDocuments({}) + ' payments, '
  + db.refund_requests.countDocuments({}) + ' refunds, '
  + db.tournaments.countDocuments({}) + ' tournaments, '
  + db.tournament_registrations.countDocuments({}) + ' registrations, '
  + db.organizer_requests.countDocuments({}) + ' organizer requests, '
  + db.organizer_invites.countDocuments({}) + ' invites, '
  + db.tournament_organizers.countDocuments({}) + ' organizer links, '
  + db.matches.countDocuments({}) + ' matches, '
  + db.court_reviews.countDocuments({}) + ' reviews, '
  + db.player_rankings.countDocuments({}) + ' rankings, '
  + db.issue_reports.countDocuments({}) + ' issues, '
  + db.reports.countDocuments({}) + ' reports, '
  + db.notifications.countDocuments({}) + ' notifications.');
