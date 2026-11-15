import mongoose from 'mongoose';

/** Private GridFS bucket for tournament payment proofs; never exposed as a public URL. */
const BUCKET_NAME = 'payment_proofs';
const bucket = connection => new mongoose.mongo.GridFSBucket(connection.db, { bucketName: BUCKET_NAME });

export async function storePaymentProof({ connection, file }) {
  const upload = bucket(connection).openUploadStream(file.originalname || 'payment-proof', {
    metadata: { source: 'tournament_payment' },
  });
  await new Promise((resolve, reject) => {
    upload.end(file.buffer, error => error ? reject(error) : resolve());
  });
  return {
    fileId: upload.id,
    contentType: file.mimetype,
    size: file.size,
    originalName: file.originalname || '',
  };
}

/** Remove a stored proof whose submission did not complete. */
export async function removePaymentProof(connection, fileId) {
  if (!fileId) return;
  try {
    await bucket(connection).delete(fileId);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

export function openPaymentProofStream(connection, fileId) {
  return bucket(connection).openDownloadStream(fileId);
}
