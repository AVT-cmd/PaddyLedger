const MAX_ENTRIES = 500;
const store = new Map();
let hits = 0;
let misses = 0;

function redisConfig() {
  const url = String(process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
  const token = String(process.env.UPSTASH_REDIS_REST_TOKEN || '');
  return url && token ? { url, token } : null;
}

async function redisCmd(args) {
  const cfg = redisConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + cfg.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(args),
      signal: controller.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data ? data.result : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function pruneExpired() {
  const now = Date.now();
  for (const [k, entry] of store.entries()) {
    if (entry.expiresAt <= now) store.delete(k);
  }
}

function enforceBound() {
  if (store.size < MAX_ENTRIES) return;
  pruneExpired();
  while (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

function getLocal(key) {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  // Refresh LRU recency
  store.delete(key);
  store.set(key, entry);
  return entry.value;
}

function setLocal(key, value, ttlMs = 30000) {
  if (ttlMs <= 0) return;
  if (store.has(key)) store.delete(key);
  enforceBound();
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function get(key) {
  const local = getLocal(key);
  if (local !== undefined) {
    hits++;
    return local;
  }
  const cfg = redisConfig();
  if (cfg) {
    const raw = await redisCmd(['GET', key]);
    if (typeof raw === 'string' && raw.length) {
      try {
        const parsed = JSON.parse(raw);
        setLocal(key, parsed, 5000);
        hits++;
        return parsed;
      } catch {}
    }
  }
  misses++;
  return undefined;
}

async function set(key, value, ttlMs = 30000) {
  setLocal(key, value, ttlMs);
  const cfg = redisConfig();
  if (cfg) {
    const ttlSec = Math.max(1, Math.ceil(ttlMs / 1000));
    redisCmd(['SET', key, JSON.stringify(value), 'EX', String(ttlSec)]).catch(() => {});
  }
}

function del(key) {
  store.delete(key);
  if (redisConfig()) redisCmd(['DEL', key]).catch(() => {});
}

function delPrefix(prefix) {
  for (const k of store.keys()) {
    if (k.startsWith(prefix)) store.delete(k);
  }
  const cfg = redisConfig();
  if (cfg) {
    // Best-effort invalidation of known prefix keys in Redis
    redisCmd(['SCAN', '0', 'MATCH', prefix + '*', 'COUNT', '100']).then(res => {
      const keys = Array.isArray(res) && Array.isArray(res[1]) ? res[1] : [];
      if (keys.length) redisCmd(['DEL', ...keys]).catch(() => {});
    }).catch(() => {});
  }
}

function invalidateCompany(cid) {
  if (!cid) return;
  del('summary:' + cid);
  delPrefix('company:' + cid + ':');
}

function invalidateAdmin() {
  del('admin:summary');
  delPrefix('admin:');
}

function clear() {
  store.clear();
  hits = 0;
  misses = 0;
}

function stats() {
  const total = hits + misses;
  return {
    hits,
    misses,
    size: store.size,
    maxEntries: MAX_ENTRIES,
    hitRate: total > 0 ? Math.round((hits / total) * 10000) / 100 : 0,
    backend: redisConfig() ? 'upstash-redis+memory-lru' : 'memory-lru'
  };
}

module.exports = {
  get,
  set,
  del,
  delPrefix,
  invalidateCompany,
  invalidateAdmin,
  clear,
  stats
};
