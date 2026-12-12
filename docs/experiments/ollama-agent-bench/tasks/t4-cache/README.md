# TtlCache (ttl-cache.mjs)

`new TtlCache({ ttlMs, maxSize, now = () => Date.now() })`

- `set(key, value)` stores a value; it expires `ttlMs` after the moment it was SET (not read).
- `get(key)` returns the value, or `undefined` if missing or expired. An expired entry is removed.
  A successful `get` marks the key as most recently used.
- When `set` would exceed `maxSize`, first drop all expired entries; if still full, evict the
  least recently used key. Re-setting an existing key refreshes its expiry and recency and never evicts.
- `size` (getter) counts only non-expired entries.
- `async getOrSet(key, loader)`: returns the cached value if present; otherwise calls `loader()` once,
  stores the result and returns it. Concurrent calls for the same missing key must share ONE loader call.
  If the loader rejects, nothing is cached, all waiting callers reject with that error, and the next call
  may try again.
- Use the injected `now()` for all time reads. Constructor throws RangeError if ttlMs <= 0 or maxSize < 1.
