import mongoose from 'mongoose';
import {
  applyProjection, filterFields, inTransaction, isPlainObject, projectionNeeds, renameFilter, same, splitFilter,
} from './core.js';
import { satelliteFields, satelliteStages } from './satellites.js';
import { deleteSatellites } from './rows.js';

const { ObjectId } = mongoose.Types;
export const WORKSPACE = 'mapper_workspace';
const OP_FIELD = '__mapperOp';

/** Say which stored collection and rule rejected a write; the driver's message alone is "Document failed validation". */
function explainValidation(error, name) {
  if (error?.code === 121 && !error.mapperExplained) {
    const rules = JSON.stringify(error.errInfo?.details?.schemaRulesNotSatisfied ?? []).slice(0, 1500);
    error.message = `${error.message} while storing ${name}: ${rules}`;
    error.mapperExplained = true;
  }
  return error;
}

/** Lazy driver-style cursor over a rebuilt result set. Mongoose only needs toArray/next/close here. */
function lazyCursor(load) {
  let docs = null;
  let index = 0;
  const ready = async () => { docs ??= await load(); return docs; };
  return {
    toArray: async () => [...await ready()],
    next: async () => { const all = await ready(); return index < all.length ? all[index++] : null; },
    hasNext: async () => index < (await ready()).length,
    close: async () => {},
    map(fn) { const source = load; return lazyCursor(async () => (await source()).map(fn)); },
    async *[Symbol.asyncIterator]() { for (const doc of await ready()) yield doc; },
    explain: async () => ({ rebuilt: true }),
  };
}

/**
 * Implements the slice of the MongoDB driver collection API that Mongoose calls, for one document shape
 * (src/data/shapes.js) that is stored across several normalized collections. Mongoose still casts filters
 * and updates, applies defaults, timestamps and validators; this class turns the cast operations into
 * reads (one aggregation that rebuilds the shape) and transactional writes (src/data/specs).
 */
export class VirtualCollection {
  constructor(spec, layer) {
    this.spec = spec;
    this.layer = layer;
    this.name = spec.name;
    this.collectionName = spec.name;
    this.buffer = false;
    this.conn = layer.connection;
    // Fields kept in 1-to-1 satellites are not on the root row, so filters on them run after the merge.
    this.movedFields = satelliteFields(spec.root);
  }

  // Mongoose collection plumbing.
  get collection() { return this; }
  addQueue(fn) { if (typeof fn === 'function') fn(); }
  onOpen() {}
  onClose() {}
  async createIndex() { return null; }
  async createIndexes() { return []; }
  async dropIndex() { return null; }
  async indexes() { return []; }
  listIndexes() { return lazyCursor(async () => []); }
  async createCollection() { return this; }

  /** Persist one rebuilt document through its spec. */
  async store(ctx, doc, previous) {
    try {
      await this.spec.write(ctx, doc, previous);
    } catch (error) {
      throw explainValidation(error, this.spec.name);
    }
  }

  context(session) {
    return {
      session: session ?? undefined,
      now: new Date(),
      table: name => this.layer.db.collection(name),
      layer: this.layer,
      spec: this.spec,
    };
  }

  isRootPath(path) {
    const head = path.split('.')[0];
    if (this.movedFields.has(head) || this.movedFields.has(this.spec.renames?.[head])) return false;
    return head === '_id' || this.spec.rootFields.has(head) || Boolean(this.spec.renames?.[head]);
  }

  /** Rebuild matching documents. `need` limits the lookups to the top-level fields a caller reads. */
  async compose(filter = {}, { projection, sort, skip, limit, session, need: forcedNeed } = {}) {
    const ctx = this.context(session);
    let need = forcedNeed !== undefined ? forcedNeed : projectionNeeds(projection);
    if (need) {
      need = new Set(need);
      for (const field of filterFields(filter)) need.add(field);
      for (const field of Object.keys(sort ?? {})) need.add(field.split('.')[0]);
      for (const field of this.spec.alwaysNeeds ?? []) need.add(field);
    }
    const { pushed, residual } = splitFilter(filter, path => this.isRootPath(path));
    const stages = [];
    if (pushed) stages.push({ $match: renameFilter(pushed, this.spec.renames) });
    const rewritten = this.spec.rewrite ? await this.spec.rewrite(filter ?? {}, ctx) : null;
    if (rewritten) stages.push({ $match: rewritten });
    stages.push(...satelliteStages(this.spec.root), ...this.spec.read(need, ctx));
    if (residual) stages.push({ $match: filter });
    if (sort && Object.keys(sort).length) stages.push({ $sort: sort });
    if (skip) stages.push({ $skip: skip });
    if (limit) stages.push({ $limit: Math.abs(limit) });
    const finished = typeof this.spec.finish === 'function';
    if (!finished && projection && Object.keys(projection).length) stages.push({ $project: projection });
    let docs = await ctx.table(this.spec.root).aggregate(stages, { session: ctx.session }).toArray();
    if (finished && docs.length) {
      docs = await this.spec.finish(docs, ctx, need);
      if (projection && Object.keys(projection).length) docs = docs.map(doc => applyProjection(doc, projection));
    }
    return docs;
  }

