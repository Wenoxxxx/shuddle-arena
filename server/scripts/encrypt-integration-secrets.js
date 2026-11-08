import { readConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { encryptIntegrationSecret, isEncryptedIntegrationSecret } from '../src/security/integration-secrets.js';

const secretFields = [
  'googleClientSecret',
  'resendApiKey',
  'recaptchaSecretKey',
  'calcomApiKey',
];
const config = readConfig();
const connection = await connectDatabase(config.MONGODB_URI);

try {
  const collection = connection.db.collection('integration_settings');
  let migrated = 0;
  for await (const setting of collection.find({}, { projection: Object.fromEntries(secretFields.map(field => [field, 1])) })) {
    const updates = {};
    for (const field of secretFields) {
      const value = setting[field];
      if (typeof value === 'string' && value && !isEncryptedIntegrationSecret(value)) {
        updates[field] = encryptIntegrationSecret(value, config, setting.key, field);
      }
    }
    if (Object.keys(updates).length) {
      await collection.updateOne({ _id: setting._id }, { $set: updates });
      migrated += Object.keys(updates).length;
    }
  }
  console.log(`Encrypted ${migrated} legacy integration secret(s).`);
} finally {
  await connection.close();
}
