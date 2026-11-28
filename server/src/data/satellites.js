// 1-to-1 collections split off a long table (context/TOURNAMENT_SPLIT_ADDENDUM.md and SECOND_SPLIT_ADDENDUM.md).
// A spec builds one stored row for the parent as before; rows.js moves these fields into their satellite
// collection on write, and satelliteStages() merges them back onto the parent row on read, so every spec
// and service keeps seeing the parent's full row.
//
// - key: the satellite's column that points at the parent; the value is the parent's `_id`, or `parentKey`
//   when the parent itself is keyed by another column (player_profiles by userId).
// - always: the satellite exists for every parent (it holds fields the API always shows); others exist
//   only while one of their fields has a value.

const ACTIVE_PAYMENT = ['pending', 'paid', 'refunded', 'partially_refunded'];

export const SATELLITES = {
  tournaments: { key: 'tournamentId', groups: [
    { table: 'tournament_details', always: true, fields: ['description', 'rules', 'posterUrl', 'posterFileId'] },
    { table: 'tournament_schedules', always: true, fields: ['venue', 'startsAt', 'endsAt', 'startTime', 'endTime', 'scheduleRevision', 'schedulePublishedAt'] },
    { table: 'tournament_registration_settings', always: true, fields: ['registrationOpensAt', 'registrationClosesAt', 'officialPlayersFrom', 'perPlayerCategoryLimit', 'jerseyOption', 'registrationRevision'] },
    { table: 'tournament_contacts', fields: ['contactName', 'contactPhone', 'contactEmail'] },
    { table: 'tournament_lifecycle', fields: ['cancelledAt', 'cancellationReason', 'completedAt', 'resultsLockedAt', 'postponedAt', 'archivedAt'] },
    { table: 'tournament_editions', fields: ['seriesId', 'previousEditionId', 'editionNumber'] },
  ] },
  player_profiles: { key: 'userId', parentKey: 'userId', groups: [
    { table: 'player_contacts', fields: ['phone', 'contactEmail', 'barangayCode', 'avatarUrl'] },
    { table: 'player_identity_checks', fields: ['tournamentPlayerId', 'idStatus', 'duplicateFlag', 'idVerifiedBy', 'idVerifiedAt', 'idStatusReason'], defaults: { idStatus: 'unverified', duplicateFlag: false } },
    { table: 'player_verifications', fields: ['verificationStatus', 'verificationSubmittedAt', 'verificationReminderSentAt', 'verificationDecidedAt', 'verificationDecidedBy', 'verificationReason', 'verificationNote', 'identityKey'] },
  ] },
  account_recovery_requests: { key: 'requestId', groups: [
    { table: 'recovery_claimed_identities', always: true, fields: ['firstName', 'lastName', 'middleName', 'suffix', 'birthdate', 'note', 'idFileId', 'matchedUserId'] },
    { table: 'recovery_decisions', fields: ['decidedBy', 'decidedAt', 'decisionReason', 'decisionNote', 'appliedAt'] },
  ] },
  payments: { key: 'paymentId', groups: [
    // D12: activeReference is the reference while the payment is live, so a failed proof's number can be reused.
    { table: 'payment_provider_refs', always: true, fields: ['provider', 'providerReference', 'receiptUrl'],
      extra: row => ({ activeReference: row.providerReference && ACTIVE_PAYMENT.includes(row.status) ? row.providerReference : null }) },
    { table: 'payment_proofs', fields: ['submittedBy', 'submittedAt', 'proofFileId'] },
    { table: 'payment_reviews', fields: ['confirmedBy', 'confirmedAt', 'rejectionReason', 'rejectionNote'] },
  ] },
  bookings: { key: 'bookingId', groups: [
    { table: 'booking_check_ins', fields: ['checkedInAt', 'checkedOutAt'] },
    { table: 'booking_cancellations', fields: ['cancellationReason'] },
    { table: 'booking_calendar_syncs', fields: ['calcomBookingUid', 'calcomSyncStatus'] },
  ] },
  tournament_categories: { key: 'categoryId', groups: [
    { table: 'category_draw_settings', always: true, fields: ['format', 'numGroups', 'groupSize', 'qualifyPerGroup', 'knockoutStartAt', 'thirdPlaceMatch', 'citySeparation'] },
    { table: 'category_draws', fields: ['drawStatus', 'drawRevision', 'drawGeneratedAt', 'drawLockedAt', 'drawLockedBy'] },
    { table: 'category_results', fields: ['resultsRevision', 'resultsCompletedAt', 'resultsSource'] },
    { table: 'category_cancellations', fields: ['cancelledAt', 'cancellationReason'] },
  ] },
  tournament_registrations: { key: 'registrationId', groups: [
    { table: 'registration_payment_deadlines', fields: ['paymentDeadline', 'paymentReminderSentAt', 'expiredAt'] },
    { table: 'registration_decisions', fields: ['decision', 'decidedBy', 'decidedAt', 'approvedAt', 'rejectedAt', 'rejectionReason', 'rejectionNote'] },
    { table: 'registration_cancellations', fields: ['cancelledAt', 'cancelReason', 'organizerHiddenAt'] },
  ] },
  matches: { key: 'matchId', groups: [
    { table: 'match_advancement', fields: ['nextMatchId', 'nextSlot'] },
    { table: 'match_schedule_slots', fields: ['tournamentCourtId', 'scheduledAt', 'scheduledEndAt', 'unscheduledReason', 'youreNextNotifiedAt', 'scheduleLocked'] },
    { table: 'match_results', fields: ['outcomeType', 'winnerRegistrationId', 'resultNote', 'completedAt', 'corrected'] },
    { table: 'match_umpiring', fields: ['activeUmpireAssignmentId', 'designatedUmpireAssignmentId', 'scoreSequence', 'liveUpdatedAt'] },
    { table: 'match_defaults', fields: ['defaultDueAt', 'defaultAbsentSide', 'defaultOverrideBy', 'defaultOverrideAt'] },
  ] },
  umpire_assignments: { key: 'assignmentId', groups: [
    // Pool invites carry no code yet, so this one exists only once a code is issued (see D7).
    { table: 'umpire_access_codes', fields: ['codeHash', 'codeSalt', 'codeExpiresAt', 'codeGeneration', 'codeDeliveredAt', 'wrongAttempts', 'lockedUntil', 'unlockedAt'] },
    { table: 'umpire_eligibility_checks', fields: ['eligibilityConfirmedBy', 'eligibilityConfirmedAt'] },
  ] },
};

