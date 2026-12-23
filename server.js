const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync, backup } = require('node:sqlite');
const mailer = require('./mailer');

const isVercel = Boolean(process.env.VERCEL);

// Load .env if present without overriding existing process.env
try {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    for (const rawLine of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (k && process.env[k] === undefined) process.env[k] = v;
    }
  }
} catch {}

let actualServerPort = Number(process.env.PORT || 3000);

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const dataDir = isVercel ? path.join(os.tmpdir(), 'paddyledger') : path.join(__dirname, 'data');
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
  CREATE TABLE IF NOT EXISTS platform_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS email_logs (
    id INTEGER PRIMARY KEY,
    company_id INTEGER REFERENCES companies(id),
    view_token TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    recipients TEXT NOT NULL,
    subject TEXT NOT NULL,
    html TEXT NOT NULL,
    status TEXT NOT NULL,
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    sent_at TEXT
  );
  CREATE TABLE IF NOT EXISTS automated_runs (
    run_key TEXT PRIMARY KEY,
    ran_at TEXT NOT NULL
  );
  INSERT OR IGNORE INTO plans VALUES ('Monthly', 0, 1), ('Yearly', 0, 12);
  CREATE INDEX IF NOT EXISTS purchases_company ON purchases(company_id);
  CREATE INDEX IF NOT EXISTS payments_purchase ON payments(purchase_id);
  CREATE INDEX IF NOT EXISTS audit_purchase ON audit(purchase_id);
  CREATE INDEX IF NOT EXISTS sales_company ON sales(company_id);
  CREATE INDEX IF NOT EXISTS sale_payments_sale ON sale_payments(sale_id);
  CREATE INDEX IF NOT EXISTS notifications_company ON notifications(company_id, id DESC);
  CREATE INDEX IF NOT EXISTS email_logs_company ON email_logs(company_id, id DESC);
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
function optEmail(v) {
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return '';
  return email(v);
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
    farmerEmail: optEmail(body.farmerEmail),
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
    buyerEmail: optEmail(body.buyerEmail),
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
function getEmailSettings() {
  let saved = {};
  try {
    const row = db.prepare("SELECT value FROM platform_settings WHERE key='email'").get();
    if (row) saved = JSON.parse(row.value);
  } catch {}
  return {
    companyEmail: saved.companyEmail || process.env.COMPANY_EMAIL || process.env.SMTP_USER || mailer.COMPANY_DEFAULT_EMAIL,
    smtpHost: saved.smtpHost || process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: Number(saved.smtpPort || process.env.SMTP_PORT || 465),
    smtpUser: saved.smtpUser || process.env.SMTP_USER || mailer.COMPANY_DEFAULT_EMAIL,
    smtpPass: saved.smtpPass || process.env.SMTP_PASS || '',
    autoPaymentAlerts: saved.autoPaymentAlerts !== false,
    autoFestivalGreetings: saved.autoFestivalGreetings !== false,
    publicUrl: saved.publicUrl || process.env.PUBLIC_URL || ''
  };
}
function publicEmailSettings() {
  const cfg = getEmailSettings();
  return {
    companyEmail: cfg.companyEmail, smtpHost: cfg.smtpHost, smtpPort: cfg.smtpPort, smtpUser: cfg.smtpUser,
    hasSmtpPass: Boolean(cfg.smtpPass), autoPaymentAlerts: cfg.autoPaymentAlerts,
    autoFestivalGreetings: cfg.autoFestivalGreetings, publicUrl: cfg.publicUrl
  };
}
function adminEmails() {
  const cfg = getEmailSettings();
  const rows = db.prepare("SELECT email FROM users WHERE role='admin' AND active=1").all().map(r => r.email);
  return [...new Set([cfg.companyEmail, ...rows].filter(Boolean))];
}
function companyEmails(cid) {
  return db.prepare('SELECT email FROM users WHERE company_id=? AND active=1').all(cid).map(r => r.email);
}
function purchaseRecipients(cid, farmerEmail, actorId) {
  const owners = db.prepare("SELECT email FROM users WHERE company_id=? AND role='owner' AND active=1").all(cid).map(r => r.email);
  const actor = actorId ? db.prepare('SELECT email FROM users WHERE id=?').get(actorId)?.email : '';
  return [...new Set([farmerEmail, ...owners, actor, ...adminEmails()].filter(Boolean).map(x => String(x).toLowerCase()))];
}
function dispatchEmail({ companyId, eventType, recipients, build }) {
  const to = [...new Set((recipients || []).filter(Boolean).map(x => String(x).trim().toLowerCase()))];
  if (!to.length) return null;
  const cfg = getEmailSettings();
  const token = crypto.randomBytes(12).toString('hex');
  const baseUrl = (cfg.publicUrl ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL :
      process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL :
        'http://localhost:' + actualServerPort)).replace(/\/+$/, '');
  const viewUrl = baseUrl + '/email/' + token;
  const { subject, html } = build(viewUrl, cfg.companyEmail);
  const canSend = Boolean(cfg.smtpPass) && process.env.DISABLE_SMTP !== '1';
  const status = canSend ? 'sending' : 'queued';
  const logId = Number(db.prepare(
    'INSERT INTO email_logs(company_id,view_token,event_type,recipients,subject,html,status,error,created_at) VALUES(?,?,?,?,?,?,?,?,?)'
  ).run(companyId ?? null, token, eventType, to.join(', '), String(subject).slice(0, 300), html, status, '', now()).lastInsertRowid);
  if (canSend) {
    mailer.sendSmtpEmail(cfg, { to, subject, html }).then(() => {
      db.prepare("UPDATE email_logs SET status='sent', sent_at=?, error='' WHERE id=?").run(now(), logId);
    }).catch(err => {
      db.prepare("UPDATE email_logs SET status='failed', error=? WHERE id=?").run(String(err.message || err).slice(0, 300), logId);
    });
  }
  return { id: logId, viewToken: token, status };
}
function addPurchase(cid, uid, body) {
  let result;
  const id = transaction(() => {
    const key = body.requestKey ? str(body.requestKey, 'Purchase reference', 100) : null;
    const existing = key && db.prepare('SELECT purchase_id FROM purchase_requests WHERE company_id=? AND request_key=?').get(cid, key);
    if (existing) return existing.purchase_id;
    const c = company(cid);
    const d = calculate(body, c.settings);
    const initialPaise = Number(body.initialPaid) > 0 ? cents(num(body.initialPaid, 'Payment amount', 0.01, 1e8)) : 0;
    const remainingDue = Math.max(0, d.net - initialPaise);
    const { commitments, dueAt } = parseCommitments(body, remainingDue);
    const newId = Number(db.prepare('INSERT INTO purchases(company_id,created_by,created_at,details,due_at,commitments) VALUES(?,?,?,?,?,?)')
      .run(cid, uid, now(), JSON.stringify(d), dueAt, JSON.stringify(commitments)).lastInsertRowid);
    audit(newId, uid, 'Created purchase', {});
    if (key) db.prepare('INSERT INTO purchase_requests VALUES(?,?,?)').run(cid, key, newId);
    if (initialPaise > 0) writePayment(newId, uid, {
      amount: body.initialPaid, paidAt: body.paidAt, method: body.method, requestKey: 'initial'
    }, { skipEmail: true });
    result = { c, p: serializePurchase(getPurchase(newId, cid)) };
    return newId;
  });
  if (result) {
    dispatchEmail({
      companyId: cid, eventType: 'purchase_created',
      recipients: purchaseRecipients(cid, result.p.farmerEmail, uid),
      build: (viewUrl, sender) => mailer.purchaseCreatedEmail(result.p, result.c.name, viewUrl, sender)
    });
  }
  return id;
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
function writeSalePayment(id, uid, body, opts = {}) {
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
  if (!opts.skipEmail) {
    const c = company(s.company_id);
    const full = serializeSale(s);
    dispatchEmail({
      companyId: s.company_id, eventType: 'sale_payment',
      recipients: purchaseRecipients(s.company_id, full.buyerEmail, uid),
      build: (viewUrl, sender) => mailer.saleUpdateEmail(full, { amount, method }, actor, c.name, viewUrl, sender)
    });
  }
  return paymentId;
}
function addSale(cid, uid, body) {
  let created;
  const id = transaction(() => {
    const key = body.requestKey ? str(body.requestKey, 'Sale reference', 100) : null;
    const existing = key && db.prepare('SELECT sale_id FROM sale_requests WHERE company_id=? AND request_key=?').get(cid, key);
    if (existing) return existing.sale_id;
    const c = company(cid);
    const d = calculateSale(body, c.settings);
    const newId = Number(db.prepare('INSERT INTO sales(company_id,created_by,created_at,details) VALUES(?,?,?,?)')
      .run(cid, uid, now(), JSON.stringify(d)).lastInsertRowid);
    if (key) db.prepare('INSERT INTO sale_requests VALUES(?,?,?)').run(cid, key, newId);
    if (Number(body.initialReceived) > 0) writeSalePayment(newId, uid, {
      amount: body.initialReceived, paidAt: body.paidAt, method: body.method, requestKey: 'initial'
    }, { skipEmail: true });
    created = { c, sale: serializeSale(getSale(newId, cid)), actor: db.prepare('SELECT name FROM users WHERE id=?').get(uid).name };
    return newId;
  });
  if (created) {
    dispatchEmail({
      companyId: cid, eventType: 'sale_recorded',
      recipients: purchaseRecipients(cid, created.sale.buyerEmail, uid),
      build: (viewUrl, sender) => mailer.saleUpdateEmail(created.sale, null, created.actor, created.c.name, viewUrl, sender)
    });
  }
  return id;
}
function addPayment(id, uid, body) {
  return transaction(() => writePayment(id, uid, body));
}
function writePayment(id, uid, body, opts = {}) {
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
    if (!opts.skipEmail) {
      const c = company(p.company_id);
      const full = serializePurchase(p);
      dispatchEmail({
        companyId: p.company_id, eventType: 'payment_recorded',
        recipients: purchaseRecipients(p.company_id, full.farmerEmail, uid),
        build: (viewUrl, sender) => mailer.paymentRecordedEmail(full, { amount, method }, actor, c.name, viewUrl, sender)
      });
    }
    return paymentId;
}
function session(res, uid) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(crypto.createHash('sha256').update(token).digest('hex'), uid, Date.now() + 7 * 86400000);
  res.setHeader('Set-Cookie', 'paddy_session=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800' + (process.env.SECURE_COOKIES === '1' || isVercel ? '; Secure' : ''));
}
function sessionUser(req) {
  const token = /(?:^|;\s*)paddy_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (!token) return null;
  return db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token=? AND s.expires>? AND u.active=1`).get(crypto.createHash('sha256').update(token).digest('hex'), Date.now());
}
function readBody(req) {
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) {
      const raw = req.body.toString('utf8');
      try { return Promise.resolve(raw ? JSON.parse(raw) : {}); }
      catch { return Promise.reject(Object.assign(Error('Invalid JSON.'), { status: 400 })); }
    }
    if (typeof req.body === 'string') {
      try { return Promise.resolve(req.body ? JSON.parse(req.body) : {}); }
      catch { return Promise.reject(Object.assign(Error('Invalid JSON.'), { status: 400 })); }
    }
    return Promise.resolve(req.body || {});
  }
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
  const fwd = req.headers['x-forwarded-for'];
  const ip = (fwd ? String(fwd).split(',')[0].trim() : '') || req.socket?.remoteAddress || 'unknown';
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
    const allowedHosts = [req.headers['x-forwarded-host'], req.headers.host]
      .filter(Boolean)
      .flatMap(h => String(h).split(',').map(x => x.trim().toLowerCase()));
    if (origin && allowedHosts.length && !allowedHosts.includes(new URL(origin).host.toLowerCase())) {
      fail(403, 'Cross-origin requests are not allowed.');
    }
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
    dispatchEmail({
      companyId: u.company_id, eventType: 'welcome',
      recipients: [mail, ...adminEmails()],
      build: (viewUrl, sender) => mailer.welcomeEmail(business, name, mail, viewUrl, sender)
    });
    session(res, uid); return json(res, 201, { user: publicUser(u) });
  }
  const u = sessionUser(req);
  if (!u) fail(401, 'Please log in.');
  if (route === '/api/logout' && method === 'POST') {
    const token = /paddy_session=([a-f0-9]{64})/.exec(req.headers.cookie || '')[1];
    db.prepare('DELETE FROM sessions WHERE token=?').run(crypto.createHash('sha256').update(token).digest('hex'));
    res.setHeader('Set-Cookie', 'paddy_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + (process.env.SECURE_COOKIES === '1' || isVercel ? '; Secure' : ''));
    return json(res, 200, { ok: true });
  }
  if (route === '/api/me' && method === 'GET') return json(res, 200, { user: publicUser(u) });
  const emailMatch = /^\/api\/emails\/(\d+)$/.exec(route);
  if (emailMatch && method === 'GET') {
    const eid = Number(emailMatch[1]);
    const row = u.role === 'admin'
      ? db.prepare('SELECT * FROM email_logs WHERE id=?').get(eid)
      : db.prepare('SELECT * FROM email_logs WHERE id=? AND company_id=?').get(eid, u.company_id);
    if (!row) fail(404, 'Email not found.');
    return json(res, 200, { email: row });
  }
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
    const summarizeCompany = cRow => {
      const ownerRow = db.prepare("SELECT id,name,email FROM users WHERE company_id=? AND role='owner' ORDER BY id LIMIT 1").get(cRow.id);
      const teamCounts = db.prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN active=1 THEN 1 ELSE 0 END) AS active FROM users WHERE company_id=?').get(cRow.id);
      const pRows = db.prepare('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC').all(cRow.id).map(serializePurchase);
      const sRows = db.prepare('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC').all(cRow.id).map(serializeSale);
      const pendingRequests = db.prepare('SELECT COUNT(*) AS n FROM subscription_requests WHERE company_id=? AND resolved=0').get(cRow.id).n;
      const boughtQtl = pRows.reduce((s, p) => s + Number(p.quintals || 0), 0);
      const soldQtl = sRows.reduce((s, x) => s + Number(x.quintals || 0), 0);
      const lastDates = [...pRows.map(p => p.createdAt), ...sRows.map(x => x.createdAt)].filter(Boolean).sort();
      const nowMs = Date.now(), expMs = Date.parse(cRow.expires);
      const status = !cRow.active ? 'Suspended' : expMs < nowMs ? 'Expired' : expMs <= nowMs + 7 * 86400000 ? 'Expiring soon' : 'Active';
      return {
        id: cRow.id, name: cRow.name, plan: cRow.plan, expires: cRow.expires, active: Boolean(cRow.active), status,
        ownerId: ownerRow?.id || null, ownerName: ownerRow?.name || '—', ownerEmail: ownerRow?.email || '—',
        teamCount: Number(teamCounts?.total || 0), activeUsers: Number(teamCounts?.active || 0),
        pendingRequests,
        purchaseCount: pRows.length,
        totalBags: pRows.reduce((s, p) => s + Number(p.bags || 0), 0),
        totalQuintals: Math.round(boughtQtl * 1000) / 1000,
        totalGross: pRows.reduce((s, p) => s + Number(p.gross || 0), 0),
        totalNet: pRows.reduce((s, p) => s + Number(p.net || 0), 0),
        totalPaid: pRows.reduce((s, p) => s + Number(p.paid || 0), 0),
        totalDue: pRows.reduce((s, p) => s + Number(p.due || 0), 0),
        overdueCount: pRows.filter(p => p.overdue).length,
        saleCount: sRows.length,
        totalSalesNet: sRows.reduce((s, x) => s + Number(x.net || 0), 0),
        totalSalesDue: sRows.reduce((s, x) => s + Number(x.due || 0), 0),
        stockQuintals: Math.round((boughtQtl - soldQtl) * 1000) / 1000,
        lastActivityAt: lastDates.length ? lastDates[lastDates.length - 1] : null
      };
    };
    if (route === '/api/admin' && method === 'GET') {
      const companies = db.prepare('SELECT id,name,plan,expires,active FROM companies ORDER BY id DESC').all().map(summarizeCompany);
      const emailCounts = db.prepare("SELECT SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed FROM email_logs").get();
      const platformStats = {
        totalCompanies: companies.length,
        activeCompanies: companies.filter(c => c.status === 'Active' || c.status === 'Expiring soon').length,
        expiringSoon: companies.filter(c => c.status === 'Expiring soon').length,
        expiredCompanies: companies.filter(c => c.status === 'Expired').length,
        suspendedCompanies: companies.filter(c => c.status === 'Suspended').length,
        totalUsers: companies.reduce((s, c) => s + c.teamCount, 0),
        totalPurchases: companies.reduce((s, c) => s + c.purchaseCount, 0),
        totalQuintals: Math.round(companies.reduce((s, c) => s + c.totalQuintals, 0) * 1000) / 1000,
        totalGross: companies.reduce((s, c) => s + c.totalGross, 0),
        totalPaid: companies.reduce((s, c) => s + c.totalPaid, 0),
        totalDue: companies.reduce((s, c) => s + c.totalDue, 0),
        totalOverdue: companies.reduce((s, c) => s + c.overdueCount, 0),
        totalSalesNet: companies.reduce((s, c) => s + c.totalSalesNet, 0),
        emailsSent: Number(emailCounts?.sent || 0),
        emailsFailed: Number(emailCounts?.failed || 0)
      };
      return json(res, 200, {
        companies, platformStats,
        plans: db.prepare('SELECT * FROM plans').all(),
        requests: db.prepare('SELECT r.*,c.name AS companyName FROM subscription_requests r JOIN companies c ON c.id=r.company_id ORDER BY r.id DESC').all(),
        payments: db.prepare('SELECT p.*,c.name AS companyName FROM subscription_payments p JOIN companies c ON c.id=p.company_id ORDER BY p.id DESC LIMIT 100').all(),
        revenue: db.prepare('SELECT COALESCE(SUM(amount),0) AS total FROM subscription_payments').get().total,
        notifications: db.prepare('SELECT * FROM notifications WHERE company_id IS NULL ORDER BY id DESC LIMIT 50').all(),
        emails: db.prepare('SELECT id,company_id,view_token,event_type,recipients,subject,status,error,created_at,sent_at FROM email_logs ORDER BY id DESC LIMIT 50').all(),
        emailSettings: publicEmailSettings(),
        festivals: mailer.FESTIVALS.map(f => ({ id: f.id, en: f.en, te: f.te, hi: f.hi }))
      });
    }
    const detailMatch = /^\/api\/admin\/companies\/(\d+)$/.exec(route);
    if (detailMatch && method === 'GET') {
      const cid = Number(detailMatch[1]);
      const cRow = db.prepare('SELECT id,name,plan,expires,active FROM companies WHERE id=?').get(cid);
      if (!cRow) fail(404, 'Company not found.');
      return json(res, 200, {
        company: summarizeCompany(cRow),
        team: db.prepare('SELECT id,name,email,role,active FROM users WHERE company_id=? ORDER BY id').all(cid),
        recentPurchases: db.prepare('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC LIMIT 15').all(cid).map(serializePurchase),
        recentSales: db.prepare('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC LIMIT 10').all(cid).map(serializeSale),
        payments: db.prepare('SELECT * FROM subscription_payments WHERE company_id=? ORDER BY id DESC LIMIT 30').all(cid),
        requests: db.prepare('SELECT * FROM subscription_requests WHERE company_id=? ORDER BY id DESC LIMIT 20').all(cid),
        emails: db.prepare('SELECT id,company_id,view_token,event_type,recipients,subject,status,error,created_at,sent_at FROM email_logs WHERE company_id=? ORDER BY id DESC LIMIT 15').all(cid)
      });
    }
    const resetOwnerMatch = /^\/api\/admin\/companies\/(\d+)\/reset-owner-password$/.exec(route);
    if (resetOwnerMatch && method === 'POST') {
      const cid = Number(resetOwnerMatch[1]);
      const b = await readBody(req);
      const newPass = password(b.password);
      const ownerRow = db.prepare("SELECT id,name,email FROM users WHERE company_id=? AND role='owner' ORDER BY id LIMIT 1").get(cid);
      if (!ownerRow) fail(404, 'Company owner not found.');
      transaction(() => {
        db.prepare('UPDATE users SET password=? WHERE id=?').run(hashPassword(newPass), ownerRow.id);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(ownerRow.id);
        notify(cid, 'admin', 'Owner password reset', 'Your owner password was reset by the platform administrator.', 'subscription', cid);
      });
      return json(res, 200, { ok: true });
    }
    if (route === '/api/admin/email-settings' && method === 'PUT') {
      const b = await readBody(req);
      const prev = getEmailSettings();
      const next = {
        companyEmail: email(b.companyEmail || prev.companyEmail),
        smtpHost: str(b.smtpHost || prev.smtpHost, 'SMTP host', 160),
        smtpPort: num(b.smtpPort || prev.smtpPort, 'SMTP port', 1, 65535, true),
        smtpUser: str(b.smtpUser || b.companyEmail || prev.smtpUser, 'SMTP username', 254),
        smtpPass: typeof b.smtpPass === 'string' && b.smtpPass.trim() ? b.smtpPass.trim() : prev.smtpPass,
        autoPaymentAlerts: Boolean(b.autoPaymentAlerts),
        autoFestivalGreetings: Boolean(b.autoFestivalGreetings),
        publicUrl: optStr(b.publicUrl, 250)
      };
      db.prepare("INSERT OR REPLACE INTO platform_settings(key,value) VALUES('email',?)").run(JSON.stringify(next));
      return json(res, 200, { ok: true, emailSettings: publicEmailSettings() });
    }
    if (route === '/api/admin/email-test' && method === 'POST') {
      const b = await readBody(req);
      const cfg = getEmailSettings();
      const target = optEmail(b.to) || cfg.companyEmail;
      const logged = dispatchEmail({
        companyId: null, eventType: 'test',
        recipients: [target],
        build: (viewUrl, sender) => mailer.adminNoticeEmail('PaddyLedger', 'Automated Email Test', 'Your 3-language automated email service (English, Telugu, Hindi) is configured and ready.', viewUrl, sender)
      });
      return json(res, 201, { ok: true, email: logged });
    }
    if (route === '/api/admin/festivals/send' && method === 'POST') {
      const b = await readBody(req);
      const result = runAutomatedFestivals(str(b.festivalId, 'Festival', 60));
      return json(res, 201, { ok: true, ...result });
    }
    if (route === '/api/admin/reminders/run' && method === 'POST') {
      const result = runAutomatedReminders(true);
      return json(res, 200, { ok: true, ...result });
    }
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
      const targets = [];
      transaction(() => {
        if (b.companyId === 'all') {
          for (const row of db.prepare('SELECT id,name FROM companies WHERE active=1').all()) {
            notify(row.id, 'admin', title, msg, 'subscription', row.id);
            targets.push(row);
          }
        } else {
          const cid = num(b.companyId, 'Company', 1, 1e9, true);
          const row = db.prepare('SELECT id,name FROM companies WHERE id=?').get(cid);
          if (!row) fail(404, 'Company not found.');
          notify(cid, 'admin', title, msg, 'subscription', cid);
          targets.push(row);
        }
      });
      for (const row of targets) {
        const owners = db.prepare("SELECT email FROM users WHERE company_id=? AND role='owner' AND active=1").all(row.id).map(r => r.email);
        dispatchEmail({
          companyId: row.id, eventType: 'admin_notice',
          recipients: [...owners, ...adminEmails()],
          build: (viewUrl, sender) => mailer.adminNoticeEmail(row.name, title, msg, viewUrl, sender)
        });
      }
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
      let compName = '';
      transaction(() => {
        const existingComp = db.prepare('SELECT name FROM companies WHERE id=?').get(cid);
        if (!existingComp) fail(404, 'Company not found.');
        compName = existingComp.name;
        db.prepare('UPDATE companies SET plan=?, expires=?, active=? WHERE id=?').run(plan, expires, b.active ? 1 : 0, cid);
        if (amount) db.prepare('INSERT INTO subscription_payments(company_id,plan,amount,at) VALUES(?,?,?,?)').run(cid, plan, amount, now());
        db.prepare('UPDATE subscription_requests SET resolved=1 WHERE company_id=? AND plan=?').run(cid, plan);
        const summary = 'Plan: ' + plan + ' · Valid until ' + expires.slice(0, 10) +
          (amount ? ' · Payment ' + inr(amount) + ' recorded' : '') +
          (!b.active ? ' · Account suspended' : '') +
          (note ? ' · ' + note : '');
        notify(cid, 'admin', 'Subscription updated by Admin', summary, 'subscription', cid);
      });
      const owners = db.prepare("SELECT email FROM users WHERE company_id=? AND role='owner' AND active=1").all(cid).map(r => r.email);
      dispatchEmail({
        companyId: cid, eventType: 'subscription_update',
        recipients: [...owners, ...adminEmails()],
        build: (viewUrl, sender) => mailer.subscriptionUpdateEmail(compName, plan, expires, amount, Boolean(b.active), note, viewUrl, sender)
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
    const emails = db.prepare('SELECT id,company_id,view_token,event_type,recipients,subject,status,error,created_at,sent_at FROM email_logs WHERE company_id=? ORDER BY id DESC LIMIT 30').all(c.id);
    return json(res, 200, { user: publicUser(u), company: c, purchases, sales, team, requests, notifications, emails, plans: db.prepare('SELECT * FROM plans').all() });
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
      const fullCommit = serializePurchase(getPurchase(id, c.id));
      dispatchEmail({
        companyId: c.id, eventType: 'commitment_updated',
        recipients: purchaseRecipients(c.id, fullCommit.farmerEmail, u.id),
        build: (viewUrl, sender) => mailer.commitmentUpdatedEmail(fullCommit, u.name, c.name, viewUrl, sender)
      });
      return json(res, 200, { ok: true });
    }
    if (!sub && method === 'PATCH') {
      const b = await readBody(req);
      let changedList = [];
      transaction(() => {
        const current = getPurchase(id, c.id);
        if (b.revision !== undefined && Number(b.revision) !== current.revision) fail(409, 'This purchase changed. Reopen it before editing.');
        const old = JSON.parse(current.details);
        const settings = { ...c.settings, varieties: [...new Set([...c.settings.varieties, old.variety])] };
        const updated = calculate(b, settings);
        const labels = ['farmer','location','phone','farmerEmail','notes','price','bags','bagWeight','extraKg','variety','feesApplicable','daduvaiRate','labourRate','cashPercent','purchaseAt'];
        changedList = labels.filter(k => (old[k] ?? '') !== (updated[k] ?? '')).map(k => ({ field: k, old: old[k] ?? '', new: updated[k] ?? '' }));
        db.prepare('UPDATE purchases SET details=?, revision=revision+1 WHERE id=?').run(JSON.stringify(updated), id);
        if (changedList.length) audit(id, u.id, 'Edited purchase', changedList);
      });
      if (changedList.length) {
        const fullUpdated = serializePurchase(getPurchase(id, c.id));
        dispatchEmail({
          companyId: c.id, eventType: 'purchase_updated',
          recipients: purchaseRecipients(c.id, fullUpdated.farmerEmail, u.id),
          build: (viewUrl, sender) => mailer.purchaseUpdatedEmail(fullUpdated, changedList, u.name, c.name, viewUrl, sender)
        });
      }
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
if (!isVercel && process.env.DISABLE_BACKUP !== '1') {
  dailyBackup();
  setInterval(dailyBackup, 60 * 60 * 1000).unref();
}
function runAutomatedReminders(force = false) {
  const cfg = getEmailSettings();
  if (!force && !cfg.autoPaymentAlerts) return { remindersSent: 0 };
  const { ymd } = mailer.istDateParts();
  const nowMs = Date.now();
  const soonMs = nowMs + 2 * 86400000;
  let remindersSent = 0;
  for (const cRow of db.prepare('SELECT * FROM companies WHERE active=1').all()) {
    const purchases = db.prepare('SELECT * FROM purchases WHERE company_id=?').all(cRow.id).map(serializePurchase);
    for (const p of purchases) {
      if (!(p.due > 0)) continue;
      const list = p.commitments.length ? p.commitments : (p.dueAt ? [{ dueAt: p.dueAt, amount: p.due }] : []);
      let remPaid = Number(p.paid || 0);
      for (const s of list) {
        if (remPaid >= s.amount) { remPaid -= s.amount; continue; }
        const dueMs = Date.parse(s.dueAt);
        if (dueMs > soonMs) continue;
        const overdue = dueMs < nowMs;
        const runKey = 'rem:' + p.id + ':' + s.dueAt.slice(0, 10) + ':' + ymd;
        if (!force && db.prepare('SELECT run_key FROM automated_runs WHERE run_key=?').get(runKey)) continue;
        db.prepare('INSERT OR REPLACE INTO automated_runs(run_key,ran_at) VALUES(?,?)').run(runKey, now());
        notify(cRow.id, 'reminder', overdue ? 'Overdue settlement' : 'Upcoming reminder',
          p.farmer + ' · Purchase #' + p.id + ' · ' + inr(s.amount) + ' (' + s.dueAt.slice(0, 10) + ')', 'purchase', p.id);
        dispatchEmail({
          companyId: cRow.id, eventType: overdue ? 'payment_overdue' : 'payment_reminder',
          recipients: purchaseRecipients(cRow.id, p.farmerEmail, p.createdBy),
          build: (viewUrl, sender) => mailer.paymentReminderEmail(p, s, overdue, cRow.name, viewUrl, sender)
        });
        remindersSent++;
      }
    }
    const expMs = Date.parse(cRow.expires);
    if (expMs <= nowMs + 5 * 86400000) {
      const subKey = 'sub:' + cRow.id + ':' + ymd;
      if (force || !db.prepare('SELECT run_key FROM automated_runs WHERE run_key=?').get(subKey)) {
        db.prepare('INSERT OR REPLACE INTO automated_runs(run_key,ran_at) VALUES(?,?)').run(subKey, now());
        const owners = db.prepare("SELECT email FROM users WHERE company_id=? AND role='owner' AND active=1").all(cRow.id).map(r => r.email);
        dispatchEmail({
          companyId: cRow.id, eventType: 'subscription_reminder',
          recipients: [...owners, ...adminEmails()],
          build: (viewUrl, sender) => mailer.subscriptionUpdateEmail(cRow.name, cRow.plan, cRow.expires, 0, Boolean(cRow.active), expMs < nowMs ? 'Your subscription has expired. Please renew.' : 'Your subscription is expiring soon.', viewUrl, sender)
        });
        remindersSent++;
      }
    }
  }
  return { remindersSent };
}
function runAutomatedFestivals(forceFestivalId = null) {
  const cfg = getEmailSettings();
  if (!forceFestivalId && !cfg.autoFestivalGreetings) return { festival: null, count: 0 };
  const { year } = mailer.istDateParts();
  const festival = forceFestivalId
    ? mailer.FESTIVALS.find(f => f.id === forceFestivalId)
    : mailer.getTodayFestival();
  if (!festival) return { festival: null, count: 0 };
  const runKey = 'fest:' + festival.id + ':' + year;
  if (!forceFestivalId && db.prepare('SELECT run_key FROM automated_runs WHERE run_key=?').get(runKey)) {
    return { festival: festival.id, count: 0 };
  }
  if (!forceFestivalId) db.prepare('INSERT OR REPLACE INTO automated_runs(run_key,ran_at) VALUES(?,?)').run(runKey, now());
  let count = 0;
  for (const cRow of db.prepare('SELECT id,name FROM companies WHERE active=1').all()) {
    const farmerMails = db.prepare('SELECT details FROM purchases WHERE company_id=?').all(cRow.id)
      .map(r => { try { return JSON.parse(r.details).farmerEmail; } catch { return ''; } }).filter(Boolean);
    const recipients = [...new Set([...companyEmails(cRow.id), ...farmerMails, ...adminEmails()])];
    if (recipients.length) {
      dispatchEmail({
        companyId: cRow.id, eventType: 'festival_' + festival.id,
        recipients,
        build: (viewUrl, sender) => mailer.festivalEmail(festival, cRow.name, viewUrl, sender)
      });
      count += recipients.length;
    }
  }
  if (!count) {
    dispatchEmail({
      companyId: null, eventType: 'festival_' + festival.id,
      recipients: adminEmails(),
      build: (viewUrl, sender) => mailer.festivalEmail(festival, 'PaddyLedger', viewUrl, sender)
    });
    count = adminEmails().length;
  }
  return { festival: festival.en, count };
}
if (!isVercel && process.env.DISABLE_AUTOMATION !== '1') {
  setTimeout(() => {
    try { runAutomatedReminders(); runAutomatedFestivals(); } catch (e) { console.error('Automation error:', e.message); }
  }, 5000).unref();
  setInterval(() => {
    try { runAutomatedReminders(); runAutomatedFestivals(); } catch (e) { console.error('Automation error:', e.message); }
  }, 60 * 60 * 1000).unref();
}
const staticFiles = { '/': ['index.html','text/html'], '/admin': ['index.html','text/html'], '/i18n.js': ['i18n.js','text/javascript'],
  '/email-view.js': ['email-view.js','text/javascript'], '/app.js': ['app.js','text/javascript'],
  '/style.css': ['style.css','text/css'], '/mark.svg': ['mark.svg','image/svg+xml'], '/logo.png': ['logo.png','image/png'] };
async function handleRequest(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    const rewritten = url.searchParams.get('__path');
    if (rewritten && (url.pathname === '/api/index.js' || url.pathname === '/api/index')) {
      url.pathname = rewritten.startsWith('/') ? rewritten : '/' + rewritten;
      url.searchParams.delete('__path');
    }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const ev = /^\/email\/([a-f0-9]{24})$/.exec(url.pathname);
    if (ev && req.method === 'GET') {
      const row = db.prepare('SELECT subject, html FROM email_logs WHERE view_token=?').get(ev[1]);
      if (!row) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<h1>Email not found</h1>'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PaddyLedger Email</title><script src="/email-view.js" defer></script></head><body style="margin:0;background:#f4f5f0">' + row.html + '</body></html>');
    }
    const fm = /^\/festivals\/([a-z0-9_-]+\.gif)$/.exec(url.pathname);
    if (fm && ['GET','HEAD'].includes(req.method)) {
      const fPath = path.join(__dirname, 'public', 'festivals', fm[1]);
      if (!fs.existsSync(fPath)) return json(res, 404, { error: 'Not found.' });
      res.writeHead(200, { 'Content-Type': 'image/gif', 'Cache-Control': 'public, max-age=86400' });
      return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(fPath));
    }
    const file = staticFiles[url.pathname];
    if (!file || !['GET','HEAD'].includes(req.method)) return json(res, 404, { error: 'Not found.' });
    res.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(path.join(__dirname, 'public', file[0])));
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong. Please try again.' });
  }
}
module.exports = handleRequest;
if (require.main === module) {
  const server = http.createServer(handleRequest);
  server.listen(port, host, () => {
    actualServerPort = server.address().port;
    console.log('PaddyLedger Trader Portal: http://localhost:' + actualServerPort);
    console.log('PaddyLedger Admin Portal:  http://localhost:' + actualServerPort + '/admin');
  });
}
