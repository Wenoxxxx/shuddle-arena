// Shuddle Arena — destructive LOCAL demo seed for mongosh. Matches the normalized db/dbschema.js.
//
// It deletes and refills the demo collections in `shuddle_arena_normalized` (or DB_NAME), so it refuses any
// target that is not localhost. Apply the schema first (`npm run db:setup` in server/, or `mongosh <uri> db/dbschema.js`).
//
// Every account gets the same password. Pass its bcrypt hash in, never the password itself:
//   cd server
//   node -e "require('bcrypt').hash(process.argv[1], 12).then(console.log)" "<local demo password>"
//   mongosh "mongodb://127.0.0.1:27018/?replicaSet=rs0" --eval "var SEED_PASSWORD_HASH='<hash>'" ../db/seed.js
//
// Dates are relative to the moment it runs, so upcoming bookings and tournaments stay upcoming.
// Derived values are not seeded (paymentStatus, durations, labels of known entries, tournament ids reached
// through a category or court): the API computes them from the rows below.
// Not seeded: GridFS files (player_documents, payment and refund proofs), drive_connections, password_resets, email_verifications,
// sessions and locks, because they need real files, tokens or secrets.

/* global db, print, ObjectId, NumberInt, SEED_PASSWORD_HASH, DB_NAME */
(() => {
  const uri = String(db.getMongo()._uri ?? '');
  if (!/^mongodb:\/\/([^@/]*@)?(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/,?]|$)/.test(uri)) {
    throw new Error('db/seed.js only runs against a localhost MongoDB URI. It deletes demo collections.');
  }
  if (typeof SEED_PASSWORD_HASH === 'undefined' || !/^\$2[aby]\$\d{2}\$/.test(SEED_PASSWORD_HASH)) {
    throw new Error('Pass a bcrypt hash: --eval "var SEED_PASSWORD_HASH=\'<hash>\'" (see the header of db/seed.js).');
  }

  db = db.getSiblingDB(typeof DB_NAME === 'string' ? DB_NAME : 'shuddle_arena_normalized');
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
    'users', 'user_roles', 'player_profiles', 'staff_memberships', 'teams', 'admin_audit', 'integration_settings', 'notifications',
    'courts', 'bookings', 'payments', 'refunds', 'court_reviews', 'issue_reports', 'reports',
    'tournaments', 'tournament_payment_settings', 'tournament_scoring_settings', 'tournament_organizers', 'organizer_invites', 'organizer_requests',
    'tournament_categories', 'stage_formats', 'category_placements', 'tournament_courts', 'court_windows', 'court_blocks',
    'tournament_registrations', 'registration_players', 'registration_invites', 'registration_withdrawals',
    'matches', 'match_entries', 'match_games', 'match_live_state', 'umpire_assignments', 'score_events',
  ];
  // Long tables keep a core and move groups of columns to 1-to-1 collections (db/dbschema.js split(),
  // server/src/data/satellites.js). Each group: [collection, exists for every parent, fields].
  const SPLITS = {
    tournaments: ['tournamentId', [
      ['tournament_details', true, ['description', 'rules', 'posterUrl', 'posterFileId']],
      ['tournament_schedules', true, ['venue', 'startsAt', 'endsAt', 'startTime', 'endTime', 'scheduleRevision', 'schedulePublishedAt']],
      ['tournament_registration_settings', true, ['registrationOpensAt', 'registrationClosesAt', 'officialPlayersFrom', 'perPlayerCategoryLimit', 'jerseyOption', 'registrationRevision']],
      ['tournament_contacts', false, ['contactName', 'contactPhone', 'contactEmail']],
      ['tournament_lifecycle', false, ['cancelledAt', 'cancellationReason', 'completedAt', 'resultsLockedAt', 'postponedAt', 'archivedAt']],
      ['tournament_editions', false, ['seriesId', 'previousEditionId', 'editionNumber']],
    ]],
    player_profiles: ['userId', [
      ['player_contacts', false, ['phone', 'contactEmail', 'barangayCode', 'avatarUrl']],
      ['player_identity_checks', false, ['tournamentPlayerId', 'idStatus', 'duplicateFlag', 'idVerifiedBy', 'idVerifiedAt', 'idStatusReason']],
      ['player_verifications', false, ['verificationStatus', 'verificationSubmittedAt', 'verificationReminderSentAt', 'verificationDecidedAt', 'verificationDecidedBy', 'verificationReason', 'verificationNote', 'identityKey']],
    ]],
    payments: ['paymentId', [
      ['payment_provider_refs', true, ['provider', 'providerReference', 'receiptUrl']],
      ['payment_proofs', false, ['submittedBy', 'submittedAt', 'proofFileId']],
      ['payment_reviews', false, ['confirmedBy', 'confirmedAt', 'rejectionReason', 'rejectionNote']],
    ]],
    bookings: ['bookingId', [
      ['booking_check_ins', false, ['checkedInAt', 'checkedOutAt']],
      ['booking_cancellations', false, ['cancellationReason']],
      ['booking_calendar_syncs', false, ['calcomBookingUid', 'calcomSyncStatus']],
    ]],
    tournament_categories: ['categoryId', [
      ['category_draw_settings', true, ['format', 'numGroups', 'groupSize', 'qualifyPerGroup', 'knockoutStartAt', 'thirdPlaceMatch', 'citySeparation']],
      ['category_draws', false, ['drawStatus', 'drawRevision', 'drawGeneratedAt', 'drawLockedAt', 'drawLockedBy']],
      ['category_results', false, ['resultsRevision', 'resultsCompletedAt', 'resultsSource']],
      ['category_cancellations', false, ['cancelledAt', 'cancellationReason']],
    ]],
    tournament_registrations: ['registrationId', [
      ['registration_payment_deadlines', false, ['paymentDeadline', 'paymentReminderSentAt', 'expiredAt']],
      ['registration_decisions', false, ['decision', 'decidedBy', 'decidedAt', 'approvedAt', 'rejectedAt', 'rejectionReason', 'rejectionNote']],
      ['registration_cancellations', false, ['cancelledAt', 'cancelReason', 'organizerHiddenAt']],
    ]],
    matches: ['matchId', [
      ['match_advancement', false, ['nextMatchId', 'nextSlot']],
      ['match_schedule_slots', false, ['tournamentCourtId', 'scheduledAt', 'scheduledEndAt', 'unscheduledReason', 'youreNextNotifiedAt', 'scheduleLocked']],
      ['match_results', false, ['outcomeType', 'winnerRegistrationId', 'resultNote', 'completedAt', 'corrected']],
      ['match_umpiring', false, ['activeUmpireAssignmentId', 'designatedUmpireAssignmentId', 'scoreSequence', 'liveUpdatedAt']],
      ['match_defaults', false, ['defaultDueAt', 'defaultAbsentSide', 'defaultOverrideBy', 'defaultOverrideAt']],
    ]],
    umpire_assignments: ['assignmentId', [
      ['umpire_access_codes', false, ['codeHash', 'codeSalt', 'codeExpiresAt', 'codeGeneration', 'codeDeliveredAt', 'wrongAttempts', 'lockedUntil', 'unlockedAt']],
      ['umpire_eligibility_checks', false, ['eligibilityConfirmedBy', 'eligibilityConfirmedAt']],
    ]],
  };
  const LIVE_PAYMENT = ['pending', 'paid', 'refunded', 'partially_refunded'];
  /** Insert parent rows: core fields on the parent, each group into its 1-to-1 collection. */
  const insertSplit = (name, docs) => {
    const [key, groups] = SPLITS[name];
    const cores = docs.map(doc => ({ _id: doc._id ?? id(), ...doc }));
    for (const [table, always, fields] of groups) {
      const rows = [];
      for (const core of cores) {
        const row = { [key]: name === 'player_profiles' ? core.userId : core._id };
        for (const field of fields) if (field in core) row[field] = core[field];
        if (name === 'payments' && table === 'payment_provider_refs') {
          row.activeReference = core.providerReference && LIVE_PAYMENT.includes(core.status) ? core.providerReference : null;
        }
        if (always || fields.some(field => core[field] != null)) rows.push(row);
      }
      if (rows.length) db.getCollection(table).insertMany(rows);
    }
    const moved = new Set(groups.flatMap(([, , fields]) => fields));
    db.getCollection(name).insertMany(cores.map(core => Object.fromEntries(Object.entries(core).filter(([field]) => !moved.has(field)))));
  };
  const SPLIT_TABLES = Object.values(SPLITS).flatMap(([, groups]) => groups.map(([table]) => table));
  for (const name of [...SEEDED, ...SPLIT_TABLES]) db.getCollection(name).deleteMany({});

  // ------------------------------------------------------------------ places (PSGC 2025-2Q; `npm run db:places` seeds all of them)
  db.regions.updateOne({ _id: '13' }, { $set: { name: 'National Capital Region (NCR)' } }, { upsert: true });
  db.provinces.updateOne({ _id: '803' }, { $set: { name: 'City of Makati', regionCode: '13' } }, { upsert: true });
  db.cities.updateOne({ _id: '80300' }, { $set: { name: 'City of Makati', provinceCode: '803' } }, { upsert: true });
  db.barangays.updateOne({ _id: '80300001' }, { $set: { name: 'Bangkal', cityCode: '80300' } }, { upsert: true });

  // ------------------------------------------------------------------ teams
  const team = { shuddle: id(), sisters: id(), ninjas: id() };
  db.teams.insertMany([
    { _id: team.shuddle, name: 'Shuddle Club', teamKey: 'shuddle club' },
    { _id: team.sisters, name: 'Smash Sisters', teamKey: 'smash sisters' },
    { _id: team.ninjas, name: 'Net Ninjas', teamKey: 'net ninjas' },
  ]);

  // ------------------------------------------------------------------ users, roles, profiles, staff
  const U = {
    admin: id(), owner: id(), staff: id(), staffInvited: id(), organizer: id(), coOrganizer: id(),
    alex: id(), bea: id(), carlo: id(), dana: id(), eli: id(), faye: id(), gio: id(), hana: id(),
  };
  const people = [
    ['admin', 'admin@shuddle.local', ['superadmin'], 'Sam', 'Admin'],
    ['owner', 'owner@shuddle.local', ['court_owner'], 'Olive', 'Owner', { sex: 'female' }],
    ['staff', 'staff@shuddle.local', ['player', 'staff'], 'Stan', 'Desk', {
      staff: { status: 'active', invitedBy: U.owner, invitedAt: at(-80), inviteExpiresAt: at(-73), respondedAt: at(-79), joinedAt: at(-79) },
    }],
    ['staffInvited', 'newstaff@shuddle.local', ['player'], 'Nina', 'Newhire', {
      sex: 'female', staff: { status: 'invited', invitedBy: U.owner, invitedAt: at(-1), inviteExpiresAt: at(6), respondedAt: null, joinedAt: null },
    }],
    ['organizer', 'organizer@shuddle.local', ['player', 'tournament_organizer'], 'Oscar', 'Organizer'],
    ['coOrganizer', 'coorganizer@shuddle.local', ['player', 'tournament_organizer'], 'Cora', 'Helper', { sex: 'female' }],
    ['alex', 'alex@player.local', ['player'], 'Alex', 'Reyes'],
    ['bea', 'bea@player.local', ['player'], 'Bea', 'Santos', { sex: 'female', team: team.sisters }],
    ['carlo', 'carlo@player.local', ['player'], 'Carlo', 'Mendoza'],
    ['dana', 'dana@player.local', ['player'], 'Dana', 'Cruz', { sex: 'female' }],
    ['eli', 'eli@player.local', ['player'], 'Eli', 'Garcia', { team: team.ninjas }],
    ['faye', 'faye@player.local', ['player'], 'Faye', 'Lim', { sex: 'female', team: team.sisters }],
    ['gio', 'gio@player.local', ['player'], 'Gio', 'Tan', { team: team.ninjas }],
    ['hana', 'hana@player.local', ['player'], 'Hana', 'Uy', { sex: 'female', idStatus: 'unverified' }],
  ];
  db.users.insertMany(people.map(([key, email]) => ({
    _id: U[key], email, passwordHash: SEED_PASSWORD_HASH, status: 'active',
    emailVerifiedAt: at(-60), lastLoginAt: at(-1), createdAt: at(-90), updatedAt: at(-1),
  })));
  db.user_roles.insertMany(people.flatMap(([key, , roles]) => roles.map(role => ({ userId: U[key], role }))));
  insertSplit('player_profiles', people.map(([key, , , firstName, lastName, extra = {}]) => ({
    userId: U[key], firstName, lastName, sex: extra.sex ?? 'male', birthdate: new Date('1996-05-14'), phone: '639170000000',
    barangayCode: '80300001', teamId: extra.team ?? team.shuddle, idStatus: extra.idStatus ?? 'verified', duplicateFlag: false,
    verificationStatus: 'none',
  })));
  db.staff_memberships.insertMany(people.filter(([, , , , , extra]) => extra?.staff).map(([key, , , , , extra]) => ({ userId: U[key], ...extra.staff })));

  // ------------------------------------------------------------------ settings
  db.integration_settings.insertMany([
    { integrationKey: 'leaflet', enabled: true, updatedAt: at(-30), updatedBy: U.admin },
    { integrationKey: 'pdf_reports', enabled: true, updatedAt: at(-30), updatedBy: U.admin },
    // Credentials are never seeded: enable these in Settings with your own keys.
    { integrationKey: 'google_auth', enabled: false, updatedAt: at(-30), updatedBy: U.admin },
    { integrationKey: 'resend', enabled: false, updatedAt: at(-30), updatedBy: U.admin },
    { integrationKey: 'recaptcha', enabled: false, updatedAt: at(-30), updatedBy: U.admin },
    { integrationKey: 'drive', enabled: false, updatedAt: at(-30), updatedBy: U.admin },
  ]);

  // ------------------------------------------------------------------ courts
  const C = { c1: id(), c2: id(), c3: id(), vip: id() };
  const RATE = { c1: 450, c2: 450, c3: 800, vip: 1200 };
  const court = (key, name, courtNumber, type, status = 'available', statusNote = '') => ({
    _id: C[key], name, courtNumber, type, hourlyRate: RATE[key], status, statusNote, openTime: '08:00', closeTime: '22:00',
    sport: key === 'c1' ? 'pickleball' : 'badminton',
    description: `${name}: synthetic mat, LED lighting.`, bookingRevision: int(0), createdAt: at(-120), updatedAt: at(-2),
  });
  db.courts.insertMany([
    court('c1', 'Court 01', '01', 'standard'),
    court('c2', 'Court 02', '02', 'standard'),
    court('c3', 'Court 03', '03', 'tournament'),
    court('vip', 'VIP 01', 'VIP 01', 'vip', 'maintenance', 'Net replacement until the weekend'),
  ]);

  // ------------------------------------------------------------------ bookings + payments + refunds (payment status comes from these)
  const B = { upcomingPaid: id(), upcomingUnpaid: id(), pendingProof: id(), completedCounter: id(), walkIn: id(), cancelledRefunded: id(), cancelledPending: id(), noShow: id() };
  const bookingRows = {};
  const booking = (key, courtKey, playerKey, days, hour, hours, status, extra = {}) => {
    const startAt = manila(days, hour);
    bookingRows[key] = {
      _id: B[key], courtId: C[courtKey], ...(playerKey ? { playerId: U[playerKey] } : {}), startAt, endAt: new Date(startAt.getTime() + hours * HOUR),
      amount: RATE[courtKey] * hours, status, source: 'online', createdAt: at(days - 3), updatedAt: at(Math.min(days, 0)), ...extra,
    };
    return bookingRows[key];
  };
  insertSplit('bookings', [
    booking('upcomingPaid', 'c1', 'alex', 2, 18, 1, 'confirmed', { color: 'yellow' }),
    booking('upcomingUnpaid', 'c2', 'carlo', 3, 19, 2, 'pending'),
    booking('pendingProof', 'c1', 'dana', 4, 17, 1, 'confirmed'),
    booking('completedCounter', 'c2', 'bea', -2, 10, 1, 'completed', { source: 'counter', checkedInAt: manila(-2, 10), checkedOutAt: manila(-2, 11) }),
    booking('walkIn', 'c1', null, -1, 15, 1, 'completed', { source: 'walk_in', guestName: 'Walk-in: J. Dela Cruz', checkedInAt: manila(-1, 15), checkedOutAt: manila(-1, 16) }),
    booking('cancelledRefunded', 'c2', 'eli', -5, 20, 1, 'cancelled', { cancellationReason: 'Duplicate booking' }),
    booking('cancelledPending', 'c1', 'faye', 1, 20, 1, 'cancelled', { cancellationReason: 'Schedule conflict' }),
    booking('noShow', 'c2', 'gio', -3, 9, 1, 'no_show'),
  ]);

  const P = { upcomingPaid: id(), pendingProof: id(), completedCounter: id(), walkIn: id(), cancelledRefunded: id(), cancelledPending: id() };
  const pay = (key, bookingKey, userKey, method, status, extra = {}) => {
    const target = bookingRows[bookingKey];
    return {
      _id: P[key], payerId: userKey ? U[userKey] : null, bookingId: B[bookingKey], registrationId: null,
      amount: target.amount, currency: 'PHP', method, provider: method === 'cash' ? 'counter' : method, status,
      createdAt: target.createdAt, paidAt: status === 'pending' ? null : target.createdAt, ...extra,
    };
  };
  insertSplit('payments', [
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
      _id: R.bookingProcessed, paymentId: P.cancelledRefunded, requestedBy: U.eli, amount: 450, refundedAmount: 450,
      source: 'booking_cancelled', reason: 'Duplicate booking', status: 'processed', reference: 'GC-REF-0005',
      note: 'Verified duplicate; refunded via GCash.', decidedBy: U.staff, decidedAt: at(-4), createdAt: at(-5), updatedAt: at(-4),
    },
    {
      _id: R.bookingPending, paymentId: P.cancelledPending, requestedBy: U.faye, amount: 450, refundedAmount: null,
      source: 'booking_cancelled', reason: 'Schedule conflict', status: 'pending', reference: '', note: '',
      decidedBy: null, decidedAt: null, createdAt: at(-1), updatedAt: at(-1),
    },
  ]);

  // ------------------------------------------------------------------ tournaments and their settings
  const T = { open: id(), done: id() };
  const tournament = (key, name, startDay, status, extra = {}) => ({
    _id: T[key], name, sport: 'badminton', venue: 'Shuddle Arena, Manila', status,
    description: `${name}: open badminton tournament at Shuddle Arena.`, rules: 'BWF rules apply. Shuttles provided.',
    startsAt: manila(startDay, 8), endsAt: manila(startDay, 18), startTime: '08:00', endTime: '18:00',
    registrationOpensAt: at(startDay - 30), registrationClosesAt: manila(startDay - 3, 23), officialPlayersFrom: at(startDay - 2),
    perPlayerCategoryLimit: int(2), jerseyOption: false,
    contactName: 'Oscar Organizer', contactPhone: '639171111111', contactEmail: 'organizer@shuddle.local',
    seriesId: T.done, editionNumber: int(key === 'done' ? 1 : 2), previousEditionId: key === 'done' ? null : T.done,
    scheduleRevision: int(0), registrationRevision: int(0), createdAt: at(startDay - 40), updatedAt: at(-1), ...extra,
  });
  const starts = { done: -20, open: 14 };
  insertSplit('tournaments', [
    tournament('done', 'Shuddle Open 2026', starts.done, 'completed', { completedAt: manila(-20, 18), resultsLockedAt: manila(-20, 19), schedulePublishedAt: at(-23) }),
    tournament('open', 'Shuddle Open 2027', starts.open, 'open'),
  ]);
  db.tournament_payment_settings.insertMany(Object.entries(T).map(([key, tournamentId]) => ({
    tournamentId, gcashQrUrl: '', bankDetails: 'BPI 0000-0000-00 (Shuddle Arena)', paymentDeadline: manila(starts[key] - 2, 23),
    reminderLeadHours: int(24), refundPolicyText: 'Full refund for withdrawals before the cutoff.', withdrawalCutoff: manila(starts[key] - 4, 23),
  })));
  // Match format lives per category (stage_formats); these are the tournament-wide options.
  db.tournament_scoring_settings.insertMany(Object.values(T).map(tournamentId => ({
    tournamentId, youreNextMinutes: int(15), restRequired: true, umpireWrongAttemptLimit: int(5), umpireCooldownMinutes: int(10),
  })));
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
  const FEE = { doneSingles: 500, openSingles: 500, openDoubles: 900 };
  const category = (key, tournamentKey, type, gender, slotLimit, extra = {}) => ({
    _id: K[key], tournamentId: T[tournamentKey], type, gender, levelLabel: 'Open', entryFee: FEE[key], slotLimit: int(slotLimit),
    format: 'single_elimination', qualifyPerGroup: int(1), knockoutStartAt: 'semis', drawStatus: null, drawRevision: int(0),
    citySeparation: false, requiresBirthCert: false, thirdPlaceMatch: false, resultsRevision: int(0),
    createdAt: at(-40), updatedAt: at(-1), ...extra,
  });
  insertSplit('tournament_categories', [
    category('doneSingles', 'done', 'singles', 'mens', 8, {
      drawStatus: 'locked', drawGeneratedAt: at(-24), drawLockedAt: at(-23), drawLockedBy: U.organizer,
      resultsCompletedAt: manila(-20, 17), resultsSource: 'knockout',
    }),
    category('openSingles', 'open', 'singles', 'womens', 16),
    category('openDoubles', 'open', 'doubles', 'mixed', 8),
  ]);
  // Same as bestOfThree in server/src/services/category-formats.js.
  db.stage_formats.insertMany(Object.values(K).flatMap(categoryId => ['bracket', 'knockout'].map(stage => ({
    categoryId, stage, pointsPerGame: int(21), winBy: int(2), cap: int(30), gamesPerMatch: int(3), slotMinutes: int(30),
  }))));

  // ------------------------------------------------------------------ registrations, their players, invites and payments
  const E = { d1: id(), d2: id(), d3: id(), d4: id(), oBea: id(), oFaye: id(), oDana: id(), oHana: id(), oMixed: id(), oWithdrawn: id() };
  const TEAM_OF = { alex: team.shuddle, carlo: team.shuddle, eli: team.ninjas, gio: team.ninjas, bea: team.sisters, faye: team.sisters, dana: team.shuddle, hana: team.shuddle };
  const entries = [
    ['d1', 'done', 'doneSingles', ['alex'], 'active', 'ENT-SEED01', { seed: int(1) }],
    ['d2', 'done', 'doneSingles', ['carlo'], 'active', 'ENT-SEED02', { seed: int(2) }],
    ['d3', 'done', 'doneSingles', ['eli'], 'active', 'ENT-SEED03'],
    ['d4', 'done', 'doneSingles', ['gio'], 'active', 'ENT-SEED04'],
    ['oBea', 'open', 'openSingles', ['bea'], 'active', 'ENT-SEED05'],
    ['oFaye', 'open', 'openSingles', ['faye'], 'payment_submitted', 'ENT-SEED06'],
    ['oDana', 'open', 'openSingles', ['dana'], 'approved', 'ENT-SEED07'],
    ['oHana', 'open', 'openSingles', ['hana'], 'under_review', null, { decision: null, decidedBy: null, decidedAt: null, approvedAt: null, paymentDeadline: null }],
    ['oMixed', 'open', 'openDoubles', ['alex', 'bea'], 'pending_partner', null, { decision: null, decidedBy: null, decidedAt: null, approvedAt: null, paymentDeadline: null }],
    ['oWithdrawn', 'open', 'openSingles', ['dana'], 'withdrawn', 'ENT-SEED10', { cancelledAt: at(-3), cancelReason: 'Injury' }],
  ];
  insertSplit('tournament_registrations', entries.map(([key, tournamentKey, categoryKey, players, status, code, extra = {}]) => ({
    _id: E[key], categoryId: K[categoryKey], registeredBy: U[players[0]], submittedBy: U[players[0]], status,
    amount: FEE[categoryKey], teamId: TEAM_OF[players[0]], ...(code ? { entryCode: code } : {}),
    submittedAt: at(-15), decision: 'approved', decidedBy: U.organizer, decidedAt: at(-14), approvedAt: at(-14),
    paymentDeadline: tournamentKey === 'open' ? manila(12, 23) : manila(-22, 23), seed: null,
    createdAt: at(-16), updatedAt: at(-1), ...extra,
  })));
  db.registration_players.insertMany(entries.flatMap(([key, , , players]) => players.map(player => ({ registrationId: E[key], playerId: U[player], hiddenByPlayerAt: null }))));
  db.registration_invites.insertOne({ registrationId: E.oMixed, inviteeId: U.bea, inviteType: 'partner', status: 'pending', invitedAt: at(-1), expiresAt: at(2) });
  db.registration_withdrawals.insertOne({
    registrationId: E.oWithdrawn, withdrawnAt: at(-3), withdrawnBy: U.dana, reason: 'injury', note: 'Sprained ankle',
    beforeCutoff: true, drawLocked: false, walkoversConfirmedAt: null, walkoversConfirmedBy: null,
  });

  const entryPayment = (entryKey, userKey, method, status, ref) => ({
    payerId: U[userKey], bookingId: null, registrationId: E[entryKey], amount: FEE[entries.find(([key]) => key === entryKey)[2]], currency: 'PHP',
    method, provider: method === 'gcash' ? 'GCash' : 'Bank transfer', providerReference: ref, status,
    createdAt: at(-13), submittedBy: U[userKey], submittedAt: at(-13), paidAt: status === 'paid' ? at(-12) : null,
    ...(status === 'paid' ? { confirmedBy: U.organizer, confirmedAt: at(-12) } : {}),
  });
  const withdrawnPayment = id();
  insertSplit('payments', [
    entryPayment('d1', 'alex', 'gcash', 'paid', 'GC-SEED-0101'),
    entryPayment('d2', 'carlo', 'gcash', 'paid', 'GC-SEED-0102'),
    entryPayment('d3', 'eli', 'bank', 'paid', 'BANK-SEED-0103'),
    entryPayment('d4', 'gio', 'gcash', 'paid', 'GC-SEED-0104'),
    entryPayment('oBea', 'bea', 'gcash', 'paid', 'GC-SEED-0105'),
    entryPayment('oFaye', 'faye', 'gcash', 'pending', 'GC-SEED-0106'),
    { ...entryPayment('oWithdrawn', 'dana', 'gcash', 'paid', 'GC-SEED-0110'), _id: withdrawnPayment },
  ]);
  db.refunds.insertOne({
    _id: R.entryPending, paymentId: withdrawnPayment, requestedBy: U.dana, amount: 500, refundedAmount: null,
    source: 'withdrawal', reason: 'Injury — Sprained ankle', status: 'pending', reference: '', note: '',
    decidedBy: null, decidedAt: null, proofFileId: null, createdAt: at(-3), updatedAt: at(-3),
  });

  // ------------------------------------------------------------------ completed bracket (semis + final) for the 2026 edition
  const tc = id();
  db.tournament_courts.insertOne({ _id: tc, tournamentId: T.done, name: 'Court 03', courtId: C.c3, status: 'active', createdAt: at(-25), updatedAt: at(-21) });
  db.court_windows.insertOne({ tournamentCourtId: tc, startAt: manila(-20, 8), endAt: manila(-20, 18) });
  const M = { sf1: id(), sf2: id(), final: id() };
  const bracket = [
    ['sf1', 1, 1, 'Semifinal 1', 'SF1', 9, 'd1', 'd4', [[21, 15], [21, 18]], M.final, 'A'],
    ['sf2', 1, 2, 'Semifinal 2', 'SF2', 11, 'd2', 'd3', [[19, 21], [21, 17], [21, 16]], M.final, 'B'],
    ['final', 2, 1, 'Final', 'F', 15, 'd1', 'd2', [[21, 19], [23, 21]], null, null],
  ];
  // Side A wins every seeded match; loser, labels and result stats are derived from these rows.
  insertSplit('matches', bracket.map(([key, roundNo, position, round, matchNumber, hour, winner, , , nextMatchId, nextSlot]) => ({
    _id: M[key], categoryId: K.doneSingles, stage: 'knockout', roundNo: int(roundNo), position: int(position),
    gameNumber: int(roundNo === 1 ? position : 3), round, matchNumber, tournamentCourtId: tc,
    scheduledAt: manila(-20, hour), scheduledEndAt: manila(-20, hour + 1), scheduleLocked: true, drawRevision: int(1), scoreSequence: int(0),
    status: 'completed', outcomeType: 'NORMAL', winnerRegistrationId: E[winner], resultNote: '', corrected: false,
    nextMatchId, nextSlot, liveUpdatedAt: manila(-20, 12), createdAt: at(-24), updatedAt: manila(-20, hour + 1),
  })));
  db.match_entries.insertMany(bracket.flatMap(([key, , , , , , a, b]) => [
    { matchId: M[key], side: 'A', registrationId: E[a] }, { matchId: M[key], side: 'B', registrationId: E[b] },
  ]));
  db.match_games.insertMany(bracket.flatMap(([key, , , , , , , , games]) => games.map(([a, b], index) => ({ matchId: M[key], gameNo: int(index + 1), pointsA: int(a), pointsB: int(b) }))));
  db.match_live_state.insertMany(bracket.map(([key, , , , , , , , games]) => ({
    matchId: M[key], currentGame: int(games.length), sideAEnd: 'near', prompt: 'match_complete', intervalCalled: false, changeEndsCalled: false,
    gamesWonA: int(games.filter(([a, b]) => a > b).length), gamesWonB: int(games.filter(([a, b]) => b > a).length),
    matchWinnerSide: 'A', lastGameWinnerSide: 'A', serverSide: null,
  })));
  db.court_blocks.insertMany(bracket.map(([key, , , , , hour]) => ({
    tournamentId: T.done, tournamentCourtId: tc, matchId: M[key], courtId: C.c3, startAt: manila(-20, hour), endAt: manila(-20, hour + 1),
    status: 'released', publishedAt: at(-23), releasedAt: manila(-20, hour + 1), releaseReason: 'Match completed', createdAt: at(-23), updatedAt: manila(-20, hour + 1),
  })));
  // Champion, runner-up and the beaten semifinalists (shared third place); names come from the entries.
  db.category_placements.insertMany([['d1', 1], ['d2', 2], ['d3', 3], ['d4', 3]].map(([key, rank]) => ({ categoryId: K.doneSingles, registrationId: E[key], placementRank: int(rank) })));

  // An umpire invite for the 2027 edition's first day (the code is a salted hash; nobody can use it).
  const tcOpen = id();
  db.tournament_courts.insertOne({ _id: tcOpen, tournamentId: T.open, name: 'Court 03', courtId: C.c3, status: 'active', createdAt: at(-5), updatedAt: at(-5) });
  db.court_windows.insertOne({ tournamentCourtId: tcOpen, startAt: manila(14, 8), endAt: manila(14, 18) });
  insertSplit('umpire_assignments', [{
    tournamentCourtId: tcOpen, day: dayKey(14), umpireId: U.gio, invitedBy: U.organizer,
    status: 'invited', codeHash: 'seed-placeholder-hash', codeSalt: 'seed-placeholder-salt', codeExpiresAt: manila(14, 18),
    wrongAttempts: int(0), lockedUntil: null, codeGeneration: int(1), scoreRevision: int(0), createdAt: at(-2), updatedAt: at(-2),
  }]);
  db.score_events.insertMany([
    { matchId: M.final, sequence: int(1), actorId: U.organizer, umpireAssignmentId: null, action: 'start', side: null, before: '{}', after: '{"status":"live"}', createdAt: manila(-20, 15) },
    { matchId: M.final, sequence: int(2), actorId: U.organizer, umpireAssignmentId: null, action: 'completed', side: 'A', before: '{"status":"live"}', after: '{"status":"completed"}', createdAt: manila(-20, 16) },
  ]);

  // ------------------------------------------------------------------ feedback, issues, reports, notifications, audit
  db.court_reviews.insertOne({ bookingId: B.completedCounter, rating: int(5), courtScore: int(5), lightingScore: int(4), facilitiesScore: int(5), comment: 'Great floor grip.', helpfulVotes: int(2), createdAt: at(-1), updatedAt: null });
  db.issue_reports.insertMany([
    { courtId: C.vip, reportedBy: U.staff, assignedTo: U.owner, title: 'VIP 01 net torn', description: 'Net tape torn near the left post.', priority: 'high', category: 'facility', status: 'in_progress', createdAt: at(-2), resolvedAt: null },
    { courtId: null, reportedBy: U.staff, assignedTo: null, title: 'Booking page times out', description: 'The schedule page spins forever on slow connections.', priority: 'medium', category: 'system', status: 'open', createdAt: at(-1), resolvedAt: null },
  ]);
  db.reports.insertMany([
    { requestedBy: U.owner, tournamentId: null, type: 'revenue', periodFrom: at(-30), periodTo: NOW, format: 'pdf', status: 'ready', fileUrl: '', createdAt: at(-1) },
    { requestedBy: U.organizer, tournamentId: T.done, type: 'tournament', periodFrom: manila(-20, 0), periodTo: manila(-19, 0), format: 'csv', status: 'ready', fileUrl: '', createdAt: at(-19) },
  ]);
  // A notice about an entry stores only the entry; its tournament is read through the entry's category.
  db.notifications.insertMany([
    { userId: U.alex, type: 'booking', channel: 'in_app', title: 'Booking confirmed', message: 'Court 01 is booked for you.', bookingId: B.upcomingPaid, actionUrl: '/player/bookings', readAt: null, createdAt: at(-1) },
    { userId: U.faye, type: 'payment', channel: 'in_app', title: 'Payment proof submitted', message: 'Your entry payment is waiting for review.', registrationId: E.oFaye, actionUrl: '/player/entries', readAt: null, createdAt: at(-2) },
    { userId: U.bea, type: 'tournament', channel: 'in_app', title: 'Doubles invite', message: 'Alex Reyes invited you to Mixed Doubles.', registrationId: E.oMixed, actionUrl: '/player/entries', readAt: null, createdAt: at(-1) },
    { userId: U.staffInvited, type: 'system', channel: 'in_app', title: 'Staff invitation', message: 'Shuddle Arena invited you to join the staff.', actionUrl: '/player/profile', readAt: null, createdAt: at(-1) },
  ]);
  db.admin_audit.insertMany([
    { actorId: U.owner, targetId: U.staff, targetType: 'staff', action: 'staff_invited', reason: 'Front desk', before: '', after: 'invited', createdAt: at(-80) },
    { actorId: U.staff, targetId: R.bookingProcessed, targetType: 'refund', action: 'refund_processed', reason: 'Verified duplicate', before: 'approved', after: 'processed', createdAt: at(-4) },
    { actorId: U.organizer, targetId: E.d1, targetType: 'registration', action: 'payment_confirmed', reason: 'Payment GC-SEED-0101 confirmed', before: '{"status":"payment_submitted"}', after: '{"status":"active"}', createdAt: at(-12) },
  ]);

  print('Seeded ' + db.getName() + ': ' + [...SEEDED, ...SPLIT_TABLES].map(name => `${name} ${db.getCollection(name).countDocuments({})}`).join(', '));
})();