/** Every satellite field name of a parent table. */
export const satelliteFields = table => new Set((SATELLITES[table]?.groups ?? []).flatMap(group => group.fields));

/** Read stages that merge a parent row's satellites back onto it; `localField` holds the parent key. */
export function satelliteStages(table, localField = '_id') {
  const config = SATELLITES[table];
  if (!config) return [];
  const stages = [];
  config.groups.forEach((group, index) => {
    const as = `__sat${index}`;
    stages.push(
      { $lookup: { from: group.table, localField, foreignField: config.key, as } },
      { $addFields: Object.fromEntries(group.fields.map(field => [field, { $let: { vars: { s: { $first: `$${as}` } }, in: `$$s.${field}` } }])) },
      { $unset: as },
    );
  });
  return stages;
}

/**
 * Split a parent row into the row kept on the parent and one row (or null) per satellite.
 * A satellite row is null when none of its fields is present, unless the satellite always exists.
 */
export function splitRow(table, row) {
  const config = SATELLITES[table];
  if (!config) return { root: row, satellites: [] };
  const root = { ...row };
  const satellites = config.groups.map(group => {
    const part = {};
    for (const field of group.fields) {
      if (row[field] !== undefined) part[field] = row[field];
      delete root[field];
    }
    // An explicit null is kept (code compares with === null), so a row exists once any field is present.
    const filled = Object.keys(part).length > 0;
    if (!filled && !group.always) return { group, row: null };
    return { group, row: { ...group.defaults, ...part, ...(group.extra ? group.extra(row) : {}) } };
  });
  return { root, satellites, key: config.key, parentId: config.parentKey ? row[config.parentKey] : row._id };
}
