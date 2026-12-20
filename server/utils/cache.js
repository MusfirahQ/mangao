// Tiny in-memory cache with an expiry time. Each server instance keeps its own copy, so entries
// are short-lived; changes made through this instance clear the cache straight away.
const store = new Map();

/** Returns the cached value for `key`, or runs `load()` and keeps the result for `ttlMs`. */
export async function cached(key, ttlMs, load) {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  store.set(key, { value, expires: Date.now() + ttlMs });
  return value;
}

/** Removes every entry whose key starts with `prefix` (or everything). */
export function invalidate(prefix = '') {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}
