import mongoose from 'mongoose';
import { placeChain, cityChain } from '../services/psgc.js';
import { clean, idOf, same } from './core.js';
import { fail } from '../utils/http.js';
import { SATELLITES, splitRow } from './satellites.js';

const { ObjectId } = mongoose.Types;
const keyOf = (row, key) => key.map(field => idOf(row[field]) ?? '').join('|');

/** Write the satellites of a parent row (src/data/satellites.js) and return the row kept on the parent. */
async function putSatellites(ctx, collection, row) {
  const { root, satellites, key, parentId } = splitRow(collection, row);
  for (const { group, row: part } of satellites) await putOne(ctx, group.table, key, parentId, part);
  return root;
}

/** Delete the satellites of the given parents (their `_id`s, or userIds for player_profiles). */
export async function deleteSatellites(ctx, collection, parentIds) {
  const config = SATELLITES[collection];
  if (!config) return;
  const filter = parentIds === null ? {} : { [config.key]: { $in: parentIds } };
  for (const group of config.groups) await ctx.table(group.table).deleteMany(filter, { session: ctx.session });
}

/** Insert or replace the root document of a logical record, and its satellites. */
export async function putRoot(ctx, collection, doc, { insert = false } = {}) {
  let row = clean(doc);
  if (insert) {
    const root = splitRow(collection, row).root;
    await ctx.table(collection).insertOne(root, { session: ctx.session });
    await putSatellites(ctx, collection, row);
    return;
  }
  row = await putSatellites(ctx, collection, row);
  await ctx.table(collection).replaceOne({ _id: row._id }, row, { upsert: true, session: ctx.session });
}

/** Keep exactly one child row (or none) for a one-to-one table, preserving its _id. */
export async function putOne(ctx, collection, fk, parentId, row) {
  if (!row) {
    await ctx.table(collection).deleteMany({ [fk]: parentId }, { session: ctx.session });
    await deleteSatellites(ctx, collection, [parentId]);
    return;
  }
  const full = clean({ ...row, [fk]: parentId });
  const next = SATELLITES[collection] ? await putSatellites(ctx, collection, full) : full;
  const existing = await ctx.table(collection).findOne({ [fk]: parentId }, { session: ctx.session });
  if (existing) {
    const { _id, ...stored } = existing;
    if (!same(stored, next)) await ctx.table(collection).replaceOne({ _id }, next, { session: ctx.session });
  } else {
    await ctx.table(collection).insertOne(next, { session: ctx.session });
  }
}

/**
 * Make the child rows of one parent equal `rows`, matched by their natural key.
 * - ordered: list order is read back from _id order, so a reorder rewrites the rows.
 * - keep: columns another record owns (for example jersey sizes on registration players); carried over.
 * - prune: false keeps rows that are no longer listed (history tables).
 */
export async function syncRows(ctx, collection, fk, parentId, rows, { key, ordered = false, keep = [], prune = true } = {}) {
  const table = ctx.table(collection);
  const existing = await table.find({ [fk]: parentId }, { session: ctx.session }).sort({ _id: 1 }).toArray();
  const byKey = new Map(existing.map(row => [keyOf(row, key), row]));
  const nextRows = rows.map(row => clean({ ...row, [fk]: parentId }));
  const carry = (stored, row) => {
    const merged = { ...row };
    for (const field of keep) if (stored?.[field] !== undefined && merged[field] === undefined) merged[field] = stored[field];
    return merged;
  };
  if (ordered) {
    const sameOrder = existing.length === nextRows.length && existing.every((row, index) => keyOf(row, key) === keyOf(nextRows[index], key));
    if (!sameOrder) {
      if (existing.length) await table.deleteMany({ _id: { $in: existing.map(row => row._id) } }, { session: ctx.session });
      const fresh = nextRows.map(row => carry(byKey.get(keyOf(row, key)), row));
      if (fresh.length) await table.insertMany(fresh.map(row => ({ _id: new ObjectId(), ...row })), { session: ctx.session });
      return;
    }
  }
  const wanted = new Set();
  for (const row of nextRows) {
    const rowKey = keyOf(row, key);
    wanted.add(rowKey);
    const stored = byKey.get(rowKey);
    if (!stored) {
      await table.insertOne({ _id: new ObjectId(), ...row }, { session: ctx.session });
      continue;
    }
    const { _id, ...storedFields } = stored;
    const merged = carry(stored, row);
    if (!same(storedFields, merged)) await table.replaceOne({ _id }, merged, { session: ctx.session });
  }
  if (prune) {
    const stale = existing.filter(row => !wanted.has(keyOf(row, key))).map(row => row._id);
    if (stale.length) await table.deleteMany({ _id: { $in: stale } }, { session: ctx.session });
  }
}

