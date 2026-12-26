const REDACTED_KEYS = new Set([
  'password', 'newpassword', 'accountpassword', 'pin', 'actorpin', 'currentpin',
  'smtppass', 'token', 'cookie', 'authorization', 'code', 'secret', 'pin_hash', 'pinhash'
]);

function redact(value, depth = 0) {
  if (depth > 6) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (Array.isArray(value)) return value.map(item => redact(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redact(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function shouldEmit(level) {
  const configured = String(process.env.LOG_LEVEL || '').toLowerCase();
  if (configured === 'silent') return false;
  if (process.env.NODE_TEST_CONTEXT && level !== 'error') return false;
  if (configured === 'error' && level !== 'error') return false;
  if (configured === 'warn' && level === 'info') return false;
  return true;
}

function emit(level, msg, meta = {}) {
  if (!shouldEmit(level)) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: String(msg ?? ''),
    ...(meta && typeof meta === 'object' ? redact(meta) : { detail: redact(meta) })
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

module.exports = {
  redact,
  info: (msg, meta) => emit('info', msg, meta),
  warn: (msg, meta) => emit('warn', msg, meta),
  error: (msg, meta) => emit('error', msg, meta)
};
