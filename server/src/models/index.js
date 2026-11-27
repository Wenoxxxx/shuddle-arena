import mongoose from 'mongoose';
import databaseSchema from '../../../db/dbschema.js';

const { collections, indexes } = databaseSchema;

function fieldSchema(definition, required = false) {
  const types = [].concat(definition.bsonType ?? 'string');
  let type;
  if (types.includes('object')) {
    type = new mongoose.Schema(objectSchema(definition), { _id: false, strict: 'throw' });
  } else if (types.includes('array')) {
    type = [fieldSchema(definition.items)];
  } else if (types.includes('objectId')) type = mongoose.Schema.Types.ObjectId;
  else if (types.includes('date')) type = Date;
  else if (types.includes('bool')) type = Boolean;
  else if (types.some(value => ['double', 'int', 'decimal'].includes(value))) type = Number;
  else type = String;
  const options = { type, required };
  if (definition.enum) options.enum = definition.enum;
  if (definition.minimum !== undefined) options.min = definition.minimum;
  if (definition.maximum !== undefined) options.max = definition.maximum;
  if (definition.default !== undefined) options.default = definition.default;
  if (types.includes('array')) {
    options.default = undefined;
    if (definition.minItems) options.validate = value => value.length >= definition.minItems;
  }
  if (types.includes('int') && !types.includes('double')) {
    options.validate = value => value == null || Number.isInteger(value);
  }
  return options;
}

function objectSchema(definition) {
  return Object.fromEntries(Object.entries(definition.properties).map(([name, field]) => [
    name, fieldSchema(field, definition.required?.includes(name)),
  ]));
}

/** Build every domain model directly from db/dbschema.js, avoiding a second schema copy. */
export function createModels(connection) {
  return Object.fromEntries(Object.entries(collections).map(([name, definition]) => {
    const fields = objectSchema(definition);
    // Mongoose validates required paths before its save-time timestamp hook.
    for (const timestamp of ['createdAt', 'updatedAt']) {
      if (fields[timestamp]) fields[timestamp].default = Date.now;
    }
    const schema = new mongoose.Schema(fields, {
      collection: name, strict: 'throw', versionKey: false, autoCreate: false,
      timestamps: {
        createdAt: definition.properties.createdAt ? 'createdAt' : false,
        updatedAt: definition.properties.updatedAt ? 'updatedAt' : false,
      },
    });
    for (const index of indexes.filter(index => index.collection === name)) schema.index(index.keys, index.options);
    if (name === 'users') {
      schema.path('passwordHash').select(false);
      schema.path('adminPin').select(false);
      schema.path('profilePicture').select(false);
      schema.path('profile.avatarUrl').select(false);
      schema.path('profile.idStatus').default('unverified');
      schema.path('profile.duplicateFlag').default(false);
      schema.path('profile.verificationStatus').default('none');
    }
    return [name, connection.model(name, schema)];
  }));
}

/** Apply validators and indexes without deleting any documents. Requires DB administration privileges. */
export async function setupDatabase(connection) {
  const existing = new Set((await connection.db.listCollections().toArray()).map(item => item.name));
  for (const [name, definition] of Object.entries(collections)) {
    const options = {
      validator: { $jsonSchema: { bsonType: 'object', ...definition } },
      validationLevel: 'strict', validationAction: 'error',
    };
    if (existing.has(name)) await connection.db.command({ collMod: name, ...options });
    else await connection.db.createCollection(name, options);
  }
  const blockCollection = connection.db.collection('court_blocks');
  const previousIndex = (await blockCollection.indexes()).find(i => i.name === 'matchId_1' && !i.sparse);
  if (previousIndex) await blockCollection.dropIndex(previousIndex.name);
  // providerReference uniqueness used to cover failed proofs, blocking a repay with the
  // same reference. The new partial index ignores failed proofs; drop the legacy one first.
  const paymentIndexes = await connection.db.collection('payments').indexes().catch(() => []);
  const legacyReference = paymentIndexes.find(i => i.name === 'providerReference_1' && !i.partialFilterExpression);
  if (legacyReference) await connection.db.collection('payments').dropIndex('providerReference_1');
  // Court-day uniqueness used to cover every assignment. Pool invites carry no court or
  // day, so the unique index is now partial; drop the legacy full one first.
  const umpireIndexes = await connection.db.collection('umpire_assignments').indexes().catch(() => []);
  const legacyUmpire = umpireIndexes.find(i => i.name === 'tournamentCourtId_1_day_1' && (i.unique || !i.partialFilterExpression));
  if (legacyUmpire) await connection.db.collection('umpire_assignments').dropIndex('tournamentCourtId_1_day_1');
  for (const { collection, keys, options } of indexes) {
    await connection.db.collection(collection).createIndex(keys, options);
  }
}
