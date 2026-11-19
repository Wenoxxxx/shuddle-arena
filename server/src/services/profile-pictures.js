import mongoose from 'mongoose';
import sharp from 'sharp';
import { pipeline } from 'node:stream/promises';
import { fail, isAdmin, sameId } from '../utils/http.js';
import { tournamentAccess } from '../middleware/authorization.js';

const bucketName = 'profile_pictures';
export const pictureBucket = connection => new mongoose.mongo.GridFSBucket(connection.db, { bucketName });
export const pictureLimit = 5 * 1024 * 1024;

/** Both issuing a link and serving it go through this policy. Only owners can change pictures. */
export async function pictureAccess(models, viewer, subjectId, entryId, write = false) {
  const subject = await models.users.findOne({ _id: subjectId, status: { $ne: 'deleted' } })
    .select('managed managedBy +profilePicture').lean();
  if (!subject) fail(404, 'NOT_FOUND', 'Player not found');
  const owner = sameId(subject._id, viewer._id) || (subject.managed && sameId(subject.managedBy, viewer._id));
  if (owner && !entryId) return { subject, audit: false };
  if (!write && isAdmin(viewer)) return { subject, audit: true };
  if (!write && entryId) {
    const entry = await models.tournament_registrations.findOne({
      _id: entryId, playerIds: subjectId,
      $or: [{ partnerId: { $ne: subjectId } }, { partnerStatus: 'accepted' }],
    }).select('tournamentId').lean();
    if (entry) {
      await tournamentAccess(models, viewer, entry.tournamentId);
      return { subject, audit: true };
    }
  }
  fail(403, 'FORBIDDEN', 'This profile picture is outside your account scope');
}

export async function preparePicture(buffer) {
  if (!buffer?.length) fail(422, 'INVALID_PICTURE', 'Choose a JPG, PNG or WebP image');
  if (buffer.length > pictureLimit) fail(413, 'PAYLOAD_TOO_LARGE', 'Choose an image of 5 MB or less');
  const jpeg = buffer.readUInt8(0) === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png = buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const webp = buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (!jpeg && !png && !webp) fail(422, 'INVALID_PICTURE', 'Choose a JPG, PNG or WebP image');
  try {
    const image = sharp(buffer, { failOn: 'warning' });
    const { format } = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error('Unsupported image');
    // Sharp omits source metadata on output. Apply orientation before discarding EXIF.
    const full = await image.rotate().resize(512, 512, { fit: 'cover', position: 'centre' })
      .flatten({ background: '#fff' }).jpeg({ quality: 85 }).toBuffer();
    const thumb = await sharp(full).resize(96, 96).jpeg({ quality: 80 }).toBuffer();
    return { full, thumb };
  } catch {
    fail(422, 'INVALID_PICTURE', 'Choose a readable JPG, PNG or WebP image');
  }
}

/** Remove both GridFS records and their chunks in the same transaction as the pointer change. */
export async function deletePictureFiles(connection, picture, session) {
  if (!picture) return;
  const ids = [picture.full, picture.thumb];
  await connection.db.collection(`${bucketName}.chunks`).deleteMany({ files_id: { $in: ids } }, { session });
  await connection.db.collection(`${bucketName}.files`).deleteMany({ _id: { $in: ids } }, { session });
}

export async function changePicture(models, connection, viewer, subjectId, images) {
  const files = {};
  try {
    if (images) {
      const bucket = pictureBucket(connection);
      for (const [size, bytes] of Object.entries(images)) {
        const upload = bucket.openUploadStream(`${size}.jpg`, { metadata: { subjectId, uploadedBy: viewer._id } });
        files[size] = upload.id;
        await pipeline([bytes], upload);
      }
    }
    await connection.transaction(async session => {
      const previous = await models.users.findOneAndUpdate({
        _id: subjectId, status: { $ne: 'deleted' },
        $or: [{ _id: viewer._id }, { managed: true, managedBy: viewer._id }],
      }, images ? { $set: { profilePicture: files } } : { $unset: { profilePicture: 1 } },
      { session, new: false }).select('+profilePicture').lean();
      if (!previous) fail(403, 'FORBIDDEN', 'You cannot change this profile picture');
      await deletePictureFiles(connection, previous.profilePicture, session);
    });
  } catch (error) {
    if (files.full && !await models.users.exists({ _id: subjectId, 'profilePicture.full': files.full })) {
      await deletePictureFiles(connection, files);
    }
    throw error;
  }
}
