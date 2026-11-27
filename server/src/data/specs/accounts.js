import { identityKey } from '../../services/verification.js';
import { normalizeTeamKey } from '../../services/teams.js';
import { changed, clean } from '../core.js';
import { deleteSatellites, ensureBarangay, ensureStoredFile, putOne, putRoot, syncRows, teamId } from '../rows.js';
import { satelliteStages } from '../satellites.js';
import { clearTables, fileMeta, lookup, pick, plainSpec, present, shapeFields, unset, want, when, first } from './helpers.js';

const PROFILE_FIELDS = [
  'firstName', 'lastName', 'suffix', 'middleName', 'birthdate', 'sex', 'phone', 'contactEmail', 'avatarUrl',
  'tournamentPlayerId', 'identityKey', 'idStatus', 'idVerifiedBy', 'idVerifiedAt', 'idStatusReason', 'duplicateFlag',
  'verificationStatus', 'verificationSubmittedAt', 'verificationReminderSentAt', 'verificationDecidedAt',
  'verificationDecidedBy', 'verificationReason', 'verificationNote',
];
const USER_ROOT = ['email', 'passwordHash', 'currentTournamentId', 'organizerSport', 'googleId', 'passwordSetAt', 'status', 'emailVerifiedAt', 'lastLoginAt', 'requestRevision', 'createdAt', 'updatedAt'];
const USER_CHILDREN = ['user_roles', 'player_profiles', 'admin_pins', 'staff_memberships', 'terms_acceptances', 'owner_invites'];
const vars = (name, value, body) => ({ $let: { vars: { [name]: value }, in: body } });

/** Rebuilds users.profile from player_profiles, its PSGC place chain and its team. */
function profileStages() {
  const place = (array, code, name) => ({ code: `$$p.${array}._id`, name: `$$p.${array}.name`, codeField: code, nameField: name });
  const address = [place('b', 'barangayCode', 'barangayName'), place('c', 'cityCode', 'cityName'), place('pr', 'provinceCode', 'provinceName'), place('r', 'regionCode', 'regionName')];
  return [
    lookup('player_profiles', '_id', 'userId', '__profile', [
      ...satelliteStages('player_profiles', 'userId'),
      lookup('barangays', 'barangayCode', '_id', 'b'),
      lookup('cities', 'b.cityCode', '_id', 'c'),
      lookup('provinces', 'c.provinceCode', '_id', 'pr'),
      lookup('regions', 'pr.regionCode', '_id', 'r'),
      lookup('teams', 'teamId', '_id', 't'),
      { $set: { b: { $first: '$b' }, c: { $first: '$c' }, pr: { $first: '$pr' }, r: { $first: '$r' }, t: { $first: '$t' } } },
    ]),
    { $addFields: {
      profile: when(present('$__profile'), vars('p', first('$__profile'), {
        ...Object.fromEntries(PROFILE_FIELDS.map(field => [field, `$$p.${field}`])),
        middleInitial: { $ifNull: ['$$p.middleInitial', when({ $gt: [{ $strLenCP: { $ifNull: ['$$p.middleName', ''] } }, 0] }, { $toUpper: { $substrCP: ['$$p.middleName', 0, 1] } })] },
        address: when({ $ne: [{ $ifNull: ['$$p.barangayCode', null] }, null] }, {
          ...Object.fromEntries(address.flatMap(item => [[item.codeField, item.code], [item.nameField, item.name]])),
          barangayCode: '$$p.barangayCode',
        }),
        team: '$$p.t.name',
        teamKey: '$$p.t.teamKey',
      })),
    } },
    ...unset('__profile'),
  ];
}

