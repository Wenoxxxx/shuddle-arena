// Shift all demo date fields forward so the newest data lands in "last seven days".
// Preserves relative spacing. Skips users, admin_audit, integration_settings,
// integration_audit, drive_connections (leave as-is).
db = db.getSiblingDB('shuddle_arena');

const BASELINE = new Date('2026-09-14T08:00:00Z');
const delta = Date.now() - BASELINE.getTime();
if (delta <= 0) {
  print('Dates already current, nothing to shift.');
} else {
  const SKIP = new Set(['users', 'admin_audit', 'integration_settings', 'integration_audit', 'drive_connections', 'system.views']);
  function shift(value) {
    if (value instanceof Date) return new Date(value.getTime() + delta);
    if (Array.isArray(value)) return value.map(shift);
    if (value && typeof value === 'object' && !(value instanceof ObjectId)) {
      const out = {};
      for (const [k, v] of Object.entries(value)) out[k] = shift(v);
      return out;
    }
    return value;
  }
  for (const name of db.getCollectionNames()) {
    if (SKIP.has(name)) { print(name + ': skipped'); continue; }
    let n = 0;
    db.getCollection(name).find({}).forEach((doc) => {
      const shifted = shift(doc);
      delete shifted._id;
      db.getCollection(name).updateOne({ _id: doc._id }, { $set: shifted });
      n += 1;
    });
    print(name + ': shifted ' + n + ' docs by ' + Math.round(delta / 86400000) + ' days');
  }
}
