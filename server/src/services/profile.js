const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function normalizeProfile(profile = {}) {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    middleInitial: profile.middleInitial ?? '',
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
    avatarUrl: profile.avatarUrl ?? '',
    idStatus: profile.idStatus ?? 'unverified',
    duplicateFlag: profile.duplicateFlag === true,
  };
}

/** Duplicate accounts are flagged, never blocked; the review screen arrives later. */
export async function findDuplicateProfiles(models, userId, { firstName, lastName, birthdate }) {
  if (!firstName || !lastName || !birthdate) return [];
  const day = new Date(birthdate);
  if (Number.isNaN(day.getTime())) return [];
  const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
  const end = new Date(start.getTime() + 86400000);
  return models.users.find({
    _id: { $ne: userId },
    status: { $ne: 'deleted' },
    'profile.firstName': { $regex: `^${escapeRegex(firstName.trim())}$`, $options: 'i' },
    'profile.lastName': { $regex: `^${escapeRegex(lastName.trim())}$`, $options: 'i' },
    'profile.birthdate': { $gte: start, $lt: end },
  }).select('_id').lean();
}
