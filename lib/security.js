const crypto = require('node:crypto');

const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 };
const KEY_LEN = 64;
const ENC_PREFIX = 'enc:v1:';

function scryptAsync(password, salt, keylen = KEY_LEN) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, SCRYPT_OPTS, (err, derived) => {
      if (err) reject(err); else resolve(derived);
    });
  });
}

async function hashPasswordAsync(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(String(password), salt, KEY_LEN);
  return salt + ':' + derived.toString('hex');
}

async function verifyPasswordAsync(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const colon = stored.indexOf(':');
  if (colon <= 0) return false;
  const salt = stored.slice(0, colon);
  const hashHex = stored.slice(colon + 1);
  if (!salt || !hashHex || hashHex.length % 2 !== 0) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (!expected.length) return false;
  const actual = await scryptAsync(password, salt, expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw ?? '')).digest('hex');
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return bufA.length > 0 && bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function generateOtp(digits = 6) {
  const max = 10 ** digits;
  return String(crypto.randomInt(0, max)).padStart(digits, '0');
}

function hasExplicitAppSecret() {
  return Boolean(process.env.APP_SECRET);
}

function deriveEncryptionKey() {
  const raw = process.env.APP_SECRET || process.env.CRON_SECRET || process.env.DATABASE_URL || 'paddyledger-local-dev-key';
  return crypto.createHash('sha256').update(String(raw)).digest();
}

function encryptSecret(plaintext) {
  const s = String(plaintext ?? '');
  if (!s) return '';
  if (s.startsWith(ENC_PREFIX)) return s;
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(s, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ENC_PREFIX + iv.toString('hex') + ':' + tag.toString('hex') + ':' + encrypted.toString('hex');
}

function decryptSecret(value) {
  const s = String(value ?? '');
  if (!s || !s.startsWith(ENC_PREFIX)) return s;
  const parts = s.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return '';
  const [ivHex, tagHex, cipherHex] = parts;
  const key = deriveEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-DNS-Prefetch-Control': 'off',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
};

module.exports = {
  ENC_PREFIX,
  hashPasswordAsync,
  verifyPasswordAsync,
  hashToken,
  timingSafeEqualHex,
  generateOtp,
  hasExplicitAppSecret,
  encryptSecret,
  decryptSecret,
  SECURITY_HEADERS
};
