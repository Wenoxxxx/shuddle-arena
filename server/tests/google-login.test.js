import assert from 'node:assert/strict';
import test from 'node:test';
import { createAuthController } from '../src/controllers/auth.js';

test('an unknown Google account starts email verification and password creation from login or signup', async t => {
  const config = {
    CORS_ORIGIN: 'http://localhost:5173', BCRYPT_ROUNDS: 4,
    GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', GOOGLE_REDIRECT_URI: 'http://localhost/callback',
  };
  const models = {
    integration_settings: { findOne: () => ({ lean: async () => null }) },
    users: { findOne: async () => null },
  };
  const controller = await createAuthController(models, config);
  t.mock.method(globalThis, 'fetch', async url => Response.json(url.endsWith('/token')
    ? { access_token: 'token' } : { sub: 'subject', email: 'new@example.org', email_verified: true }));

  for (const role of [null, 'player']) {
    const session = { googleOAuthState: 'state', googleOAuthRole: role, save: done => done() };
    const req = { query: { state: 'state', code: 'code' }, session };
    const redirect = await controller.finishGoogle(req, { redirect: url => url });
    assert.equal(redirect, `${config.CORS_ORIGIN}/auth/signup?google=complete`);
    assert.equal(session.pendingGoogle.role, role || 'player');
  }
});
