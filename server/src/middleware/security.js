import { rateLimit } from 'express-rate-limit';
import { ApiError } from '../utils/http.js';

export const limit = (windowMs, max, keyFn) => rateLimit({
  windowMs, limit: max, standardHeaders: 'draft-8', legacyHeaders: false,
  ...(keyFn ? { keyGenerator: keyFn } : {}),
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests; try again later' } },
});

/** Reject cross-site writes and non-JSON mutation bodies before parsing them. */
export function requestSecurity(config) {
  return (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.headers.origin && req.headers.origin !== config.CORS_ORIGIN) {
      return next(new ApiError(403, 'FORBIDDEN', 'Request origin is not allowed'));
    }
    if (req.headers['sec-fetch-site'] === 'cross-site') {
      return next(new ApiError(403, 'FORBIDDEN', 'Cross-site writes are not allowed'));
    }
    const pdfUpload = req.is('application/pdf') && req.path === '/api/drive/reports';
    const documentUpload = req.is('multipart/form-data')
      && /^\/api\/(profile\/documents\/[^/]+|profile\/recovery|profile\/pictures\/[a-f\d]{24}|entries\/[a-f\d]{24}\/(payment|guests\/\d+\/documents\/[^/]+)|organizer\/refunds\/[a-f\d]{24}|tournaments\/[a-f\d]{24}\/(poster|payment-qr))$/i.test(req.path);
    if (!req.is('application/json') && !pdfUpload && !documentUpload) {
      return next(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use Content-Type: application/json'));
    }
    next();
  };
}
