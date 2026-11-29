import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { pipeline } from 'node:stream/promises';
import { id } from '../validators/common.js';
import { fail } from '../utils/http.js';
import { signedDocumentToken, verifyDocumentToken } from '../services/documents.js';
import { changePicture, pictureAccess, pictureBucket, pictureLimit, preparePicture } from '../services/profile-pictures.js';

const query = z.object({ size: z.enum(['full', 'thumb']).default('thumb'), entryId: id.optional() });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: pictureLimit + 1, files: 1 } });

export function pictureRouter(models, connection, config, auth) {
  const router = Router();
  const base = '/profile/pictures/:subjectId';
  async function authorize(req, _res, next) {
    const subjectId = id.parse(req.params.subjectId);
    const { size, entryId } = query.parse(req.query);
    const { subject, audit } = await pictureAccess(models, req.user, subjectId, entryId, req.method !== 'GET');
    const fileId = subject.profilePicture?.[size];
    const audience = `picture:${req.user._id}:${subjectId}:${entryId ?? ''}:${size}`;
    req.picture = { subjectId, size, entryId, audit, fileId, claims: { userId: audience, documentId: fileId } };
    next();
  }
  router.post(base, auth, authorize, upload.single('file'), async (req, res) => {
    await changePicture(models, connection, req.user, req.picture.subjectId, await preparePicture(req.file?.buffer));
    res.json({ data: { hasPicture: true } });
  });
  router.delete(base, auth, authorize, async (req, res) => {
    await changePicture(models, connection, req.user, req.picture.subjectId, null);
    res.json({ data: { hasPicture: false } });
  });
  router.get(`${base}/url`, auth, authorize, (req, res) => {
    const { subjectId, size, entryId, fileId, claims } = req.picture;
    res.set('Cache-Control', 'private, no-store');
    if (!fileId) return res.json({ data: null });
    const { token, expires } = signedDocumentToken(config, { ...claims, ttlSeconds: Math.min(config.DOCUMENT_URL_TTL_SECONDS ?? 300, 300) });
    const params = new URLSearchParams({ size, ...(entryId && { entryId }), token });
    res.json({ data: { path: `/profile/pictures/${subjectId}/content?${params}`, expiresAt: new Date(expires * 1000) } });
  });
  router.get(`${base}/content`, auth, authorize, async (req, res) => {
    const { fileId, audit, claims, subjectId, entryId, size } = req.picture;
    if (!fileId || !verifyDocumentToken(config, { ...claims, token: req.query.token })) {
      fail(403, 'FORBIDDEN', 'This picture link is invalid or expired');
    }
    // Thumbnails only fill list rows, so only a full-size read is worth an audit row.
    if (audit && size === 'full') await models.admin_audit.create({
      actorId: req.user._id, targetId: subjectId, targetType: 'user', action: 'profile_picture_viewed',
      reason: entryId ? `Registration review ${entryId}` : 'Super Admin profile picture view', before: '', after: '',
    });
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    await pipeline(pictureBucket(connection).openDownloadStream(fileId), res);
  });
  return router;
}
