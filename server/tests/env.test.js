import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../src/config/env.js';

const VALID_SECRET = 'dev-explicit-session-secret-at-least-32-chars';
const MONGODB_URI = 'mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0';

let warnings;
let originalWarn;

beforeEach(() => {
  warnings = [];
  originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
});

afterEach(() => {
  console.warn = originalWarn;
});

describe('readConfig legacy SU_PIN', () => {
  it('ignores a leftover shared PIN now that each superadmin has their own', () => {
    const config = readConfig({ NODE_ENV: 'test', MONGODB_URI, SESSION_SECRET: VALID_SECRET, SU_PIN: '12', SU_EMAIL: 'x' });
    assert.equal(config.SU_PIN, undefined);
    assert.equal(config.SU_EMAIL, undefined);
  });
});

describe('readConfig CORS_ORIGIN', () => {
  it('drops a trailing slash so it matches the browser Origin header', () => {
    const config = readConfig({ NODE_ENV: 'test', MONGODB_URI, SESSION_SECRET: VALID_SECRET, CORS_ORIGIN: 'https://shuddle.vercel.app/' });
    assert.equal(config.CORS_ORIGIN, 'https://shuddle.vercel.app');
  });
});

describe('readConfig dev fallback', () => {
  it('generates an ephemeral secret when none is configured', () => {
    const config = readConfig({ NODE_ENV: 'test', MONGODB_URI });
    assert.equal(config.SESSION_SECRET.length, 96);
    assert.match(warnings.join('\n'), /ephemeral dev secret/);
  });

  it('replaces the .env.example placeholder instead of crashing', () => {
    const config = readConfig({ NODE_ENV: 'test', MONGODB_URI, SESSION_SECRET: 'replace-with-at-least-32-random-characters' });
    assert.ok(config.SESSION_SECRET.length >= 32);
    assert.ok(!config.SESSION_SECRET.startsWith('replace-'));
  });

  it('keeps an explicit secret untouched and stays quiet about it', () => {
    const config = readConfig({ NODE_ENV: 'test', MONGODB_URI, SESSION_SECRET: VALID_SECRET });
    assert.equal(config.SESSION_SECRET, VALID_SECRET);
    assert.ok(!warnings.join('\n').includes('ephemeral dev secret'));
  });

  it('defaults MONGODB_URI to the local replica set with a warning', () => {
    const config = readConfig({ NODE_ENV: 'test', SESSION_SECRET: VALID_SECRET });
    assert.equal(config.MONGODB_URI, 'mongodb://127.0.0.1:27018/shuddle_arena?replicaSet=rs0');
    assert.match(warnings.join('\n'), /MONGODB_URI unset/);
  });

  it('still refuses a missing secret in production', () => {
    assert.throws(() => readConfig({ NODE_ENV: 'production', MONGODB_URI, COOKIE_SECURE: 'true' }));
  });

  it('still refuses the placeholder secret in production', () => {
    assert.throws(() => readConfig({ NODE_ENV: 'production', MONGODB_URI, COOKIE_SECURE: 'true', SESSION_SECRET: 'replace-with-at-least-32-random-characters' }));
  });
});