  // ── Reads ────────────────────────────────────────────────────────────────
  find(filter, options = {}) {
    return lazyCursor(() => this.compose(filter, options));
  }

  async findOne(filter, options = {}) {
    const [doc] = await this.compose(filter, { ...options, limit: 1 });
    return doc ?? null;
  }

  async countDocuments(filter = {}, options = {}) {
    const docs = await this.compose(filter, { session: options.session, need: new Set(['_id']), skip: options.skip, limit: options.limit, projection: { _id: 1 } });
    return docs.length;
  }

  async estimatedDocumentCount() {
    return this.layer.db.collection(this.spec.root).estimatedDocumentCount();
  }

  async distinct(key, filter = {}, options = {}) {
    const top = key.split('.')[0];
    const docs = await this.compose(filter, { session: options.session, need: new Set([top]) });
    const seen = new Map();
    const visit = value => {
      if (Array.isArray(value)) { value.forEach(visit); return; }
      if (value === undefined) return;
      const token = value instanceof ObjectId ? `o:${value}` : value instanceof Date ? `d:${value.getTime()}` : `${typeof value}:${JSON.stringify(value)}`;
      if (!seen.has(token)) seen.set(token, value);
    };
    const parts = key.split('.');
    const walk = (value, depth) => {
      if (depth === parts.length) { visit(value); return; }
      if (Array.isArray(value)) { value.forEach(item => walk(item, depth)); return; }
      if (value == null || typeof value !== 'object') return;
      walk(value[parts[depth]], depth + 1);
    };
    for (const doc of docs) walk(doc, 0);
    return [...seen.values()];
  }

  aggregate(pipeline = [], options = {}) {
    return lazyCursor(async () => {
      const ctx = this.context(options.session);
      const [first, ...rest] = pipeline;
      const leading = first?.$match;
      let prefix = [];
      if (leading) {
        const { pushed } = splitFilter(leading, path => this.isRootPath(path));
        if (pushed) prefix.push({ $match: renameFilter(pushed, this.spec.renames) });
        const rewritten = this.spec.rewrite ? await this.spec.rewrite(leading, ctx) : null;
        if (rewritten) prefix.push({ $match: rewritten });
      }
      prefix = [...prefix, ...satelliteStages(this.spec.root), ...this.spec.read(null, ctx)];
      const stages = [...prefix, ...(leading ? [first, ...rest] : pipeline)];
      return ctx.table(this.spec.root).aggregate(stages, { session: ctx.session, allowDiskUse: options.allowDiskUse }).toArray();
    });
  }

  // ── Writes (always inside a transaction) ─────────────────────────────────
  async insertOne(doc, options = {}) {
    const _id = doc._id ?? new ObjectId();
    await inTransaction(this.layer.client, options.session, session => this.store(this.context(session), { ...doc, _id }, null));
    return { acknowledged: true, insertedId: _id };
  }

  async insertMany(docs, options = {}) {
    const insertedIds = {};
    await inTransaction(this.layer.client, options.session, async session => {
      for (const [index, doc] of docs.entries()) {
        const _id = doc._id ?? new ObjectId();
        await this.store(this.context(session), { ...doc, _id }, null);
        insertedIds[index] = _id;
      }
    });
    return { acknowledged: true, insertedCount: docs.length, insertedIds };
  }

  /** Apply a cast update to the rebuilt documents in the workspace collection, then store the results. */
  async applyUpdate(filter, update, options, { many, replace = false, sort }) {
    return inTransaction(this.layer.client, options.session, async session => {
      const ctx = this.context(session);
      const previous = await this.compose(filter, { session, sort, limit: many ? undefined : 1 });
      if (!previous.length && !options.upsert) {
        return { matchedCount: 0, modifiedCount: 0, before: null, after: [], upsertedId: null };
      }
      const op = new ObjectId().toHexString();
      const workspace = ctx.table(WORKSPACE);
      if (previous.length) await workspace.insertMany(previous.map(doc => ({ ...doc, [OP_FIELD]: op })), { session });
      const scoped = { ...(filter ?? {}), [OP_FIELD]: op };
      if (previous.length) scoped._id = previous.length === 1 ? previous[0]._id : { $in: previous.map(doc => doc._id) };
      const driverOptions = { session, upsert: Boolean(options.upsert), ...(options.arrayFilters ? { arrayFilters: options.arrayFilters } : {}) };
      let result;
      if (replace) result = await workspace.replaceOne(scoped, { ...update, [OP_FIELD]: op }, driverOptions);
      else if (many) result = await workspace.updateMany(scoped, update, driverOptions);
      else result = await workspace.updateOne(scoped, update, driverOptions);
      const updated = await workspace.find({ [OP_FIELD]: op }, { session }).toArray();
      if (replace && result.upsertedId == null && previous.length === 1 && !updated.length) {
        // A replacement drops the marker: read the replaced document back by id.
        updated.push(...await workspace.find({ _id: previous[0]._id }, { session }).toArray());
      }
      await workspace.deleteMany({ _id: { $in: [...previous.map(doc => doc._id), ...updated.map(doc => doc._id)] } }, { session });
      const before = new Map(previous.map(doc => [String(doc._id), doc]));
      const after = [];
      for (const raw of updated) {
        const doc = { ...raw };
        delete doc[OP_FIELD];
        const prior = before.get(String(doc._id)) ?? null;
        if (!prior || !same(prior, doc)) await this.store(ctx, doc, prior);
        after.push(doc);
      }
      return {
        matchedCount: result.matchedCount, modifiedCount: result.modifiedCount,
        upsertedId: result.upsertedId ?? null, upsertedCount: result.upsertedCount ?? 0,
        before: previous[0] ?? null, after,
      };
    });
  }

