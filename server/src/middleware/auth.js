import { fail } from '../utils/http.js';

export function authentication(models, maxAge) {
  return async (req, _res, next) => {
    if (!req.session.userId || Date.now() - req.session.authenticatedAt >= maxAge) fail(401, 'UNAUTHENTICATED', 'Sign in to continue');
    req.user = await models.users.findOne({ _id: req.session.userId, status: 'active' });
    if (!req.user) fail(401, 'UNAUTHENTICATED', 'Sign in to continue');
    next();
  };
}