export const users = {
  name: 'users', root: 'users',
  allFields: shapeFields('users'),
  rootFields: new Set(USER_ROOT),
  read(need) {
    const stages = [{ $addFields: {
      profilePicture: when({ $and: [{ $ifNull: ['$pictureFileId', false] }, { $ifNull: ['$thumbnailFileId', false] }] }, { full: '$pictureFileId', thumb: '$thumbnailFileId' }),
    } }, ...unset('pictureFileId', 'thumbnailFileId')];
    if (want(need, 'roles')) {
      stages.push(lookup('user_roles', '_id', 'userId', '__roles', [{ $sort: { _id: 1 } }]), { $addFields: { roles: '$__roles.role' } }, ...unset('__roles'));
    }
    if (want(need, 'adminPin')) {
      stages.push(lookup('admin_pins', '_id', 'userId', '__pin'), { $addFields: {
        adminPin: when(present('$__pin'), vars('pin', first('$__pin'), { hash: '$$pin.pinHash', setAt: '$$pin.setAt', failedAttempts: '$$pin.failedAttempts', lockedUntil: '$$pin.lockedUntil' })),
      } }, ...unset('__pin'));
    }
    if (want(need, 'profile')) stages.push(...profileStages());
    if (want(need, 'terms')) {
      stages.push(lookup('terms_acceptances', '_id', 'userId', '__terms', [{ $sort: { acceptedAt: -1, _id: -1 } }, { $limit: 1 }]), { $addFields: {
        terms: when(present('$__terms'), vars('t', first('$__terms'), { version: '$$t.termsVersion', acceptedAt: '$$t.acceptedAt' })),
      } }, ...unset('__terms'));
    }
    if (want(need, 'staff')) {
      stages.push(lookup('staff_memberships', '_id', 'userId', '__staff'), { $addFields: {
        staff: when(present('$__staff'), vars('s', first('$__staff'), {
          status: '$$s.status', invitedBy: '$$s.invitedBy', invitedAt: '$$s.invitedAt', inviteExpiresAt: '$$s.inviteExpiresAt',
          respondedAt: '$$s.respondedAt', joinedAt: '$$s.joinedAt',
        })),
      } }, ...unset('__staff'));
    }
    if (want(need, 'ownerInvite')) {
      stages.push(lookup('owner_invites', '_id', 'userId', '__owner'), { $addFields: {
        ownerInvite: when(present('$__owner'), vars('o', first('$__owner'), { invitedBy: '$$o.invitedBy', invitedAt: '$$o.invitedAt' })),
      } }, ...unset('__owner'));
    }
    return stages;
  },
  async write(ctx, doc, previous) {
    const id = doc._id;
    await putRoot(ctx, 'users', {
      _id: id, ...pick(doc, USER_ROOT),
      pictureFileId: doc.profilePicture?.full ?? null, thumbnailFileId: doc.profilePicture?.thumb ?? null,
    }, { insert: !previous });
    if (changed(previous, doc, ['profilePicture']) && doc.profilePicture) {
      await ensureStoredFile(ctx, 'profile_pictures', doc.profilePicture.full, { uploadedBy: id });
      await ensureStoredFile(ctx, 'profile_pictures', doc.profilePicture.thumb, { uploadedBy: id });
    }
    if (changed(previous, doc, ['roles'])) {
      await syncRows(ctx, 'user_roles', 'userId', id, (doc.roles ?? []).map(role => ({ role })), { key: ['role'], ordered: true });
    }
    if (changed(previous, doc, ['adminPin'])) {
      const pin = doc.adminPin;
      await putOne(ctx, 'admin_pins', 'userId', id, pin?.hash ? clean({
        pinHash: pin.hash, setAt: pin.setAt, failedAttempts: pin.failedAttempts, lockedUntil: pin.lockedUntil,
      }) : null);
    }
    if (changed(previous, doc, ['profile'])) await writeProfile(ctx, id, doc.profile);
    if (changed(previous, doc, ['terms']) && doc.terms?.version) {
      await syncRows(ctx, 'terms_acceptances', 'userId', id, [{ termsVersion: doc.terms.version, acceptedAt: doc.terms.acceptedAt ?? doc.updatedAt ?? ctx.now }], { key: ['termsVersion'], prune: false });
    }
    if (changed(previous, doc, ['staff'])) {
      const staff = doc.staff;
      await putOne(ctx, 'staff_memberships', 'userId', id, staff?.status ? pick(staff, ['status', 'invitedBy', 'invitedAt', 'inviteExpiresAt', 'respondedAt', 'joinedAt']) : null);
    }
    if (changed(previous, doc, ['ownerInvite'])) {
      const invite = doc.ownerInvite;
      await putOne(ctx, 'owner_invites', 'userId', id, invite?.invitedBy && invite?.invitedAt ? pick(invite, ['invitedBy', 'invitedAt']) : null);
    }
  },
  async remove(ctx, ids) {
    await ctx.table('users').deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    for (const child of USER_CHILDREN) await ctx.table(child).deleteMany({ userId: { $in: ids } }, { session: ctx.session });
    await deleteSatellites(ctx, 'player_profiles', ids);
  },
  async removeAll(ctx) {
    await deleteSatellites(ctx, 'player_profiles', null);
    return clearTables(ctx, 'users', USER_CHILDREN);
  },
};

