import { shapes } from '../shapes.js';
import { putRoot } from '../rows.js';

/** True when a read needs any of these top-level fields (need === null means every field). */
export const want = (need, ...fields) => !need || fields.some(field => need.has(field));

/** $lookup by key, optionally with a sub-pipeline (sorting or nested lookups). */
export function lookup(from, localField, foreignField, as, pipeline) {
  return { $lookup: { from, localField, foreignField, as, ...(pipeline?.length ? { pipeline } : {}) } };
}

/** The field is kept only when the condition holds; otherwise it is left out of the document. */
export const when = (condition, value) => ({ $cond: [condition, value, '$$REMOVE'] });
export const present = arrayPath => ({ $gt: [{ $size: { $ifNull: [arrayPath, []] } }, 0] });
export const first = arrayPath => ({ $first: { $ifNull: [arrayPath, []] } });
/** Field from the first row of a looked-up array; missing when there is none. */
export const fromFirst = (arrayPath, field) => ({ $getField: { field, input: first(arrayPath) } });
export const unset = (...fields) => fields.length ? [{ $unset: fields }] : [];

/** Logical fields of a document shape (src/data/shapes.js). */
export const shapeFields = name => Object.keys(shapes[name].properties);

/** Copy the listed fields that are present (undefined stays missing, null stays null). */
export function pick(doc, fields) {
  const out = {};
  for (const field of fields) if (doc?.[field] !== undefined) out[field] = doc[field];
  return out;
}

/**
 * A shape stored 1:1 in one collection, with optional field renames (logical -> stored).
 * Most supporting collections (locks, sessions-like stores, invites) only need this.
 */
export function plainSpec(name, { root = name, renames = {}, drop = [], write, remove } = {}) {
  const fields = shapeFields(name).filter(field => !drop.includes(field));
  const stored = Object.entries(renames);
  return {
    name, root,
    allFields: fields,
    rootFields: new Set(fields.filter(field => !renames[field])),
    renames: stored.length ? renames : undefined,
    read: () => stored.length
      ? [{ $addFields: Object.fromEntries(stored.map(([logical, physical]) => [logical, `$${physical}`])) }, ...unset(...stored.map(([, physical]) => physical))]
      : [],
    toRoot(doc) {
      const row = { _id: doc._id, ...pick(doc, fields) };
      for (const [logical, physical] of stored) {
        if (row[logical] !== undefined) row[physical] = row[logical];
        delete row[logical];
      }
      return row;
    },
    async write(ctx, doc, previous) {
      if (write) return write.call(this, ctx, doc, previous);
      await putRoot(ctx, root, this.toRoot(doc), { insert: !previous });
    },
    async remove(ctx, ids, docs) {
      if (remove) return remove.call(this, ctx, ids, docs);
      await ctx.table(root).deleteMany({ _id: { $in: ids } }, { session: ctx.session });
    },
    async removeAll(ctx) {
      return (await ctx.table(root).deleteMany({}, { session: ctx.session })).deletedCount;
    },
  };
}

/** Remove every row of a root collection and the child tables it owns (test resets, `deleteMany({})`). */
export async function clearTables(ctx, root, children) {
  const { deletedCount } = await ctx.table(root).deleteMany({}, { session: ctx.session });
  for (const child of children) await ctx.table(child).deleteMany({}, { session: ctx.session });
  return deletedCount;
}

/** File metadata (contentType, size, originalName) rebuilt from stored_files for one file id field. */
export function fileMeta(fileField, as, names = { contentType: 'contentType', size: 'size', originalName: 'originalName' }) {
  const rows = `$${as}`;
  return [
    lookup('stored_files', fileField, '_id', as),
    { $addFields: {
      [names.contentType]: fromFirst(rows, 'contentType'),
      [names.size]: fromFirst(rows, 'sizeBytes'),
      [names.originalName]: { $let: { vars: { name: fromFirst(rows, 'filename') }, in: when({ $gt: [{ $strLenCP: { $ifNull: ['$$name', ''] } }, 0] }, '$$name') } },
    } },
    ...unset(as),
  ];
}
