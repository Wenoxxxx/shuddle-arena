import { z } from 'zod';
import { fail, sameId } from '../utils/http.js';
import { text } from '../validators/common.js';
import { birthdateDay, cleanProfileFields, normalizeProfile, findDuplicateProfiles } from '../services/profile.js';
import { listRegionOptions, listProvinceOptions, listCityOptions, listBarangayOptions, normalizeAddress } from '../services/psgc.js';
import { resolveTeam, normalizeTeamKey } from '../services/teams.js';
import {
  storePlayerDocument, listPlayerDocuments, getPlayerDocument,
  signedDocumentToken, verifyDocumentToken, openDocumentStream,
} from '../services/documents.js';
import { recordActivity } from '../services/activity.js';

function publicDocument(document) {
  return {
    kind: document.kind,
    contentType: document.contentType,
    size: document.size,
    originalName: document.originalName,
    uploadedAt: document.uploadedAt,
  };
}

/** Request handlers for the signed-in user's own profile and documents. */
export function createProfileController(models, connection, config) {
  return {
    getProfile: (req, res) => res.json({ data: {
      id: String(req.user._id), email: req.user.email, roles: req.user.roles,
      profile: normalizeProfile(req.user.profile),
    } }),

    patchProfile: async (req, res) => {
      const status = req.user.profile?.verificationStatus ?? 'none';
      const locked = status === 'pending' || status === 'verified';
      const LOCKED_FIELDS = ['firstName', 'lastName', 'middleName', 'middleInitial', 'suffix', 'sex', 'birthdate'];
      // Birthdate can never be changed once set, on any path; other identity fields lock while pending/verified.
      // Resending the stored day is not a change: the profile form submits every field on each save.
      if ('birthdate' in req.input && req.user.profile?.birthdate
        && birthdateDay(req.input.birthdate) !== birthdateDay(req.user.profile.birthdate)) {
        fail(409, 'BIRTHDATE_LOCKED', 'Birthdate cannot be changed. It is locked after verification review.');
      }
      if (locked) {
        const blocked = LOCKED_FIELDS.filter(field => field in req.input);
        if (blocked.length) {
          fail(409, 'FIELD_LOCKED', 'Name, sex and birthdate are locked after verification. Use Request a change for name or sex corrections.');
        }
      }
      const { set: cleaned, unset } = cleanProfileFields(req.input);
      const input = { ...req.input, ...cleaned };
      for (const key of unset) delete input[key];
      // Team names are not case-sensitive: reuse the stored spelling when the key exists.
      if ('team' in input) {
        const resolved = await resolveTeam(models, input.team);
        input.team = resolved.team;
        input.teamKey = resolved.teamKey;
      }
      const $set = {};
      for (const [key, value] of Object.entries(input)) {
        if (key === 'address') $set['profile.address'] = normalizeAddress(value);
        else $set[`profile.${key}`] = value;
      }
      if (unset.includes('team')) $set['profile.teamKey'] = null;

      const next = {
        ...normalizeProfile(req.user.profile),
        ...input,
        // A cleared field (e.g. middle initial) is compared as blank, not as its old stored value.
        ...Object.fromEntries(unset.map(key => [key, ''])),
        ...(input.address ? { address: $set['profile.address'] } : {}),
      };
      const duplicates = await findDuplicateProfiles(models, req.user, next);
      $set['profile.duplicateFlag'] = duplicates.length > 0;
      $set['profile.idStatus'] = req.user.profile.idStatus ?? 'unverified';

      const updated = await models.users.findOneAndUpdate(
        { _id: req.user._id },
        { $set, ...(unset.length ? { $unset: Object.fromEntries(unset.map(key => [`profile.${key}`, 1])) } : {}) },
        { new: true, runValidators: true },
      );
      recordActivity(models, {
        actorId: req.user._id, targetId: req.user._id, targetType: 'user', action: 'profile_updated',
      });
      res.json({ data: normalizeProfile(updated.profile) });
    },

    listTeams: async (req, res) => {
      const { q } = z.object({ q: z.string().trim().max(100).optional() }).parse(req.query);
      const [profileTeams, registrationTeams] = await Promise.all([
        models.users.distinct('profile.team', { 'profile.teamKey': { $ne: null } }),
        models.tournament_registrations.distinct('teamName', { teamKey: { $ne: null } }),
      ]);
      // One entry per normalized key, reusing the most common stored spelling.
      const byKey = new Map();
      for (const name of [...profileTeams, ...registrationTeams]) {
        const key = normalizeTeamKey(name);
        if (!key) continue;
        if (q && !name.toLowerCase().includes(q.trim().toLowerCase()) && !key.includes(normalizeTeamKey(q) ?? '')) continue;
        const slot = byKey.get(key) ?? { spellings: new Map() };
        slot.spellings.set(name, (slot.spellings.get(name) ?? 0) + 1);
        byKey.set(key, slot);
      }
      const teams = [...byKey.values()]
        .map(slot => [...slot.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0])
        .sort((left, right) => left.localeCompare(right, 'en'))
        .slice(0, 20);
      res.json({ data: teams });
    },

    addressRegions: (_req, res) => res.json({ data: listRegionOptions() }),
    addressProvinces: (req, res) => {
      const { regionCode } = z.object({ regionCode: text.max(20) }).parse(req.query);
      res.json({ data: listProvinceOptions(regionCode) });
    },
    addressCities: (req, res) => {
      const { provinceCode } = z.object({ provinceCode: text.max(20) }).parse(req.query);
      res.json({ data: listCityOptions(provinceCode) });
    },
    addressBarangays: (req, res) => {
      const { cityCode } = z.object({ cityCode: text.max(20) }).parse(req.query);
      res.json({ data: listBarangayOptions(cityCode) });
    },

    listDocuments: async (req, res) => {
      const documents = await listPlayerDocuments(models, req.user._id);
      res.json({ data: documents.map(publicDocument) });
    },

    uploadDocument: async (req, res) => {
      if (!req.file) fail(422, 'VALIDATION_ERROR', 'Choose a file to upload');
      const status = req.user.profile?.verificationStatus ?? 'none';
      if ((status === 'pending' || status === 'verified')
        && ['valid_id', 'birth_certificate', 'guardian_id'].includes(req.params.kind)) {
        fail(409, 'DOCUMENT_LOCKED', 'Identity documents are locked after verification. Upload change-request proof instead.');
      }
      const document = await storePlayerDocument({
        models, connection, userId: req.user._id, kind: req.params.kind, file: req.file,
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: req.user._id, targetType: 'user', action: 'document_uploaded',
        reason: req.params.kind,
      });
      res.status(201).json({ data: publicDocument(document) });
    },

    documentUrl: async (req, res) => {
      const document = await models.player_documents.findOne({ userId: req.user._id, kind: req.params.kind });
      if (!document) fail(404, 'NOT_FOUND', 'Document not uploaded yet');
      const { token, expires } = signedDocumentToken(config, {
        userId: req.user._id, documentId: document._id,
      });
      res.json({ data: {
        url: `/api/profile/documents/${document._id}/content?token=${encodeURIComponent(token)}`,
        expiresAt: new Date(expires * 1000),
      } });
    },

    documentContent: async (req, res) => {
      const document = await getPlayerDocument(models, req.user._id, req.params.id);
      if (!document) fail(404, 'NOT_FOUND', 'Document not found');
      if (!sameId(document.userId, req.user._id)) fail(403, 'FORBIDDEN', 'This document belongs to another account');
      if (!verifyDocumentToken(config, { userId: req.user._id, documentId: document._id, token: req.query.token })) {
        fail(403, 'FORBIDDEN', 'This document link is invalid or expired');
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: req.user._id, targetType: 'user', action: 'document_viewed',
        reason: document.kind,
      });
      res.set({
        'Content-Type': document.contentType,
        'Content-Disposition': `inline; filename="${String(document.originalName || document.kind).replace(/["\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
      });
      openDocumentStream(connection, document.fileId).on('error', () => {
        if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document file not found' } });
        else res.destroy();
      }).pipe(res);
    },
  };
}