async function writeProfile(ctx, userId, profile) {
  if (!profile) {
    await putOne(ctx, 'player_profiles', 'userId', userId, null);
    return;
  }
  const teamKey = profile.teamKey === undefined ? normalizeTeamKey(profile.team ?? '') : profile.teamKey;
  const row = pick(profile, PROFILE_FIELDS);
  // D1: the stored identity key always matches the current names and birthdate.
  if (typeof row.identityKey === 'string') row.identityKey = identityKey(profile) ?? row.identityKey;
  // D9: an initial is stored only when it cannot come from the middle name.
  if (!String(profile.middleName ?? '').trim() && profile.middleInitial) row.middleInitial = profile.middleInitial;
  await putOne(ctx, 'player_profiles', 'userId', userId, {
    ...row,
    idStatus: row.idStatus ?? 'unverified',
    duplicateFlag: row.duplicateFlag ?? false,
    barangayCode: await ensureBarangay(ctx, profile.address?.barangayCode),
    teamId: await teamId(ctx, profile.team, teamKey),
  });
}

export const player_documents = {
  ...plainSpec('player_documents', { drop: ['contentType', 'size', 'originalName'] }),
  read: () => fileMeta('fileId', '__file'),
  async write(ctx, doc, previous) {
    await ensureStoredFile(ctx, 'player_documents', doc.fileId, { ...pick(doc, ['contentType', 'size', 'originalName', 'uploadedAt']), uploadedBy: doc.userId });
    await putRoot(ctx, 'player_documents', { _id: doc._id, ...pick(doc, ['userId', 'kind', 'fileId', 'uploadedAt', 'createdAt', 'updatedAt']) }, { insert: !previous });
  },
};

const RECOVERY_ROOT = shapeFields('account_recovery_requests').filter(field => !['idContentType', 'idSize', 'idOriginalName'].includes(field));
export const account_recovery_requests = {
  ...plainSpec('account_recovery_requests', { drop: ['idContentType', 'idSize', 'idOriginalName'] }),
  read: () => fileMeta('idFileId', '__file', { contentType: 'idContentType', size: 'idSize', originalName: 'idOriginalName' }),
  async write(ctx, doc, previous) {
    await ensureStoredFile(ctx, 'recovery_ids', doc.idFileId, {
      contentType: doc.idContentType, size: doc.idSize, originalName: doc.idOriginalName, uploadedAt: doc.createdAt, uploadedBy: doc.requesterId,
    });
    await putRoot(ctx, 'account_recovery_requests', { _id: doc._id, ...pick(doc, RECOVERY_ROOT) }, { insert: !previous });
  },
};

