import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { fail } from '../utils/http.js';

const PREFIX = 'enc:v1:';

function keyFromConfig(config) {
  const hex = config.CONFIG_ENCRYPTION_KEY_HEX;
  if (typeof hex !== 'string' || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    fail(503, 'INTEGRATION_SECRET_ENCRYPTION_UNAVAILABLE',
      'Set CONFIG_ENCRYPTION_KEY_HEX on the server before saving custom integration secrets.');
  }
  return Buffer.from(hex, 'hex');
}

function additionalData(provider, field) {
  return Buffer.from(`shuddle-arena:${provider}:${field}`, 'utf8');
}

export function isEncryptedIntegrationSecret(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptIntegrationSecret(value, config, provider, field) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFromConfig(config), iv);
  cipher.setAAD(additionalData(provider, field));
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function decryptIntegrationSecret(value, config, provider, field) {
  if (!isEncryptedIntegrationSecret(value)) return value;

  const parts = value.slice(PREFIX.length).split('.');
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new Error('Stored integration credential has an invalid encrypted format');
  }

  const [iv, tag, ciphertext] = parts.map(part => Buffer.from(part, 'base64url'));
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Stored integration credential has an invalid encrypted format');
  }

  try {
    const decipher = createDecipheriv('aes-256-gcm', keyFromConfig(config), iv);
    decipher.setAAD(additionalData(provider, field));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch (error) {
    if (error?.status) throw error;
    throw new Error('Stored integration credential could not be decrypted', { cause: error });
  }
}
