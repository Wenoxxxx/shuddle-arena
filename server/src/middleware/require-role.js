import { fail, isAdmin } from '../utils/http.js';

export function roles(...allowed) {
  return (req, _res, next) => {
    if (!req.user.roles.some(role => allowed.includes(role)) && !isAdmin(req.user)) {
      fail(403, 'FORBIDDEN', 'This account cannot perform that action');
    }
    next();
  };
}
