import mongoose from 'mongoose';
import { z } from 'zod';
import { fail, sameId } from '../utils/http.js';
import { id, text } from '../validators/common.js';
import { cleanProfileFields, normalizeProfile, findDuplicateProfiles } from '../services/profile.js';
import { isUnder18 } from '../services/age.js';
import { LIVE_ENTRY_STATUSES } from '../services/entries.js';
import { listRegionOptions, listProvinceOptions, listCityOptions, listBarangayOptions, normalizeAddress } from '../services/psgc.js';
import {
  storePlayerDocument, listPlayerDocuments, getPlayerDocument,
  signedDocumentToken, verifyDocumentToken, openDocumentStream,
} from '../services/documents.js';
import { recordActivity } from '../services/activity.js';
import { deletePictureFiles } from '../services/profile-pictures.js';

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function publicDocument(document) {
  return {
    kind: document.kind,
    contentType: document.contentType,
    size: document.size,
    originalName: document.originalName,
    uploadedAt: document.uploadedAt,
  };
}

function managedPlayerView(player) {
  const profile = normalizeProfile(player.profile);
  return {
    id: String(player._id),
    managed: true,
    relationship: player.managedRelationship ?? '',
    consent: player.managedConsent?.accepted === true ? {
      acceptedAt: player.managedConsent.acceptedAt ?? null,
    } : null,
    profile,
    contact: {
      phone: profile.phone ?? '',
      email: profile.contactEmail ?? '',
    },
  };
}

