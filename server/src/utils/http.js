import { z } from 'zod';
import { id } from '../validators/common.js';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const fail = (status, code, message, details) => { throw new ApiError(status, code, message, details); };

export const sameId = (left, right) => String(left) === String(right);
export const isAdmin = user => user.roles.includes('superadmin');
/** Escape user text so it matches literally inside a RegExp. */
export const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Return a stable paginated envelope. Unknown query keys never enter database filters. */
export async function list(model, filter, req, res, projection, sort = { _id: -1 }, decorate = rows => rows) {
  const { page, limit } = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }).parse(req.query);
  const [data, total] = await Promise.all([
    model.find(filter).select(projection).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    model.countDocuments(filter),
  ]);
  res.json({ data: await decorate(data), meta: { page, limit, total } });
}

export async function get(model, value, session) {
  const document = await model.findById(id.parse(value)).session(session ?? null);
  if (!document) fail(404, 'NOT_FOUND', 'Resource not found');
  return document;
}

