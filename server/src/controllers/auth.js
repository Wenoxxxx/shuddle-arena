import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { fail } from '../utils/http.js';
import { changePassword, identity, rotateSession, sessionCall } from '../services/auth.js';
import { recordActivity } from '../services/activity.js';
import { googleConfigured, googleSettings, integrationEnabled } from '../services/integrations.js';
import { signupVerification } from '../services/signup-verification.js';

/** Request handlers for auth; dependencies are injected for testing. */
export async function createAuthController(models, config) {
  const verification = signupVerification(models, config);
  const dummyHash = await bcrypt.hash('dummy-password-for-timing-only', config.BCRYPT_ROUNDS);
  const livePendingGoogle = req => {
    const pending = req.session.pendingGoogle;
    if (!pending || pending.expiresAt <= Date.now()) fail(400, 'GOOGLE_EXPIRED', 'Google sign-up expired. Continue with Google again.');
    return pending;
  };
  const googleReady = async () => {
    const { credentials } = await googleSettings(models, config);
    return { credentials, ready: googleConfigured(credentials) && await integrationEnabled(models, 'google_auth') };
  };

  return {
    startGoogle: async (req, res) => {
      const role = req.query.role;
      if (role !== undefined && !['player', 'court_owner'].includes(role)) {
        return res.redirect(`${config.CORS_ORIGIN}/auth/signup?error=google_role`);
      }
      const { credentials, ready } = await googleReady();
      if (!ready) {
        return res.redirect(`${config.CORS_ORIGIN}/auth/${role ? 'signup' : 'login'}?error=google_unavailable`);
      }
      req.session.googleOAuthState = randomBytes(32).toString('hex');
      req.session.googleOAuthRole = role || null;
      await sessionCall(req.session, 'save');
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({ client_id: credentials.clientId, redirect_uri: credentials.redirectUri,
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
      const { credentials, ready } = await googleReady();
      if (!ready) return redirectError('google_unavailable');
      try {
        const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code, client_id: credentials.clientId, client_secret: credentials.clientSecret,
            redirect_uri: credentials.redirectUri, grant_type: 'authorization_code' }),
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
          const existing = await models.users.findOne({ email: profile.email.toLowerCase() });
          if (existing) return redirectError('google_account_exists');
          // A new Google user from login joins the sign-up flow (email code, then password) as a player.
          req.session.pendingGoogle = {
            sub: profile.sub, email: profile.email.toLowerCase(), role: role || 'player',
            firstName: profile.given_name || String(profile.name || '').trim().split(/\s+/)[0] || 'Google',
            lastName: profile.family_name || String(profile.name || '').trim().split(/\s+/).slice(1).join(' ') || 'User',
            expiresAt: Date.now() + 10 * 60 * 1000,
          };
          await sessionCall(req.session, 'save');
          return res.redirect(`${frontend}/auth/signup?google=complete`);
        }
        // Started from sign-up: tell the user the account exists instead of silently signing them in.
        if (role) return redirectError('google_signup_exists');
        if (user.status !== 'active') return redirectError('google_failed');
        await rotateSession(req, user._id);
        await models.users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
        recordActivity(models, { actorId: user._id, targetId: user._id, targetType: 'user', action: 'signed_in' });
        const path = [['superadmin', 'superadmin'], ['court_owner', 'court-owner'], ['staff', 'staff'], ['tournament_organizer', 'organizer'], ['player', 'player']]
          .find(([candidate]) => user.roles.includes(candidate))?.[1];
        return res.redirect(`${frontend}/${path || 'auth/login'}/dashboard`);
      } catch {
        return redirectError('google_failed');
      }
    },
    getPendingGoogle: async (req, res) => {
      const pending = req.session.pendingGoogle;
      if (!pending || pending.expiresAt <= Date.now()) return res.json({ data: null });
      res.json({ data: { email: pending.email, role: pending.role, codeRequired: !pending.codeVerified && await verification.enabled() } });
    },
    requestGoogleCode: async (req, res) => res.json({ data: await verification.requestCode(livePendingGoogle(req).email) }),
    /** A correct code marks the pending Google sign-up as verified; only then may it set a password. */
    verifyGoogleCode: async (req, res) => {
      const pending = livePendingGoogle(req);
      await verification.consume(pending.email, req.input.code);
      pending.codeVerified = true;
      await sessionCall(req.session, 'save');
      res.json({ data: { verified: true } });
    },
    completeGoogle: async (req, res) => {
      if (!(await googleReady()).ready) fail(503, 'GOOGLE_DISABLED', 'Google sign-in is unavailable.');
      const pending = livePendingGoogle(req);
      if (!pending.codeVerified && await verification.enabled()) fail(400, 'CODE_REQUIRED', 'Enter the 6-digit code we emailed you.');
      if (await models.users.findOne({ $or: [{ googleId: pending.sub }, { email: pending.email }] })) {
        fail(409, 'ACCOUNT_EXISTS', 'This account already exists. Sign in instead.');
      }
      const user = await models.users.create({ email: pending.email, googleId: pending.sub,
        passwordHash: await bcrypt.hash(req.input.password, config.BCRYPT_ROUNDS), passwordSetAt: new Date(),
        roles: [req.input.role], profile: { firstName: pending.firstName, lastName: pending.lastName,
          ...(req.input.suffix && { suffix: req.input.suffix }) }, status: 'active', emailVerifiedAt: new Date(),
        ...(req.input.termsVersion ? { terms: { version: req.input.termsVersion, acceptedAt: new Date() } } : {}) });
      await rotateSession(req, user._id);
      await models.users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
      recordActivity(models, { actorId: user._id, targetId: user._id, targetType: 'user', action: 'signed_up' });
      res.status(201).json({ data: await identity(user, models) });
    },
    // Signup already answers 409 for a taken email, so this check exposes nothing new; the route rate-limits it.
    checkEmail: async (req, res) => {
      res.json({ data: { available: !(await models.users.exists({ email: req.input.email })) } });
    },
    requestSignupCode: async (req, res) => res.json({ data: await verification.requestCode(req.input.email) }),
    postSignup: async (req, res) => {
      const input = req.input;
      if (await models.users.exists({ email: input.email })) fail(409, 'CONFLICT', 'An account with this email already exists.');
      const verified = await verification.consume(input.email, input.code);
      const user = await models.users.create({
        email: input.email, passwordHash: await bcrypt.hash(input.password, config.BCRYPT_ROUNDS),
        roles: [input.role], profile: { firstName: input.firstName, lastName: input.lastName, ...(input.suffix && { suffix: input.suffix }) }, status: 'active',
        ...(verified ? { emailVerifiedAt: new Date() } : {}),
        // Keep the accepted Terms version and when it was accepted as proof of consent.
        ...(input.termsVersion ? { terms: { version: input.termsVersion, acceptedAt: new Date() } } : {}),
      });
      recordActivity(models, { actorId: user._id, targetId: user._id, targetType: 'user', action: 'signed_up' });
      res.status(201).json({ data: await identity(user, models) });
    },
    postLogin: async (req, res) => {
      const user = await models.users.findOne({ email: req.input.email }).select('+passwordHash');
      const valid = await bcrypt.compare(req.input.password, user?.passwordHash ?? dummyHash);
      if (!valid || user?.status !== 'active') fail(401, 'UNAUTHENTICATED', 'Invalid credentials');
      await rotateSession(req, user._id);
      await models.users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
      recordActivity(models, { actorId: user._id, targetId: user._id, targetType: 'user', action: 'signed_in' });
      res.json({ data: await identity(user, models) });
    },
    getMe: async (req, res) => res.json({ data: await identity(req.user, models) }),
    /** Email a code so a Google-only account can set its first password. */
    requestPasswordCode: async (req, res) => {
      if (await models.users.exists({ _id: req.user._id, passwordHash: { $type: 'string' } })) {
        fail(409, 'PASSWORD_SET', 'Your account already has a password. Enter it to change it.');
      }
      res.json({ data: await verification.requestCode(req.user.email, { existingAccount: true }) });
    },
    postChangePassword: async (req, res) => {
      await changePassword(models, req, req.input, config.BCRYPT_ROUNDS, verification);
      recordActivity(models, { actorId: req.user._id, targetId: req.user._id, targetType: 'user', action: 'password_changed' });
      res.json({ data: { updated: true } });
    },
    postLogout: async (req, res) => {
      await sessionCall(req.session, 'destroy');
      res.clearCookie(config.COOKIE_SECURE ? '__Host-sid' : 'sid', { path: '/', httpOnly: true, sameSite: 'lax', secure: config.COOKIE_SECURE });
      res.status(204).end();
    },
  };
}
