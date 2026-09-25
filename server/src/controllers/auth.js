import bcrypt from 'bcrypt';
import { fail } from '../utils/http.js';
import { identity, rotateSession, sessionCall } from '../services/auth.js';

/** Request handlers for auth; dependencies are injected for testing. */
export async function createAuthController(models, config) {
  const dummyHash = await bcrypt.hash('dummy-password-for-timing-only', config.BCRYPT_ROUNDS);

  return {
    postSignup: async (req, res) => {
      const input = req.input;
      const user = await models.users.create({
        email: input.email, passwordHash: await bcrypt.hash(input.password, config.BCRYPT_ROUNDS),
        roles: [input.role], profile: { firstName: input.firstName, lastName: input.lastName }, status: 'active',
      });
      res.status(201).json({ data: await identity(user, models) });
    },
    postLogin: async (req, res) => {
      const user = await models.users.findOne({ email: req.input.email }).select('+passwordHash');
      const valid = await bcrypt.compare(req.input.password, user?.passwordHash ?? dummyHash);
      if (!valid || user?.status !== 'active') fail(401, 'UNAUTHENTICATED', 'Invalid credentials');
      await rotateSession(req, user._id);
      await models.users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
      res.json({ data: await identity(user, models) });
    },
    getMe: async (req, res) => res.json({ data: await identity(req.user, models) }),
    postLogout: async (req, res) => {
      await sessionCall(req.session, 'destroy');
      res.clearCookie(config.COOKIE_SECURE ? '__Host-sid' : 'sid', { path: '/', httpOnly: true, sameSite: 'lax', secure: config.COOKIE_SECURE });
      res.status(204).end();
    },
    postForgotPassword: () => fail(503, 'NOT_CONFIGURED', 'Password recovery is not configured. Contact the arena administrator.')
  };
}