const CHANGE_ROOT = shapeFields('verification_change_requests').filter(field => !['proofKinds', 'archivedDocuments'].includes(field));
export const verification_change_requests = {
  ...plainSpec('verification_change_requests', { drop: ['proofKinds', 'archivedDocuments'] }),
  read(need) {
    const stages = [];
    if (want(need, 'proofKinds')) {
      stages.push(lookup('change_request_proof_kinds', '_id', 'requestId', '__kinds', [{ $sort: { _id: 1 } }]),
        { $addFields: { proofKinds: when(present('$__kinds'), '$__kinds.kind') } }, ...unset('__kinds'));
    }
    if (want(need, 'archivedDocuments')) {
      stages.push(lookup('archived_documents', '_id', 'requestId', '__archived', [
        { $sort: { _id: 1 } },
        lookup('stored_files', 'fileId', '_id', 'f'),
        { $project: {
          _id: 0, kind: 1, fileId: 1, uploadedAt: 1, archivedAt: 1,
          contentType: { $first: '$f.contentType' }, size: { $first: '$f.sizeBytes' },
          originalName: { $let: { vars: { name: { $first: '$f.filename' } }, in: when({ $gt: [{ $strLenCP: { $ifNull: ['$$name', ''] } }, 0] }, '$$name') } },
        } },
      ]), { $addFields: { archivedDocuments: when(present('$__archived'), '$__archived') } }, ...unset('__archived'));
    }
    return stages;
  },
  async write(ctx, doc, previous) {
    await putRoot(ctx, 'verification_change_requests', { _id: doc._id, ...pick(doc, CHANGE_ROOT) }, { insert: !previous });
    if (changed(previous, doc, ['proofKinds'])) {
      await syncRows(ctx, 'change_request_proof_kinds', 'requestId', doc._id, [...new Set(doc.proofKinds ?? [])].map(kind => ({ kind })), { key: ['kind'], ordered: true });
    }
    if (changed(previous, doc, ['archivedDocuments'])) {
      for (const item of doc.archivedDocuments ?? []) {
        await ensureStoredFile(ctx, 'player_documents', item.fileId, { ...pick(item, ['contentType', 'size', 'originalName', 'uploadedAt']), uploadedBy: doc.userId });
      }
      await syncRows(ctx, 'archived_documents', 'requestId', doc._id,
        (doc.archivedDocuments ?? []).filter(item => item.fileId).map(item => ({
          kind: item.kind ?? 'valid_id', fileId: item.fileId, uploadedAt: item.uploadedAt ?? null, archivedAt: item.archivedAt ?? ctx.now,
        })), { key: ['fileId', 'kind'], ordered: true });
    }
  },
  async remove(ctx, ids) {
    await ctx.table('verification_change_requests').deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    for (const child of ['change_request_proof_kinds', 'archived_documents']) await ctx.table(child).deleteMany({ requestId: { $in: ids } }, { session: ctx.session });
  },
  removeAll: ctx => clearTables(ctx, 'verification_change_requests', ['change_request_proof_kinds', 'archived_documents']),
};

const AUDIT_ROOT = shapeFields('admin_audit').filter(field => field !== 'actorRoles');
export const admin_audit = {
  ...plainSpec('admin_audit', { drop: ['actorRoles'] }),
  read: need => want(need, 'actorRoles') ? [
    lookup('admin_audit_actor_roles', '_id', 'auditId', '__roles', [{ $sort: { _id: 1 } }]),
    { $addFields: { actorRoles: when(present('$__roles'), '$__roles.role') } }, ...unset('__roles'),
  ] : [],
  async write(ctx, doc, previous) {
    await putRoot(ctx, 'admin_audit', { _id: doc._id, ...pick(doc, AUDIT_ROOT) }, { insert: !previous });
    if (changed(previous, doc, ['actorRoles'])) {
      await syncRows(ctx, 'admin_audit_actor_roles', 'auditId', doc._id, [...new Set(doc.actorRoles ?? [])].map(role => ({ role })), { key: ['role'], ordered: true });
    }
  },
  async remove(ctx, ids) {
    await ctx.table('admin_audit').deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    await ctx.table('admin_audit_actor_roles').deleteMany({ auditId: { $in: ids } }, { session: ctx.session });
  },
  removeAll: ctx => clearTables(ctx, 'admin_audit', ['admin_audit_actor_roles']),
};

