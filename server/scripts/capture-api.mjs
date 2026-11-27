// Local-only: call every documented endpoint on a running API and save the real responses as JSON lines.
// Usage: node scripts/capture-api.mjs <baseUrl> <mongodbUri> <endpoints.md> <out.jsonl>
// <mongodbUri> is read only to pick seeded ids; pass the pre-normalization copy so both runs use the same ids.
// It logs in as the seeded demo accounts (db/seed.js), so run it only against a disposable local database.
import { readFile, writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';

const { MongoClient } = mongoose.mongo;

const [base, uri, endpointsFile, outFile] = process.argv.slice(2);
const PASSWORD = process.env.CAPTURE_PASSWORD;
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(base) || !/^mongodb:\/\/(localhost|127\.0\.0\.1)/.test(uri)) throw new Error('Local targets only');

const client = await MongoClient.connect(uri);
const db = client.db();
const first = async (name, filter = {}) => (await db.collection(name).findOne(filter))?._id;
const ids = {
  tournamentDone: await first('tournaments', { name: 'Shuddle Open 2026' }),
  tournamentOpen: await first('tournaments', { name: 'Shuddle Open 2027' }),
  category: await first('tournament_categories', { drawStatus: 'locked' }),
  entry: await first('tournament_registrations', { entryCode: 'ENT-SEED01' }),
  entryWithdrawn: await first('tournament_registrations', { entryCode: 'ENT-SEED10' }),
  match: await first('matches', { matchNumber: 'F' }),
  court: await first('courts', { name: 'Court 02' }),
  booking: (await db.collection('bookings').findOne({ status: 'confirmed', color: 'yellow' }))?._id,
  payment: (await db.collection('payments').findOne({ providerReference: 'GC-SEED-0101' }))?._id,
  refund: (await db.collection('refunds').findOne({ status: 'pending' }))?._id,
  player: await first('users', { email: 'alex@player.local' }),
  organizer: await first('users', { email: 'organizer@shuddle.local' }),
  staff: await first('users', { email: 'staff@shuddle.local' }),
  owner: await first('users', { email: 'owner@shuddle.local' }),
  notification: await first('notifications'),
  issue: await first('issue_reports'),
  invite: await first('organizer_invites', { status: 'active' }),
  request: await first('organizer_requests', { status: 'pending' }),
  assignment: await first('umpire_assignments'),
  tournamentCourt: await first('tournament_courts'),
  review: await first('court_reviews'),
};
const known = new Set(Object.values(ids).filter(Boolean).map(String));
await client.close();

/** Fill path parameters with seeded ids, chosen by the resource the path names. */
function fill(path) {
  const id = path.startsWith('/api/courts') ? ids.court
    : path.startsWith('/api/bookings') ? ids.booking
    : /^\/api\/(entries|organizer\/registrations|organizer\/withdrawals)/.test(path) ? (path.includes('withdraw') ? ids.entryWithdrawn : ids.entry)
    : /^\/api\/(admin\/(users|staff|owners)|players|facility-staff|staff\/verifications)/.test(path) ? ids.player
    : path.startsWith('/api/notifications') ? ids.notification
    : path.startsWith('/api/reviews') ? ids.review
    : path.startsWith('/api/payments') ? ids.payment
    : path.startsWith('/api/refunds') ? ids.refund
    : path.startsWith('/api/organizer-requests') ? ids.request
    : path.startsWith('/api/locks') ? ids.court
    : ids.tournamentDone;
  return path
    .replace(':resource', 'courts').replace(':catId', ids.category).replace(':matchId', ids.match).replace(':entryId', ids.entry)
    .replace(':userId', ids.organizer).replace(':inviteId', ids.invite).replace(':paymentId', ids.payment).replace(':refundId', ids.refund)
    .replace(':assignmentId', ids.assignment).replace(':courtId', ids.tournamentCourt).replace(':subjectId', ids.player)
    .replace(':documentId', ids.payment).replace(':docId', ids.payment).replace(':kind', 'valid_id').replace(':index', '0')
    .replace(':key', 'leaflet').replace(':type', 'tournaments').replace(':id', id);
}

const sessions = {};
// The harness servers run with TRUST_PROXY=1; a fresh client address per call keeps the per-IP rate limits
// from answering in place of the endpoint.
let caller = 0;
async function call(method, url, role, body) {
  caller += 1;
  const headers = {
    Origin: 'http://localhost:5173', Accept: 'application/json', 'X-Forwarded-For': `10.${(caller >> 16) & 255}.${(caller >> 8) & 255}.${caller & 255}`,
    ...(sessions[role] ? { Cookie: sessions[role] } : {}),
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + url, { method, headers, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  let parsed = text;
  try { parsed = JSON.parse(text); } catch { parsed = text.length > 300 ? `${text.slice(0, 300)}…` : text; }
  const cookie = response.headers.get('set-cookie');
  return { status: response.status, body: parsed, cookie, location: response.headers.get('location') };
}

const ROLES = { organizer: 'organizer@shuddle.local', superadmin: 'admin@shuddle.local', staff: 'staff@shuddle.local', owner: 'owner@shuddle.local', player: 'alex@player.local' };
for (const [role, email] of Object.entries(ROLES)) {
  const login = await call('POST', '/api/auth/login', null, { email, password: PASSWORD });
  if (login.cookie) sessions[role] = login.cookie.split(';')[0];
}

const markdown = await readFile(endpointsFile, 'utf8');
const endpoints = [...markdown.matchAll(/^\* `([A-Z]+)` localhost:4000(\/\S+)/gm)].map(([, method, path]) => ({ method, path }));
const mask = value => JSON.parse(JSON.stringify(value)
  .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, '<date>')
  .replace(/(token|expires|t)=[^"&\\]+/g, '$1=<token>')
  .replace(/\b[0-9a-f]{24}\b/g, match => (known.has(match) ? match : '<new-id>')));

const lines = [];
const reads = endpoints.filter(item => item.method === 'GET');
const writes = endpoints.filter(item => item.method !== 'GET');
for (const { method, path } of [...reads, ...writes]) {
  const url = fill(path);
  let result;
  let used;
  for (const role of [...Object.keys(ROLES), null]) {
    if (role && !sessions[role]) continue;
    used = role ?? 'anonymous';
    result = await call(method, url, role, method === 'GET' ? undefined : {});
    // Try each role until one is allowed; a refused call changes nothing, so both servers see the same writes.
    if (![401, 403].includes(result.status)) break;
  }
  lines.push(JSON.stringify({ method, path, url, role: used, status: result.status, location: result.location ?? undefined, body: mask(result.body) }));
}
await writeFile(outFile, `${lines.join('\n')}\n`);
console.log(`captured ${lines.length} endpoints; logged in as ${Object.keys(sessions).join(', ')}`);
