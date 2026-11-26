import mongoose from 'mongoose';

/** Private GridFS bucket for tournament images (posters, GCash QR codes). */
const BUCKET_NAME = 'tournament_media';
const bucket = connection => new mongoose.mongo.GridFSBucket(connection.db, { bucketName: BUCKET_NAME });

export const ALLOWED_TOURNAMENT_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const TOURNAMENT_IMAGE_LIMIT = 5 * 1024 * 1024;

function isImageBuffer(buffer, mimetype) {
  if (!buffer?.length) return false;
  const jpeg = buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png = buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const webp = buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (mimetype === 'image/jpeg') return jpeg;
  if (mimetype === 'image/png') return png;
  if (mimetype === 'image/webp') return webp;
  return false;
}

export async function storeTournamentImage({ connection, file, tournamentId, kind }) {
  if (!ALLOWED_TOURNAMENT_IMAGE_MIMES.has(file.mimetype)) {
    const error = new Error('Choose a JPG, PNG or WebP image');
    error.code = 'INVALID_IMAGE';
    throw error;
  }
  if (!isImageBuffer(file.buffer, file.mimetype)) {
    const error = new Error('Choose a readable JPG, PNG or WebP image');
    error.code = 'INVALID_IMAGE';
    throw error;
  }
  const upload = bucket(connection).openUploadStream(file.originalname || kind, {
    metadata: { tournamentId: String(tournamentId), kind },
  });
  await new Promise((resolve, reject) => {
    upload.end(file.buffer, error => error ? reject(error) : resolve());
  });
  return {
    fileId: upload.id,
    contentType: file.mimetype,
    size: file.size,
    originalName: file.originalname || '',
    uploadedAt: new Date(),
  };
}

export async function removeTournamentImage(connection, fileId) {
  if (!fileId) return;
  try {
    await bucket(connection).delete(fileId);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

export function openTournamentMediaStream(connection, fileId) {
  return bucket(connection).openDownloadStream(fileId);
}
