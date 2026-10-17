import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { fail } from '../utils/http.js';
import { identity, rotateSession, sessionCall } from '../services/auth.js';

/** Request handlers for auth; dependencies are injected for testing. */
export async function createAuthController(models, config) {
  const dummyHash = await bcrypt.hash('dummy-password-for-timing-only', config.BCRYPT_ROUNDS);

  return {
    startGoogle: async (req, res) => {
      const role = req.query.role;
      if (role !== undefined && !['player', 'court_owner'].includes(role)) {
        return res.redirect(`${config.CORS_ORIGIN}/auth/signup?error=google_role`);
      }
      if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) {
        return res.redirect(`${config.CORS_ORIGIN}/auth/${role ? 'signup' : 'login'}?error=google_unavailable`);
      }
      req.session.googleOAuthState = randomBytes(32).toString('hex');
      req.session.googleOAuthRole = role || null;
      await sessionCall(req.session, 'save');
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({ client_id: config.GOOGLE_CLIENT_ID, redirect_uri: config.GOOGLE_REDIRECT_URI,
        response_type: 'code', scope: 'openid email profile', state: req.session.googleOAuthState, prompt: 'select_account' });
      res.redirect(url.toString());
    },
    finishGoogle: async (req, res) => {
      const frontend = config.CORS_ORIGIN;
      const { code, state, error } = req.query;
      const expectedState = req.session.googleOAuthState;
      const role = req.session.googleOAuthRole;
      const redirectError = error => res.redirect(`${frontend}/auth/${role ? 'signup' : 'login'}?error=${error}`);
      delete req.session.googleOAuthState;
      delete req.session.googleOAuthRole;
      delete req.session.pendingGoogle;
      await sessionCall(req.session, 'save');
      if (error || !code || !state || !expectedState || state !== expectedState) return redirectError('google_failed');
      try {
        const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code, client_id: config.GOOGLE_CLIENT_ID, client_secret: config.GOOGLE_CLIENT_SECRET,
            redirect_uri: config.GOOGLE_REDIRECT_URI, grant_type: 'authorization_code' }),
          signal: AbortSignal.timeout(10000),
        });
        if (!tokenResponse.ok) return redirectError('google_failed');
        const { access_token: accessToken } = await tokenResponse.json();
        if (!accessToken) return redirectError('google_failed');
        const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000),
        });
        if (!profileResponse.ok) return redirectError('google_failed');
        const profile = await profileResponse.json();
        if (!profile.sub || !profile.email || profile.email_verified !== true) return redirectError('google_failed');
        let user = await models.users.findOne({ googleId: profile.sub });
        if (!user) {
          if (role !== null) {
            if (!['player', 'court_owner'].includes(role)) return redirectError('google_failed');
            const existing = await models.users.findOne({ email: profile.email.toLowerCase() });
            if (existing) return redirectError('google_account_exists');
            const [firstName = '', ...lastParts] = String(profile.name || '').trim().split(/\s+/);
            user = await models.users.create({ email: profile.email.toLowerCase(), googleId: profile.sub,
              passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), config.BCRYPT_ROUNDS),
              roles: [role], profile: { firstName: profile.given_name || firstName || 'Google', lastName: profile.family_name || lastParts.join(' ') || 'User', ...(profile.picture ? { avatarUrl: profile.picture } : {}) },
              status: 'active', emailVerifiedAt: new Date() });
          } else {
            const existing = await models.users.findOne({ email: profile.email.toLowerCase() });
            if (existing) return redirectError('google_account_exists');
            req.session.pendingGoogle = {
              sub: profile.sub, email: profile.email.toLowerCase(),
              firstName: profile.given_name || String(profile.name || '').trim().split(/\s+/)[0] || 'Google',
              lastName: profile.family_name || String(profile.name || '').trim().split(/\s+/).slice(1).join(' ') || 'User',
              picture: profile.picture || '', expiresAt: Date.now() + 10 * 60 * 1000,
            };
            await sessionCall(req.session, 'save');
            return res.redirect(`${frontend}/auth/signup?google=complete`);
          }
        }
        if (user.status !== 'active') return redirectError('google_failed');
        await rotateSession(req, user._id);
        await models.users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
        const path = [['superadmin', 'superadmin'], ['court_owner', 'court-owner'], ['staff', 'staff'], ['tournament_organizer', 'organizer'], ['player', 'player']]
          .find(([candidate]) => user.roles.includes(candidate))?.[1];
        return res.redirect(`${frontend}/${path || 'auth/login'}/dashboard`);
      } catch {
        return redirectError('google_failed');
      }
    },
    getPendingGoogle: (req, res) => {
      const pending = req.session.pendingGoogle;
      res.json({ data: pending && pending.expiresAt > Date.now() ? { email: pending.email } : null });
    },
    completeGoogle: async (req, res) => {
      const pending = req.session.pendingGoogle;
      if (!pending || pending.expiresAt <= Date.now()) fail(400, 'GOOGLE_EXPIRED', 'Google sign-up expired. Continue with Google again.');
      if (await models.users.findOne({ $or: [{ googleId: pending.sub }, { email: pending.email }] })) {
        fail(409, 'ACCOUNT_EXISTS', 'This account already exists. Sign in instead.');
      }
      const user = await models.users.create({ email: pending.email, googleId: pending.sub,
        passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), config.BCRYPT_ROUNDS),
        roles: [req.input.role], profile: { firstName: pending.firstName, lastName: pending.lastName,
          ...(pending.picture ? { avatarUrl: pending.picture } : {}) }, status: 'active', emailVerifiedAt: new Date() });
      await rotateSession(req, user._id);
      await models.users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
      res.status(201).json({ data: await identity(user, models) });
    },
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
