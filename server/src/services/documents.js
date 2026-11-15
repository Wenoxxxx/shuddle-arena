import { createHmac, timingSafeEqual } from 'node:crypto';
import mongoose from 'mongoose';

export const ALLOWED_DOCUMENT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']);

const BUCKET_NAME = 'player_documents';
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

export async function storePlayerDocument({ models, connection, userId, kind, file }) {
  const existing = await models.player_documents.findOne({ userId, kind });
  if (existing) {
    await removeStoredFile(connection, existing.fileId);
    await models.player_documents.deleteOne({ _id: existing._id });
  }

  const upload = bucket(connection).openUploadStream(file.originalname || kind, {
    metadata: { userId: String(userId), kind },
  });
  await streamUpload(upload, file.buffer);

  return models.player_documents.create({
    userId, kind, fileId: upload.id,
    contentType: file.mimetype, size: file.size,
    originalName: file.originalname || '', uploadedAt: new Date(),
  });
}

export function listPlayerDocuments(models, userId) {
  return models.player_documents.find({ userId }).sort({ kind: 1 }).lean();
}

export function getPlayerDocument(models, userId, documentId) {
  return models.player_documents.findOne({ _id: documentId, userId });
}

export function signedDocumentToken(config, { userId, documentId, ttlSeconds }) {
  const expires = Math.floor(Date.now() / 1000) + (ttlSeconds ?? config.DOCUMENT_URL_TTL_SECONDS ?? 300);
  const signature = createHmac('sha256', config.SESSION_SECRET)
    .update(`${userId}.${documentId}.${expires}`)
    .digest('base64url');
  return { expires, token: `${expires}.${signature}` };
}

export function verifyDocumentToken(config, { userId, documentId, token }) {
  const [rawExpires, signature] = String(token ?? '').split('.');
  const expires = Number(rawExpires);
  if (!Number.isInteger(expires) || expires * 1000 < Date.now() || !signature) return false;
  const expected = createHmac('sha256', config.SESSION_SECRET)
    .update(`${userId}.${documentId}.${expires}`)
    .digest('base64url');
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Manager links are audience-separated so owner links and review links cannot be swapped. */
export function signedManagerDocumentToken(config, { managerId, documentId, ttlSeconds }) {
  const expires = Math.floor(Date.now() / 1000) + (ttlSeconds ?? config.DOCUMENT_URL_TTL_SECONDS ?? 300);
  const signature = createHmac('sha256', config.SESSION_SECRET)
    .update(`manager.${managerId}.${documentId}.${expires}`)
    .digest('base64url');
  return { expires, token: `${expires}.${signature}` };
}

export function verifyManagerDocumentToken(config, { managerId, documentId, token }) {
  const [rawExpires, signature] = String(token ?? '').split('.');
  const expires = Number(rawExpires);
  if (!Number.isInteger(expires) || expires * 1000 < Date.now() || !signature) return false;
  const expected = createHmac('sha256', config.SESSION_SECRET)
    .update(`manager.${managerId}.${documentId}.${expires}`)
    .digest('base64url');
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function openDocumentStream(connection, fileId) {
  return bucket(connection).openDownloadStream(fileId);
}