  async updateOne(filter, update, options = {}) {
    const result = await this.applyUpdate(filter, update, options, { many: false });
    return updateResult(result);
  }

  async updateMany(filter, update, options = {}) {
    const result = await this.applyUpdate(filter, update, options, { many: true });
    return updateResult(result);
  }

  async replaceOne(filter, replacement, options = {}) {
    const result = await this.applyUpdate(filter, replacement, options, { many: false, replace: true });
    return updateResult(result);
  }

  async findOneAndUpdate(filter, update, options = {}) {
    const result = await this.applyUpdate(filter, update, options, { many: false, sort: options.sort });
    return modifyResult(result, options);
  }

  async findOneAndReplace(filter, replacement, options = {}) {
    const result = await this.applyUpdate(filter, replacement, options, { many: false, replace: true, sort: options.sort });
    return modifyResult(result, options);
  }

  async removeMatching(filter, options, { many, sort }) {
    return inTransaction(this.layer.client, options.session, async session => {
      const ctx = this.context(session);
      if (many && (!filter || !Object.keys(filter).length) && this.spec.removeAll) {
        const count = await this.spec.removeAll(ctx);
        await deleteSatellites(ctx, this.spec.root, null);
        return { deleted: [], count };
      }
      const docs = await this.compose(filter, { session, sort, limit: many ? undefined : 1 });
      if (docs.length) {
        await this.spec.remove(ctx, docs.map(doc => doc._id), docs);
        await deleteSatellites(ctx, this.spec.root, docs.map(doc => doc._id));
      }
      return { deleted: docs, count: docs.length };
    });
  }

  async deleteOne(filter, options = {}) {
    const { count } = await this.removeMatching(filter, options, { many: false });
    return { acknowledged: true, deletedCount: count };
  }

  async deleteMany(filter, options = {}) {
    const { count } = await this.removeMatching(filter, options, { many: true });
    return { acknowledged: true, deletedCount: count };
  }

  async findOneAndDelete(filter, options = {}) {
    const { deleted } = await this.removeMatching(filter, options, { many: false, sort: options.sort });
    const doc = deleted[0] ? applyProjection(deleted[0], options.projection) : null;
    return options.includeResultMetadata ? { value: doc, ok: 1, lastErrorObject: { n: doc ? 1 : 0 } } : doc;
  }

  async bulkWrite(operations, options = {}) {
    const totals = { insertedCount: 0, matchedCount: 0, modifiedCount: 0, deletedCount: 0, upsertedCount: 0, insertedIds: {}, upsertedIds: {} };
    await inTransaction(this.layer.client, options.session, async session => {
      for (const [index, operation] of operations.entries()) {
        const [kind, args] = Object.entries(operation)[0];
        const opts = { session, upsert: args.upsert, arrayFilters: args.arrayFilters };
        if (kind === 'insertOne') {
          const { insertedId } = await this.insertOne(args.document, { session });
          totals.insertedCount += 1;
          totals.insertedIds[index] = insertedId;
        } else if (kind === 'updateOne' || kind === 'updateMany' || kind === 'replaceOne') {
          const result = kind === 'replaceOne'
            ? await this.replaceOne(args.filter, args.replacement, opts)
            : await this[kind](args.filter, args.update, opts);
          totals.matchedCount += result.matchedCount;
          totals.modifiedCount += result.modifiedCount;
          if (result.upsertedId) { totals.upsertedCount += 1; totals.upsertedIds[index] = result.upsertedId; }
        } else if (kind === 'deleteOne' || kind === 'deleteMany') {
          totals.deletedCount += (await this[kind](args.filter, { session })).deletedCount;
        }
      }
    });
    return { acknowledged: true, ...totals };
  }
}

function updateResult(result) {
  return {
    acknowledged: true,
    matchedCount: result.matchedCount,
    modifiedCount: result.modifiedCount,
    upsertedId: result.upsertedId,
    upsertedCount: result.upsertedCount ?? 0,
  };
}

function modifyResult(result, options) {
  const after = result.after[0] ?? null;
  const chosen = options.returnDocument === 'after' ? after : result.before;
  const doc = chosen && isPlainObject(chosen) ? applyProjection(chosen, options.projection) : chosen;
  if (!options.includeResultMetadata) return doc;
  return {
    value: doc, ok: 1,
    lastErrorObject: { n: result.matchedCount || (result.upsertedId ? 1 : 0), updatedExisting: result.matchedCount > 0, ...(result.upsertedId ? { upserted: result.upsertedId } : {}) },
  };
}
