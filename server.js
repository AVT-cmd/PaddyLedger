const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync, backup } = require('node:sqlite');

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(process.env.DB_PATH || path.join(dataDir, 'app.sqlite'));
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS companies (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, settings TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'Trial', expires TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, company_id INTEGER REFERENCES companies(id),
    name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id),
    created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
    details TEXT NOT NULL, due_at TEXT, commitments TEXT NOT NULL DEFAULT '[]', revision INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY, purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    user_id INTEGER NOT NULL REFERENCES users(id), amount INTEGER NOT NULL,
    paid_at TEXT NOT NULL, method TEXT NOT NULL, notes TEXT NOT NULL, request_key TEXT NOT NULL,
    UNIQUE(purchase_id, request_key)
  );
  CREATE TABLE IF NOT EXISTS purchase_requests (
    company_id INTEGER NOT NULL REFERENCES companies(id), request_key TEXT NOT NULL,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id), PRIMARY KEY(company_id,request_key)
  );
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY, purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    user_id INTEGER NOT NULL REFERENCES users(id), at TEXT NOT NULL, action TEXT NOT NULL, changes TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS plans (name TEXT PRIMARY KEY, price INTEGER NOT NULL, months INTEGER NOT NULL);
  DROP TABLE IF EXISTS recovery;
  CREATE TABLE IF NOT EXISTS subscription_requests (
    id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), plan TEXT NOT NULL,
    created_at TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS subscription_payments (
    id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), plan TEXT NOT NULL,
    amount INTEGER NOT NULL, at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id),
    created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
    details TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS sale_payments (
    id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales(id),
    user_id INTEGER NOT NULL REFERENCES users(id), amount INTEGER NOT NULL,
    paid_at TEXT NOT NULL, method TEXT NOT NULL, notes TEXT NOT NULL, request_key TEXT NOT NULL,
    UNIQUE(sale_id, request_key)
  );
  CREATE TABLE IF NOT EXISTS sale_requests (
    company_id INTEGER NOT NULL REFERENCES companies(id), request_key TEXT NOT NULL,
    sale_id INTEGER NOT NULL REFERENCES sales(id), PRIMARY KEY(company_id,request_key)
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY,
    company_id INTEGER REFERENCES companies(id),
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    ref_type TEXT NOT NULL DEFAULT '',
    ref_id INTEGER,
    created_at TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0
  );
  INSERT OR IGNORE INTO plans VALUES ('Monthly', 0, 1), ('Yearly', 0, 12);
  CREATE INDEX IF NOT EXISTS purchases_company ON purchases(company_id);
  CREATE INDEX IF NOT EXISTS payments_purchase ON payments(purchase_id);
  CREATE INDEX IF NOT EXISTS audit_purchase ON audit(purchase_id);
  CREATE INDEX IF NOT EXISTS sales_company ON sales(company_id);
  CREATE INDEX IF NOT EXISTS sale_payments_sale ON sale_payments(sale_id);
  CREATE INDEX IF NOT EXISTS notifications_company ON notifications(company_id, id DESC);
