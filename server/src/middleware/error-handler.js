import { z } from 'zod';
import { ApiError } from '../utils/http.js';

export function errorHandler(error, _req, res, _next) {
  if (error instanceof z.ZodError) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: error.issues.map(({ path, message }) => ({ path, message })) } });
  }
  if (error.code === 11000) return res.status(409).json({ error: { code: 'CONFLICT', message: 'This record already exists' } });
  if (['ValidationError', 'CastError', 'StrictModeError'].includes(error.name) || error.code === 121) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Data does not match the database schema' } });
  }
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Malformed JSON' } });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'JSON body exceeds 100kb' } });
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'The selected file is too large' } });
  if (['LIMIT_UNEXPECTED_FILE', 'LIMIT_FILE_COUNT'].includes(error.code)) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Upload one file under the "file" field' } });
  const status = error instanceof ApiError ? error.status : 500;
  if (status === 500) console.error('API failure:', error.name, error.code ?? 'unknown');
  res.status(status).json({ error: {
    code: error instanceof ApiError ? error.code : 'INTERNAL_ERROR',
    message: status === 500 ? 'The request could not be completed' : error.message,
    ...(error instanceof ApiError && error.details ? { details: error.details } : {}),
  } });
}
