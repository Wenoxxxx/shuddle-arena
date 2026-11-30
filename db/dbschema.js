// Shuddle Arena — normalized (3NF) MongoDB schema: 97 collections, one per logical table on the ERD
// (66 from the brief, 6 from the tournament split addendum, 25 from the second split addendum).
// Paste-ready for mongosh (local) and MongoDB Atlas Shell / Data Explorer.
// Usage local:  mongosh "mongodb://localhost:27017" db/dbschema.js
// Usage Atlas:  mongosh "<atlas-uri>/shuddle_arena_normalized" db/dbschema.js
//        or paste this whole file into Atlas > Database > ... > Shell (Compass: the >_MONGOSH panel).
// db/dbschema.sql is generated from this file as a MySQL reference mirror (npm run db:sql).
//
// Design references: context/NORMALIZATION_IMPLEMENTATION_BRIEF.md, NORMALIZATION_NOTES.md, the ERD pages.
// - Collections are snake_case logical tables; fields are camelCase. Every collection keeps an ObjectId _id,
//   except regions/provinces/cities/barangays (PSGC code as _id) and sessions (connect-mongo string _id).
//   A logical or composite primary key is a unique index.
// - Foreign keys are plain ObjectId fields with an index. MongoDB does not enforce them: the API writes
//   through server/src/data, which checks references inside a transaction.
// - Derived values are not stored (durations, payment/refund status, labels of known entries, games won
//   per match, tournament ids reachable through a category or a court, ...). They are computed when read.
// - The API still works with the earlier document shapes (server/src/data/shapes.js); server/src/data
//   rebuilds them with one aggregation per query and splits writes across these collections.
// - Not defined here: GridFS buckets (<bucket>.files / .chunks keep the bytes; stored_files holds the
//   metadata under the same _id) and mapper_workspace (an empty work area the API uses inside transactions).
//
// Deliberate deviations from pure 3NF (see context/NORMALIZATION_NOTES.md and the brief):
// - D1 player_profiles.identityKey: computed identity key kept so a partial unique index enforces
//   "one verified player per identity"; recomputed on every name or birthdate change.
// - D2 teams.teamKey: the team's natural key.
// - D3 historical values: bookings.amount, tournament_registrations.amount, admin_audit/score_events
//   before/after, admin_audit_actor_roles.
// - D4 matches.round / matchNumber: names given when the draw is generated. They cannot be recomputed:
//   double elimination renumbers roundNo into play order, so its losers-round names are not derivable.
// - D5 match_live_state.gamesWonA/gamesWonB/matchWinnerSide/lastGameWinnerSide: outputs of the live
//   scoring state machine. Retirements and withdrawals set a winner the game scores do not show, and
//   whether the last game is finished depends on rules that may change after the match.
// - D6 refunds.bookingId / registrationId: stored only while paymentId is null (an entry activated
//   without a payment); with a payment both come from it.
// - D7 umpire_assignments.tournamentId: stored only for pool invites (no tournamentCourtId); with a court
//   it comes from tournament_courts. day stays the Asia/Manila 'YYYY-MM-DD' key the API compares.
// - D8 match_entries.placeholderLabel: the text of a slot whose entry is not known yet ("Winner of G3",
//   "Bracket A - Top 1", "BYE"). Labels of known entries are derived from the entry.
// - D9 player_profiles.middleInitial: stored only when there is no middleName (players may give just an
//   initial before verification); otherwise it is the first letter of middleName.
// - D10 registration_guests.teamId: a guest's own team (organizers edit it separately from the entry's team).
// - D11 the always-present 1-to-1 rows (tournament_schedules, tournament_registration_settings, ...) keep
//   their columns nullable: the API lets a draft leave venue, dates and options empty.
// - D12 payment_provider_refs.activeReference: see the payments split below.

// Also imported by the API; importing never opens or changes a database.

const oid = { bsonType: 'objectId' };
const oidN = { bsonType: ['objectId', 'null'] };
const ref = (table, nullable = true) => ({ bsonType: nullable ? ['objectId', 'null'] : 'objectId', description: `references ${table}._id` });
const str = { bsonType: 'string' };
const strN = { bsonType: ['string', 'null'] };
const date = { bsonType: 'date' };
const dateN = { bsonType: ['date', 'null'] };
const int = { bsonType: 'int' };
const intN = { bsonType: ['int', 'null'] };
const bool = { bsonType: 'bool' };
const boolN = { bsonType: ['bool', 'null'] };
const money = { bsonType: ['int', 'long', 'double', 'decimal'] };
const moneyN = { bsonType: ['int', 'long', 'double', 'decimal', 'null'] };
const oneOf = values => ({ bsonType: 'string', enum: values });
const oneOfN = values => ({ bsonType: ['string', 'null'], enum: [...values, null] });