`);
if (!db.prepare('PRAGMA table_info(purchases)').all().some(c => c.name === 'revision'))
  db.exec('ALTER TABLE purchases ADD COLUMN revision INTEGER NOT NULL DEFAULT 1');
if (!db.prepare('PRAGMA table_info(purchases)').all().some(c => c.name === 'commitments'))
  db.exec("ALTER TABLE purchases ADD COLUMN commitments TEXT NOT NULL DEFAULT '[]'");
const now = () => new Date().toISOString();
const defaults = () => ({ bagWeight: 65, daduvai: 5, labour: 8, cashPercent: 1, varieties: ['Common', 'Grade A', 'Basmati'] });
function fail(status, message) { const e = Error(message); e.status = status; throw e; }
function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(password, salt, 64).toString('hex');
}
function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
function str(v, label, max = 160) {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) fail(400, label + ' is required (max ' + max + ' characters).');
  return v.trim();
}
function num(v, label, min = 0, max = 1e8, integer = false) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') fail(400, label + ' is required.');
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) fail(400, label + ' is invalid.');
  return n;
}
const cents = n => Math.round((n + Number.EPSILON) * 100);
function timestamp(v, label) {
  if (typeof v !== 'string' || !Number.isFinite(Date.parse(v))) fail(400, label + ' is invalid.');
  return new Date(v).toISOString();
}
function email(v) {
  const e = str(v, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail(400, 'Enter a valid email address.');
  return e;
}
function password(v) {
  if (typeof v !== 'string' || v.length < 8 || v.length > 200) fail(400, 'Password must be 8–200 characters.');
  return v;
}
function makeUser(companyId, name, mail, pass, role) {
  if (db.prepare('SELECT id FROM users WHERE email=?').get(mail)) fail(409, 'This email is already registered.');
  return Number(db.prepare('INSERT INTO users(company_id,name,email,password,role) VALUES(?,?,?,?,?)')
    .run(companyId, name, mail, hashPassword(pass), role).lastInsertRowid);
}
function publicUser(u) { return { id: u.id, companyId: u.company_id, name: u.name, email: u.email, role: u.role }; }
function company(id) {
  const c = db.prepare('SELECT * FROM companies WHERE id=?').get(id);
  return c ? { ...c, settings: JSON.parse(c.settings), active: !!c.active } : null;
}
function optStr(v, max = 160) {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') fail(400, 'Invalid text value.');
  return v.trim().slice(0, max);
}
function calculate(body, settings) {
  const d = {
    farmer: str(body.farmer, 'Farmer name'),
    location: str(body.location, 'Farmer location'),
    phone: optStr(body.phone, 30),
    notes: optStr(body.notes, 500),
    price: num(body.price, 'Price per quintal', 0.01, 1e6),
    bags: num(body.bags, 'Bags', 0, 1e6, true),
    bagWeight: num(body.bagWeight ?? settings.bagWeight, 'Weight per bag', 0.01, 1000),
    extraKg: num(body.extraKg ?? 0, 'Extra kilograms', 0, 1e6),
    variety: str(body.variety, 'Variety'),
    feesApplicable: body.feesApplicable === true,
    daduvaiRate: num(body.daduvaiRate ?? settings.daduvai, 'Daduvai rate', 0, 1e5),
    labourRate: num(body.labourRate ?? settings.labour, 'Labour rate', 0, 1e5),
    cashPercent: num(body.cashPercent ?? settings.cashPercent, 'Cash cutting percentage', 0, 100),
    purchaseAt: timestamp(body.purchaseAt || now(), 'Purchase date')
  };
  if (!settings.varieties.includes(d.variety)) fail(400, 'Choose a variety from company settings.');
  d.totalKg = Math.round((d.bags * d.bagWeight + d.extraKg) * 1000) / 1000;
  if (d.totalKg <= 0) fail(400, 'Purchase weight must be greater than zero.');
  d.quintals = d.totalKg / 100;
  d.gross = cents(d.quintals * d.price);
  d.daduvai = d.feesApplicable ? cents(d.bags * d.daduvaiRate) : 0;
  d.labour = d.feesApplicable ? cents(d.bags * d.labourRate) : 0;
  d.cash = d.feesApplicable ? Math.round(d.gross * d.cashPercent / 100) : 0;
  d.fees = d.daduvai + d.labour + d.cash;
  d.net = d.gross - d.fees;
  if (d.net < 0) fail(400, 'Market fees exceed the purchase value.');
  return d;
}
function calculateSale(body, settings) {
  const d = {
    buyer: str(body.buyer, 'Mill / buyer name'),
    location: optStr(body.location, 160),
    phone: optStr(body.phone, 30),
    vehicle: optStr(body.vehicle, 40),
    notes: optStr(body.notes, 500),
    price: num(body.price, 'Selling price per quintal', 0.01, 1e6),
    bags: num(body.bags, 'Bags', 0, 1e6, true),
    bagWeight: num(body.bagWeight ?? settings.bagWeight, 'Weight per bag', 0.01, 1000),
    extraKg: num(body.extraKg ?? 0, 'Extra kilograms', 0, 1e6),
    variety: str(body.variety, 'Variety'),
    transport: num(body.transport ?? 0, 'Transport / expenses', 0, 1e8),
    saleAt: timestamp(body.saleAt || now(), 'Dispatch date')
  };
  if (!settings.varieties.includes(d.variety)) fail(400, 'Choose a variety from company settings.');
  d.totalKg = Math.round((d.bags * d.bagWeight + d.extraKg) * 1000) / 1000;
  if (d.totalKg <= 0) fail(400, 'Dispatch weight must be greater than zero.');
  d.quintals = d.totalKg / 100;
  d.gross = cents(d.quintals * d.price);
  d.expenses = cents(d.transport);
  d.net = d.gross - d.expenses;
  if (d.net < 0) fail(400, 'Expenses exceed the sale value.');
  return d;
}
function audit(id, uid, action, changes) {
  db.prepare('INSERT INTO audit(purchase_id,user_id,at,action,changes) VALUES(?,?,?,?,?)')
    .run(id, uid, now(), action, JSON.stringify(changes));
}
const inr = paise => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function notify(companyId, category, title, body, refType = '', refId = null) {
  db.prepare('INSERT INTO notifications(company_id,category,title,body,ref_type,ref_id,created_at,is_read) VALUES(?,?,?,?,?,?,?,0)')
    .run(companyId ?? null, category, String(title).slice(0, 120), String(body).slice(0, 500), refType, refId ?? null, now());
}
function paid(id) { return db.prepare('SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE purchase_id=?').get(id).n; }
function getPurchase(id, cid) {
  const p = db.prepare('SELECT * FROM purchases WHERE id=? AND company_id=?').get(id, cid);
  if (!p) fail(404, 'Purchase not found.');
  return p;
}
function parseCommitments(body, maxPaise) {
  if (Array.isArray(body.commitments)) {
    if (body.commitments.length > 10) fail(400, 'Maximum 10 committed dates allowed.');
    const list = body.commitments.map(item => ({
      dueAt: timestamp(item?.dueAt, 'Committed date'),
      amount: cents(num(item?.amount, 'Settlement amount', 0.01, 1e8))
    })).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
    const total = list.reduce((s, x) => s + x.amount, 0);
    if (total > maxPaise) fail(400, 'Total committed amount exceeds the remaining balance.');
    return { commitments: list, dueAt: list.length ? list[0].dueAt : null };
  }
  return { commitments: [], dueAt: body.dueAt ? timestamp(body.dueAt, 'Committed date') : null };
}
function serializePurchase(p) {
  const payments = db.prepare(`SELECT p.*, u.name AS userName FROM payments p JOIN users u ON u.id=p.user_id
    WHERE purchase_id=? ORDER BY paid_at, p.id`).all(p.id);
  const d = JSON.parse(p.details);
  const totalPaid = payments.reduce((s, x) => s + x.amount, 0);
  const due = Math.max(0, d.net - totalPaid), overpaid = Math.max(0, totalPaid - d.net);
  let commitments = [];
  try { commitments = JSON.parse(p.commitments || '[]'); } catch { commitments = []; }
  if (!Array.isArray(commitments)) commitments = [];
  let overdue = false;
  if (due > 0) {
    if (commitments.length) {
      let remPaid = totalPaid;
      for (const c of commitments) {
        if (remPaid >= c.amount) remPaid -= c.amount;
        else { overdue = Date.parse(c.dueAt) < Date.now(); break; }
      }
    } else {
      overdue = !!p.due_at && Date.parse(p.due_at) < Date.now();
    }
  }
  return { id: p.id, revision: p.revision, createdAt: p.created_at, createdBy: p.created_by,
    employee: db.prepare('SELECT name FROM users WHERE id=?').get(p.created_by).name,
    ...d, dueAt: p.due_at, commitments, payments, paid: totalPaid, due, overpaid,
    status: overpaid > 0 ? 'Overpaid' : due <= 0 ? 'Paid' : totalPaid > 0 ? 'Partially Paid' : 'Unpaid',
    overdue };
}
function addPurchase(cid, uid, body) {
  return transaction(() => {
    const key = body.requestKey ? str(body.requestKey, 'Purchase reference', 100) : null;
    const existing = key && db.prepare('SELECT purchase_id FROM purchase_requests WHERE company_id=? AND request_key=?').get(cid, key);
    if (existing) return existing.purchase_id;
    const c = company(cid);
    const d = calculate(body, c.settings);
    const initialPaise = Number(body.initialPaid) > 0 ? cents(num(body.initialPaid, 'Payment amount', 0.01, 1e8)) : 0;
    const remainingDue = Math.max(0, d.net - initialPaise);
    const { commitments, dueAt } = parseCommitments(body, remainingDue);
    const id = Number(db.prepare('INSERT INTO purchases(company_id,created_by,created_at,details,due_at,commitments) VALUES(?,?,?,?,?,?)')
      .run(cid, uid, now(), JSON.stringify(d), dueAt, JSON.stringify(commitments)).lastInsertRowid);
    audit(id, uid, 'Created purchase', {});
    if (key) db.prepare('INSERT INTO purchase_requests VALUES(?,?,?)').run(cid, key, id);
    if (initialPaise > 0) writePayment(id, uid, {
      amount: body.initialPaid, paidAt: body.paidAt, method: body.method, requestKey: 'initial'
    });
    return id;
  });
}
function getSale(id, cid) {
  const s = db.prepare('SELECT * FROM sales WHERE id=? AND company_id=?').get(id, cid);
  if (!s) fail(404, 'Sale not found.');
  return s;
}
function saleReceived(id) { return db.prepare('SELECT COALESCE(SUM(amount),0) AS n FROM sale_payments WHERE sale_id=?').get(id).n; }
function serializeSale(s) {
  const payments = db.prepare(`SELECT p.*, u.name AS userName FROM sale_payments p JOIN users u ON u.id=p.user_id
    WHERE sale_id=? ORDER BY paid_at, p.id`).all(s.id);
  const d = JSON.parse(s.details);
  const received = payments.reduce((sum, x) => sum + x.amount, 0);
  const due = Math.max(0, d.net - received), overpaid = Math.max(0, received - d.net);
  return { id: s.id, revision: s.revision, createdAt: s.created_at, createdBy: s.created_by,
    employee: db.prepare('SELECT name FROM users WHERE id=?').get(s.created_by).name,
    ...d, payments, received, due, overpaid,
    status: overpaid > 0 ? 'Overpaid' : due <= 0 ? 'Received' : received > 0 ? 'Partially Received' : 'Pending' };
}
function writeSalePayment(id, uid, body) {
  const key = str(body.requestKey, 'Payment reference', 100);
  const existing = db.prepare('SELECT id FROM sale_payments WHERE sale_id=? AND request_key=?').get(id, key);
  if (existing) return existing.id;
  const s = db.prepare('SELECT * FROM sales WHERE id=?').get(id);
  const amount = cents(num(body.amount, 'Payment amount', 0.01, 1e8));
  if (amount > JSON.parse(s.details).net - saleReceived(id)) fail(400, 'Receipt exceeds the outstanding receivable.');
  const method = str(body.method || 'Bank Transfer', 'Payment method', 40);
  const at = timestamp(body.paidAt || now(), 'Payment date');
  const notes = typeof body.notes === 'string' ? body.notes.slice(0, 500) : '';
  const paymentId = Number(db.prepare('INSERT INTO sale_payments(sale_id,user_id,amount,paid_at,method,notes,request_key) VALUES(?,?,?,?,?,?,?)')
    .run(id, uid, amount, at, method, notes, key).lastInsertRowid);
  const actor = db.prepare('SELECT name FROM users WHERE id=?').get(uid).name;
  const buyer = JSON.parse(s.details).buyer;
  notify(s.company_id, 'payment', 'Mill receipt recorded', inr(amount) + ' received from ' + buyer + ' (' + method + ') by ' + actor + (notes ? ' · ' + notes : ''), 'sale', id);
  return paymentId;
}
function addSale(cid, uid, body) {
  return transaction(() => {
    const key = body.requestKey ? str(body.requestKey, 'Sale reference', 100) : null;
    const existing = key && db.prepare('SELECT sale_id FROM sale_requests WHERE company_id=? AND request_key=?').get(cid, key);
    if (existing) return existing.sale_id;
    const c = company(cid);
    const d = calculateSale(body, c.settings);
    const id = Number(db.prepare('INSERT INTO sales(company_id,created_by,created_at,details) VALUES(?,?,?,?)')
      .run(cid, uid, now(), JSON.stringify(d)).lastInsertRowid);
    if (key) db.prepare('INSERT INTO sale_requests VALUES(?,?,?)').run(cid, key, id);
    if (Number(body.initialReceived) > 0) writeSalePayment(id, uid, {
      amount: body.initialReceived, paidAt: body.paidAt, method: body.method, requestKey: 'initial'
    });
    return id;
  });
}
function addPayment(id, uid, body) {
  return transaction(() => writePayment(id, uid, body));
}
function writePayment(id, uid, body) {
    const key = str(body.requestKey, 'Payment reference', 100);
    const existing = db.prepare('SELECT id FROM payments WHERE purchase_id=? AND request_key=?').get(id, key);
    if (existing) return existing.id;
    const p = db.prepare('SELECT * FROM purchases WHERE id=?').get(id);
    const amount = cents(num(body.amount, 'Payment amount', 0.01, 1e8));
    if (amount > JSON.parse(p.details).net - paid(id)) fail(400, 'Payment exceeds the outstanding balance.');
    const method = str(body.method || 'Cash', 'Payment method', 40);
    const at = timestamp(body.paidAt || now(), 'Payment date');
    const notes = typeof body.notes === 'string' ? body.notes.slice(0, 500) : '';
    const paymentId = Number(db.prepare('INSERT INTO payments(purchase_id,user_id,amount,paid_at,method,notes,request_key) VALUES(?,?,?,?,?,?,?)')
      .run(id, uid, amount, at, method, notes, key).lastInsertRowid);
    audit(id, uid, 'Recorded payment', { amount, paidAt: at, method });
    const actor = db.prepare('SELECT name FROM users WHERE id=?').get(uid).name;
    const farmer = JSON.parse(p.details).farmer;
    notify(p.company_id, 'payment', 'Payment recorded', inr(amount) + ' paid to ' + farmer + ' (' + method + ') by ' + actor + (notes ? ' · ' + notes : ''), 'purchase', id);
    return paymentId;
}
function session(res, uid) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'), uid, Date.now() + 7 * 86400000);
  res.setHeader('Set-Cookie', 'paddy_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800' + (process.env.SECURE_COOKIES === '1' ? '; Secure' : ''));
}
function sessionUser(req) {
  const token = /(?:^|;\s*)paddy_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (!token) return null;
  return db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token=? AND s.expires>? AND u.active=1`).get(crypto.createHash('sha256').update(token).digest('hex'), Date.now());
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > 100000) { reject(Object.assign(Error('Request too large.'), { status: 413 })); req.destroy(); } });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(Object.assign(Error('Invalid JSON.'), { status: 400 })); } });
    req.on('error', reject);
  });
}
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
}
function owner(u) { if (u.role !== 'owner') fail(403, 'Owner access required.'); }
function admin(u) { if (u.role !== 'admin') fail(403, 'Platform admin access required.'); }
const attempts = new Map();
function throttle(req) {
  const ip = req.socket.remoteAddress;
  const t = Date.now();
  const entry = attempts.get(ip) || { start: t, count: 0 };
  if (t - entry.start > 60000) { entry.start = t; entry.count = 0; }
  entry.count++; attempts.set(ip, entry);
  if (entry.count > 25) fail(429, 'Too many attempts. Try again in a minute.');
}
async function api(req, res, url) {
  const route = url.pathname, method = req.method;
  if (!['GET', 'HEAD'].includes(method)) {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) fail(403, 'Cross-origin requests are not allowed.');
    if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'JSON required.');
  }
  if (route === '/api/meta' && method === 'GET') {
    const hasAdmin = !!db.prepare("SELECT id FROM users WHERE role='admin'").get();
    return json(res, 200, { ok: true, hasAdmin });
  }
  if (route === '/api/admin/setup' && method === 'POST') {
    throttle(req);
    if (db.prepare("SELECT id FROM users WHERE role='admin'").get()) fail(409, 'Platform admin already exists. Please sign in.');
    const b = await readBody(req), name = str(b.name, 'Name'), mail = email(b.email), pass = password(b.password);
    const uid = transaction(() => makeUser(null, name, mail, pass, 'admin'));
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
    session(res, uid);
    return json(res, 201, { user: publicUser(u) });
  }
  if (route === '/api/login' && method === 'POST') {
    throttle(req);
    const b = await readBody(req), mail = email(b.email);
    const u = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(mail);
    if (typeof b.password !== 'string' || b.password.length > 200 || !u || !verifyPassword(b.password, u.password)) fail(401, 'Incorrect email or password.');
    if (b.portal === 'admin' && u.role !== 'admin') fail(403, 'Platform admin account required for the Admin Portal.');
    session(res, u.id); return json(res, 200, { user: publicUser(u) });
  }
  if (route === '/api/recover' && method === 'POST') {
    throttle(req);
    const b = await readBody(req), mail = email(b.email), pass = password(b.password);
    const u = db.prepare('SELECT id, role FROM users WHERE email=? AND active=1').get(mail);
    if (!u) fail(404, 'No active account found with this email.');
    if (b.portal === 'admin' && u.role !== 'admin') fail(403, 'Platform admin account required for the Admin Portal.');
    transaction(() => {
      db.prepare('UPDATE users SET password=? WHERE id=?').run(hashPassword(pass), u.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    });
    return json(res, 200, { ok: true });
  }
  if (route === '/api/signup' && method === 'POST') {
    throttle(req);
    const b = await readBody(req), name = str(b.name, 'Name'), business = str(b.company, 'Company name');
    const mail = email(b.email), pass = password(b.password);
    const uid = transaction(() => {
      const expiry = new Date(Date.now() + 14 * 86400000).toISOString();
      const cid = Number(db.prepare('INSERT INTO companies(name,settings,expires) VALUES(?,?,?)').run(business, JSON.stringify(defaults()), expiry).lastInsertRowid);
      notify(null, 'admin', 'New company registered', business + ' signed up (' + name + ')', 'company', cid);
      return makeUser(cid, name, mail, pass, 'owner');
    });
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(uid);
    session(res, uid); return json(res, 201, { user: publicUser(u) });
  }
  const u = sessionUser(req);
  if (!u) fail(401, 'Please log in.');
  if (route === '/api/logout' && method === 'POST') {
    const token = /paddy_session=([a-f0-9]{64})/.exec(req.headers.cookie || '')[1];
    db.prepare('DELETE FROM sessions WHERE token=?').run(crypto.createHash('sha256').update(token).digest('hex'));
    res.setHeader('Set-Cookie', 'paddy_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    return json(res, 200, { ok: true });
  }
  if (route === '/api/me' && method === 'GET') return json(res, 200, { user: publicUser(u) });
  if (route === '/api/notifications/read' && method === 'POST') {
    const b = await readBody(req);
    if (u.role === 'admin') {
      if (b.id) db.prepare('UPDATE notifications SET is_read=1 WHERE id=? AND company_id IS NULL').run(Number(b.id));
      else db.prepare('UPDATE notifications SET is_read=1 WHERE company_id IS NULL').run();
    } else {
      if (b.id) db.prepare('UPDATE notifications SET is_read=1 WHERE id=? AND company_id=?').run(Number(b.id), u.company_id);
      else db.prepare('UPDATE notifications SET is_read=1 WHERE company_id=?').run(u.company_id);
    }
    return json(res, 200, { ok: true });
  }
  if (u.role === 'admin') {
    if (route === '/api/admin' && method === 'GET') return json(res, 200, {
      companies: db.prepare('SELECT id,name,plan,expires,active FROM companies ORDER BY id DESC').all(),
      plans: db.prepare('SELECT * FROM plans').all(),
      requests: db.prepare('SELECT r.*,c.name AS companyName FROM subscription_requests r JOIN companies c ON c.id=r.company_id ORDER BY r.id DESC').all(),
      payments: db.prepare('SELECT p.*,c.name AS companyName FROM subscription_payments p JOIN companies c ON c.id=p.company_id ORDER BY p.id DESC LIMIT 100').all(),
      revenue: db.prepare('SELECT COALESCE(SUM(amount),0) AS total FROM subscription_payments').get().total,
      notifications: db.prepare('SELECT * FROM notifications WHERE company_id IS NULL ORDER BY id DESC LIMIT 50').all()
    });
    if (route === '/api/admin/plans' && method === 'POST') {
      const b = await readBody(req), name = str(b.name, 'Plan name', 40);
      const pricePaise = cents(num(b.price, 'Plan price', 0, 1e7));
      const months = num(b.months, 'Months', 1, 120, true);
      db.prepare('INSERT OR REPLACE INTO plans VALUES(?,?,?)').run(name, pricePaise, months);
      notify(null, 'admin', 'Plan pricing updated', name + ' set to ' + inr(pricePaise) + ' / ' + months + ' mo', 'plan', null);
      return json(res, 200, { ok: true });
    }
    if (route === '/api/admin/notifications' && method === 'POST') {
      const b = await readBody(req);
      const title = str(b.title, 'Title', 120);
      const msg = str(b.body, 'Message', 500);
      transaction(() => {
        if (b.companyId === 'all') {
          for (const row of db.prepare('SELECT id FROM companies WHERE active=1').all())
            notify(row.id, 'admin', title, msg, 'subscription', row.id);
        } else {
          const cid = num(b.companyId, 'Company', 1, 1e9, true);
          if (!db.prepare('SELECT id FROM companies WHERE id=?').get(cid)) fail(404, 'Company not found.');
          notify(cid, 'admin', title, msg, 'subscription', cid);
        }
      });
      return json(res, 201, { ok: true });
    }
    const m = /^\/api\/admin\/companies\/(\d+)$/.exec(route);
    if (m && method === 'PATCH') {
      const b = await readBody(req);
      const plan = str(b.plan, 'Plan');
      if (!db.prepare('SELECT name FROM plans WHERE name=?').get(plan)) fail(400, 'Unknown plan.');
      const cid = Number(m[1]), expires = timestamp(b.expires, 'Expiry');
      const amount = cents(num(b.amount ?? 0, 'Subscription payment', 0, 1e7));
      const note = optStr(b.note, 300);
      transaction(() => {
        const result = db.prepare('UPDATE companies SET plan=?, expires=?, active=? WHERE id=?').run(plan, expires, b.active ? 1 : 0, cid);
        if (!result.changes) fail(404, 'Company not found.');
        if (amount) db.prepare('INSERT INTO subscription_payments(company_id,plan,amount,at) VALUES(?,?,?,?)').run(cid, plan, amount, now());
        db.prepare('UPDATE subscription_requests SET resolved=1 WHERE company_id=? AND plan=?').run(cid, plan);
        const summary = 'Plan: ' + plan + ' · Valid until ' + expires.slice(0, 10) +
          (amount ? ' · Payment ' + inr(amount) + ' recorded' : '') +
          (!b.active ? ' · Account suspended' : '') +
          (note ? ' · ' + note : '');
        notify(cid, 'admin', 'Subscription updated by Admin', summary, 'subscription', cid);
      });
      return json(res, 200, { ok: true });
    }
    fail(403, 'Company access required.');
  }
  const c = company(u.company_id);
  if (!c || !c.active) fail(403, 'Company account is suspended.');
  if (route === '/api/data' && method === 'GET') {
    const purchases = db.prepare('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC').all(c.id).map(serializePurchase);
    const sales = db.prepare('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC').all(c.id).map(serializeSale);
    const team = db.prepare('SELECT id,name,email,role,active FROM users WHERE company_id=? ORDER BY id').all(c.id);
    const requests = db.prepare('SELECT * FROM subscription_requests WHERE company_id=? ORDER BY id DESC').all(c.id);
    const notifications = db.prepare('SELECT * FROM notifications WHERE company_id=? ORDER BY id DESC LIMIT 50').all(c.id);
    return json(res, 200, { user: publicUser(u), company: c, purchases, sales, team, requests, notifications, plans: db.prepare('SELECT * FROM plans').all() });
  }
  if (route === '/api/subscription/request' && method === 'POST') {
    owner(u); const b = await readBody(req), plan = str(b.plan, 'Plan');
    if (!db.prepare('SELECT name FROM plans WHERE name=?').get(plan)) fail(400, 'Unknown plan.');
    if (!db.prepare('SELECT id FROM subscription_requests WHERE company_id=? AND plan=? AND resolved=0').get(c.id, plan)) {
      db.prepare('INSERT INTO subscription_requests(company_id,plan,created_at) VALUES(?,?,?)').run(c.id, plan, now());
      notify(null, 'admin', 'Subscription request', c.name + ' requested ' + plan + ' plan', 'company', c.id);
    }
    return json(res, 201, { ok: true });
  }
  if (route === '/api/settings' && method === 'PUT') {
    owner(u);
    const b = await readBody(req);
    if (!Array.isArray(b.varieties) || b.varieties.length < 1 || b.varieties.length > 100) fail(400, 'Add at least one variety.');
    const settings = { bagWeight: num(b.bagWeight, 'Weight per bag', .01, 1000), daduvai: num(b.daduvai, 'Daduvai rate', 0, 1e5),
      labour: num(b.labour, 'Labour rate', 0, 1e5), cashPercent: num(b.cashPercent, 'Cash cutting', 0, 100),
      varieties: [...new Set(b.varieties.map(x => str(x, 'Variety', 80)))] };
    db.prepare('UPDATE companies SET name=?,settings=? WHERE id=?').run(str(b.name, 'Company name'), JSON.stringify(settings), c.id);
    return json(res, 200, { ok: true });
  }
  if (route === '/api/team' && method === 'POST') {
    owner(u);
    const b = await readBody(req);
    makeUser(c.id, str(b.name, 'Employee name'), email(b.email), password(b.password), 'employee');
    return json(res, 201, { ok: true });
  }
  const teamMatch = /^\/api\/team\/(\d+)$/.exec(route);
  if (teamMatch && method === 'PATCH') {
    owner(u); const b = await readBody(req);
    if (b.password) {
      const r = db.prepare("UPDATE users SET password=? WHERE id=? AND company_id=? AND role='employee'")
        .run(hashPassword(password(b.password)), Number(teamMatch[1]), c.id);
      if (!r.changes) fail(404, 'Employee not found.');
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(Number(teamMatch[1]));
      return json(res, 200, { ok: true });
    }
    const r = db.prepare("UPDATE users SET active=? WHERE id=? AND company_id=? AND role='employee'").run(b.active ? 1 : 0, Number(teamMatch[1]), c.id);
    if (!r.changes) fail(404, 'Employee not found.');
    return json(res, 200, { ok: true });
  }
  if (route === '/api/purchases' && method === 'POST') {
    if (Date.parse(c.expires) < Date.now()) fail(403, 'Subscription expired. Contact the platform administrator.');
    const id = addPurchase(c.id, u.id, await readBody(req));
    return json(res, 201, { id });
  }
  const m = /^\/api\/purchases\/(\d+)(?:\/(payments|audit|commitment))?$/.exec(route);
  if (m) {
    const id = Number(m[1]), p = getPurchase(id, c.id), sub = m[2];
    if (sub === 'audit' && method === 'GET') {
      const rows = db.prepare('SELECT a.*, u.name AS userName FROM audit a JOIN users u ON u.id=a.user_id WHERE purchase_id=? ORDER BY a.id DESC').all(id);
      return json(res, 200, { audit: rows.map(x => ({ ...x, changes: JSON.parse(x.changes) })) });
    }
    if (sub === 'payments' && method === 'POST') {
      addPayment(id, u.id, await readBody(req)); return json(res, 201, { ok: true });
    }
    if (sub === 'commitment' && method === 'PATCH') {
      const b = await readBody(req);
      const remainingDue = Math.max(0, JSON.parse(p.details).net - paid(id));
      const { commitments, dueAt } = parseCommitments(b, remainingDue);
      transaction(() => {
        db.prepare('UPDATE purchases SET due_at=?, commitments=? WHERE id=?').run(dueAt, JSON.stringify(commitments), id);
        audit(id, u.id, 'Updated commitment', { old: p.due_at, new: dueAt, count: commitments.length });
        const farmer = JSON.parse(p.details).farmer;
        notify(c.id, 'reminder', 'Commitment updated', farmer + ' · ' + (commitments.length ? commitments.length + ' settlement(s) scheduled' : 'Commitment cleared') + ' by ' + u.name, 'purchase', id);
      });
      return json(res, 200, { ok: true });
    }
    if (!sub && method === 'PATCH') {
      const b = await readBody(req);
      transaction(() => {
        const current = getPurchase(id, c.id);
        if (b.revision !== undefined && Number(b.revision) !== current.revision) fail(409, 'This purchase changed. Reopen it before editing.');
        const old = JSON.parse(current.details);
        const settings = { ...c.settings, varieties: [...new Set([...c.settings.varieties, old.variety])] };
        const updated = calculate(b, settings);
        const labels = ['farmer','location','phone','notes','price','bags','bagWeight','extraKg','variety','feesApplicable','daduvaiRate','labourRate','cashPercent','purchaseAt'];
        const changes = labels.filter(k => (old[k] ?? '') !== (updated[k] ?? '')).map(k => ({ field: k, old: old[k] ?? '', new: updated[k] ?? '' }));
        db.prepare('UPDATE purchases SET details=?, revision=revision+1 WHERE id=?').run(JSON.stringify(updated), id);
        if (changes.length) audit(id, u.id, 'Edited purchase', changes);
      });
      return json(res, 200, { ok: true });
    }
  }
  if (route === '/api/sales' && method === 'POST') {
    if (Date.parse(c.expires) < Date.now()) fail(403, 'Subscription expired. Contact the platform administrator.');
    const id = addSale(c.id, u.id, await readBody(req));
    return json(res, 201, { id });
  }
  const sm = /^\/api\/sales\/(\d+)(?:\/(payments))?$/.exec(route);
  if (sm) {
    const id = Number(sm[1]), s = getSale(id, c.id), sub = sm[2];
    if (sub === 'payments' && method === 'POST') {
      const b = await readBody(req);
      transaction(() => writeSalePayment(id, u.id, b));
      return json(res, 201, { ok: true });
    }
    if (!sub && method === 'PATCH') {
      const b = await readBody(req);
      transaction(() => {
        const current = getSale(id, c.id);
        if (b.revision !== undefined && Number(b.revision) !== current.revision) fail(409, 'This dispatch changed. Reopen it before editing.');
        const old = JSON.parse(current.details);
        const settings = { ...c.settings, varieties: [...new Set([...c.settings.varieties, old.variety])] };
        const updated = calculateSale(b, settings);
        db.prepare('UPDATE sales SET details=?, revision=revision+1 WHERE id=?').run(JSON.stringify(updated), id);
      });
      return json(res, 200, { ok: true });
    }
  }
  fail(404, 'Endpoint not found.');
}

if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
  const mail = email(process.env.ADMIN_EMAIL);
  if (!db.prepare('SELECT id FROM users WHERE email=?').get(mail)) {
    makeUser(null, 'Platform Admin', mail, password(process.env.ADMIN_PASSWORD), 'admin');
  }
}
const backupDir = process.env.BACKUP_DIR || path.join(dataDir, 'backups');
async function dailyBackup() {
  if (process.env.DISABLE_BACKUP === '1') return;
  try {
    fs.mkdirSync(backupDir, { recursive:true });
    const target = path.join(backupDir, 'paddy-' + now().slice(0,10) + '.sqlite');
    if (!fs.existsSync(target)) await backup(db, target);
  } catch (e) { console.error('Daily backup failed:', e.message); }
}
dailyBackup();
setInterval(dailyBackup, 60 * 60 * 1000).unref();
const staticFiles = { '/': ['index.html','text/html'], '/admin': ['index.html','text/html'], '/i18n.js': ['i18n.js','text/javascript'],
  '/app.js': ['app.js','text/javascript'], '/style.css': ['style.css','text/css'], '/mark.svg': ['mark.svg','image/svg+xml'] };
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const file = staticFiles[url.pathname];
    if (!file || !['GET','HEAD'].includes(req.method)) return json(res, 404, { error: 'Not found.' });
    res.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(path.join(__dirname, 'public', file[0])));
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong. Please try again.' });
  }
});
server.listen(port, host, () => {
  const actualPort = server.address().port;
  console.log('PaddyLedger Trader Portal: http://localhost:' + actualPort);
  console.log('PaddyLedger Admin Portal:  http://localhost:' + actualPort + '/admin');
});
