import mongoose from 'mongoose';

const { ObjectId } = mongoose.Types;
const LOGICAL_OPERATORS = new Set(['$and', '$or', '$nor']);

export const isPlainObject = value => value != null && typeof value === 'object'
  && !Array.isArray(value) && !(value instanceof Date) && !(value instanceof ObjectId)
  && !(value instanceof mongoose.mongo.Decimal128) && !(value instanceof RegExp) && !(value instanceof mongoose.mongo.Binary)
  && value._bsontype === undefined;

/** Copy without undefined values, which the driver would otherwise store as null. Nested plain objects are cleaned too. */
export function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) out[key] = clean(item);
  }
  return out;
}

/** Value equality for stored BSON values: key order does not matter, undefined equals missing. */
export function same(left, right) {
  if (left === right) return true;
  if (left == null || right == null) return left == null && right == null;
  if (left instanceof ObjectId || right instanceof ObjectId) return String(left) === String(right);
  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date && left.getTime() === right.getTime();
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => same(item, right[index]));
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const key of keys) {
      if (left[key] === undefined && right[key] === undefined) continue;
      if (!same(left[key], right[key])) return false;
    }
    return true;
  }
  if (typeof left === 'object' && typeof right === 'object') return String(left) === String(right);
  return false;
}

/** True when any of the named top-level fields differs between two documents. */
export const changed = (previous, next, fields) => !previous || fields.some(field => !same(previous[field], next[field]));

/** Top-level field names a filter, sort or projection refers to (dotted paths reduced to their first segment). */
export function filterFields(filter, into = new Set()) {
  if (!isPlainObject(filter)) return into;
  for (const [key, value] of Object.entries(filter)) {
    if (LOGICAL_OPERATORS.has(key)) {
      for (const clause of value ?? []) filterFields(clause, into);
    } else if (key === '$expr') {
      collectExpressionFields(value, into);
    } else if (!key.startsWith('$')) {
      into.add(key.split('.')[0]);
    }
  }
  return into;
}

function collectExpressionFields(expression, into) {
  if (typeof expression === 'string' && expression.startsWith('$') && !expression.startsWith('$$')) {
    into.add(expression.slice(1).split('.')[0]);
  } else if (Array.isArray(expression)) {
    for (const item of expression) collectExpressionFields(item, into);
  } else if (isPlainObject(expression)) {
    for (const item of Object.values(expression)) collectExpressionFields(item, into);
  }
}

/**
 * Split a filter into the part that only reads fields stored on the root collection (pushed before the
 * lookups so it can use the root indexes) and whether any part still has to run on the rebuilt document.
 */
export function splitFilter(filter, rootPath) {
  const pushed = {};
  let residual = false;
  const isRoot = clause => {
    for (const [key, value] of Object.entries(clause)) {
      if (LOGICAL_OPERATORS.has(key)) {
        if (!(value ?? []).every(isRoot)) return false;
      } else if (key.startsWith('$')) {
        return false;
      } else if (!rootPath(key)) {
        return false;
      }
    }
    return true;
  };
  for (const [key, value] of Object.entries(filter ?? {})) {
    if (key === '$and') {
      const rootClauses = value.filter(isRoot);
      if (rootClauses.length) pushed.$and = rootClauses;
      if (rootClauses.length !== value.length) residual = true;
    } else if (isRoot({ [key]: value })) {
      pushed[key] = value;
    } else {
      residual = true;
    }
  }
  return { pushed: Object.keys(pushed).length ? pushed : null, residual };
}

/** Rename root fields inside a pushed filter (for example key -> integrationKey). */
export function renameFilter(filter, renames) {
  if (!renames || !filter) return filter;
  if (Array.isArray(filter)) return filter.map(item => renameFilter(item, renames));
  if (!isPlainObject(filter)) return filter;
  return Object.fromEntries(Object.entries(filter).map(([key, value]) => {
    if (LOGICAL_OPERATORS.has(key)) return [key, value.map(item => renameFilter(item, renames))];
    const [head, ...rest] = key.split('.');
    return [renames[head] ? [renames[head], ...rest].join('.') : key, value];
  }));
}

/** Top-level fields a projection includes, or null when it keeps every field. */
export function projectionNeeds(projection) {
  if (!projection || !Object.keys(projection).length) return null;
  const entries = Object.entries(projection).filter(([key]) => key !== '_id');
  if (!entries.length) return null;
  const inclusive = entries.some(([, value]) => value === 1 || value === true || isPlainObject(value) || typeof value === 'string');
  if (!inclusive) return null;
  return new Set(entries.filter(([, value]) => value !== 0 && value !== false).map(([key]) => key.split('.')[0]));
}

function getPath(doc, parts) {
  let value = doc;
  for (const part of parts) {
    if (value == null) return undefined;
    value = value[part];
  }
  return value;
}

function setPath(target, parts, value) {
  let node = target;
  for (const part of parts.slice(0, -1)) node = node[part] ??= {};
  node[parts.at(-1)] = value;
}

function deletePath(target, parts) {
  let node = target;
  for (const part of parts.slice(0, -1)) {
    if (!isPlainObject(node[part])) return;
    node = node[part];
  }
  delete node[parts.at(-1)];
}

/** Apply a plain inclusion or exclusion projection in memory (used for rebuilt documents finished in code). */
export function applyProjection(doc, projection) {
  if (!doc || !projection || !Object.keys(projection).length) return doc;
  const entries = Object.entries(projection);
  const inclusive = entries.some(([key, value]) => key !== '_id' && (value === 1 || value === true));
  if (inclusive) {
    const out = {};
    if (projection._id !== 0 && projection._id !== false && doc._id !== undefined) out._id = doc._id;
    for (const [key, value] of entries) {
      if (key === '_id' || !(value === 1 || value === true)) continue;
      const parts = key.split('.');
      const found = getPath(doc, parts);
      if (found !== undefined) setPath(out, parts, found);
    }
    return out;
  }
  const out = structuredCloneBson(doc);
  for (const [key, value] of entries) {
    if (value === 0 || value === false) deletePath(out, key.split('.'));
  }
  return out;
}

/** Deep copy that keeps ObjectId, Date and other BSON values intact. */
export function structuredCloneBson(value) {
  if (Array.isArray(value)) return value.map(structuredCloneBson);
  if (value instanceof Date) return new Date(value.getTime());
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, structuredCloneBson(item)]));
}

/** Run `work(session)` inside the caller's transaction, or a new one when the caller has none. */
export async function inTransaction(client, session, work) {
  if (session?.inTransaction()) return work(session);
  if (session) {
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  }
  const own = client.startSession();
  try {
    let result;
    await own.withTransaction(async () => { result = await work(own); });
    return result;
  } finally {
    await own.endSession();
  }
}

export const idOf = value => value == null ? null : String(value);
export const toObjectId = value => value == null ? value : value instanceof ObjectId ? value : new ObjectId(String(value));