const RELATED = ['bookingId', 'registrationId', 'tournamentId', 'matchId', 'umpireAssignmentId'];
const NOTIFICATION_ROOT = shapeFields('notifications').filter(field => field !== 'related');
export const notifications = {
  ...plainSpec('notifications', { drop: ['related'] }),
  read(need) {
    if (!want(need, 'related')) return unset(...RELATED);
    // A notice about an entry, match or umpire assignment stores only that id; its tournament is looked up.
    return [
      lookup('tournament_registrations', 'registrationId', '_id', '__registration', [{ $project: { categoryId: 1 } }]),
      lookup('matches', 'matchId', '_id', '__match', [{ $project: { categoryId: 1 } }]),
      { $addFields: { __categoryId: { $ifNull: [{ $first: '$__registration.categoryId' }, { $first: '$__match.categoryId' }] } } },
      lookup('tournament_categories', '__categoryId', '_id', '__category', [{ $project: { tournamentId: 1 } }]),
      lookup('umpire_assignments', 'umpireAssignmentId', '_id', '__assignment', [
        lookup('tournament_courts', 'tournamentCourtId', '_id', 'court', [{ $project: { tournamentId: 1 } }]),
        { $project: { tournamentId: { $ifNull: ['$tournamentId', { $first: '$court.tournamentId' }] } } },
      ]),
      { $addFields: {
        __tournamentId: { $ifNull: ['$tournamentId', { $ifNull: [{ $first: '$__category.tournamentId' }, { $first: '$__assignment.tournamentId' }] }] },
      } },
      { $addFields: {
        related: when({ $or: RELATED.map(field => ({ $ne: [{ $ifNull: [field === 'tournamentId' ? '$__tournamentId' : `$${field}`, null] }, null] })) }, {
          bookingId: '$bookingId', registrationId: '$registrationId', tournamentId: '$__tournamentId',
          matchId: '$matchId', umpireAssignmentId: '$umpireAssignmentId',
        }),
      } },
      ...unset(...RELATED, '__registration', '__match', '__categoryId', '__category', '__assignment', '__tournamentId'),
    ];
  },
  async write(ctx, doc, previous) {
    const related = doc.related ?? {};
    const specific = related.registrationId || related.matchId || related.umpireAssignmentId;
    await putRoot(ctx, 'notifications', {
      _id: doc._id, ...pick(doc, NOTIFICATION_ROOT),
      ...pick(related, ['bookingId', 'registrationId', 'matchId', 'umpireAssignmentId']),
      ...(specific ? {} : pick(related, ['tournamentId'])),
    }, { insert: !previous });
  },
};

export const reports = {
  ...plainSpec('reports', { drop: ['period'] }),
  rootFields: new Set(shapeFields('reports').filter(field => field !== 'period')),
  read: () => [
    { $addFields: {
      period: when({ $or: [{ $ne: [{ $ifNull: ['$periodFrom', null] }, null] }, { $ne: [{ $ifNull: ['$periodTo', null] }, null] }] }, {
        from: '$periodFrom', to: '$periodTo',
        label: { $concat: [
          { $ifNull: [{ $dateToString: { date: '$periodFrom', format: '%Y-%m-%d', timezone: 'Asia/Manila' } }, ''] }, ' to ',
          { $ifNull: [{ $dateToString: { date: '$periodTo', format: '%Y-%m-%d', timezone: 'Asia/Manila' } }, ''] },
        ] },
      }),
    } },
    ...unset('periodFrom', 'periodTo'),
  ],
  async write(ctx, doc, previous) {
    await putRoot(ctx, 'reports', {
      _id: doc._id, ...pick(doc, shapeFields('reports').filter(field => field !== 'period')),
      periodFrom: doc.period?.from ?? null, periodTo: doc.period?.to ?? null,
    }, { insert: !previous });
  },
};

export const email_verifications = plainSpec('email_verifications');
export const password_resets = plainSpec('password_resets');
export const integration_settings = plainSpec('integration_settings', { renames: { key: 'integrationKey' } });
export const drive_connections = plainSpec('drive_connections');
export const locks = plainSpec('locks', { renames: { key: 'lockKey' } });
export const issue_reports = plainSpec('issue_reports');
export const organizer_requests = plainSpec('organizer_requests');