/** Delete every row of the given child tables that belongs to the parents. */
export async function deleteChildren(ctx, children, parentIds) {
  for (const [collection, fk] of children) {
    await ctx.table(collection).deleteMany({ [fk]: { $in: parentIds } }, { session: ctx.session });
  }
}

/** Find or create the team with this natural key; null when there is no team. */
export async function teamId(ctx, name, teamKey) {
  if (!teamKey) return null;
  const teams = ctx.table('teams');
  const existing = await teams.findOne({ teamKey }, { session: ctx.session, projection: { _id: 1 } });
  if (existing) return existing._id;
  const _id = new ObjectId();
  await teams.insertOne({ _id, name: String(name ?? '').trim() || teamKey, teamKey }, { session: ctx.session });
  return _id;
}

async function upsertPlaces(ctx, rows) {
  for (const [collection, doc] of rows) {
    const { _id, ...fields } = doc;
    await ctx.table(collection).updateOne({ _id }, { $setOnInsert: fields }, { upsert: true, session: ctx.session });
  }
}

/** Make sure the region, province, city and barangay of a PSGC barangay code exist; returns the code. */
export async function ensureBarangay(ctx, barangayCode) {
  if (!barangayCode) return null;
  const chain = placeChain(barangayCode);
  if (chain) await upsertPlaces(ctx, chain);
  return barangayCode;
}

/** Same as ensureBarangay for a city or municipality code (guest players). */
export async function ensureCity(ctx, cityCode) {
  if (!cityCode) return null;
  const chain = cityChain(cityCode);
  if (chain) await upsertPlaces(ctx, chain);
  return cityCode;
}

const EXTENSION_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', heic: 'image/heic' };
const typeFromName = name => EXTENSION_TYPES[String(name ?? '').split('.').pop()?.toLowerCase()] ?? 'application/octet-stream';

/**
 * Record (or refresh) the stored_files metadata of a GridFS file. Metadata the owning record carries wins;
 * anything missing comes from the GridFS file document of that bucket.
 */
export async function ensureStoredFile(ctx, bucket, fileId, meta = {}) {
  if (!fileId) return null;
  const files = ctx.table('stored_files');
  const existing = await files.findOne({ _id: fileId }, { session: ctx.session });
  const needsGridFs = !existing && (meta.size == null || !meta.contentType || meta.uploadedAt == null);
  const gridFs = needsGridFs ? await ctx.table(`${bucket}.files`).findOne({ _id: fileId }, { session: ctx.session }) : null;
  const next = clean({
    bucket,
    filename: meta.originalName ?? existing?.filename ?? gridFs?.filename ?? '',
    contentType: meta.contentType ?? existing?.contentType ?? gridFs?.metadata?.contentType ?? gridFs?.contentType ?? typeFromName(meta.originalName ?? gridFs?.filename),
    sizeBytes: meta.size ?? existing?.sizeBytes ?? gridFs?.length ?? 0,
    uploadedAt: meta.uploadedAt ?? existing?.uploadedAt ?? gridFs?.uploadDate ?? ctx.now,
    uploadedBy: meta.uploadedBy ?? existing?.uploadedBy ?? gridFs?.metadata?.uploadedBy ?? null,
  });
  if (Number.isInteger(next.sizeBytes) === false) next.sizeBytes = Math.round(Number(next.sizeBytes) || 0);
  if (existing) {
    const { _id, ...stored } = existing;
    if (!same(stored, next)) await files.replaceOne({ _id }, next, { session: ctx.session });
  } else {
    await files.insertOne({ _id: fileId, ...next }, { session: ctx.session });
  }
  return fileId;
}

/** Foreign keys are not enforced by MongoDB: services call this before linking to another record. */
export async function mustExist(model, id, session) {
  if (id == null) return null;
  const found = await model.exists({ _id: id }).session(session ?? null);
  if (!found) fail(409, 'CONFLICT', `${model.modelName} ${id} does not exist`);
  return found;
}
