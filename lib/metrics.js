let vercelMetric = null;
try {
  ({ metric: vercelMetric } = require('@vercel/functions'));
} catch {}

const MAX_SAMPLES = 1000;
const startedAt = Date.now();
const durations = [];

const counters = {
  requestsTotal: 0,
  status2xx: 0,
  status4xx: 0,
  status5xx: 0,
  authSuccess: 0,
  authFailure: 0,
  rateLimitBlocked: 0,
  dbQueries: 0,
  dbErrors: 0,
  dbTotalMs: 0,
  emailSent: 0,
  emailFailed: 0,
  emailRetried: 0
};

function emitMetric(name, value, tags) {
  if (typeof vercelMetric === 'function') {
    try { vercelMetric(name, value, tags); } catch {}
  }
}

function normalizeRoute(route) {
  return String(route || '/')
    .replace(/\/\d+/g, '/:id')
    .replace(/\/[a-f0-9]{24}/g, '/:token')
    .slice(0, 80);
}

function recordRequest({ route, method, status, durationMs }) {
  const ms = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  counters.requestsTotal++;
  if (status >= 500) counters.status5xx++;
  else if (status >= 400) counters.status4xx++;
  else if (status >= 200 && status < 400) counters.status2xx++;

  if (status === 429) counters.rateLimitBlocked++;

  durations.push(ms);
  if (durations.length > MAX_SAMPLES) durations.shift();

  const normRoute = normalizeRoute(route);
  const statusGroup = status >= 500 ? '5xx' : status >= 400 ? '4xx' : status >= 300 ? '3xx' : '2xx';
  emitMetric('api.request.count', 1, { method: String(method || 'GET'), status: statusGroup, route: normRoute });
  emitMetric('api.request.duration_ms', Math.round(ms * 100) / 100, { method: String(method || 'GET'), route: normRoute });
}

function recordAuth(action, outcome) {
  if (outcome === 'success') counters.authSuccess++;
  else counters.authFailure++;
  emitMetric('auth.event', 1, { action: String(action || 'login'), outcome: String(outcome || 'failure') });
}

function recordDb(durationMs, ok = true) {
  counters.dbQueries++;
  if (!ok) counters.dbErrors++;
  counters.dbTotalMs += Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
}

function recordBusiness(name, outcome = 'success') {
  emitMetric(String(name), 1, { outcome: String(outcome) });
}

function recordEmail(outcome) {
  if (outcome === 'sent') counters.emailSent++;
  else if (outcome === 'retry') counters.emailRetried++;
  else if (outcome === 'failed') counters.emailFailed++;
  emitMetric('email.delivery', 1, { outcome: String(outcome || 'unknown') });
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function snapshot() {
  const sorted = [...durations].sort((a, b) => a - b);
  const sum = sorted.reduce((s, n) => s + n, 0);
  const mem = process.memoryUsage();
  return {
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    memoryMb: {
      rss: Math.round((mem.rss / 1048576) * 100) / 100,
      heapUsed: Math.round((mem.heapUsed / 1048576) * 100) / 100,
      heapTotal: Math.round((mem.heapTotal / 1048576) * 100) / 100
    },
    requests: {
      total: counters.requestsTotal,
      status2xx: counters.status2xx,
      status4xx: counters.status4xx,
      status5xx: counters.status5xx,
      rateLimitBlocked: counters.rateLimitBlocked
    },
    latencyMs: {
      samples: sorted.length,
      avg: sorted.length ? Math.round((sum / sorted.length) * 100) / 100 : 0,
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99)
    },
    auth: {
      success: counters.authSuccess,
      failure: counters.authFailure
    },
    db: {
      queries: counters.dbQueries,
      errors: counters.dbErrors,
      avgMs: counters.dbQueries ? Math.round((counters.dbTotalMs / counters.dbQueries) * 100) / 100 : 0
    },
    emails: {
      sent: counters.emailSent,
      retried: counters.emailRetried,
      failed: counters.emailFailed
    }
  };
}

module.exports = {
  emitMetric,
  recordRequest,
  recordAuth,
  recordDb,
  recordBusiness,
  recordEmail,
  snapshot
};