/** Request handlers for the signed-in user's own profile and documents. */
export function createProfileController(models, connection, config) {
  const maxManaged = config.MAX_MANAGED_PLAYERS ?? 10;

  async function ownedManagedPlayer(playerId, userId) {
    const player = await models.users.findOne({
      _id: playerId, managed: true, managedBy: userId, status: 'active',
    }).lean();
    if (!player) fail(404, 'NOT_FOUND', 'Managed player not found');
    return player;
  }

  async function assertNoDuplicate(input, excludeId) {
    const duplicates = await findDuplicateProfiles(models, excludeId ?? new mongoose.Types.ObjectId(), {
      firstName: input.firstName,
      lastName: input.lastName,
      birthdate: input.birthdate,
    });
    if (duplicates.length > 0) {
      fail(409, 'DUPLICATE_PLAYER', 'A player with this name and birthdate already exists. Contact the tournament organizer to link this person to an existing account.');
    }
  }

  function profileFields(input) {
    return {
      firstName: input.firstName,
      lastName: input.lastName,
      suffix: input.suffix ?? '',
      middleInitial: input.middleInitial ?? '',
      birthdate: input.birthdate,
      sex: input.sex,
      address: normalizeAddress(input.address),
      team: input.team ?? '',
      phone: input.phone ?? '',
      contactEmail: input.contactEmail ?? '',
    };
  }

  return {
    getProfile: (req, res) => res.json({ data: {
      id: String(req.user._id), email: req.user.email, roles: req.user.roles,
      profile: normalizeProfile(req.user.profile),
    } }),

    patchProfile: async (req, res) => {
      const { set: cleaned, unset } = cleanProfileFields(req.input);
      const input = { ...req.input, ...cleaned };
      for (const key of unset) delete input[key];
      const $set = {};
      for (const [key, value] of Object.entries(input)) {
        if (key === 'address') $set['profile.address'] = normalizeAddress(value);
        else $set[`profile.${key}`] = value;
      }

      const next = {
        ...normalizeProfile(req.user.profile),
        ...input,
        ...(input.address ? { address: $set['profile.address'] } : {}),
      };
      const duplicates = await findDuplicateProfiles(models, req.user._id, next);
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
      const filter = { 'profile.team': { $nin: [null, ''] } };
      const registrationFilter = { teamName: { $nin: [null, ''] } };
      if (q) {
        const regex = { $regex: escapeRegex(q), $options: 'i' };
        filter['profile.team'] = regex;
        registrationFilter.teamName = regex;
      }
      const [profileTeams, registrationTeams] = await Promise.all([
        models.users.distinct('profile.team', filter),
        models.tournament_registrations.distinct('teamName', registrationFilter),
      ]);
      const teams = [...new Set([...profileTeams, ...registrationTeams].map(name => name.trim()).filter(Boolean))]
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

    // ── Managed players (representative-owned profiles, no login) ───────────

    listManagedPlayers: async (req, res) => {
      const players = await models.users.find({
        managed: true, managedBy: req.user._id, status: 'active',
      }).sort({ 'profile.lastName': 1, 'profile.firstName': 1 }).lean();
      res.json({ data: players.map(managedPlayerView) });
    },

    createManagedPlayer: async (req, res) => {
      if (!req.user.profile?.birthdate || isUnder18(req.user.profile.birthdate)) {
        fail(403, 'FORBIDDEN', 'A representative must be 18 or older with a birthdate on their profile');
      }
      const count = await models.users.countDocuments({ managed: true, managedBy: req.user._id, status: 'active' });
      if (count >= maxManaged) {
        fail(409, 'MANAGED_LIMIT', `You can manage up to ${maxManaged} players`);
      }
      await assertNoDuplicate(req.input, null);
      const playerId = new mongoose.Types.ObjectId();
      const now = new Date();
      const player = await models.users.create({
        _id: playerId,
        email: `managed+${playerId}@players.invalid`,
        roles: ['player'],
        status: 'active',
        managed: true,
        managedBy: req.user._id,
        managedRelationship: req.input.relationship,
        managedConsent: { accepted: true, acceptedAt: now, acceptedBy: req.user._id },
        profile: profileFields(req.input),
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: player._id, targetType: 'user', action: 'managed_player_created',
      });
      res.status(201).json({ data: managedPlayerView(player.toObject()) });
    },

    updateManagedPlayer: async (req, res) => {
      const player = await ownedManagedPlayer(id.parse(req.params.playerId), req.user._id);
      const next = {
        firstName: req.input.firstName ?? player.profile?.firstName,
        lastName: req.input.lastName ?? player.profile?.lastName,
        birthdate: req.input.birthdate ?? player.profile?.birthdate,
      };
      await assertNoDuplicate(next, player._id);
      const $set = {};
      for (const [key, value] of Object.entries(req.input)) {
        if (key === 'relationship') $set.managedRelationship = value;
        else if (key === 'address') $set['profile.address'] = normalizeAddress(value);
        else $set[`profile.${key}`] = value;
      }
      const updated = await models.users.findOneAndUpdate(
        { _id: player._id, managed: true, managedBy: req.user._id, status: 'active' },
        { $set }, { new: true, runValidators: true },
      );
      recordActivity(models, {
        actorId: req.user._id, targetId: player._id, targetType: 'user', action: 'managed_player_updated',
      });
      res.json({ data: managedPlayerView(updated.toObject()) });
    },

    deleteManagedPlayer: async (req, res) => {
      const player = await ownedManagedPlayer(id.parse(req.params.playerId), req.user._id);
      const active = await models.tournament_registrations.countDocuments({
        playerIds: player._id, status: { $in: LIVE_ENTRY_STATUSES },
      });
      if (active > 0) {
        fail(409, 'PLAYER_HAS_ENTRIES', 'This player still has active entries. Withdraw or cancel them before removing the player.');
      }
      await connection.transaction(async session => {
        const previous = await models.users.findOneAndUpdate({ _id: player._id, managedBy: req.user._id },
          { $set: { status: 'deleted' }, $unset: { profilePicture: 1 } }, { session, new: false }).select('+profilePicture');
        await deletePictureFiles(connection, previous?.profilePicture, session);
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: player._id, targetType: 'user', action: 'managed_player_removed',
      });
      res.status(204).end();
    },

    listManagedPlayerDocuments: async (req, res) => {
      const player = await ownedManagedPlayer(id.parse(req.params.playerId), req.user._id);
      const documents = await listPlayerDocuments(models, player._id);
      res.json({ data: documents.map(publicDocument) });
    },

    uploadManagedPlayerDocument: async (req, res) => {
      const player = await ownedManagedPlayer(id.parse(req.params.playerId), req.user._id);
      if (!req.file) fail(422, 'VALIDATION_ERROR', 'Choose a file to upload');
      const document = await storePlayerDocument({
        models, connection, userId: player._id, kind: req.params.kind, file: req.file,
      });
      recordActivity(models, {
        actorId: req.user._id, targetId: player._id, targetType: 'user', action: 'document_uploaded',
        reason: req.params.kind,
      });
      res.status(201).json({ data: publicDocument(document) });
    },

    managedPlayerDocumentUrl: async (req, res) => {
      const player = await ownedManagedPlayer(id.parse(req.params.playerId), req.user._id);
      const document = await models.player_documents.findOne({ userId: player._id, kind: req.params.kind });
      if (!document) fail(404, 'NOT_FOUND', 'Document not uploaded yet');
      const { token, expires } = signedDocumentToken(config, {
        userId: player._id, documentId: document._id,
      });
      res.json({ data: {
        url: `/api/profile/players/${player._id}/documents/${document._id}/content?token=${encodeURIComponent(token)}`,
        expiresAt: new Date(expires * 1000),
      } });
    },

    managedPlayerDocumentContent: async (req, res) => {
      const player = await ownedManagedPlayer(id.parse(req.params.playerId), req.user._id);
      const document = await getPlayerDocument(models, player._id, req.params.id);
      if (!document) fail(404, 'NOT_FOUND', 'Document not found');
      if (!verifyDocumentToken(config, { userId: player._id, documentId: document._id, token: req.query.token })) {
        fail(403, 'FORBIDDEN', 'This document link is invalid or expired');
      }
      recordActivity(models, {
        actorId: req.user._id, targetId: player._id, targetType: 'user', action: 'document_viewed',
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
