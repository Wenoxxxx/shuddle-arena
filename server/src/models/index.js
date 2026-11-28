import mongoose from 'mongoose';
import databaseSchema from '../../../db/dbschema.js';
import { shapes } from '../data/shapes.js';
import { specs } from '../data/specs/index.js';
import { VirtualCollection, WORKSPACE } from '../data/virtual-collection.js';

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
  else if (types.some(value => ['double', 'int', 'long', 'decimal'].includes(value))) type = Number;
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

// Documents save through this private slot (Model.prototype[Symbol('mongoose#Model#collection')]).
const collectionSymbol = model => Object.getOwnPropertySymbols(model.prototype)
  .find(symbol => symbol.description === 'mongoose#Model#collection');

/**
 * Build one Mongoose model per document shape (src/data/shapes.js). The models behave as before for every
 * service, but each one reads and writes through a VirtualCollection that stores the shape across the
 * normalized collections of db/dbschema.js. Nothing outside src/data touches those collections directly.
 */
const built = new WeakMap();

export function createModels(connection) {
  if (built.has(connection)) return built.get(connection);
  const layer = {
    connection,
    get db() { return connection.db; },
    get client() { return connection.getClient(); },
    models: null,
  };
  const models = Object.fromEntries(Object.entries(shapes).map(([name, definition]) => {
    const fields = objectSchema(definition);
    // Mongoose validates required paths before its save-time timestamp hook.
    for (const timestamp of ['createdAt', 'updatedAt']) {
      if (fields[timestamp]) fields[timestamp].default = Date.now;
    }
    const schema = new mongoose.Schema(fields, {
      collection: name, strict: 'throw', versionKey: false, autoCreate: false, autoIndex: false,
      timestamps: {
        createdAt: definition.properties.createdAt ? 'createdAt' : false,
        updatedAt: definition.properties.updatedAt ? 'updatedAt' : false,
      },
    });
    if (name === 'users') {
      schema.path('passwordHash').select(false);
      schema.path('adminPin').select(false);
      schema.path('profilePicture').select(false);
      schema.path('profile.avatarUrl').select(false);
      schema.path('profile.idStatus').default('unverified');
      schema.path('profile.duplicateFlag').default(false);
      schema.path('profile.verificationStatus').default('none');
    }
    const model = connection.model(name, schema);
    const virtual = new VirtualCollection(specs[name], layer);
    model.collection = virtual;
    model.$__collection = virtual;
    model.prototype.collection = virtual;
    model.prototype.$collection = virtual;
    const slot = collectionSymbol(model);
    // shortcut: relies on a Mongoose 8 internal (pinned in package.json); recheck it when upgrading Mongoose.
    if (!slot) throw new Error('Unsupported Mongoose version: document collection slot not found');
    model.prototype[slot] = virtual;
    return [name, model];
  }));
  layer.models = models;
  built.set(connection, models);
  return models;
}

/** Apply validators and indexes of the normalized schema without deleting any documents. Requires DB administration privileges. */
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
  // Writes rebuild documents here inside their transaction; collections cannot be created inside one.
  if (!existing.has(WORKSPACE)) await connection.db.createCollection(WORKSPACE);
  for (const { collection, keys, options } of indexes) {
    await connection.db.collection(collection).createIndex(keys, options);
  }
}
