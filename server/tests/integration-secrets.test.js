import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { decryptIntegrationSecret, encryptIntegrationSecret } from '../src/security/integration-secrets.js';

const config = { CONFIG_ENCRYPTION_KEY_HEX: '0123456789abcdef'.repeat(4) };

describe('integration secret encryption', () => {
  it('round-trips values with AES-256-GCM and binds ciphertext to its integration field', () => {
    const encrypted = encryptIntegrationSecret('provider-secret', config, 'resend', 'resendApiKey');
    assert.match(encrypted, /^enc:v1:/);
    assert.notEqual(encrypted, 'provider-secret');
    assert.equal(decryptIntegrationSecret(encrypted, config, 'resend', 'resendApiKey'), 'provider-secret');
    assert.throws(() => decryptIntegrationSecret(encrypted, config, 'calcom', 'calcomApiKey'),
      /could not be decrypted/);
  });

  it('keeps legacy plaintext readable during migration and rejects encrypted values without a key', () => {
    assert.equal(decryptIntegrationSecret('legacy-secret', {}, 'resend', 'resendApiKey'), 'legacy-secret');
    const encrypted = encryptIntegrationSecret('provider-secret', config, 'resend', 'resendApiKey');
    assert.throws(() => decryptIntegrationSecret(encrypted, {}, 'resend', 'resendApiKey'),
      /CONFIG_ENCRYPTION_KEY_HEX/);
  });
});
