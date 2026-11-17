// Remove secrets from values before they are written to (or shown from) audit logs.
// Codes, salts, hashes, tokens and passwords never belong in a log.

const SECRET_KEY = /(?:^|[A-Z])(?:code(?:Hash|Salt)?|token|salt|password(?:Hash)?|secret|signature|apiKey)$/i;

export function redactSecrets(value, depth = 0) {
  if (value == null || depth > 8) return value;
  if (Array.isArray(value)) return value.map(item => redactSecrets(item, depth + 1));
  if (typeof value === 'object') {
    if (typeof value.toHexString === 'function' || value instanceof Date) return value;
    const plain = typeof value.toObject === 'function' ? value.toObject() : value;
    return Object.fromEntries(Object.entries(plain).map(([key, item]) => [
      key, SECRET_KEY.test(key) ? '[redacted]' : redactSecrets(item, depth + 1),
    ]));
  }
  return value;
}

/** Redact a JSON string already stored in an audit row; non-JSON text is returned unchanged. */
export function redactJsonText(text) {
  if (!text || typeof text !== 'string') return text ?? '';
  try {
    return JSON.stringify(redactSecrets(JSON.parse(text)));
  } catch {
    return text.replace(/((?:code|salt|token|password|secret|signature)\s*[:=]\s*)["']?[^"',\s}]+/gi, '$1[redacted]');
  }
}
