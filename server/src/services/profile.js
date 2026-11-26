const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const squash = value => String(value ?? '').trim().replace(/\s+/g, ' ');

/**
 * Clean the free-text profile fields present in `fields`; profile edits and the db:normalize
 * migration share these rules so stored data stays clean. Returns { set, unset } by field name.
 */
export function cleanProfileFields(fields) {
  const set = {};
  const unset = [];
  // Names keep the user's capitalization: auto title-case would break names like "de la Cruz".
  for (const key of ['firstName', 'lastName', 'middleName']) if (key in fields) set[key] = squash(fields[key]);
  if ('middleInitial' in fields) {
    const letter = String(fields.middleInitial ?? '').match(/[A-Za-z]/)?.[0];
    if (letter) set.middleInitial = letter.toUpperCase(); else unset.push('middleInitial');
  }
  if ('team' in fields) {
    const team = String(fields.team ?? '').trim();
    if (team) set.team = team; else unset.push('team');
  }
  if ('phone' in fields) {
    const digits = String(fields.phone ?? '').replace(/\D/g, '');
    // E.164 allows at most 15 digits; anything under 7 is not a reachable number.
    if (digits.length >= 7 && digits.length <= 15) set.phone = digits; else unset.push('phone');
  }
  return { set, unset };
}

export function normalizeProfile(profile = {}) {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    suffix: profile.suffix ?? '',
    middleInitial: profile.middleInitial ?? '',
    middleName: profile.middleName ?? '',
    birthdate: profile.birthdate ?? null,
    sex: profile.sex ?? '',
    address: profile.address
      ? {
        regionCode: profile.address.regionCode,
        regionName: profile.address.regionName,
        provinceCode: profile.address.provinceCode,
        provinceName: profile.address.provinceName,
        cityCode: profile.address.cityCode,
        cityName: profile.address.cityName,
        barangayCode: profile.address.barangayCode,
        barangayName: profile.address.barangayName,
      }
      : null,
    phone: profile.phone ?? '',
    contactEmail: profile.contactEmail ?? '',
    team: profile.team ?? '',
    teamKey: profile.teamKey ?? null,
    idStatus: profile.idStatus ?? 'unverified',
    duplicateFlag: profile.duplicateFlag === true,
    verificationStatus: profile.verificationStatus ?? 'none',
    tournamentPlayerId: profile.tournamentPlayerId ?? '',
    verificationSubmittedAt: profile.verificationSubmittedAt ?? null,
    verificationDecidedAt: profile.verificationDecidedAt ?? null,
    verificationReason: profile.verificationReason ?? '',
    verificationNote: profile.verificationNote ?? '',
  };
}

/** True when `player` is the account's only role, the only accounts the duplicate flag compares. */
export const isPlayerOnly = roles => Array.isArray(roles) && roles.length === 1 && roles[0] === 'player';

/**
 * Duplicate player accounts are flagged, never blocked; the review screen arrives later.
 * Only player-only accounts count: an account that also holds staff, owner or admin roles is a
 * known, vetted person, not a second anonymous player identity.
 */
export async function findDuplicateProfiles(models, user, { firstName, lastName, birthdate }) {
  if (!isPlayerOnly(user.roles)) return [];
  if (!firstName || !lastName || !birthdate) return [];
  const day = new Date(birthdate);
  if (Number.isNaN(day.getTime())) return [];
  const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
  const end = new Date(start.getTime() + 86400000);
  return models.users.find({
    _id: { $ne: user._id },
    status: { $ne: 'deleted' },
    roles: ['player'],
    'profile.firstName': { $regex: `^${escapeRegex(firstName.trim())}$`, $options: 'i' },
    'profile.lastName': { $regex: `^${escapeRegex(lastName.trim())}$`, $options: 'i' },
    'profile.birthdate': { $gte: start, $lt: end },
  }).select('_id').lean();
}
