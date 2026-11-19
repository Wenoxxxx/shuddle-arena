import mongoose from 'mongoose';
import { fail } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';
import { signedManagerDocumentToken, verifyManagerDocumentToken } from './documents.js';
import { recordActivity } from './activity.js';

function openGuestDocumentStream(connection, fileId) {
  return bucket(connection).openDownloadStream(fileId);
}

const BUCKET_NAME = 'guest_documents';
const bucket = connection => new mongoose.mongo.GridFSBucket(connection.db, { bucketName: BUCKET_NAME });

function streamUpload(target, buffer) {
  return new Promise((resolve, reject) => {
    target.end(buffer, error => error ? reject(error) : resolve());
  });
}

async function removeStoredFile(connection, fileId) {
  if (!fileId) return;
  try {
    await bucket(connection).delete(fileId);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

/** Tournament-scoped guest documents: only the entry's managers and the Super Admin may view them. */
export async function storeGuestDocument({ models, connection, entry, guestIndex, kind, file }) {
  const existing = await models.guest_documents.findOne({ entryId: entry._id, guestIndex, kind });
  if (existing) {
    await removeStoredFile(connection, existing.fileId);
    await models.guest_documents.deleteOne({ _id: existing._id });
  }
  const upload = bucket(connection).openUploadStream(file.originalname || kind, {
    metadata: { entryId: String(entry._id), tournamentId: String(entry.tournamentId), guestIndex, kind },
  });
  await streamUpload(upload, file.buffer);
  return models.guest_documents.create({
    entryId: entry._id, tournamentId: entry.tournamentId, guestIndex, kind,
    fileId: upload.id, contentType: file.mimetype, size: file.size,
    originalName: file.originalname || '', uploadedAt: new Date(),
  });
}

export function listGuestDocuments(models, entryId, guestIndex) {
  const filter = { entryId };
  if (guestIndex !== undefined) filter.guestIndex = guestIndex;
  return models.guest_documents.find(filter).sort({ guestIndex: 1, kind: 1 }).lean();
}

export function guestDocumentSummary(document) {
  return {
    id: String(document._id),
    guestIndex: document.guestIndex,
    kind: document.kind,
    contentType: document.contentType,
    size: document.size,
    originalName: document.originalName ?? '',
    uploadedAt: document.uploadedAt,
  };
}

/** Managers of the entry's tournament and Super Admins may open guest documents; views are logged. */
export async function assertGuestDocumentScope(models, viewer, entry) {
  if (viewer.roles?.includes('superadmin')) return { audit: true };
  await tournamentAccess(models, viewer, entry.tournamentId);
  return { audit: true };
}

export async function guestDocumentUrl({ models, config, viewer, entry, document }) {
  await assertGuestDocumentScope(models, viewer, entry);
  const { token, expires } = signedManagerDocumentToken(config, { managerId: viewer._id, documentId: document._id });
  recordActivity(models, {
    actorId: viewer._id, targetId: entry._id, targetType: 'registration',
    action: 'document_viewed', reason: `guest ${document.guestIndex} ${document.kind} link issued`,
  });
  return {
    url: `/api/guest-documents/${document._id}/content?token=${encodeURIComponent(token)}`,
    expiresAt: new Date(expires * 1000),
  };
}

export async function guestDocumentContent({ models, connection, config, viewer, documentId, token, res }) {
  const document = await models.guest_documents.findById(documentId).lean();
  if (!document) fail(404, 'NOT_FOUND', 'Guest document not found');
  const entry = await models.tournament_registrations.findById(document.entryId).select('tournamentId').lean();
  if (!entry) fail(404, 'NOT_FOUND', 'Entry not found');
  await assertGuestDocumentScope(models, viewer, entry);
  if (!verifyManagerDocumentToken(config, { managerId: viewer._id, documentId: document._id, token })) {
    fail(403, 'FORBIDDEN', 'This document link is invalid or expired');
  }
  recordActivity(models, {
    actorId: viewer._id, targetId: entry._id, targetType: 'registration',
    action: 'document_viewed', reason: `guest ${document.guestIndex} ${document.kind}`,
  });
  res.set({
    'Content-Type': document.contentType,
    'Content-Disposition': `inline; filename="${String(document.originalName || document.kind).replace(/["\r\n]/g, '')}"`,
    'Cache-Control': 'private, no-store',
  });
  openGuestDocumentStream(connection, document.fileId).on('error', () => {
    if (!res.headersSent) res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Document file not found' } });
    else res.destroy();
  }).pipe(res);
}

/** Delete guest documents (files + rows) for tournaments completed past the retention window. */
export async function runGuestRetentionJobs({ models, connection, config, now = new Date() }) {
  const days = config?.GUEST_DOCUMENT_RETENTION_DAYS ?? 30;
  const cutoff = new Date(now.getTime() - days * 86400000);
  const tournaments = await models.tournaments.find({ status: 'completed', completedAt: { $lte: cutoff } }).select('_id').lean();
  if (!tournaments.length) return { documents: 0, files: 0 };
  const tournamentIds = tournaments.map(tournament => tournament._id);
  const documents = await models.guest_documents.find({ tournamentId: { $in: tournamentIds } }).select('fileId').lean();
  let files = 0;
  for (const document of documents) {
    try {
      await bucket(connection).delete(document.fileId);
      files += 1;
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  const deleted = documents.length
    ? (await models.guest_documents.deleteMany({ _id: { $in: documents.map(document => document._id) } })).deletedCount
    : 0;
  return { documents: deleted ?? 0, files };
}