const ROLES = ['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin'];
const SUFFIXES = ['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];
const DOCUMENT_KINDS = ['valid_id', 'guardian_id', 'birth_certificate', 'school_id', 'marriage_certificate', 'court_order', 'corrected_birth_certificate', 'new_valid_id'];
const SPORTS = ['badminton', 'pickleball'];
const BUCKETS = ['player_documents', 'guest_documents', 'recovery_ids', 'profile_pictures', 'tournament_media', 'payment_proofs', 'refund_proofs'];

const table = (required, properties) => ({ required, properties: { _id: oid, ...properties } });
const keyedTable = (idType, required, properties) => ({ required, properties: { _id: { bsonType: idType }, ...properties } });

const collections = {
  // ── Accounts (ERD page 1) ─────────────────────────────────────────────────
  users: table(['email', 'status', 'createdAt', 'updatedAt'], {
    email: str, passwordHash: strN, googleId: strN, passwordSetAt: dateN,
    status: oneOf(['pending', 'active', 'suspended', 'deleted']),
    emailVerifiedAt: dateN, lastLoginAt: dateN,
    requestRevision: intN,
    organizerSport: oneOfN(SPORTS),
    currentTournamentId: ref('tournaments'),
    pictureFileId: ref('stored_files'), thumbnailFileId: ref('stored_files'),
    createdAt: date, updatedAt: date,
  }),
  user_roles: table(['userId', 'role'], { userId: ref('users', false), role: oneOf(ROLES) }),
  player_profiles: table(['userId', 'firstName', 'lastName', 'idStatus', 'duplicateFlag'], {
    userId: ref('users', false),
    firstName: str, lastName: str, middleName: strN, suffix: oneOfN(SUFFIXES),
    middleInitial: { bsonType: ['string', 'null'], description: 'D9: only when there is no middleName' },
    birthdate: dateN, sex: oneOfN(['male', 'female']), phone: strN, contactEmail: strN, avatarUrl: strN,
    barangayCode: { bsonType: ['string', 'null'], description: 'references barangays._id' },
    teamId: ref('teams'),
    tournamentPlayerId: strN,
    identityKey: { bsonType: ['string', 'null'], description: 'D1: normalized last|first|birthdate, unique among verified players' },
    idStatus: oneOf(['unverified', 'verified', 'rejected']),
    idVerifiedBy: ref('users'), idVerifiedAt: dateN, idStatusReason: strN,
    duplicateFlag: bool,
    verificationStatus: oneOfN(['none', 'pending', 'verified', 'rejected']),
    verificationSubmittedAt: dateN, verificationReminderSentAt: dateN, verificationDecidedAt: dateN,
    verificationDecidedBy: ref('users'), verificationReason: strN, verificationNote: strN,
  }),
  admin_pins: table(['userId', 'pinHash'], {
    userId: ref('users', false), pinHash: str, setAt: dateN, failedAttempts: intN, lockedUntil: dateN,
  }),
  staff_memberships: table(['userId', 'status'], {
    userId: ref('users', false),
    status: oneOf(['invited', 'active', 'inactive', 'declined', 'revoked', 'expired']),
    joinedAt: dateN, invitedBy: ref('users'), invitedAt: dateN, inviteExpiresAt: dateN, respondedAt: dateN,
  }),
  terms_acceptances: table(['userId', 'termsVersion', 'acceptedAt'], { userId: ref('users', false), termsVersion: str, acceptedAt: date }),
  owner_invites: table(['userId', 'invitedBy', 'invitedAt'], { userId: ref('users', false), invitedBy: ref('users', false), invitedAt: date }),
  player_documents: table(['userId', 'kind', 'fileId', 'uploadedAt', 'createdAt', 'updatedAt'], {
    userId: ref('users', false), kind: oneOf(DOCUMENT_KINDS), fileId: ref('stored_files', false),
    uploadedAt: date, createdAt: date, updatedAt: date,
  }),
  verification_change_requests: table(['userId', 'status', 'reason', 'createdAt', 'updatedAt'], {
    userId: ref('users', false),
    status: oneOf(['pending', 'approved', 'rejected']),
    reason: oneOf(['marriage', 'legal_name_change', 'correction', 'other']),
    explanation: strN,
    requestedFirstName: strN, requestedLastName: strN, requestedMiddleName: strN,
    requestedSuffix: oneOfN(SUFFIXES), requestedSex: oneOfN(['male', 'female']),
    decidedBy: ref('users'), decidedAt: dateN, decisionReason: strN, decisionNote: strN,
    createdAt: date, updatedAt: date,
  }),
  change_request_proof_kinds: table(['requestId', 'kind'], { requestId: ref('verification_change_requests', false), kind: str }),
  archived_documents: table(['requestId', 'kind', 'fileId', 'archivedAt'], {
    requestId: ref('verification_change_requests', false), kind: str, fileId: ref('stored_files', false),
    uploadedAt: dateN, archivedAt: date,
  }),
  admin_audit: table(['targetType', 'targetId', 'action', 'reason', 'createdAt'], {
    actorId: { bsonType: ['objectId', 'null'], description: 'references users._id; null for system actions such as payment expiry' },
    targetType: oneOf(['user', 'staff', 'refund', 'issue', 'booking', 'payment', 'tournament', 'tournament_category', 'registration', 'court', 'integration', 'match', 'tournament_court', 'court_block', 'umpire_assignment', 'verification', 'verification_change_request', 'team', 'account_recovery']),
    targetId: oid, action: str, reason: str, before: strN, after: strN, createdAt: date,
  }),
  admin_audit_actor_roles: table(['auditId', 'role'], { auditId: ref('admin_audit', false), role: oneOf(ROLES) }),

  // ── Sign-in, files, settings, places, notices (ERD page 2) ─────────────────
  account_recovery_requests: table(['requesterId', 'newEmail', 'firstName', 'lastName', 'birthdate', 'idFileId', 'status', 'createdAt', 'updatedAt'], {
    requesterId: ref('users', false), newEmail: str,
    firstName: str, lastName: str, middleName: strN, suffix: oneOfN(SUFFIXES), birthdate: date, note: strN,
    idFileId: ref('stored_files', false), matchedUserId: ref('users'),
    status: oneOf(['pending', 'approved_hold', 'applied', 'declined', 'objected', 'cancelled']),
    holdUntil: dateN, decidedBy: ref('users'), decidedAt: dateN, decisionReason: strN, decisionNote: strN,
    appliedAt: dateN, flagged: boolN, createdAt: date, updatedAt: date,
  }),
  stored_files: table(['bucket', 'filename', 'contentType', 'sizeBytes', 'uploadedAt'], {
    bucket: oneOf(BUCKETS), filename: str, contentType: str, sizeBytes: { bsonType: ['int', 'long'] },
    uploadedAt: date, uploadedBy: ref('users'),
  }),
  email_verifications: table(['email', 'codeHash', 'expiresAt', 'attempts', 'createdAt'], {
    email: str, codeHash: str, expiresAt: date, attempts: { bsonType: 'int', minimum: 0 }, createdAt: date,
  }),
  password_resets: table(['userId', 'tokenHash', 'expiresAt', 'createdAt'], {
    userId: ref('users', false), tokenHash: str, expiresAt: date, usedAt: dateN, createdAt: date,
  }),
  // express-session store (connect-mongo): string _id, the serialized session and its expiry.
  sessions: keyedTable('string', ['expires', 'session'], { expires: date, session: str }),
  locks: table(['lockKey', 'owner', 'expiresAt'], {
    lockKey: { bsonType: 'string', description: 'Locked record as <collection>:<id>' }, owner: str, expiresAt: date,
  }),
  integration_settings: table(['integrationKey', 'enabled', 'updatedAt', 'updatedBy'], {
    integrationKey: oneOf(['google_auth', 'leaflet', 'resend', 'recaptcha', 'drive', 'pdf_reports', 'calendar']),
    enabled: bool, updatedAt: date, updatedBy: ref('users', false),
    googleClientId: strN, googleClientSecret: strN, resendApiKey: strN, resendFromEmail: strN,
    leafletLatitude: { bsonType: ['int', 'double', 'decimal', 'null'] }, leafletLongitude: { bsonType: ['int', 'double', 'decimal', 'null'] },
    recaptchaSiteKey: strN, recaptchaSecretKey: strN,
  }),
  drive_connections: table(['userId', 'refreshTokenEncrypted', 'connectedAt'], {
    userId: ref('users', false), refreshTokenEncrypted: str, connectedAt: date, folderUrl: strN,
  }),
  regions: keyedTable('string', ['name'], { name: str }),
  provinces: keyedTable('string', ['name', 'regionCode'], { name: str, regionCode: { bsonType: 'string', description: 'references regions._id' } }),
  cities: keyedTable('string', ['name', 'provinceCode'], { name: str, provinceCode: { bsonType: 'string', description: 'references provinces._id' } }),
  barangays: keyedTable('string', ['name', 'cityCode'], { name: str, cityCode: { bsonType: 'string', description: 'references cities._id' } }),
  notifications: table(['userId', 'type', 'title', 'message', 'createdAt'], {
    userId: ref('users', false),
    type: oneOf(['booking', 'match', 'schedule_change', 'payment', 'system', 'tournament']),
    channel: oneOfN(['in_app', 'email', 'push']),
    title: str, message: str, actionUrl: strN,
    bookingId: ref('bookings'), registrationId: ref('tournament_registrations'),
    tournamentId: { bsonType: ['objectId', 'null'], description: 'references tournaments._id; set only when no more specific id is' },
    matchId: ref('matches'), umpireAssignmentId: ref('umpire_assignments'),
    dedupeKey: strN, readAt: dateN, createdAt: date,
  }),
  reports: table(['requestedBy', 'type', 'status', 'createdAt'], {
    requestedBy: ref('users', false), tournamentId: ref('tournaments'),
    type: oneOf(['platform', 'facility', 'booking', 'revenue', 'tournament', 'user_activity']),
    periodFrom: dateN, periodTo: dateN,
    format: oneOfN(['pdf', 'csv', 'xlsx']), status: oneOf(['queued', 'processing', 'ready', 'failed']), fileUrl: strN, createdAt: date,
  }),
  issue_reports: table(['reportedBy', 'title', 'description', 'priority', 'status', 'createdAt'], {
    courtId: ref('courts'), reportedBy: ref('users', false), assignedTo: ref('users'),
    title: str, description: str, priority: oneOf(['low', 'medium', 'high', 'critical']),
    category: oneOfN(['system', 'facility']), status: oneOf(['open', 'in_progress', 'resolved', 'closed']),
    createdAt: date, resolvedAt: dateN,
  }),

  // ── Courts, bookings, money (ERD page 3) ──────────────────────────────────
  courts: table(['name', 'courtNumber', 'status', 'createdAt', 'updatedAt'], {
    name: str, courtNumber: str, sport: oneOfN(SPORTS), type: oneOfN(['standard', 'tournament', 'vip']),
    description: strN, hourlyRate: moneyN, status: oneOf(['available', 'booked', 'maintenance', 'inactive']), statusNote: strN,
    bookingRevision: intN, openTime: strN, closeTime: strN, createdAt: date, updatedAt: date,
  }),
  bookings: table(['courtId', 'startAt', 'endAt', 'status', 'createdAt', 'updatedAt'], {
    courtId: ref('courts', false), playerId: ref('users'), guestName: strN,
    color: oneOfN(['yellow', 'green', 'blue', 'purple', 'pink', 'orange', 'teal']),
    startAt: date, endAt: date,
    amount: { bsonType: ['int', 'long', 'double', 'decimal', 'null'], description: 'D3: PHP snapshot of court rate x duration' },
    status: oneOf(['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show']),
    source: oneOfN(['online', 'walk_in', 'counter', 'tournament']),
    cancellationReason: strN, notes: strN, checkedInAt: dateN, checkedOutAt: dateN,
    calcomBookingUid: strN, calcomSyncStatus: oneOfN(['synced', 'failed']),
    createdAt: date, updatedAt: date,
  }),
  court_reviews: table(['bookingId', 'rating', 'createdAt'], {
    bookingId: ref('bookings', false), rating: { bsonType: 'int', minimum: 1, maximum: 5 },
    courtScore: intN, lightingScore: intN, facilitiesScore: intN, comment: strN, helpfulVotes: intN,
    createdAt: date, updatedAt: dateN,
  }),
  payments: table(['amount', 'currency', 'method', 'status', 'createdAt'], {
    payerId: { bsonType: ['objectId', 'null'], description: 'references users._id; null for a walk-in guest paying at the counter' },
    bookingId: ref('bookings'), registrationId: ref('tournament_registrations'),
    amount: money, currency: str, method: oneOf(['gcash', 'maya', 'card', 'cash', 'bank', 'other']), provider: strN,
    providerReference: strN, receiptUrl: strN,
    status: oneOf(['pending', 'paid', 'failed', 'refunded', 'partially_refunded']),
    submittedBy: ref('users'), submittedAt: dateN, proofFileId: ref('stored_files'),
    confirmedBy: ref('users'), confirmedAt: dateN, rejectionReason: strN, rejectionNote: strN,
    paidAt: dateN, createdAt: date,
  }),
  refunds: table(['amount', 'status', 'createdAt', 'updatedAt'], {
    paymentId: ref('payments'),
    bookingId: { bsonType: ['objectId', 'null'], description: 'D6: references bookings._id; only while paymentId is null' },
    registrationId: { bsonType: ['objectId', 'null'], description: 'D6: references tournament_registrations._id; only while paymentId is null' },
    requestedBy: ref('users'), amount: money, refundedAmount: moneyN,
    source: oneOfN(['booking_cancelled', 'withdrawal', 'withdrawal_request', 'late_entry', 'tournament_cancelled', 'organizer_cancelled', 'category_cancelled']),
    reason: strN, status: oneOf(['pending', 'approved', 'rejected', 'processed', 'refunded', 'denied']),
    reference: strN, note: strN, decidedBy: ref('users'), decidedAt: dateN, proofFileId: ref('stored_files'),
    createdAt: date, updatedAt: date,
  }),

  // ── Tournament setup (ERD pages 4 and 5) ──────────────────────────────────
  tournaments: table(['name', 'status', 'createdAt', 'updatedAt'], {
    name: str, sport: oneOfN(SPORTS), venue: strN, description: strN, rules: strN,
    posterUrl: strN, posterFileId: ref('stored_files'),
    startsAt: dateN, endsAt: dateN, startTime: strN, endTime: strN,
    registrationOpensAt: dateN, registrationClosesAt: dateN, officialPlayersFrom: dateN,
    perPlayerCategoryLimit: intN, jerseyOption: boolN,
    contactName: strN, contactPhone: strN, contactEmail: strN,
    status: oneOf(['draft', 'open', 'closed', 'ongoing', 'completed', 'postponed', 'cancelled']),
    completedAt: dateN, resultsLockedAt: dateN, postponedAt: dateN, cancelledAt: dateN, cancellationReason: strN,
    scheduleRevision: intN, schedulePublishedAt: dateN, registrationRevision: intN, archivedAt: dateN,
    previousEditionId: ref('tournaments'), seriesId: ref('tournaments'), editionNumber: intN,
    createdAt: date, updatedAt: date,
  }),
  tournament_payment_settings: table(['tournamentId'], {
    tournamentId: ref('tournaments', false), gcashQrUrl: strN, qrFileId: ref('stored_files'), bankDetails: strN,
    paymentDeadline: dateN, reminderLeadHours: intN, refundPolicyText: strN, withdrawalCutoff: dateN,
  }),
  tournament_scoring_settings: table(['tournamentId'], {
    tournamentId: ref('tournaments', false),
    pointsPerGame: intN, winBy: intN, cap: intN, gamesPerMatch: intN,
    youreNextMinutes: intN, umpireWrongAttemptLimit: intN, umpireCooldownMinutes: intN, umpireStartEarlyMinutes: intN,
    umpireDefaultTimerMinutes: intN,
    walkoverWinnerPoints: intN, walkoverLoserPoints: intN, restRequired: boolN,
    rallyScoring: boolN, timeoutsPerGame: intN,
  }),
  tournament_round_overrides: table(['tournamentId', 'round'], {
    tournamentId: ref('tournaments', false), round: str, position: intN, pointsPerGame: intN, winBy: intN, cap: intN, gamesPerMatch: intN,
  }),
  tournament_postponements: table(['tournamentId', 'createdAt'], {
    tournamentId: ref('tournaments', false), previousStartsAt: dateN, previousEndsAt: dateN, startsAt: dateN, endsAt: dateN,
    reason: strN, postponedBy: ref('users'), createdAt: date,
  }),
  tournament_organizers: table(['tournamentId', 'userId', 'role', 'createdAt'], {
    tournamentId: ref('tournaments', false), userId: ref('users', false), role: oneOf(['main', 'co']),
    status: oneOfN(['active', 'revoked']), invitedBy: ref('users'), revokedBy: ref('users'), revokedAt: dateN, createdAt: date,
  }),
  tournament_categories: table(['tournamentId', 'type', 'gender', 'entryFee', 'slotLimit', 'format', 'createdAt', 'updatedAt'], {
    tournamentId: ref('tournaments', false),
    type: oneOf(['singles', 'doubles']), gender: oneOf(['mens', 'womens', 'mixed']), ageGroup: strN, levelLabel: strN,
    entryFee: money, slotLimit: int,
    format: oneOf(['group_then_knockout', 'round_robin', 'single_elimination', 'double_elimination']),
    numGroups: intN, groupSize: intN, qualifyPerGroup: intN,
    knockoutStartAt: oneOfN(['round_of_16', 'quarterfinals', 'semis', 'final']),
    drawStatus: oneOfN(['draft', 'locked']), drawRevision: intN, drawGeneratedAt: dateN, drawLockedAt: dateN, drawLockedBy: ref('users'),
    status: oneOfN(['active', 'cancelled']), cancellationReason: strN, cancelledAt: dateN,
    citySeparation: boolN, requiresBirthCert: boolN, thirdPlaceMatch: boolN,
    resultsRevision: intN, resultsCompletedAt: dateN, resultsSource: oneOfN(['knockout', 'standings']),
    createdAt: date, updatedAt: date,
  }),
  stage_formats: table(['categoryId', 'stage'], {
    categoryId: ref('tournament_categories', false), stage: oneOf(['bracket', 'knockout']),
    pointsPerGame: intN, winBy: intN, cap: intN, gamesPerMatch: { bsonType: ['int', 'null'], enum: [1, 3, 5, null] }, slotMinutes: intN,
  }),
  category_round_formats: table(['categoryId', 'round'], {
    categoryId: ref('tournament_categories', false), round: str,
    pointsPerGame: intN, winBy: intN, cap: intN, gamesPerMatch: intN, slotMinutes: intN,
  }),
  category_placements: table(['categoryId', 'placementRank', 'registrationId'], {
    categoryId: ref('tournament_categories', false), placementRank: int, registrationId: ref('tournament_registrations', false),
  }),
  tournament_courts: table(['tournamentId', 'name', 'status', 'createdAt', 'updatedAt'], {
    tournamentId: ref('tournaments', false), name: str, courtId: ref('courts'), dayPlanned: boolN,
    status: oneOf(['active', 'cancelled']), createdAt: date, updatedAt: date,
  }),
  court_windows: table(['tournamentCourtId', 'startAt', 'endAt'], { tournamentCourtId: ref('tournament_courts', false), startAt: date, endAt: date }),
  court_blocks: table(['tournamentId', 'courtId', 'startAt', 'endAt', 'status', 'createdAt', 'updatedAt'], {
    tournamentId: ref('tournaments', false), tournamentCourtId: ref('tournament_courts'), matchId: ref('matches'), courtId: ref('courts', false),
    startAt: date, endAt: date, status: oneOf(['active', 'released']), publishedAt: dateN, releasedAt: dateN, releaseReason: strN,
    createdAt: date, updatedAt: date,
  }),

  // ── Registrations (ERD page 6) ────────────────────────────────────────────
  tournament_registrations: table(['categoryId', 'registeredBy', 'status', 'createdAt'], {
    categoryId: ref('tournament_categories', false), registeredBy: ref('users', false), submittedBy: ref('users'),
    teamId: ref('teams'),
    status: oneOf(['pending', 'confirmed', 'waitlisted', 'withdrawn', 'submitted', 'pending_partner', 'pending_invitee', 'under_review', 'cancelled', 'rejected', 'approved', 'payment_submitted', 'active', 'expired', 'disqualified']),
    entryCode: strN, seed: intN,
    amount: { bsonType: ['int', 'long', 'double', 'decimal', 'null'], description: 'D3: PHP entry-fee snapshot at registration' },
    submittedAt: dateN, paymentDeadline: dateN, paymentReminderSentAt: dateN, expiredAt: dateN,
    decision: oneOfN(['approved', 'rejected']), decidedBy: ref('users'), decidedAt: dateN, approvedAt: dateN,
    rejectedAt: dateN, rejectionReason: strN, rejectionNote: strN,
    cancelledAt: dateN, cancelReason: strN, organizerHiddenAt: dateN,
    createdAt: date, updatedAt: dateN,
  }),
  registration_players: table(['registrationId', 'playerId'], {
    registrationId: ref('tournament_registrations', false), playerId: ref('users', false),
    jerseySize: oneOfN(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']), hiddenByPlayerAt: dateN,
  }),
  registration_invites: table(['registrationId', 'inviteeId', 'inviteType', 'status'], {
    registrationId: ref('tournament_registrations', false), inviteeId: ref('users', false),
    inviteType: oneOf(['partner', 'registrant']), status: oneOf(['pending', 'accepted', 'declined', 'expired', 'cancelled']),
    invitedAt: dateN, respondedAt: dateN, expiresAt: dateN, nonce: strN, reminderSentAt: dateN,
  }),
  registration_withdrawals: table(['registrationId', 'withdrawnAt', 'withdrawnBy'], {
    registrationId: ref('tournament_registrations', false), withdrawnAt: date, withdrawnBy: ref('users', false),
    reason: strN, note: strN, beforeCutoff: boolN, drawLocked: boolN, byOrganizer: boolN,
    walkoversConfirmedAt: dateN, walkoversConfirmedBy: ref('users'),
  }),
  registration_withdrawal_requests: table(['registrationId', 'status'], {
    registrationId: ref('tournament_registrations', false), status: oneOf(['pending', 'approved', 'denied']),
    reason: strN, note: strN, requestedBy: ref('users'), requestedAt: dateN,
    decidedBy: ref('users'), decidedAt: dateN, decisionNote: strN,
  }),
  registration_guests: table(['registrationId', 'guestIndex', 'firstName', 'lastName'], {
    registrationId: ref('tournament_registrations', false), guestIndex: int,
    firstName: str, lastName: str, middleName: strN, suffix: oneOfN(SUFFIXES), birthdate: dateN, sex: oneOfN(['male', 'female']),
    cityCode: { bsonType: ['string', 'null'], description: 'references cities._id' },
    teamId: { bsonType: ['objectId', 'null'], description: 'D10: references teams._id; the team of this guest' },
    relationship: oneOfN(['parent', 'guardian', 'coach', 'relative', 'other']), consentAt: dateN, warningAcknowledged: boolN,
  }),
  guest_documents: table(['registrationId', 'guestIndex', 'kind', 'fileId', 'uploadedAt', 'createdAt', 'updatedAt'], {
    registrationId: { bsonType: 'objectId', description: 'references registration_guests (registrationId, guestIndex)' },
    guestIndex: { bsonType: 'int', description: 'references registration_guests (registrationId, guestIndex)' },
    kind: oneOf(['valid_id', 'guardian_id', 'birth_certificate']), fileId: ref('stored_files', false),
    uploadedAt: date, createdAt: date, updatedAt: date,
  }),
  teams: table(['name', 'teamKey'], { name: str, teamKey: { bsonType: 'string', description: 'D2: normalized team name, unique' } }),
  organizer_requests: table(['playerId', 'status', 'createdAt'], {
    playerId: ref('users', false), message: strN, sport: oneOfN(SPORTS), status: oneOf(['pending', 'approved', 'rejected']),
    reviewedBy: ref('users'), rejectionReason: strN, createdAt: date, resolvedAt: dateN,
  }),
  organizer_invites: table(['tournamentId', 'createdBy', 'code', 'status', 'createdAt'], {
    tournamentId: ref('tournaments', false), createdBy: ref('users', false), code: str,
    status: oneOf(['active', 'redeemed', 'expired', 'revoked']), expiresAt: dateN,
    redeemedBy: ref('users'), redeemedAt: dateN, revokedBy: ref('users'), revokedAt: dateN, createdAt: date,
  }),

  // ── Matches and scoring (ERD page 7) ──────────────────────────────────────
  matches: table(['categoryId', 'status', 'createdAt'], {
    categoryId: ref('tournament_categories', false),
    stage: oneOfN(['group', 'knockout']), groupKey: strN, bracket: oneOfN(['winners', 'losers', 'grand_final']),
    roundNo: intN, position: intN, gameNumber: intN,
    round: { bsonType: ['string', 'null'], description: 'D4: draw-assigned round name (Quarterfinals, Losers Round 2...)' },
    matchNumber: { bsonType: ['string', 'null'], description: 'D4: draw-assigned match number (1-2, A-1-2, W1-2, GF...)' },
    nextMatchId: ref('matches'), nextSlot: oneOfN(['A', 'B']), drawRevision: intN,
    tournamentCourtId: ref('tournament_courts'), scheduledAt: dateN, scheduledEndAt: dateN, unscheduledReason: strN,
    scheduleLocked: boolN, youreNextNotifiedAt: dateN,
    status: oneOf(['scheduled', 'live', 'completed', 'walkover', 'cancelled', 'bye']),
    outcomeType: oneOfN(['NORMAL', 'WALKOVER', 'WITHDRAWN', 'RETIRED', 'DISQUALIFIED', 'DOUBLE_DEFAULT']),
    winnerRegistrationId: ref('tournament_registrations'), resultNote: strN, corrected: boolN,
    activeUmpireAssignmentId: ref('umpire_assignments'), designatedUmpireAssignmentId: ref('umpire_assignments'),
    defaultDueAt: dateN, defaultAbsentSide: oneOfN(['A', 'B', 'both']), defaultOverrideBy: ref('users'), defaultOverrideAt: dateN,
    scoreSequence: intN, completedAt: dateN, liveUpdatedAt: dateN, createdAt: date, updatedAt: dateN,
  }),
  match_entries: table(['matchId', 'side'], {
    matchId: ref('matches', false), side: oneOf(['A', 'B']), registrationId: ref('tournament_registrations'),
    placeholderLabel: { bsonType: ['string', 'null'], description: 'D8: slot text while the entry is unknown' },
    sourceGroup: strN, sourceRank: intN, sourceQualifier: intN, sourceMatchId: ref('matches'), sourceTake: oneOfN(['winner', 'loser']),
  }),
  match_games: table(['matchId', 'gameNo', 'pointsA', 'pointsB'], { matchId: ref('matches', false), gameNo: int, pointsA: int, pointsB: int }),
  match_live_state: table(['matchId'], {
    matchId: ref('matches', false), currentGame: intN,
    serverSide: oneOfN(['A', 'B']), serverPlayerId: ref('users'), receiverPlayerId: ref('users'),
    sideAEnd: oneOfN(['near', 'far']), prompt: oneOfN(['interval', 'change_ends', 'next_game', 'match_complete']),
    intervalCalled: boolN, changeEndsCalled: boolN,
    gamesWonA: { bsonType: ['int', 'null'], description: 'D5' }, gamesWonB: { bsonType: ['int', 'null'], description: 'D5' },
    matchWinnerSide: { bsonType: ['string', 'null'], enum: ['A', 'B', null], description: 'D5' },
    lastGameWinnerSide: { bsonType: ['string', 'null'], enum: ['A', 'B', null], description: 'D5' },
  }),
  match_court_positions: table(['matchId', 'side', 'position', 'playerId'], {
    matchId: ref('matches', false), side: oneOf(['A', 'B']), position: oneOf(['left', 'right']), playerId: ref('users', false),
  }),
  match_absent_players: table(['matchId', 'playerId'], { matchId: ref('matches', false), playerId: ref('users', false) }),
  match_schedule_changes: table(['matchId', 'changedAt'], {
    matchId: ref('matches', false), tournamentCourtId: ref('tournament_courts'), scheduledAt: dateN, scheduledEndAt: dateN,
    changedAt: date, changedBy: ref('users'),
  }),
  match_result_entries: table(['matchId'], {
    matchId: ref('matches', false), pointsPerGame: intN, gamesPerMatch: intN, courtLabel: strN, refereeName: strN, notes: strN,
    enteredBy: ref('users'), enteredAt: dateN, editedBy: ref('users'), editedAt: dateN,
  }),
  umpire_assignments: table(['umpireId', 'invitedBy', 'status', 'wrongAttempts', 'createdAt', 'updatedAt'], {
    tournamentId: { bsonType: ['objectId', 'null'], description: 'D7: references tournaments._id; only for pool invites' },
    tournamentCourtId: ref('tournament_courts'),
    day: { bsonType: ['string', 'null'], description: 'D7: Asia/Manila day key YYYY-MM-DD' },
    umpireId: ref('users', false), invitedBy: ref('users', false),
    status: oneOf(['invited', 'accepted', 'active', 'declined', 'revoked', 'expired']),
    codeHash: strN, codeSalt: strN, codeExpiresAt: dateN, codeGeneration: intN, codeDeliveredAt: dateN,
    wrongAttempts: int, lockedUntil: dateN, unlockedAt: dateN, acceptedAt: dateN,
    eligibilityConfirmedBy: ref('users'), eligibilityConfirmedAt: dateN, scoreRevision: intN,
    createdAt: date, updatedAt: date,
  }),
  score_events: table(['matchId', 'sequence', 'actorId', 'action', 'before', 'after', 'createdAt'], {
    matchId: ref('matches', false), sequence: int, actorId: ref('users', false), umpireAssignmentId: ref('umpire_assignments'),
    action: oneOf(['start', 'resume', 'coin_toss', 'point', 'undo', 'interval', 'change_ends', 'next_game', 'timeout', 'default_timer', 'default_expired', 'player_arrived', 'withdrawn', 'retired', 'walkover', 'double_default', 'disqualified', 'completed', 'correction']),
    side: oneOfN(['A', 'B']), reversesSequence: intN, before: str, after: str, createdAt: date,
  }),
};

const unique = { unique: true };
const fk = (collection, ...fields) => fields.map(field => ({ collection, keys: { [field]: 1 }, options: {} }));
const isString = field => ({ [field]: { $type: 'string' } });
const isObjectId = field => ({ [field]: { $type: 'objectId' } });

const indexes = [
  // Accounts
  { collection: 'users', keys: { email: 1 }, options: unique },
  { collection: 'users', keys: { googleId: 1 }, options: { unique: true, partialFilterExpression: isString('googleId') } },
  { collection: 'users', keys: { status: 1, createdAt: -1 }, options: {} },
  ...fk('users', 'currentTournamentId', 'pictureFileId', 'thumbnailFileId'),
  { collection: 'user_roles', keys: { userId: 1, role: 1 }, options: unique },
  { collection: 'user_roles', keys: { role: 1 }, options: {} },
  { collection: 'player_profiles', keys: { userId: 1 }, options: unique },
  { collection: 'player_profiles', keys: { tournamentPlayerId: 1 }, options: { unique: true, partialFilterExpression: isString('tournamentPlayerId') } },
  {
    collection: 'player_profiles', keys: { identityKey: 1 },
    options: { unique: true, partialFilterExpression: { verificationStatus: 'verified', identityKey: { $type: 'string' } } },
  },
  { collection: 'player_profiles', keys: { verificationStatus: 1, verificationSubmittedAt: 1 }, options: {} },
  { collection: 'player_profiles', keys: { lastName: 1, firstName: 1 }, options: {} },
  ...fk('player_profiles', 'barangayCode', 'teamId', 'verificationDecidedBy', 'idVerifiedBy'),
  { collection: 'admin_pins', keys: { userId: 1 }, options: unique },
  { collection: 'staff_memberships', keys: { userId: 1 }, options: unique },
  { collection: 'staff_memberships', keys: { status: 1 }, options: {} },
  ...fk('staff_memberships', 'invitedBy'),
  { collection: 'terms_acceptances', keys: { userId: 1, termsVersion: 1 }, options: unique },
  { collection: 'owner_invites', keys: { userId: 1 }, options: unique },
  ...fk('owner_invites', 'invitedBy'),
  { collection: 'player_documents', keys: { userId: 1, kind: 1 }, options: unique },
  ...fk('player_documents', 'fileId'),
  { collection: 'verification_change_requests', keys: { userId: 1, status: 1, createdAt: -1 }, options: {} },
  { collection: 'verification_change_requests', keys: { status: 1, createdAt: 1 }, options: {} },
  ...fk('verification_change_requests', 'decidedBy'),
  { collection: 'change_request_proof_kinds', keys: { requestId: 1, kind: 1 }, options: unique },
  ...fk('archived_documents', 'requestId', 'fileId'),
  { collection: 'admin_audit', keys: { createdAt: -1 }, options: {} },
  { collection: 'admin_audit', keys: { actorId: 1, createdAt: -1 }, options: {} },
  { collection: 'admin_audit', keys: { targetType: 1, createdAt: -1 }, options: {} },
  { collection: 'admin_audit', keys: { targetId: 1 }, options: {} },
  { collection: 'admin_audit_actor_roles', keys: { auditId: 1, role: 1 }, options: unique },
  // Sign-in, files, settings, places, notices
  { collection: 'account_recovery_requests', keys: { newEmail: 1, createdAt: -1 }, options: {} },
  { collection: 'account_recovery_requests', keys: { status: 1, createdAt: 1 }, options: {} },
  { collection: 'account_recovery_requests', keys: { requesterId: 1, createdAt: -1 }, options: {} },
  ...fk('account_recovery_requests', 'idFileId', 'matchedUserId', 'decidedBy'),
  ...fk('stored_files', 'uploadedBy'),
  { collection: 'email_verifications', keys: { email: 1 }, options: unique },
  { collection: 'email_verifications', keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: 'password_resets', keys: { tokenHash: 1 }, options: unique },
  { collection: 'password_resets', keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  ...fk('password_resets', 'userId'),
  // connect-mongo creates this TTL index at startup; declared so the schema matches the live database.
  { collection: 'sessions', keys: { expires: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: 'locks', keys: { lockKey: 1 }, options: unique },
  { collection: 'locks', keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: 'integration_settings', keys: { integrationKey: 1 }, options: unique },
  ...fk('integration_settings', 'updatedBy'),
  { collection: 'drive_connections', keys: { userId: 1 }, options: unique },
  ...fk('provinces', 'regionCode'),
  ...fk('cities', 'provinceCode'),
  ...fk('barangays', 'cityCode'),
  { collection: 'notifications', keys: { userId: 1, dedupeKey: 1 }, options: { unique: true, partialFilterExpression: isString('dedupeKey') } },
  { collection: 'notifications', keys: { userId: 1, readAt: 1, createdAt: -1 }, options: {} },
  { collection: 'notifications', keys: { userId: 1, createdAt: -1 }, options: {} },
  ...fk('notifications', 'bookingId', 'registrationId', 'tournamentId', 'matchId', 'umpireAssignmentId'),
  { collection: 'reports', keys: { requestedBy: 1, createdAt: -1 }, options: {} },
  ...fk('reports', 'tournamentId'),
  { collection: 'issue_reports', keys: { status: 1, priority: -1 }, options: {} },
  ...fk('issue_reports', 'courtId', 'reportedBy', 'assignedTo'),
  // Courts, bookings, money
  { collection: 'courts', keys: { name: 1 }, options: unique },
  { collection: 'courts', keys: { status: 1 }, options: {} },
  { collection: 'bookings', keys: { courtId: 1, startAt: 1, endAt: 1 }, options: {} },
  { collection: 'bookings', keys: { playerId: 1, startAt: -1 }, options: {} },
  { collection: 'bookings', keys: { startAt: 1, status: 1 }, options: {} },
  { collection: 'court_reviews', keys: { bookingId: 1 }, options: unique },
  { collection: 'court_reviews', keys: { rating: -1 }, options: {} },
  {
    collection: 'payments', keys: { providerReference: 1 },
    options: { unique: true, partialFilterExpression: { providerReference: { $type: 'string' }, status: { $in: ['pending', 'paid', 'refunded', 'partially_refunded'] } } },
  },
  { collection: 'payments', keys: { registrationId: 1, status: 1 }, options: {} },
  { collection: 'payments', keys: { bookingId: 1, status: 1 }, options: {} },
  { collection: 'payments', keys: { payerId: 1, createdAt: -1 }, options: {} },
  ...fk('payments', 'submittedBy', 'proofFileId', 'confirmedBy'),
  { collection: 'refunds', keys: { paymentId: 1, status: 1 }, options: {} },
  { collection: 'refunds', keys: { status: 1, createdAt: -1 }, options: {} },
  { collection: 'refunds', keys: { requestedBy: 1, createdAt: -1 }, options: {} },
  { collection: 'refunds', keys: { registrationId: 1 }, options: { partialFilterExpression: isObjectId('registrationId') } },
  { collection: 'refunds', keys: { bookingId: 1 }, options: { partialFilterExpression: isObjectId('bookingId') } },
  ...fk('refunds', 'decidedBy', 'proofFileId'),
  // Tournament setup
  { collection: 'tournaments', keys: { status: 1, endsAt: -1 }, options: {} },
  { collection: 'tournaments', keys: { status: 1, startsAt: 1 }, options: {} },
  { collection: 'tournaments', keys: { seriesId: 1, editionNumber: 1 }, options: {} },
  ...fk('tournaments', 'posterFileId', 'previousEditionId'),
  { collection: 'tournament_payment_settings', keys: { tournamentId: 1 }, options: unique },
  ...fk('tournament_payment_settings', 'qrFileId'),
  { collection: 'tournament_scoring_settings', keys: { tournamentId: 1 }, options: unique },
  { collection: 'tournament_round_overrides', keys: { tournamentId: 1, round: 1 }, options: unique },
  { collection: 'tournament_postponements', keys: { tournamentId: 1, createdAt: -1 }, options: {} },
  ...fk('tournament_postponements', 'postponedBy'),
  { collection: 'tournament_organizers', keys: { tournamentId: 1, userId: 1 }, options: unique },
  {
    collection: 'tournament_organizers', keys: { tournamentId: 1, role: 1 },
    options: { unique: true, partialFilterExpression: { role: 'main', status: 'active' } },
  },
  { collection: 'tournament_organizers', keys: { userId: 1 }, options: {} },
  ...fk('tournament_organizers', 'revokedBy', 'invitedBy'),
  { collection: 'tournament_categories', keys: { tournamentId: 1, type: 1, gender: 1 }, options: {} },
  ...fk('tournament_categories', 'drawLockedBy'),
  { collection: 'stage_formats', keys: { categoryId: 1, stage: 1 }, options: unique },
  { collection: 'category_round_formats', keys: { categoryId: 1, round: 1 }, options: unique },
  // Beaten semifinalists share third place, so ranks repeat; one placement per entry.
  { collection: 'category_placements', keys: { categoryId: 1, registrationId: 1 }, options: unique },
  { collection: 'category_placements', keys: { categoryId: 1, placementRank: 1 }, options: {} },
  ...fk('category_placements', 'registrationId'),
  { collection: 'tournament_courts', keys: { tournamentId: 1, status: 1 }, options: {} },
  {
    collection: 'tournament_courts', keys: { tournamentId: 1, courtId: 1 },
    options: { unique: true, partialFilterExpression: isObjectId('courtId') },
  },
  ...fk('tournament_courts', 'courtId'),
  { collection: 'court_windows', keys: { tournamentCourtId: 1, startAt: 1 }, options: {} },
  { collection: 'court_blocks', keys: { matchId: 1 }, options: { unique: true, partialFilterExpression: isObjectId('matchId') } },
  { collection: 'court_blocks', keys: { courtId: 1, status: 1, startAt: 1, endAt: 1 }, options: {} },
  ...fk('court_blocks', 'tournamentId', 'tournamentCourtId'),
  // Registrations
  { collection: 'tournament_registrations', keys: { entryCode: 1 }, options: { unique: true, partialFilterExpression: isString('entryCode') } },
  { collection: 'tournament_registrations', keys: { categoryId: 1, status: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { status: 1, paymentDeadline: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { submittedBy: 1, createdAt: -1 }, options: {} },
  ...fk('tournament_registrations', 'registeredBy', 'teamId', 'decidedBy'),
  { collection: 'registration_players', keys: { registrationId: 1, playerId: 1 }, options: unique },
  { collection: 'registration_players', keys: { playerId: 1 }, options: {} },
  {
    collection: 'registration_invites', keys: { registrationId: 1, inviteType: 1 },
    options: { unique: true, partialFilterExpression: { status: 'pending' } },
  },
  { collection: 'registration_invites', keys: { registrationId: 1 }, options: {} },
  { collection: 'registration_invites', keys: { inviteeId: 1, status: 1 }, options: {} },
  { collection: 'registration_withdrawals', keys: { registrationId: 1 }, options: unique },
  ...fk('registration_withdrawals', 'withdrawnBy', 'walkoversConfirmedBy'),
  ...fk('registration_withdrawal_requests', 'registrationId', 'requestedBy', 'decidedBy'),
  { collection: 'registration_guests', keys: { registrationId: 1, guestIndex: 1 }, options: unique },
  { collection: 'registration_guests', keys: { lastName: 1, firstName: 1 }, options: {} },
  ...fk('registration_guests', 'cityCode', 'teamId'),
  { collection: 'guest_documents', keys: { registrationId: 1, guestIndex: 1, kind: 1 }, options: unique },
  ...fk('guest_documents', 'fileId'),
  { collection: 'teams', keys: { teamKey: 1 }, options: unique },
  { collection: 'organizer_requests', keys: { status: 1, createdAt: -1 }, options: {} },
  ...fk('organizer_requests', 'playerId', 'reviewedBy'),
  { collection: 'organizer_invites', keys: { code: 1 }, options: unique },
  { collection: 'organizer_invites', keys: { tournamentId: 1, status: 1 }, options: {} },
  ...fk('organizer_invites', 'createdBy', 'redeemedBy', 'revokedBy'),
  // Matches and scoring
  { collection: 'matches', keys: { categoryId: 1, stage: 1, roundNo: 1, position: 1 }, options: {} },
  {
    collection: 'matches', keys: { categoryId: 1, stage: 1, groupKey: 1, roundNo: 1, position: 1 },
    options: { unique: true, partialFilterExpression: isObjectId('categoryId') },
  },
  { collection: 'matches', keys: { status: 1, scheduledAt: 1 }, options: {} },
  { collection: 'matches', keys: { tournamentCourtId: 1, scheduledAt: 1 }, options: {} },
  { collection: 'matches', keys: { activeUmpireAssignmentId: 1, status: 1 }, options: {} },
  ...fk('matches', 'nextMatchId', 'winnerRegistrationId', 'designatedUmpireAssignmentId', 'defaultOverrideBy'),
  { collection: 'match_entries', keys: { matchId: 1, side: 1 }, options: unique },
  { collection: 'match_entries', keys: { registrationId: 1 }, options: {} },
  ...fk('match_entries', 'sourceMatchId'),
  { collection: 'match_games', keys: { matchId: 1, gameNo: 1 }, options: unique },
  { collection: 'match_live_state', keys: { matchId: 1 }, options: unique },
  ...fk('match_live_state', 'serverPlayerId', 'receiverPlayerId'),
  { collection: 'match_court_positions', keys: { matchId: 1, side: 1, position: 1 }, options: unique },
  ...fk('match_court_positions', 'playerId'),
  { collection: 'match_absent_players', keys: { matchId: 1, playerId: 1 }, options: unique },
  ...fk('match_absent_players', 'playerId'),
  ...fk('match_schedule_changes', 'matchId', 'tournamentCourtId', 'changedBy'),
  { collection: 'match_result_entries', keys: { matchId: 1 }, options: unique },
  ...fk('match_result_entries', 'enteredBy', 'editedBy'),
  { collection: 'umpire_assignments', keys: { tournamentCourtId: 1, day: 1 }, options: {} },
  { collection: 'umpire_assignments', keys: { umpireId: 1, day: 1, status: 1 }, options: {} },
  { collection: 'umpire_assignments', keys: { tournamentId: 1 }, options: { partialFilterExpression: isObjectId('tournamentId') } },
  { collection: 'umpire_assignments', keys: { status: 1, codeExpiresAt: 1 }, options: {} },
  ...fk('umpire_assignments', 'invitedBy', 'eligibilityConfirmedBy'),
  { collection: 'score_events', keys: { matchId: 1, sequence: 1 }, options: unique },
  { collection: 'score_events', keys: { matchId: 1, createdAt: 1 }, options: {} },
  ...fk('score_events', 'actorId', 'umpireAssignmentId'),
];

// ── Splits of long tables (context/TOURNAMENT_SPLIT_ADDENDUM.md, context/SECOND_SPLIT_ADDENDUM.md) ──────────
// Each long table keeps a core, and groups of its columns move to 1-to-1 collections keyed by the parent
// (unique index). A moved column keeps its definition and whether it is required. A parent index whose
// fields all moved to one child moves with them; an index mixing core and moved fields is dropped.
// Server mirror of these groups: server/src/data/satellites.js.
function split(parent, key, references, groups) {
  const source = collections[parent];
  for (const [name, fields, extraProperties = {}] of groups) {
    const properties = { [key]: { bsonType: 'objectId', description: `references ${references}._id` } };
    const required = [key];
    for (const field of fields) {
      properties[field] = source.properties[field];
      delete source.properties[field];
      if (source.required.includes(field)) {
        required.push(field);
        source.required = source.required.filter(item => item !== field);
      }
    }
    collections[name] = table(required, { ...properties, ...extraProperties });
    indexes.push({ collection: name, keys: { [key]: 1 }, options: unique });
    for (const index of indexes.filter(item => item.collection === parent)) {
      const used = [...Object.keys(index.keys), ...Object.keys(index.options.partialFilterExpression ?? {})];
      if (used.every(field => fields.includes(field))) index.collection = name;
      else if (used.some(field => fields.includes(field))) index.dropped = true;
    }
  }
  for (let position = indexes.length - 1; position >= 0; position -= 1) if (indexes[position].dropped) indexes.splice(position, 1);
}

// D11: "always" 1-to-1 rows exist for every parent, but the API lets drafts leave these columns empty,
// so they stay nullable instead of required.
split('tournaments', 'tournamentId', 'tournaments', [
  ['tournament_details', ['description', 'rules', 'posterUrl', 'posterFileId']],
  ['tournament_schedules', ['venue', 'startsAt', 'endsAt', 'startTime', 'endTime', 'scheduleRevision', 'schedulePublishedAt']],
  ['tournament_registration_settings', ['registrationOpensAt', 'registrationClosesAt', 'officialPlayersFrom', 'perPlayerCategoryLimit', 'jerseyOption', 'registrationRevision']],
  ['tournament_contacts', ['contactName', 'contactPhone', 'contactEmail']],
  ['tournament_lifecycle', ['cancelledAt', 'cancellationReason', 'completedAt', 'resultsLockedAt', 'postponedAt', 'archivedAt']],
  ['tournament_editions', ['seriesId', 'previousEditionId', 'editionNumber']],
]);
collections.tournaments.properties.sport = oneOf(SPORTS);
collections.tournaments.required.push('sport');
indexes.push(
  { collection: 'tournaments', keys: { status: 1 }, options: {} },
  { collection: 'tournament_schedules', keys: { startsAt: 1 }, options: {} },
  { collection: 'tournament_registration_settings', keys: { registrationClosesAt: 1 }, options: {} },
  { collection: 'tournament_lifecycle', keys: { archivedAt: 1 }, options: {} },
);

// D1 moves with the verification status: the unique key applies to verified players only.
split('player_profiles', 'userId', 'users', [
  ['player_contacts', ['phone', 'contactEmail', 'barangayCode', 'avatarUrl']],
  ['player_identity_checks', ['tournamentPlayerId', 'idStatus', 'duplicateFlag', 'idVerifiedBy', 'idVerifiedAt', 'idStatusReason']],
  ['player_verifications', ['verificationStatus', 'verificationSubmittedAt', 'verificationReminderSentAt', 'verificationDecidedAt', 'verificationDecidedBy', 'verificationReason', 'verificationNote', 'identityKey']],
]);

split('account_recovery_requests', 'requestId', 'account_recovery_requests', [
  ['recovery_claimed_identities', ['firstName', 'lastName', 'middleName', 'suffix', 'birthdate', 'note', 'idFileId', 'matchedUserId']],
  ['recovery_decisions', ['decidedBy', 'decidedAt', 'decisionReason', 'decisionNote', 'appliedAt']],
]);

// D12: activeReference repeats providerReference only while the payment is live (not failed), so the
// unique index blocks a second live use of a reference but a rejected proof's number can be sent again.
split('payments', 'paymentId', 'payments', [
  ['payment_provider_refs', ['provider', 'providerReference', 'receiptUrl'], { activeReference: { bsonType: ['string', 'null'], description: 'D12: providerReference while the payment is pending, paid or refunded' } }],
  ['payment_proofs', ['submittedBy', 'submittedAt', 'proofFileId']],
  ['payment_reviews', ['confirmedBy', 'confirmedAt', 'rejectionReason', 'rejectionNote']],
]);
indexes.push(
  { collection: 'payment_provider_refs', keys: { activeReference: 1 }, options: { unique: true, partialFilterExpression: isString('activeReference') } },
  { collection: 'payment_provider_refs', keys: { providerReference: 1 }, options: {} },
  { collection: 'payment_proofs', keys: { submittedAt: 1 }, options: {} },
);

split('bookings', 'bookingId', 'bookings', [
  ['booking_check_ins', ['checkedInAt', 'checkedOutAt']],
  ['booking_cancellations', ['cancellationReason']],
  ['booking_calendar_syncs', ['calcomBookingUid', 'calcomSyncStatus']],
]);
indexes.push({ collection: 'booking_check_ins', keys: { checkedInAt: 1 }, options: {} });

split('tournament_categories', 'categoryId', 'tournament_categories', [
  ['category_draw_settings', ['format', 'numGroups', 'groupSize', 'qualifyPerGroup', 'knockoutStartAt', 'thirdPlaceMatch', 'citySeparation']],
  ['category_draws', ['drawStatus', 'drawRevision', 'drawGeneratedAt', 'drawLockedAt', 'drawLockedBy']],
  ['category_results', ['resultsRevision', 'resultsCompletedAt', 'resultsSource']],
  ['category_cancellations', ['cancelledAt', 'cancellationReason']],
]);

split('tournament_registrations', 'registrationId', 'tournament_registrations', [
  ['registration_payment_deadlines', ['paymentDeadline', 'paymentReminderSentAt', 'expiredAt']],
  ['registration_decisions', ['decision', 'decidedBy', 'decidedAt', 'approvedAt', 'rejectedAt', 'rejectionReason', 'rejectionNote']],
  ['registration_cancellations', ['cancelledAt', 'cancelReason', 'organizerHiddenAt']],
]);
indexes.push({ collection: 'registration_payment_deadlines', keys: { paymentDeadline: 1 }, options: {} });

split('matches', 'matchId', 'matches', [
  ['match_advancement', ['nextMatchId', 'nextSlot']],
  ['match_schedule_slots', ['tournamentCourtId', 'scheduledAt', 'scheduledEndAt', 'unscheduledReason', 'youreNextNotifiedAt', 'scheduleLocked']],
  ['match_results', ['outcomeType', 'winnerRegistrationId', 'resultNote', 'completedAt', 'corrected']],
  ['match_umpiring', ['activeUmpireAssignmentId', 'designatedUmpireAssignmentId', 'scoreSequence', 'liveUpdatedAt']],
  ['match_defaults', ['defaultDueAt', 'defaultAbsentSide', 'defaultOverrideBy', 'defaultOverrideAt']],
]);
indexes.push(
  { collection: 'match_schedule_slots', keys: { scheduledAt: 1 }, options: {} },
  { collection: 'match_schedule_slots', keys: { tournamentCourtId: 1 }, options: {} },
  { collection: 'match_umpiring', keys: { activeUmpireAssignmentId: 1 }, options: {} },
);

// Pool invites have no code yet (D7), so umpire_access_codes rows exist only once a code is issued.
split('umpire_assignments', 'assignmentId', 'umpire_assignments', [
  ['umpire_access_codes', ['codeHash', 'codeSalt', 'codeExpiresAt', 'codeGeneration', 'codeDeliveredAt', 'wrongAttempts', 'lockedUntil', 'unlockedAt']],
  ['umpire_eligibility_checks', ['eligibilityConfirmedBy', 'eligibilityConfirmedAt']],
]);
indexes.push({ collection: 'umpire_access_codes', keys: { codeExpiresAt: 1 }, options: {} });

if (typeof module !== 'undefined') module.exports = { collections, indexes };

// Preserve the paste-ready mongosh workflow. Targets the normalized database; set DB_NAME to change it.
if (typeof db !== 'undefined' && typeof db.getSiblingDB === 'function') {
  db = db.getSiblingDB(typeof DB_NAME === 'string' ? DB_NAME : 'shuddle_arena_normalized');
  for (const [name, definition] of Object.entries(collections)) {
    const options = {
      validator: { $jsonSchema: { bsonType: 'object', ...definition } },
      validationLevel: 'strict',
      validationAction: 'error',
    };
    if (db.getCollectionNames().includes(name)) db.runCommand({ collMod: name, ...options });
    else db.createCollection(name, options);
  }
  if (!db.getCollectionNames().includes('mapper_workspace')) db.createCollection('mapper_workspace');
  for (const { collection, keys, options } of indexes) {
    db.getCollection(collection).createIndex(keys, options);
  }
  print('Shuddle Arena normalized schema and indexes are ready.');
}
