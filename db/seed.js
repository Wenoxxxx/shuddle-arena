// Shuddle Arena — destructive LOCAL demo seed for mongosh. Matches db/dbschema.js.
//
// It deletes and refills the demo collections in `shuddle_arena`, so it refuses any target that is not
// localhost. Apply the schema first (`npm run db:setup` in server/, or `mongosh <uri> db/dbschema.js`).
//
// Every account gets the same password. Pass its bcrypt hash in, never the password itself:
//   cd server
//   node -e "require('bcrypt').hash(process.argv[1], 12).then(console.log)" "<local demo password>"
//   mongosh "mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0" --eval "var SEED_PASSWORD_HASH='<hash>'" ../db/seed.js
//
// Dates are relative to the moment it runs, so upcoming bookings and tournaments stay upcoming.
// Payments, refunds and paymentStatus agree (paymentStatus is derived from them; see services/payments.js).
// Not seeded: GridFS files (player_documents, payment and refund proofs), drive_connections, password_resets, email_verifications,
// sessions and locks, because they need real files, tokens or secrets.

/* global db, print, ObjectId, NumberInt, SEED_PASSWORD_HASH */
(() => {
  const uri = String(db.getMongo()._uri ?? '');
  if (!/^mongodb:\/\/([^@/]*@)?(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/,?]|$)/.test(uri)) {
    throw new Error('db/seed.js only runs against a localhost MongoDB URI. It deletes demo collections.');
  }
  if (typeof SEED_PASSWORD_HASH === 'undefined' || !/^\$2[aby]\$\d{2}\$/.test(SEED_PASSWORD_HASH)) {
    throw new Error('Pass a bcrypt hash: --eval "var SEED_PASSWORD_HASH=\'<hash>\'" (see the header of db/seed.js).');
  }

  db = db.getSiblingDB('shuddle_arena');
  const NOW = new Date();
  const HOUR = 3600000;
  const DAY = 24 * HOUR;
  const at = (days, hours = 0) => new Date(NOW.getTime() + days * DAY + hours * HOUR);
  // A Manila calendar day at a Manila hour, stored as UTC.
  const manila = (days, hour) => {
    const day = new Date(NOW.getTime() + 8 * HOUR + days * DAY);
    return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour - 8));
  };
  const dayKey = days => new Date(NOW.getTime() + 8 * HOUR + days * DAY).toISOString().slice(0, 10);
  const int = NumberInt;
  const id = () => new ObjectId();

  const SEEDED = [
    'users', 'admin_audit', 'integration_settings', 'notifications', 'courts', 'bookings', 'payments', 'refunds',
    'tournaments', 'tournament_categories', 'tournament_registrations', 'tournament_courts', 'court_blocks',
    'umpire_assignments', 'score_events', 'organizer_requests', 'organizer_invites', 'tournament_organizers',
    'matches', 'court_reviews', 'issue_reports', 'reports',
  ];
  for (const name of SEEDED) db.getCollection(name).deleteMany({});

  // ------------------------------------------------------------------ users
  const U = {
    admin: id(), owner: id(), staff: id(), staffInvited: id(), organizer: id(), coOrganizer: id(),
    alex: id(), bea: id(), carlo: id(), dana: id(), eli: id(), faye: id(), gio: id(), hana: id(),
  };
  const person = (key, email, roles, firstName, lastName, extra = {}) => ({
    _id: U[key], email, passwordHash: SEED_PASSWORD_HASH, roles, status: 'active',
    profile: {
      firstName, lastName, sex: extra.sex ?? 'male', birthdate: extra.birthdate ?? new Date('1996-05-14'),
      phone: extra.phone ?? '639170000000', team: extra.team ?? 'Shuddle Club', idStatus: extra.idStatus ?? 'verified',
      duplicateFlag: false,
      address: {
        regionCode: '1300000000', regionName: 'National Capital Region (NCR)',
        cityCode: '1380600000', cityName: 'City of Manila', barangayCode: '1380600001', barangayName: 'Barangay 1',
      },
    },
    emailVerifiedAt: at(-60), lastLoginAt: at(-1), createdAt: at(-90), updatedAt: at(-1),
    ...(extra.staff ? { staff: extra.staff } : {}),
  });
  db.users.insertMany([
    person('admin', 'admin@shuddle.local', ['superadmin'], 'Sam', 'Admin'),
    person('owner', 'owner@shuddle.local', ['court_owner'], 'Olive', 'Owner', { sex: 'female' }),
    person('staff', 'staff@shuddle.local', ['player', 'staff'], 'Stan', 'Desk', {
      staff: { status: 'active', invitedBy: U.owner, invitedAt: at(-80), inviteExpiresAt: at(-73), respondedAt: at(-79), joinedAt: at(-79) },
    }),
    person('staffInvited', 'newstaff@shuddle.local', ['player'], 'Nina', 'Newhire', {
      sex: 'female', staff: { status: 'invited', invitedBy: U.owner, invitedAt: at(-1), inviteExpiresAt: at(6), respondedAt: null, joinedAt: null },
    }),
    person('organizer', 'organizer@shuddle.local', ['player', 'tournament_organizer'], 'Oscar', 'Organizer'),
    person('coOrganizer', 'coorganizer@shuddle.local', ['player', 'tournament_organizer'], 'Cora', 'Helper', { sex: 'female' }),
    person('alex', 'alex@player.local', ['player'], 'Alex', 'Reyes'),
    person('bea', 'bea@player.local', ['player'], 'Bea', 'Santos', { sex: 'female', team: 'Smash Sisters' }),
    person('carlo', 'carlo@player.local', ['player'], 'Carlo', 'Mendoza'),
    person('dana', 'dana@player.local', ['player'], 'Dana', 'Cruz', { sex: 'female' }),
    person('eli', 'eli@player.local', ['player'], 'Eli', 'Garcia', { team: 'Net Ninjas' }),
    person('faye', 'faye@player.local', ['player'], 'Faye', 'Lim', { sex: 'female', team: 'Smash Sisters' }),
    person('gio', 'gio@player.local', ['player'], 'Gio', 'Tan', { team: 'Net Ninjas' }),
    person('hana', 'hana@player.local', ['player'], 'Hana', 'Uy', { sex: 'female', idStatus: 'unverified' }),
  ]);

  // ------------------------------------------------------------------ settings
  db.integration_settings.insertMany([
    { key: 'leaflet', enabled: true, updatedAt: at(-30), updatedBy: U.admin },
    { key: 'pdf_reports', enabled: true, updatedAt: at(-30), updatedBy: U.admin },
    // Credentials are never seeded: enable these in Settings with your own keys.
    { key: 'google_auth', enabled: false, updatedAt: at(-30), updatedBy: U.admin },
    { key: 'resend', enabled: false, updatedAt: at(-30), updatedBy: U.admin },
    { key: 'recaptcha', enabled: false, updatedAt: at(-30), updatedBy: U.admin },
    { key: 'drive', enabled: false, updatedAt: at(-30), updatedBy: U.admin },
  ]);

  // ------------------------------------------------------------------ courts
  const C = { c1: id(), c2: id(), c3: id(), vip: id() };
  const court = (key, name, courtNumber, type, hourlyRate, status = 'available', statusNote = '') => ({
    _id: C[key], name, courtNumber, type, hourlyRate, status, statusNote, openTime: '08:00', closeTime: '22:00',
    sport: key === 'c3' ? 'pickleball' : 'badminton',
    description: `${name}: synthetic mat, LED lighting.`, bookingRevision: int(0), createdAt: at(-120), updatedAt: at(-2),
  });
  db.courts.insertMany([
    court('c1', 'Court 01', '01', 'standard', 450),
    court('c2', 'Court 02', '02', 'standard', 450),
    court('c3', 'Court 03', '03', 'tournament', 800),
    court('vip', 'VIP 01', 'VIP 01', 'vip', 1200, 'maintenance', 'Net replacement until the weekend'),
  ]);

  // ------------------------------------------------------------------ bookings + payments + refunds (ledger first)
  const B = { upcomingPaid: id(), upcomingUnpaid: id(), pendingProof: id(), completedCounter: id(), walkIn: id(), cancelledRefunded: id(), cancelledPending: id(), noShow: id() };
  const booking = (key, courtKey, playerKey, days, hour, hours, status, paymentStatus, extra = {}) => {
    const startAt = manila(days, hour);
    const amount = { c1: 450, c2: 450, c3: 800, vip: 1200 }[courtKey] * hours;
    return {
      _id: B[key], courtId: C[courtKey], ...(playerKey ? { playerId: U[playerKey] } : {}), startAt, endAt: new Date(startAt.getTime() + hours * HOUR),
      durationMinutes: int(hours * 60), amount, status, paymentStatus, source: 'online',
      createdAt: at(days - 3), updatedAt: at(Math.min(days, 0)), ...extra,
    };
  };
  db.bookings.insertMany([
    booking('upcomingPaid', 'c1', 'alex', 2, 18, 1, 'confirmed', 'paid', { color: 'yellow' }),
    booking('upcomingUnpaid', 'c2', 'carlo', 3, 19, 2, 'pending', 'unpaid'),
    booking('pendingProof', 'c1', 'dana', 4, 17, 1, 'confirmed', 'pending'),
    booking('completedCounter', 'c2', 'bea', -2, 10, 1, 'completed', 'paid', { source: 'counter', checkedInAt: manila(-2, 10), checkedOutAt: manila(-2, 11) }),
    booking('walkIn', 'c1', null, -1, 15, 1, 'completed', 'paid', { source: 'walk_in', guestName: 'Walk-in: J. Dela Cruz', checkedInAt: manila(-1, 15), checkedOutAt: manila(-1, 16) }),
    booking('cancelledRefunded', 'c2', 'eli', -5, 20, 1, 'cancelled', 'refunded', { cancellationReason: 'Duplicate booking' }),
    booking('cancelledPending', 'c1', 'faye', 1, 20, 1, 'cancelled', 'paid', { cancellationReason: 'Schedule conflict' }),
    booking('noShow', 'c2', 'gio', -3, 9, 1, 'no_show', 'unpaid'),
  ]);

  const P = { upcomingPaid: id(), pendingProof: id(), completedCounter: id(), walkIn: id(), cancelledRefunded: id(), cancelledPending: id() };
  const pay = (key, bookingKey, userKey, method, status, extra = {}) => {
    const target = db.bookings.findOne({ _id: B[bookingKey] });
    return {
      _id: P[key], userId: userKey ? U[userKey] : null, type: 'booking', bookingId: B[bookingKey], registrationId: null,
      amount: target.amount, currency: 'PHP', method, provider: method === 'cash' ? 'counter' : method, status,
      createdAt: target.createdAt, paidAt: status === 'pending' ? null : target.createdAt, ...extra,
    };
  };
  db.payments.insertMany([
    pay('upcomingPaid', 'upcomingPaid', 'alex', 'gcash', 'paid', { providerReference: 'GC-SEED-0001' }),
    pay('pendingProof', 'pendingProof', 'dana', 'maya', 'pending', { providerReference: 'MAYA-SEED-0002' }),
    pay('completedCounter', 'completedCounter', 'bea', 'cash', 'paid'),
    pay('walkIn', 'walkIn', null, 'cash', 'paid'),
    pay('cancelledRefunded', 'cancelledRefunded', 'eli', 'gcash', 'refunded', { providerReference: 'GC-SEED-0005' }),
    pay('cancelledPending', 'cancelledPending', 'faye', 'gcash', 'paid', { providerReference: 'GC-SEED-0006' }),
  ]);

  const R = { bookingProcessed: id(), bookingPending: id(), entryPending: id() };
  db.refunds.insertMany([
    {
      _id: R.bookingProcessed, type: 'booking', bookingId: B.cancelledRefunded, registrationId: null, paymentId: P.cancelledRefunded,
      requestedBy: U.eli, amount: 450, refundedAmount: 450, currency: 'PHP', source: 'booking_cancelled', reason: 'Duplicate booking',
      status: 'processed', reference: 'GC-REF-0005', note: 'Verified duplicate; refunded via GCash.', decidedBy: U.staff, decidedAt: at(-4),
      createdAt: at(-5), updatedAt: at(-4),
    },
    {
      _id: R.bookingPending, type: 'booking', bookingId: B.cancelledPending, registrationId: null, paymentId: P.cancelledPending,
      requestedBy: U.faye, amount: 450, refundedAmount: null, currency: 'PHP', source: 'booking_cancelled', reason: 'Schedule conflict',
      status: 'pending', reference: '', note: '', decidedBy: null, decidedAt: null, createdAt: at(-1), updatedAt: at(-1),
    },
  ]);

  // ------------------------------------------------------------------ tournaments
  const T = { open: id(), done: id() };
  // Match format lives per category (stageFormats below); scoringSettings keeps tournament-wide options only.
  const scoring = {
    youreNextMinutes: int(15), restRequired: true,
    umpireSettings: { wrongAttemptLimit: int(5), cooldownMinutes: int(10), startEarlyMinutes: int(15) },
    walkoverPointCredit: { winnerPoints: int(21), loserPoints: int(0) },
  };
  const tournament = (key, name, startDay, status, extra = {}) => ({
    _id: T[key], organizerId: U.organizer, name, venue: 'Shuddle Arena, Manila', status,
    description: `${name}: open badminton tournament at Shuddle Arena.`, rules: 'BWF rules apply. Shuttles provided.',
    startsAt: manila(startDay, 8), endsAt: manila(startDay, 18), startTime: '08:00', endTime: '18:00',
    registrationOpensAt: at(startDay - 30), registrationClosesAt: manila(startDay - 3, 23), officialPlayersFrom: at(startDay - 2),
    perPlayerCategoryLimit: int(2), jerseyOption: false,
    payment: {
      gcashQrUrl: '', bankDetails: 'BPI 0000-0000-00 (Shuddle Arena)', paymentDeadline: manila(startDay - 2, 23),
      reminderLeadHours: int(24), refundPolicyText: 'Full refund for withdrawals before the cutoff.', withdrawalCutoff: manila(startDay - 4, 23),
    },
    scoringSettings: scoring, tieBreak: { gameDifference: true, order: ['game_difference', 'point_difference', 'points_scored'] },
    contactPerson: { name: 'Oscar Organizer', phone: '639171111111', email: 'organizer@shuddle.local' },
    seriesId: T.done, editionNumber: int(key === 'done' ? 1 : 2), previousEditionId: key === 'done' ? null : T.done,
    scheduleRevision: int(0), registrationRevision: int(0), createdAt: at(startDay - 40), updatedAt: at(-1), ...extra,
  });
  db.tournaments.insertMany([
    tournament('done', 'Shuddle Open 2026', -20, 'completed', { completedAt: manila(-20, 18), resultsLockedAt: manila(-20, 19), schedulePublishedAt: at(-23) }),
    tournament('open', 'Shuddle Open 2027', 14, 'open'),
  ]);
  db.tournament_organizers.insertMany([
    { tournamentId: T.done, userId: U.organizer, role: 'main', status: 'active', invitedBy: U.staff, createdAt: at(-60) },
    { tournamentId: T.open, userId: U.organizer, role: 'main', status: 'active', invitedBy: U.staff, createdAt: at(-26) },
    { tournamentId: T.open, userId: U.coOrganizer, role: 'co', status: 'active', invitedBy: U.organizer, createdAt: at(-10) },
  ]);
  db.organizer_invites.insertMany([
    { tournamentId: T.open, createdBy: U.organizer, code: '482916', status: 'active', redeemedBy: null, expiresAt: at(5), createdAt: at(-2), redeemedAt: null },
    { tournamentId: T.open, createdBy: U.organizer, code: '731054', status: 'redeemed', redeemedBy: U.coOrganizer, expiresAt: at(-3), createdAt: at(-12), redeemedAt: at(-10) },
  ]);
  db.organizer_requests.insertMany([
    { playerId: U.organizer, message: 'I run the Saturday club ladder.', status: 'approved', reviewedBy: U.staff, createdAt: at(-70), resolvedAt: at(-69) },
    { playerId: U.hana, message: 'I want to host a juniors cup.', status: 'pending', reviewedBy: null, createdAt: at(-1), resolvedAt: null },
  ]);

  const K = { doneSingles: id(), openSingles: id(), openDoubles: id() };
  // Same as bestOfThree in server/src/services/category-formats.js.
  const stageFormat = { pointsPerGame: int(21), winBy: int(2), cap: int(30), gamesPerMatch: int(3), slotMinutes: int(30) };
  const category = (key, tournamentKey, type, gender, entryFee, slotLimit, extra = {}) => ({
    stageFormats: { bracket: stageFormat, knockout: stageFormat },
    _id: K[key], tournamentId: T[tournamentKey], type, gender, levelLabel: 'Open', entryFee, slotLimit: int(slotLimit),
    format: 'single_elimination', qualifyPerGroup: int(1), knockoutStartAt: 'semis', drawStatus: null, drawRevision: int(0),
    citySeparation: false, requiresBirthCert: false, thirdPlaceMatch: false, resultsRevision: int(0),
    createdAt: at(-40), updatedAt: at(-1), ...extra,
  });
  db.tournament_categories.insertMany([
    category('doneSingles', 'done', 'singles', 'mens', 500, 8, { drawStatus: 'locked', drawGeneratedAt: at(-24), drawLockedAt: at(-23), drawLockedBy: U.organizer }),
    category('openSingles', 'open', 'singles', 'womens', 500, 16),
    category('openDoubles', 'open', 'doubles', 'mixed', 900, 8),
  ]);

  // ------------------------------------------------------------------ registrations (+ their payments and refunds)
  const E = { d1: id(), d2: id(), d3: id(), d4: id(), oBea: id(), oFaye: id(), oDana: id(), oHana: id(), oMixed: id(), oWithdrawn: id() };
  const entry = (key, tournamentKey, categoryKey, players, status, paymentStatus, code, extra = {}) => ({
    _id: E[key], tournamentId: T[tournamentKey], categoryId: K[categoryKey], playerIds: players.map(p => U[p]),
    registeredBy: U[players[0]], submittedBy: U[players[0]], status, paymentStatus,
    amount: db.tournament_categories.findOne({ _id: K[categoryKey] }).entryFee, currency: 'PHP',
    teamName: players.map(p => db.users.findOne({ _id: U[p] }).profile.lastName).join(' / '),
    entryCode: code, submittedAt: at(-15), decision: 'approved', decidedBy: U.organizer, decidedAt: at(-14), approvedAt: at(-14),
    paymentDeadline: tournamentKey === 'open' ? manila(12, 23) : manila(-22, 23), playerHiddenBy: [], seed: null,
    createdAt: at(-16), updatedAt: at(-1), ...extra,
  });
  db.tournament_registrations.insertMany([
    entry('d1', 'done', 'doneSingles', ['alex'], 'active', 'paid', 'ENT-SEED01', { seed: int(1) }),
    entry('d2', 'done', 'doneSingles', ['carlo'], 'active', 'paid', 'ENT-SEED02', { seed: int(2) }),
    entry('d3', 'done', 'doneSingles', ['eli'], 'active', 'paid', 'ENT-SEED03'),
    entry('d4', 'done', 'doneSingles', ['gio'], 'active', 'paid', 'ENT-SEED04'),
    entry('oBea', 'open', 'openSingles', ['bea'], 'active', 'paid', 'ENT-SEED05'),
    entry('oFaye', 'open', 'openSingles', ['faye'], 'payment_submitted', 'pending', 'ENT-SEED06'),
    entry('oDana', 'open', 'openSingles', ['dana'], 'approved', 'unpaid', 'ENT-SEED07'),
    entry('oHana', 'open', 'openSingles', ['hana'], 'under_review', 'unpaid', undefined, { decision: undefined, decidedBy: undefined, decidedAt: null, approvedAt: null, paymentDeadline: null }),
    entry('oMixed', 'open', 'openDoubles', ['alex', 'bea'], 'pending_partner', 'unpaid', undefined, {
      partnerId: U.bea, partnerStatus: 'pending', partnerInvitedAt: at(-1), partnerExpiresAt: at(2),
      decision: undefined, decidedBy: undefined, decidedAt: null, approvedAt: null, paymentDeadline: null,
    }),
    entry('oWithdrawn', 'open', 'openSingles', ['dana'], 'withdrawn', 'paid', 'ENT-SEED10', {
      cancelledAt: at(-3), cancelReason: 'Injury', refundStatus: 'refund_pending',
      withdrawal: { at: at(-3), by: U.dana, reason: 'injury', note: 'Sprained ankle', beforeCutoff: true, drawLocked: false, walkoversConfirmedAt: null, walkoversConfirmedBy: null },
    }),
  ].map(row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined))));

  const entryPayment = (entryKey, userKey, method, status, ref) => {
    const target = db.tournament_registrations.findOne({ _id: E[entryKey] });
    return {
      userId: U[userKey], type: 'tournament', bookingId: null, registrationId: E[entryKey], amount: target.amount, currency: 'PHP',
      method, provider: method === 'gcash' ? 'GCash' : 'Bank transfer', providerReference: ref, status,
      createdAt: at(-13), submittedBy: U[userKey], submittedAt: at(-13), paidAt: status === 'paid' ? at(-12) : null,
      ...(status === 'paid' ? { confirmedBy: U.organizer, confirmedAt: at(-12) } : {}),
    };
  };
  const withdrawnPayment = id();
  db.payments.insertMany([
    entryPayment('d1', 'alex', 'gcash', 'paid', 'GC-SEED-0101'),
    entryPayment('d2', 'carlo', 'gcash', 'paid', 'GC-SEED-0102'),
    entryPayment('d3', 'eli', 'bank', 'paid', 'BANK-SEED-0103'),
    entryPayment('d4', 'gio', 'gcash', 'paid', 'GC-SEED-0104'),
    entryPayment('oBea', 'bea', 'gcash', 'paid', 'GC-SEED-0105'),
    entryPayment('oFaye', 'faye', 'gcash', 'pending', 'GC-SEED-0106'),
    { ...entryPayment('oWithdrawn', 'dana', 'gcash', 'paid', 'GC-SEED-0110'), _id: withdrawnPayment },
  ]);
  db.refunds.insertOne({
    _id: R.entryPending, type: 'tournament', bookingId: null, registrationId: E.oWithdrawn, paymentId: withdrawnPayment,
    requestedBy: U.dana, amount: 500, refundedAmount: null, currency: 'PHP', source: 'withdrawal', reason: 'Injury — Sprained ankle',
    status: 'pending', reference: '', note: '', decidedBy: null, decidedAt: null, proofFileId: null, createdAt: at(-3), updatedAt: at(-3),
  });

  // ------------------------------------------------------------------ completed bracket (semis + final) for the 2026 edition
  const tc = id();
  db.tournament_courts.insertOne({
    _id: tc, tournamentId: T.done, name: 'Court 03', courtListingId: C.c3, status: 'active',
    windows: [{ startAt: manila(-20, 8), endAt: manila(-20, 18) }], createdAt: at(-25), updatedAt: at(-21),
  });
  const M = { sf1: id(), sf2: id(), final: id() };
  const result = (a, b, games) => ({
    status: 'completed', outcomeType: 'NORMAL', liveUpdatedAt: manila(-20, 12),
    score: { sets: games.map(([x, y]) => ({ a: int(x), b: int(y) })), walkover: false, note: '' },
    scoreState: {
      currentGame: int(games.length), games: games.map(([x, y]) => ({ a: int(x), b: int(y) })),
      gamesWonA: int(games.filter(([x, y]) => x > y).length), gamesWonB: int(games.filter(([x, y]) => y > x).length),
      serverSide: null, prompt: 'match_complete', matchWinnerSide: 'A', lastGameWinnerSide: 'A', intervalCalled: false, changeEndsCalled: false,
    },
    resultStats: {
      sideA: { gamesFor: int(2), gamesAgainst: int(games.length - 2), pointsFor: int(games.reduce((s, [x]) => s + x, 0)), pointsAgainst: int(games.reduce((s, [, y]) => s + y, 0)) },
      sideB: { gamesFor: int(games.length - 2), gamesAgainst: int(2), pointsFor: int(games.reduce((s, [, y]) => s + y, 0)), pointsAgainst: int(games.reduce((s, [x]) => s + x, 0)) },
    },
    entryA: E[a], entryB: E[b], registrationIds: [E[a], E[b]], winnerRegistrationId: E[a], loserRegistrationId: E[b], corrected: false,
  });
  const match = (key, roundNo, position, round, matchNumber, hour, extra) => ({
    _id: M[key], tournamentId: T.done, categoryId: K.doneSingles, stage: 'knockout', roundNo: int(roundNo), position: int(position),
    gameNumber: int(roundNo === 1 ? position : 3), round, matchNumber, courtId: C.c3, scheduledAt: manila(-20, hour), scheduledEndAt: manila(-20, hour + 1),
    scheduleLocked: true, scheduleHistory: [], drawRevision: int(1), scoreSequence: int(0), createdAt: at(-24), updatedAt: manila(-20, hour + 1),
    ...extra,
  });
  db.matches.insertMany([
    match('sf1', 1, 1, 'Semifinal 1', 'SF1', 9, { ...result('d1', 'd4', [[21, 15], [21, 18]]), nextMatchId: M.final, nextSlot: 'A' }),
    match('sf2', 1, 2, 'Semifinal 2', 'SF2', 11, { ...result('d2', 'd3', [[19, 21], [21, 17], [21, 16]]), nextMatchId: M.final, nextSlot: 'B' }),
    match('final', 2, 1, 'Final', 'F', 15, { ...result('d1', 'd2', [[21, 19], [23, 21]]), nextMatchId: null, nextSlot: null }),
  ]);
  db.court_blocks.insertMany(['sf1', 'sf2', 'final'].map(key => {
    const row = db.matches.findOne({ _id: M[key] });
    return { tournamentId: T.done, matchId: M[key], courtId: C.c3, startAt: row.scheduledAt, endAt: row.scheduledEndAt, status: 'released', publishedAt: at(-23), releasedAt: row.scheduledEndAt, releaseReason: 'Match completed', createdAt: at(-23), updatedAt: row.scheduledEndAt };
  }));
  db.tournament_categories.updateOne({ _id: K.doneSingles }, { $set: { results: {
    completedAt: manila(-20, 17), source: 'knockout',
    championRegistrationId: E.d1, championPlayerIds: [U.alex], championName: 'Alex Reyes', championTeam: 'Shuddle Club',
    runnerUpRegistrationId: E.d2, runnerUpPlayerIds: [U.carlo], runnerUpName: 'Carlo Mendoza', runnerUpTeam: 'Shuddle Club',
    thirdRegistrationIds: [E.d3, E.d4], thirdNames: ['Eli Garcia', 'Gio Tan'],
    placementOrder: [
      { rank: int(1), registrationId: E.d1, name: 'Alex Reyes', team: 'Shuddle Club' },
      { rank: int(2), registrationId: E.d2, name: 'Carlo Mendoza', team: 'Shuddle Club' },
    ],
  } } });

  // An umpire invite for the 2027 edition's first day (the code is a salted hash; nobody can use it).
  const tcOpen = id();
  db.tournament_courts.insertOne({
    _id: tcOpen, tournamentId: T.open, name: 'Court 03', courtListingId: C.c3, status: 'active',
    windows: [{ startAt: manila(14, 8), endAt: manila(14, 18) }], createdAt: at(-5), updatedAt: at(-5),
  });
  db.umpire_assignments.insertOne({
    tournamentId: T.open, tournamentCourtId: tcOpen, courtListingId: C.c3, day: dayKey(14), playerId: U.gio, invitedBy: U.organizer,
    status: 'invited', codeHash: 'seed-placeholder-hash', codeSalt: 'seed-placeholder-salt', codeExpiresAt: manila(14, 18),
    wrongAttempts: int(0), lockedUntil: null, codeGeneration: int(1), scoreRevision: int(0), createdAt: at(-2), updatedAt: at(-2),
  });
  db.score_events.insertMany([
    { matchId: M.final, sequence: int(1), actorId: U.organizer, umpireAssignmentId: null, action: 'start', side: null, before: '{}', after: '{"status":"live"}', createdAt: manila(-20, 15) },
    { matchId: M.final, sequence: int(2), actorId: U.organizer, umpireAssignmentId: null, action: 'completed', side: 'A', before: '{"status":"live"}', after: '{"status":"completed"}', createdAt: manila(-20, 16) },
  ]);

  // ------------------------------------------------------------------ feedback, issues, reports, notifications, audit
  db.court_reviews.insertMany([
    { courtId: C.c2, playerId: U.bea, bookingId: B.completedCounter, rating: int(5), categoryRatings: { court: int(5), lighting: int(4), facilities: int(5) }, comment: 'Great floor grip.', helpfulVotes: int(2), createdAt: at(-1), updatedAt: null },
  ]);
  db.issue_reports.insertMany([
    { courtId: C.vip, reportedBy: U.staff, assignedTo: U.owner, title: 'VIP 01 net torn', description: 'Net tape torn near the left post.', priority: 'high', category: 'facility', status: 'in_progress', createdAt: at(-2), resolvedAt: null },
    { courtId: null, reportedBy: U.staff, assignedTo: null, title: 'Booking page times out', description: 'The schedule page spins forever on slow connections.', priority: 'medium', category: 'system', status: 'open', createdAt: at(-1), resolvedAt: null },
  ]);
  db.reports.insertMany([
    { requestedBy: U.owner, tournamentId: null, type: 'revenue', period: { from: at(-30), to: NOW, label: 'Last 30 days' }, format: 'pdf', status: 'ready', fileUrl: '', createdAt: at(-1) },
    { requestedBy: U.organizer, tournamentId: T.done, type: 'tournament', period: { from: manila(-20, 0), to: manila(-19, 0), label: 'Shuddle Open 2026' }, format: 'csv', status: 'ready', fileUrl: '', createdAt: at(-19) },
  ]);
  db.notifications.insertMany([
    { userId: U.alex, type: 'booking', channel: 'in_app', title: 'Booking confirmed', message: 'Court 01 is booked for you.', related: { bookingId: B.upcomingPaid }, actionUrl: '/player/bookings', readAt: null, createdAt: at(-1) },
    { userId: U.faye, type: 'payment', channel: 'in_app', title: 'Payment proof submitted', message: 'Your entry payment is waiting for review.', related: { registrationId: E.oFaye, tournamentId: T.open }, actionUrl: '/player/entries', readAt: null, createdAt: at(-2) },
    { userId: U.bea, type: 'tournament', channel: 'in_app', title: 'Doubles invite', message: 'Alex Reyes invited you to Mixed Doubles.', related: { registrationId: E.oMixed, tournamentId: T.open }, actionUrl: '/player/entries', readAt: null, createdAt: at(-1) },
    { userId: U.staffInvited, type: 'system', channel: 'in_app', title: 'Staff invitation', message: 'Shuddle Arena invited you to join the staff.', actionUrl: '/player/profile', readAt: null, createdAt: at(-1) },
  ]);
  db.admin_audit.insertMany([
    { actorId: U.owner, targetId: U.staff, targetType: 'staff', action: 'staff_invited', reason: 'Front desk', before: '', after: 'invited', createdAt: at(-80) },
    { actorId: U.staff, targetId: R.bookingProcessed, targetType: 'refund', action: 'refund_processed', reason: 'Verified duplicate', before: 'approved', after: 'processed', createdAt: at(-4) },
    { actorId: U.organizer, targetId: E.d1, targetType: 'registration', action: 'payment_confirmed', reason: 'Payment GC-SEED-0101 confirmed', before: '{"status":"payment_submitted"}', after: '{"status":"active"}', createdAt: at(-12) },
  ]);

  print('Seeded shuddle_arena: ' + SEEDED.map(name => `${name} ${db.getCollection(name).countDocuments({})}`).join(', '));
})();
