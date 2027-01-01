const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { performance } = require('node:perf_hooks');
const db = require('./db');
const mailer = require('./mailer');
const logger = require('./lib/logger');
const security = require('./lib/security');
const cache = require('./lib/cache');
const metrics = require('./lib/metrics');

let waitUntil;
try { ({ waitUntil } = require('@vercel/functions')); } catch {}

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
const dataDir = db.dataDir;
const now = () => new Date().toISOString();
const defaults = () => ({ bagWeight: 65, marketFee: 23, cashPercent: 1, extraKgFeeEnabled: true, extraKgThreshold: 15, varieties: ['Common', 'Grade A', 'Basmati'] });
function fail(status, message) { const e = Error(message); e.status = status; throw e; }
const transaction = fn => db.tx(fn);
let initReady = null;
async function ensureInit() {
  if (!initReady) {
    initReady = (async () => {
      await db.init();
      if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
        const mail = email(process.env.ADMIN_EMAIL);
        if (!await db.get('SELECT id FROM users WHERE email=?', [mail])) {
          await makeUser(null, 'Platform Admin', mail, password(process.env.ADMIN_PASSWORD), 'admin');
        }
      }
    })().catch(err => { initReady = null; throw err; });
  }
  return initReady;
}
async function hashPassword(pw) {
  return security.hashPasswordAsync(pw);
}
async function verifyPassword(pw, stored) {
  return security.verifyPasswordAsync(pw, stored);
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
function pinCode(v) {
  if (typeof v !== 'string' || !/^\d{4,6}$/.test(v.trim())) fail(400, 'Trader PIN must be 4–6 digits.');
  return v.trim();
}
async function makeUser(companyId, name, mail, pass, role, pin = '') {
  if (await db.get('SELECT id FROM users WHERE email=?', [mail])) fail(409, 'This email is already registered.');
  const pinHash = pin ? await hashPassword(pinCode(pin)) : '';
  return db.insert('INSERT INTO users(company_id,name,email,password,role,pin_hash) VALUES(?,?,?,?,?,?)',
    [companyId, name, mail, await hashPassword(pass), role, pinHash]);
}
async function resolveActor(req, cid, currentUser, body) {
  const actorId = body && body.actedBy ? Number(body.actedBy) : currentUser.id;
  if (!Number.isInteger(actorId) || actorId < 1) fail(400, 'Select an active employee.');
  const actor = await db.get('SELECT * FROM users WHERE id=? AND company_id=? AND active=1 AND deleted_at IS NULL', [actorId, cid]);
  if (!actor) fail(400, 'Select an active employee.');
  let expectedHash = actor.pin_hash || '';
  if (!expectedHash && actor.role === 'owner') {
    const row = await db.get('SELECT settings FROM companies WHERE id=?', [cid]);
    try { expectedHash = JSON.parse(row?.settings || '{}').pinHash || ''; } catch {}
  }
  if (expectedHash) {
    const rawPin = body?.actorPin;
    if (rawPin === undefined || rawPin === null || !String(rawPin).trim()) {
      fail(400, 'Enter PIN for ' + actor.name + '.');
    }
    const cleanPin = pinCode(String(rawPin));
    if (!await verifyPassword(cleanPin, expectedHash)) {
      await checkRateLimit(req, 'pin_fail', 15, 60000);
      metrics.recordAuth('pin', 'failure');
      fail(401, 'Incorrect PIN for ' + actor.name + '.');
    }
  } else if (actor.id !== currentUser.id) {
    fail(400, actor.name + ' does not have a PIN set yet. Ask the owner to set it in Settings.');
  }
  return actor;
}
function publicUser(u) { return { id: u.id, companyId: u.company_id, name: u.name, email: u.email, role: u.role }; }
async function company(id) {
  const c = await db.get('SELECT * FROM companies WHERE id=?', [id]);
  if (!c) return null;
  const parsed = JSON.parse(c.settings);
  const { pinHash, ...rest } = parsed;
  const settings = { ...rest, marketFee: rest.marketFee ?? 23, cashPercent: rest.cashPercent ?? 1, extraKgFeeEnabled: rest.extraKgFeeEnabled !== undefined ? Boolean(rest.extraKgFeeEnabled) : true, extraKgThreshold: rest.extraKgThreshold ?? 15 };
  return { ...c, settings, hasSettingsPin: Boolean(pinHash), active: !!c.active };
}
function optStr(v, max = 160) {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') fail(400, 'Invalid text value.');
  return v.trim().slice(0, max);
}
function normalizeInstallment(item, seq, ctx) {
  const amount = cents(num(item?.amount, 'Installment #' + seq + ' amount', 0.01, 1e8));
  const method = str(item?.method || 'Cash', 'Payment method', 40);
  const status = String(item?.status || 'DUE').trim().toUpperCase();
  if (status !== 'PAID' && status !== 'DUE') fail(400, 'Installment status must be PAID or DUE.');
  const scheduledAt = timestamp(item?.scheduledAt || item?.paidAt || item?.dueAt || now(), status === 'PAID' ? 'Paid On date & time' : 'Due Date & time');
  const notes = optStr(item?.notes, 500);
  const ccPercent = num(item?.ccPercent ?? ctx.defaultCcPercent ?? 1, 'Installment #' + seq + ' CC %', 0, 100);
  let ccApplicable = false, ccAmount = 0;
  if (ctx.ccOnGpv === true) {
    ccApplicable = false;
    ccAmount = 0;
  } else {
    ccApplicable = item?.ccApplicable === true;
    ccAmount = ccApplicable ? Math.round(amount * ccPercent / 100) : 0;
  }
  const netAmount = amount - ccAmount;
  return { seq, amount, ccApplicable, ccPercent, ccAmount, netAmount, method, status, scheduledAt, notes };
}
function normalizePhoneDigits(v) {
  let digits = String(v ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}
function normalizePhone(v, label = 'Mobile number') {
  const raw = str(v, label, 30);
  const digits = normalizePhoneDigits(raw);
  if (digits.length < 10 || digits.length > 15) fail(400, 'Enter a valid ' + label.toLowerCase() + ' (10–15 digits).');
  return digits;
}
function farmerIdFromPhone(v) {
  const digits = normalizePhoneDigits(v);
  return digits.length >= 10 && digits.length <= 15 ? 'FRM-' + digits : '';
}
function calculate(body, settings) {
  const ccOnGpv = body.ccOnGpv !== undefined
    ? body.ccOnGpv === true
    : (body.cashApplicable === undefined ? (body.feesApplicable === true) : body.cashApplicable === true);
  const phone = normalizePhone(body.phone);
  const d = {
    farmer: str(body.farmer, 'Farmer name'),
    location: str(body.location, 'Farmer location'),
    phone,
    farmerId: farmerIdFromPhone(phone),
    farmerEmail: optEmail(body.farmerEmail),
    notes: optStr(body.notes, 500),
    price: num(body.price, 'Price per quintal', 0.01, 1e6),
    bags: num(body.bags, 'Bags', 0, 1e6, true),
    bagWeight: num(body.bagWeight ?? settings.bagWeight, 'Weight per bag', 0.01, 1000),
    extraKg: num(body.extraKg ?? 0, 'Extra kilograms', 0, 1e6),
    variety: str(body.variety, 'Variety'),
    feesApplicable: body.feesApplicable === true,
    marketFeeRate: num(body.marketFeeRate ?? settings.marketFee ?? 23, 'MF per bag', 0, 1e5),
    ccOnGpv,
    cashApplicable: ccOnGpv,
    cashPercent: num(body.cashPercent ?? settings.cashPercent ?? 1, 'CC percentage', 0, 100),
    purchaseAt: timestamp(body.purchaseAt || now(), 'Purchase date')
  };
  if (!settings.varieties.includes(d.variety)) fail(400, 'Choose a variety from company settings.');
  d.totalKg = Math.round((d.bags * d.bagWeight + d.extraKg) * 1000) / 1000;
  if (d.totalKg <= 0) fail(400, 'Purchase weight must be greater than zero.');
  d.quintals = d.totalKg / 100;
  d.gross = cents(d.quintals * d.price);
  d.extraKgFeeEnabled = Boolean(settings.extraKgFeeEnabled);
  d.extraKgThreshold = Number(settings.extraKgThreshold ?? 15);
  d.extraFeeBag = (d.extraKgFeeEnabled && d.extraKgThreshold > 0 && d.extraKg >= d.extraKgThreshold) ? 1 : 0;
  d.feeBags = d.bags + d.extraFeeBag;
  d.marketFee = d.feesApplicable ? cents(d.feeBags * d.marketFeeRate) : 0;
  d.gpvCash = d.ccOnGpv ? Math.round(d.gross * d.cashPercent / 100) : 0;
  d.installmentCash = 0;
  d.cash = d.gpvCash;
  d.fees = d.marketFee + d.cash;
  d.net = d.gross - d.fees;
  if (d.net < 0) fail(400, 'Market fees and CC exceed the Gross Purchase Value.');
  return d;
}
async function recalcPurchaseTotals(purchaseId) {
  const p = await db.get('SELECT * FROM purchases WHERE id=?', [purchaseId]);
  if (!p) fail(404, 'Purchase not found.');
  const insts = await db.all('SELECT * FROM purchase_installments WHERE purchase_id=? ORDER BY seq, id', [purchaseId]);
  const standalone = await db.all('SELECT * FROM payments WHERE purchase_id=? AND installment_id IS NULL', [purchaseId]);
  const d = JSON.parse(p.details);
  const ccOnGpv = d.ccOnGpv ?? (d.cashApplicable ?? (Number(d.cash || 0) > 0));
  d.ccOnGpv = Boolean(ccOnGpv);
  d.cashApplicable = d.ccOnGpv;
  d.gpvCash = d.ccOnGpv ? Math.round(Number(d.gross || 0) * Number(d.cashPercent ?? 1) / 100) : 0;
  d.installmentCash = d.ccOnGpv ? 0 : (
    insts.reduce((s, x) => s + Number(x.cc_amount || 0), 0) +
    standalone.reduce((s, x) => s + Number(x.cc_amount || 0), 0)
  );
  d.cash = d.ccOnGpv ? d.gpvCash : d.installmentCash;
  d.fees = Number(d.marketFee ?? ((d.daduvai || 0) + (d.labour || 0))) + d.cash;
  d.net = Number(d.gross || 0) - d.fees;
  if (d.net < 0) fail(400, 'Market fees and CC exceed the Gross Purchase Value.');
  if (insts.length > 0) {
    const dueCommitments = insts
      .filter(x => x.status === 'DUE')
      .sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at))
      .map(x => ({
        dueAt: x.scheduled_at,
        amount: Number(x.net_amount || 0),
        grossAmount: Number(x.amount || 0),
        ccApplicable: Boolean(x.cc_applicable),
        ccPercent: Number(x.cc_percent || 0),
        ccAmount: Number(x.cc_amount || 0),
        method: x.method,
        installmentId: x.id
      }));
    const dueAt = dueCommitments.length ? dueCommitments[0].dueAt : null;
    await db.run('UPDATE purchases SET details=?, due_at=?, commitments=? WHERE id=?',
      [JSON.stringify(d), dueAt, JSON.stringify(dueCommitments), purchaseId]);
  } else {
    await db.run('UPDATE purchases SET details=? WHERE id=?', [JSON.stringify(d), purchaseId]);
  }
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
async function audit(id, uid, action, changes) {
  await db.run('INSERT INTO audit(purchase_id,user_id,at,action,changes) VALUES(?,?,?,?,?)',
    [id, uid, now(), action, JSON.stringify(changes)]);
}
const inr = paise => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
async function notify(companyId, category, title, body, refType = '', refId = null) {
  await db.run('INSERT INTO notifications(company_id,category,title,body,ref_type,ref_id,created_at,is_read) VALUES(?,?,?,?,?,?,?,0)',
    [companyId ?? null, category, String(title).slice(0, 120), String(body).slice(0, 500), refType, refId ?? null, now()]);
}
async function logDeletedRecord(companyId, entityType, entityId, title, summary, actor, snapshot) {
  await db.run(
    `INSERT INTO deleted_records(company_id, entity_type, entity_id, title, summary, deleted_by, deleted_by_name, deleted_by_role, deleted_at, snapshot)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
    [
      companyId,
      String(entityType || '').slice(0, 40),
      Number(entityId || 0),
      String(title || '').slice(0, 200),
      String(summary || '').slice(0, 500),
      actor?.id ?? null,
      String(actor?.name || actor?.email || 'Unknown').slice(0, 160),
      String(actor?.role || '').slice(0, 40),
      now(),
      JSON.stringify(snapshot || {})
    ]
  );
}
function serializeBinRow(r) {
  let snap = {};
  try { snap = JSON.parse(r.snapshot || '{}'); } catch {}
  return {
    id: r.id,
    companyId: r.company_id,
    entityType: r.entity_type,
    entityId: Number(r.entity_id),
    title: r.title,
    summary: r.summary || '',
    deletedBy: r.deleted_by || null,
    deletedByName: r.deleted_by_name || '—',
    deletedByRole: r.deleted_by_role || '',
    deletedAt: r.deleted_at,
    snapshot: snap
  };
}
async function paid(id) {
  const row = await db.get('SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE purchase_id=?', [id]);
  return Number(row?.n || 0);
}
async function getPurchase(id, cid) {
  const p = await db.get('SELECT * FROM purchases WHERE id=? AND company_id=?', [id, cid]);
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
function chunkArray(arr, size = 400) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
function formatSerializedPurchase(p, rawPayments, rawInsts, creatorName) {
  const payments = rawPayments.map(x => ({
    ...x,
    amount: Number(x.amount || 0),
    grossAmount: Number(x.gross_amount || x.amount || 0),
    ccApplicable: Boolean(x.cc_applicable),
    ccPercent: Number(x.cc_percent || 0),
    ccAmount: Number(x.cc_amount || 0),
    installmentId: x.installment_id || null
  }));
  const installments = rawInsts.map(x => ({
    id: x.id,
    seq: Number(x.seq),
    amount: Number(x.amount || 0),
    ccApplicable: Boolean(x.cc_applicable),
    ccPercent: Number(x.cc_percent || 0),
    ccAmount: Number(x.cc_amount || 0),
    netAmount: Number(x.net_amount || 0),
    method: x.method,
    status: x.status,
    scheduledAt: x.scheduled_at,
    notes: x.notes || '',
    paymentId: x.payment_id || null,
    userName: x.userName || ''
  }));
  const d = JSON.parse(p.details);
  const ccOnGpv = Boolean(d.ccOnGpv ?? (d.cashApplicable ?? (Number(d.cash || 0) > 0)));
  const totalPaid = payments.reduce((s, x) => s + x.amount, 0);
  const paidGross = payments.reduce((s, x) => s + x.grossAmount, 0);
  const due = Math.max(0, d.net - totalPaid), overpaid = Math.max(0, totalPaid - d.net);
  let commitments = [];
  try { commitments = JSON.parse(p.commitments || '[]'); } catch { commitments = []; }
  if (!Array.isArray(commitments)) commitments = [];
  let overdue = false;
  if (due > 0) {
    if (installments.length > 0) {
      overdue = installments.some(i => i.status === 'DUE' && Date.parse(i.scheduledAt) < Date.now());
    } else if (commitments.length) {
      let remPaid = totalPaid;
      for (const c of commitments) {
        if (remPaid >= c.amount) remPaid -= c.amount;
        else { overdue = Date.parse(c.dueAt) < Date.now(); break; }
      }
    } else {
      overdue = !!p.due_at && Date.parse(p.due_at) < Date.now();
    }
  }
  return {
    id: p.id, revision: Number(p.revision), createdAt: p.created_at, createdBy: p.created_by,
    employee: creatorName || '—',
    ...d, farmerId: d.farmerId || farmerIdFromPhone(d.phone || ''), ccOnGpv, cashApplicable: ccOnGpv,
    dueAt: p.due_at, commitments, installments, payments, paid: totalPaid, paidGross, due, overpaid,
    status: overpaid > 0 ? 'Overpaid' : due <= 0 ? 'Paid' : totalPaid > 0 ? 'Partially Paid' : 'Unpaid',
    overdue
  };
}
async function serializePurchasesBatch(pRows) {
  if (!pRows || !pRows.length) return [];
  const ids = pRows.map(p => p.id);
  const creatorIds = [...new Set(pRows.map(p => p.created_by).filter(Boolean))];
  const payMap = new Map();
  const instMap = new Map();
  const userMap = new Map();
  for (const chunk of chunkArray(ids, 400)) {
    const ph = chunk.map(() => '?').join(',');
    const [pays, insts] = await Promise.all([
      db.all(`SELECT p.*, u.name AS "userName" FROM payments p JOIN users u ON u.id=p.user_id WHERE purchase_id IN (${ph}) ORDER BY paid_at, p.id`, chunk),
      db.all(`SELECT i.*, u.name AS "userName" FROM purchase_installments i LEFT JOIN users u ON u.id=i.created_by WHERE purchase_id IN (${ph}) ORDER BY seq, i.id`, chunk)
    ]);
    for (const x of pays) {
      if (!payMap.has(x.purchase_id)) payMap.set(x.purchase_id, []);
      payMap.get(x.purchase_id).push(x);
    }
    for (const x of insts) {
      if (!instMap.has(x.purchase_id)) instMap.set(x.purchase_id, []);
      instMap.get(x.purchase_id).push(x);
    }
  }
  for (const chunk of chunkArray(creatorIds, 400)) {
    const ph = chunk.map(() => '?').join(',');
    const users = await db.all(`SELECT id, name FROM users WHERE id IN (${ph})`, chunk);
    for (const u of users) userMap.set(u.id, u.name);
  }
  return pRows.map(p => formatSerializedPurchase(p, payMap.get(p.id) || [], instMap.get(p.id) || [], userMap.get(p.created_by)));
}
async function serializePurchase(p) {
  return (await serializePurchasesBatch([p]))[0];
}
async function getEmailSettings() {
  let saved = {};
  try {
    const row = await db.get("SELECT value FROM platform_settings WHERE key='email'");
    if (row) saved = JSON.parse(row.value);
  } catch {}
  return {
    companyEmail: saved.companyEmail || process.env.COMPANY_EMAIL || process.env.SMTP_USER || mailer.COMPANY_DEFAULT_EMAIL,
    smtpHost: saved.smtpHost || process.env.SMTP_HOST || 'smtp.gmail.com',
    smtpPort: Number(saved.smtpPort || process.env.SMTP_PORT || 465),
    smtpUser: saved.smtpUser || process.env.SMTP_USER || mailer.COMPANY_DEFAULT_EMAIL,
    smtpPass: security.decryptSecret(saved.smtpPass || process.env.SMTP_PASS || ''),
    autoPaymentAlerts: saved.autoPaymentAlerts !== false,
    autoFestivalGreetings: saved.autoFestivalGreetings !== false,
    publicUrl: saved.publicUrl || process.env.PUBLIC_URL || ''
  };
}
async function publicEmailSettings() {
  const cfg = await getEmailSettings();
  return {
    companyEmail: cfg.companyEmail, smtpHost: cfg.smtpHost, smtpPort: cfg.smtpPort, smtpUser: cfg.smtpUser,
    hasSmtpPass: Boolean(cfg.smtpPass), autoPaymentAlerts: cfg.autoPaymentAlerts,
    autoFestivalGreetings: cfg.autoFestivalGreetings, publicUrl: cfg.publicUrl
  };
}
async function adminEmails() {
  const cfg = await getEmailSettings();
  const rows = (await db.all("SELECT email FROM users WHERE role='admin' AND active=1")).map(r => r.email);
  return [...new Set([cfg.companyEmail, ...rows].filter(Boolean))];
}
async function companyEmails(cid) {
  return (await db.all('SELECT email FROM users WHERE company_id=? AND active=1', [cid])).map(r => r.email);
}
async function purchaseRecipients(cid, farmerEmail, actorId) {
  const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role IN ('owner','co_owner') AND active=1", [cid])).map(r => r.email);
  const actor = actorId ? (await db.get('SELECT email FROM users WHERE id=?', [actorId]))?.email : '';
  return [...new Set([farmerEmail, ...owners, actor, ...(await adminEmails())].filter(Boolean).map(x => String(x).toLowerCase()))];
}
async function attemptEmailDelivery(logId, cfg, { to, subject, html }, currentAttempts = 0, maxAttempts = 3) {
  const nextAttempts = Number(currentAttempts || 0) + 1;
  try {
    await mailer.sendSmtpEmail(cfg, { to, subject, html });
    await db.run("UPDATE email_logs SET status='sent', attempts=?, next_retry_at=NULL, sent_at=?, error='' WHERE id=?", [nextAttempts, now(), logId]);
    metrics.recordEmail('sent');
    return 'sent';
  } catch (err) {
    const errMsg = String(err.message || err).slice(0, 300);
    if (nextAttempts < maxAttempts) {
      const delayMs = 60000 * Math.pow(3, nextAttempts - 1);
      const nextRetryAt = new Date(Date.now() + delayMs).toISOString();
      await db.run("UPDATE email_logs SET status='retry', attempts=?, next_retry_at=?, error=? WHERE id=?", [nextAttempts, nextRetryAt, errMsg, logId]);
      metrics.recordEmail('retry');
      logger.warn('Email delivery scheduled for retry', { logId, attempt: nextAttempts, nextRetryAt, error: errMsg });
      return 'retry';
    }
    await db.run("UPDATE email_logs SET status='failed', attempts=?, next_retry_at=NULL, error=? WHERE id=?", [nextAttempts, errMsg, logId]);
    metrics.recordEmail('failed');
    logger.error('Email delivery failed permanently', { logId, attempt: nextAttempts, error: errMsg });
    return 'failed';
  }
}
async function processEmailQueue(limit = 20) {
  if (process.env.DISABLE_SMTP === '1') return { processed: 0, sent: 0, retried: 0, failed: 0 };
  const cfg = await getEmailSettings();
  if (!cfg.smtpPass) return { processed: 0, sent: 0, retried: 0, failed: 0 };
  const dueRows = await db.all(
    "SELECT id, recipients, subject, html, attempts, max_attempts FROM email_logs WHERE status='retry' AND next_retry_at IS NOT NULL AND next_retry_at <= ? ORDER BY id LIMIT ?",
    [now(), Math.max(1, Math.min(100, Number(limit || 20)))]
  );
  let sent = 0, retried = 0, failed = 0;
  for (const row of dueRows) {
    const to = String(row.recipients || '').split(',').map(x => x.trim()).filter(Boolean);
    const outcome = await attemptEmailDelivery(row.id, cfg, { to, subject: row.subject, html: row.html }, row.attempts, row.max_attempts || 3);
    if (outcome === 'sent') sent++;
    else if (outcome === 'retry') retried++;
    else failed++;
  }
  return { processed: dueRows.length, sent, retried, failed };
}
async function dispatchEmail({ companyId, eventType, recipients, build, idempotencyKey = '' }) {
  const to = [...new Set((recipients || []).filter(Boolean).map(x => String(x).trim().toLowerCase()))];
  if (!to.length) return null;
  const cleanKey = idempotencyKey ? String(idempotencyKey).slice(0, 160) : '';
  if (cleanKey) {
    const existing = await db.get('SELECT id, view_token, status FROM email_logs WHERE idempotency_key=?', [cleanKey]);
    if (existing) return { id: existing.id, viewToken: existing.view_token, status: existing.status, deduplicated: true, delivery: Promise.resolve() };
  }
  const cfg = await getEmailSettings();
  const token = crypto.randomBytes(12).toString('hex');
  const baseUrl = (cfg.publicUrl ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL :
      process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL :
        'http://localhost:' + actualServerPort)).replace(/\/+$/, '');
  const viewUrl = baseUrl + '/email/' + token;
  const { subject, html } = build(viewUrl, cfg.companyEmail);
  const canSend = Boolean(cfg.smtpPass) && process.env.DISABLE_SMTP !== '1';
  const status = canSend ? 'sending' : 'queued';
  const logId = await db.insert(
    'INSERT INTO email_logs(company_id,view_token,event_type,recipients,subject,html,status,error,created_at,attempts,max_attempts,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,0,3,?)',
    [companyId ?? null, token, eventType, to.join(', '), String(subject).slice(0, 300), html, status, '', now(), cleanKey]
  );
  let delivery = Promise.resolve();
  if (canSend) {
    delivery = attemptEmailDelivery(logId, cfg, { to, subject, html }, 0, 3);
    if (isVercel && typeof waitUntil === 'function') {
      try { waitUntil(delivery); } catch {}
    }
  }
  return { id: logId, viewToken: token, status, delivery };
}
async function addPurchase(cid, uid, body) {
  let result;
  const id = await transaction(async () => {
    const key = body.requestKey ? str(body.requestKey, 'Purchase reference', 100) : null;
    const existing = key && await db.get('SELECT purchase_id FROM purchase_requests WHERE company_id=? AND request_key=?', [cid, key]);
    if (existing) return existing.purchase_id;
    const c = await company(cid);
    const d = calculate(body, c.settings);
    if (Array.isArray(body.installments)) {
      if (body.installments.length > 50) fail(400, 'Maximum 50 installments allowed.');
      const ctx = { ccOnGpv: d.ccOnGpv, defaultCcPercent: d.cashPercent };
      const normalized = body.installments.map((item, idx) => normalizeInstallment(item, idx + 1, ctx));
      const totalInstGross = normalized.reduce((s, x) => s + x.amount, 0);
      if (totalInstGross > d.gross) fail(400, 'Total of all installments cannot exceed Gross Purchase Value (GPV).');
      const instCash = d.ccOnGpv ? 0 : normalized.reduce((s, x) => s + x.ccAmount, 0);
      d.installmentCash = instCash;
      d.cash = d.ccOnGpv ? d.gpvCash : instCash;
      d.fees = d.marketFee + d.cash;
      d.net = d.gross - d.fees;
      if (d.net < 0) fail(400, 'Market fees and CC exceed the Gross Purchase Value.');
      const totalInstNet = normalized.reduce((s, x) => s + x.netAmount, 0);
      if (totalInstNet > d.net) fail(400, 'Total installments exceed the Net payable amount.');
      const stamp = now();
      const newId = await db.insert('INSERT INTO purchases(company_id,created_by,created_at,details,due_at,commitments) VALUES(?,?,?,?,?,?)',
        [cid, uid, stamp, JSON.stringify(d), null, '[]']);
      await audit(newId, uid, 'Created purchase', {});
      if (key) await db.run('INSERT INTO purchase_requests(company_id,request_key,purchase_id) VALUES(?,?,?)', [cid, key, newId]);
      const actorName = (await db.get('SELECT name FROM users WHERE id=?', [uid]))?.name || '—';
      for (const inst of normalized) {
        const instId = await db.insert(
          `INSERT INTO purchase_installments(purchase_id,seq,amount,cc_applicable,cc_percent,cc_amount,net_amount,method,status,scheduled_at,notes,payment_id,created_by,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [newId, inst.seq, inst.amount, inst.ccApplicable ? 1 : 0, inst.ccPercent, inst.ccAmount, inst.netAmount, inst.method, inst.status, inst.scheduledAt, inst.notes, null, uid, stamp, stamp]
        );
        if (inst.status === 'PAID') {
          const payNotes = inst.notes || ('Installment #' + inst.seq + (inst.ccApplicable ? ' · CC ' + inst.ccPercent + '%' : ''));
          const payId = await db.insert(
            `INSERT INTO payments(purchase_id,user_id,amount,paid_at,method,notes,request_key,gross_amount,cc_applicable,cc_percent,cc_amount,installment_id)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
            [newId, uid, inst.netAmount, inst.scheduledAt, inst.method, payNotes, 'inst-' + instId, inst.amount, inst.ccApplicable ? 1 : 0, inst.ccPercent, inst.ccAmount, instId]
          );
          await db.run('UPDATE purchase_installments SET payment_id=? WHERE id=?', [payId, instId]);
          await audit(newId, uid, 'Recorded payment', { amount: inst.netAmount, grossAmount: inst.amount, ccAmount: inst.ccAmount, paidAt: inst.scheduledAt, method: inst.method });
          await notify(cid, 'payment', 'Payment recorded',
            inr(inst.netAmount) + ' paid to ' + d.farmer + ' (' + inst.method + ') by ' + actorName + (inst.ccAmount ? ' · CC ' + inr(inst.ccAmount) : ''),
            'purchase', newId);
        }
      }
      await recalcPurchaseTotals(newId);
      result = { c, p: await serializePurchase(await getPurchase(newId, cid)) };
      return newId;
    }
    const initialPaise = Number(body.initialPaid) > 0 ? cents(num(body.initialPaid, 'Payment amount', 0.01, 1e8)) : 0;
    const remainingDue = Math.max(0, d.net - initialPaise);
    const { commitments, dueAt } = parseCommitments(body, remainingDue);
    const newId = await db.insert('INSERT INTO purchases(company_id,created_by,created_at,details,due_at,commitments) VALUES(?,?,?,?,?,?)',
      [cid, uid, now(), JSON.stringify(d), dueAt, JSON.stringify(commitments)]);
    await audit(newId, uid, 'Created purchase', {});
    if (key) await db.run('INSERT INTO purchase_requests(company_id,request_key,purchase_id) VALUES(?,?,?)', [cid, key, newId]);
    if (initialPaise > 0) await writePayment(newId, uid, {
      amount: body.initialPaid, paidAt: body.paidAt, method: body.method, requestKey: 'initial'
    }, { skipEmail: true });
    result = { c, p: await serializePurchase(await getPurchase(newId, cid)) };
    return newId;
  });
  if (result) {
    await dispatchEmail({
      companyId: cid, eventType: 'purchase_created',
      recipients: await purchaseRecipients(cid, result.p.farmerEmail, uid),
      build: (viewUrl, sender) => mailer.purchaseCreatedEmail(result.p, result.c.name, viewUrl, sender)
    });
  }
  return id;
}
async function getSale(id, cid) {
  const s = await db.get('SELECT * FROM sales WHERE id=? AND company_id=?', [id, cid]);
  if (!s) fail(404, 'Sale not found.');
  return s;
}
async function saleReceived(id) {
  const row = await db.get('SELECT COALESCE(SUM(amount),0) AS n FROM sale_payments WHERE sale_id=?', [id]);
  return Number(row?.n || 0);
}
function normalizeSaleDispatch(item, seq) {
  const vehicleNumber = str(item?.vehicleNumber, 'Vehicle Number', 60);
  const dropLocation = str(item?.dropLocation, 'Drop Location', 160);
  const driverMobile1 = normalizePhone(item?.driverMobile1, "Driver's Mobile 1");
  const rawM2 = optStr(item?.driverMobile2, 30);
  const driverMobile2 = rawM2 ? normalizePhone(rawM2, "Driver's Mobile 2") : '';
  const bags = num(item?.bags ?? 0, 'No. of Bags', 0, 1e6, true);
  const weightKg = num(item?.weightKg ?? item?.weight, 'Weight', 0.01, 1e7);
  const travelExpenses = cents(num(item?.travelExpenses ?? 0, 'Travel Expenses for this Dispatch', 0, 1e8));
  const dispatchValue = cents(num(item?.dispatchValue ?? 0, 'Value of the Dispatch', 0, 1e8));
  const dispatchedAt = timestamp(item?.dispatchedAt || now(), 'Dispatch Date & Time');
  const notes = optStr(item?.notes, 500);
  const paymentMethod = str(item?.paymentMethod || 'Bank Transfer', 'Payment Method', 40);
  const rawStatus = String(item?.paymentStatus || 'DUE').trim().toUpperCase();
  if (rawStatus !== 'PAID' && rawStatus !== 'DUE') fail(400, 'Payment Status must be PAID or DUE.');
  const paymentReceivedBy = optStr(item?.paymentReceivedBy, 120);
  return {
    seq, vehicleNumber, dropLocation, driverMobile1, driverMobile2, bags, weightKg,
    travelExpenses, dispatchValue, dispatchedAt, notes, paymentMethod,
    paymentStatus: rawStatus, paymentReceivedBy
  };
}
function formatDispatchPaymentNote(d) {
  const parts = ['Dispatch #' + d.seq];
  if (d.vehicleNumber) parts.push(d.vehicleNumber);
  if (d.paymentReceivedBy) parts.push('Received by: ' + d.paymentReceivedBy);
  if (d.notes) parts.push(d.notes);
  return parts.join(' · ').slice(0, 500);
}
async function saleAudit(saleId, uid, action, changes) {
  await db.run('INSERT INTO sale_audit(sale_id,user_id,at,action,changes) VALUES(?,?,?,?,?)',
    [saleId, uid, now(), action, JSON.stringify(changes)]);
}
async function insertSaleDispatch(saleId, companyId, uid, item, seq) {
  const d = normalizeSaleDispatch(item, seq);
  const stamp = now();
  const dispId = await db.insert(
    `INSERT INTO sale_dispatches(
      sale_id, seq, vehicle_number, drop_location, driver_mobile_1, driver_mobile_2,
      bags, weight_kg, travel_expenses, dispatch_value, dispatched_at, notes,
      payment_method, payment_status, payment_received_by, payment_id,
      created_by, created_at, updated_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,?,?,?)`,
    [
      saleId, d.seq, d.vehicleNumber, d.dropLocation, d.driverMobile1, d.driverMobile2,
      d.bags, d.weightKg, d.travelExpenses, d.dispatchValue, d.dispatchedAt, d.notes,
      d.paymentMethod, d.paymentStatus, d.paymentReceivedBy,
      uid, stamp, stamp
    ]
  );
  if (d.paymentStatus === 'PAID' && d.dispatchValue > 0) {
    const payId = await db.insert(
      'INSERT INTO sale_payments(sale_id,user_id,amount,paid_at,method,notes,request_key) VALUES(?,?,?,?,?,?,?)',
      [saleId, uid, d.dispatchValue, d.dispatchedAt, d.paymentMethod, formatDispatchPaymentNote(d), 'dispatch:' + dispId]
    );
    await db.run('UPDATE sale_dispatches SET payment_id=? WHERE id=?', [payId, dispId]);
  }
  await saleAudit(saleId, uid, 'Added dispatch', {
    seq: d.seq, vehicleNumber: d.vehicleNumber, dropLocation: d.dropLocation,
    bags: d.bags, weightKg: d.weightKg, dispatchValue: d.dispatchValue, paymentStatus: d.paymentStatus
  });
  return dispId;
}
async function serializeSalesBatch(sRows) {
  if (!sRows || !sRows.length) return [];
  const ids = sRows.map(s => s.id);
  const creatorIds = [...new Set(sRows.map(s => s.created_by).filter(Boolean))];
  const payMap = new Map();
  const dispMap = new Map();
  const userMap = new Map();
  for (const chunk of chunkArray(ids, 400)) {
    const ph = chunk.map(() => '?').join(',');
    const pays = await db.all(`SELECT p.*, u.name AS "userName" FROM sale_payments p JOIN users u ON u.id=p.user_id WHERE sale_id IN (${ph}) ORDER BY paid_at, p.id`, chunk);
    for (const x of pays) {
      if (!payMap.has(x.sale_id)) payMap.set(x.sale_id, []);
      payMap.get(x.sale_id).push({ ...x, amount: Number(x.amount || 0) });
    }
    const disps = await db.all(`SELECT d.*, u.name AS "createdByName" FROM sale_dispatches d JOIN users u ON u.id=d.created_by WHERE sale_id IN (${ph}) ORDER BY seq, d.id`, chunk);
    for (const x of disps) {
      if (!dispMap.has(x.sale_id)) dispMap.set(x.sale_id, []);
      dispMap.get(x.sale_id).push({
        id: x.id,
        saleId: x.sale_id,
        seq: Number(x.seq),
        vehicleNumber: x.vehicle_number || '',
        dropLocation: x.drop_location || '',
        driverMobile1: x.driver_mobile_1 || '',
        driverMobile2: x.driver_mobile_2 || '',
        bags: Number(x.bags || 0),
        weightKg: Number(x.weight_kg || 0),
        travelExpenses: Number(x.travel_expenses || 0),
        dispatchValue: Number(x.dispatch_value || 0),
        dispatchedAt: x.dispatched_at,
        notes: x.notes || '',
        paymentMethod: x.payment_method || 'Bank Transfer',
        paymentStatus: x.payment_status || 'DUE',
        paymentReceivedBy: x.payment_received_by || '',
        paymentId: x.payment_id || null,
        createdBy: x.created_by,
        createdByName: x.createdByName || '—',
        createdAt: x.created_at,
        updatedAt: x.updated_at
      });
    }
  }
  for (const chunk of chunkArray(creatorIds, 400)) {
    const ph = chunk.map(() => '?').join(',');
    const users = await db.all(`SELECT id, name FROM users WHERE id IN (${ph})`, chunk);
    for (const u of users) userMap.set(u.id, u.name);
  }
  return sRows.map(s => {
    const payments = payMap.get(s.id) || [];
    const dispatches = dispMap.get(s.id) || [];
    const d = JSON.parse(s.details);
    const received = payments.reduce((sum, x) => sum + x.amount, 0);
    const due = Math.max(0, d.net - received), overpaid = Math.max(0, received - d.net);
    const dispatchedBags = dispatches.reduce((sum, x) => sum + x.bags, 0);
    const dispatchedKg = Math.round(dispatches.reduce((sum, x) => sum + x.weightKg, 0) * 1000) / 1000;
    const totalTravelExpenses = dispatches.reduce((sum, x) => sum + x.travelExpenses, 0);
    const totalDispatchValue = dispatches.reduce((sum, x) => sum + x.dispatchValue, 0);
    return {
      id: s.id, revision: Number(s.revision), createdAt: s.created_at, createdBy: s.created_by,
      employee: userMap.get(s.created_by) || '—',
      ...d, payments, dispatches, dispatchedBags, dispatchedKg, totalTravelExpenses, totalDispatchValue,
      received, due, overpaid,
      status: overpaid > 0 ? 'Overpaid' : due <= 0 ? 'Received' : received > 0 ? 'Partially Received' : 'Pending'
    };
  });
}
async function serializeSale(s) {
  return (await serializeSalesBatch([s]))[0];
}
async function writeSalePayment(id, uid, body, opts = {}) {
  const key = str(body.requestKey, 'Payment reference', 100);
  const existing = await db.get('SELECT id FROM sale_payments WHERE sale_id=? AND request_key=?', [id, key]);
  if (existing) return existing.id;
  const s = await db.get('SELECT * FROM sales WHERE id=?', [id]);
  const amount = cents(num(body.amount, 'Payment amount', 0.01, 1e8));
  if (amount > JSON.parse(s.details).net - (await saleReceived(id))) fail(400, 'Receipt exceeds the outstanding receivable.');
  const method = str(body.method || 'Bank Transfer', 'Payment method', 40);
  const at = timestamp(body.paidAt || now(), 'Payment date');
  const notes = typeof body.notes === 'string' ? body.notes.slice(0, 500) : '';
  const paymentId = await db.insert('INSERT INTO sale_payments(sale_id,user_id,amount,paid_at,method,notes,request_key) VALUES(?,?,?,?,?,?,?)',
    [id, uid, amount, at, method, notes, key]);
  await saleAudit(id, uid, 'Recorded payment', { amount, paidAt: at, method, notes });
  const actor = (await db.get('SELECT name FROM users WHERE id=?', [uid])).name;
  const buyer = JSON.parse(s.details).buyer;
  await notify(s.company_id, 'payment', 'Mill receipt recorded', inr(amount) + ' received from ' + buyer + ' (' + method + ') by ' + actor + (notes ? ' · ' + notes : ''), 'sale', id);
  if (!opts.skipEmail) {
    const c = await company(s.company_id);
    const full = await serializeSale(s);
    await dispatchEmail({
      companyId: s.company_id, eventType: 'sale_payment',
      recipients: await purchaseRecipients(s.company_id, full.buyerEmail, uid),
      build: (viewUrl, sender) => mailer.saleUpdateEmail(full, { amount, method }, actor, c.name, viewUrl, sender)
    });
  }
  return paymentId;
}
async function addSale(cid, uid, body) {
  let created;
  const id = await transaction(async () => {
    const key = body.requestKey ? str(body.requestKey, 'Sale reference', 100) : null;
    const existing = key && await db.get('SELECT sale_id FROM sale_requests WHERE company_id=? AND request_key=?', [cid, key]);
    if (existing) return existing.sale_id;
    const c = await company(cid);
    const d = calculateSale(body, c.settings);
    const newId = await db.insert('INSERT INTO sales(company_id,created_by,created_at,details) VALUES(?,?,?,?)',
      [cid, uid, now(), JSON.stringify(d)]);
    if (key) await db.run('INSERT INTO sale_requests(company_id,request_key,sale_id) VALUES(?,?,?)', [cid, key, newId]);
    if (Number(body.initialReceived) > 0) await writeSalePayment(newId, uid, {
      amount: body.initialReceived, paidAt: body.paidAt, method: body.method, requestKey: 'initial'
    }, { skipEmail: true });
    if (Array.isArray(body.dispatches) && body.dispatches.length > 0) {
      if (body.dispatches.length > 50) fail(400, 'Maximum 50 dispatches per submission.');
      for (let i = 0; i < body.dispatches.length; i++) {
        await insertSaleDispatch(newId, cid, uid, body.dispatches[i], i + 1);
      }
    }
    created = { c, sale: await serializeSale(await getSale(newId, cid)), actor: (await db.get('SELECT name FROM users WHERE id=?', [uid])).name };
    return newId;
  });
  if (created) {
    await dispatchEmail({
      companyId: cid, eventType: 'sale_recorded',
      recipients: await purchaseRecipients(cid, created.sale.buyerEmail, uid),
      build: (viewUrl, sender) => mailer.saleUpdateEmail(created.sale, null, created.actor, created.c.name, viewUrl, sender)
    });
  }
  return id;
}
async function addPayment(id, uid, body) {
  return transaction(async () => writePayment(id, uid, body));
}
async function writePayment(id, uid, body, opts = {}) {
    const key = str(body.requestKey, 'Payment reference', 100);
    const existing = await db.get('SELECT id FROM payments WHERE purchase_id=? AND request_key=?', [id, key]);
    if (existing) return existing.id;
    const p = await db.get('SELECT * FROM purchases WHERE id=?', [id]);
    const amount = cents(num(body.amount, 'Payment amount', 0.01, 1e8));
    if (amount > JSON.parse(p.details).net - (await paid(id))) fail(400, 'Payment exceeds the outstanding balance.');
    const method = str(body.method || 'Cash', 'Payment method', 40);
    const at = timestamp(body.paidAt || now(), 'Payment date');
    const notes = typeof body.notes === 'string' ? body.notes.slice(0, 500) : '';
    const paymentId = await db.insert('INSERT INTO payments(purchase_id,user_id,amount,paid_at,method,notes,request_key) VALUES(?,?,?,?,?,?,?)',
      [id, uid, amount, at, method, notes, key]);
    await audit(id, uid, 'Recorded payment', { amount, paidAt: at, method });
    const actor = (await db.get('SELECT name FROM users WHERE id=?', [uid])).name;
    const farmer = JSON.parse(p.details).farmer;
    await notify(p.company_id, 'payment', 'Payment recorded', inr(amount) + ' paid to ' + farmer + ' (' + method + ') by ' + actor + (notes ? ' · ' + notes : ''), 'purchase', id);
    if (!opts.skipEmail) {
      const c = await company(p.company_id);
      const full = await serializePurchase(p);
      await dispatchEmail({
        companyId: p.company_id, eventType: 'payment_recorded',
        recipients: await purchaseRecipients(p.company_id, full.farmerEmail, uid),
        build: (viewUrl, sender) => mailer.paymentRecordedEmail(full, { amount, method }, actor, c.name, viewUrl, sender)
      });
    }
    return paymentId;
}
async function session(res, uid) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.run('DELETE FROM sessions WHERE expires < ?', [Date.now()]);
  await db.run('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)', [security.hashToken(token), uid, Date.now() + 7 * 86400000]);
  res.setHeader('Set-Cookie', 'paddy_session=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800' + (process.env.SECURE_COOKIES === '1' || isVercel ? '; Secure' : ''));
}
async function sessionUser(req) {
  const token = /(?:^|;\s*)paddy_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (!token) return null;
  const hash = security.hashToken(token);
  const q = `SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token=? AND s.expires>? AND u.active=1 AND u.deleted_at IS NULL`;
  let u = await db.get(q, [hash, Date.now()]);
  if (!u && db.engine === 'blob-sqlite') {
    await db.sync();
    u = await db.get(q, [hash, Date.now()]);
  }
  return u;
}
function readBody(req, maxBytes = 100000) {
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > maxBytes) return Promise.reject(Object.assign(Error('Request too large.'), { status: 413 }));
      const raw = req.body.toString('utf8');
      try { return Promise.resolve(raw ? JSON.parse(raw) : {}); }
      catch { return Promise.reject(Object.assign(Error('Invalid JSON.'), { status: 400 })); }
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) return Promise.reject(Object.assign(Error('Request too large.'), { status: 413 }));
      try { return Promise.resolve(req.body ? JSON.parse(req.body) : {}); }
      catch { return Promise.reject(Object.assign(Error('Invalid JSON.'), { status: 400 })); }
    }
    return Promise.resolve(req.body || {});
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > maxBytes) { reject(Object.assign(Error('Request too large.'), { status: 413 })); req.destroy(); } });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(Object.assign(Error('Invalid JSON.'), { status: 400 })); } });
    req.on('error', reject);
  });
}

const TRIAL_DAYS = 14;
const SUBSCRIPTION_PLANS = [
  { name: 'Monthly', price: 79900, months: 1, durationDays: 30 },
  { name: '6 Months', price: 549900, months: 6, durationDays: 180 },
  { name: 'Annually', price: 999900, months: 12, durationDays: 365 }
];
const SUBSCRIPTION_PRICING = {
  trialDays: TRIAL_DAYS,
  plans: SUBSCRIPTION_PLANS
};
function planDurationDays(months, name = '') {
  const n = String(name || '').trim().toLowerCase();
  const m = Number(months || 0);
  if (m === 1 || n === 'monthly') return 30;
  if (m === 6 || n === '6 months') return 180;
  if (m === 12 || n === 'annually' || n === 'yearly') return 365;
  return Math.max(1, Math.round((m || 1) * 30));
}
async function getSubscriptionPlans() {
  const rows = (await db.all('SELECT * FROM plans')).map(p => ({
    name: p.name,
    price: Number(p.price || 0),
    months: Number(p.months || 1),
    durationDays: planDurationDays(p.months, p.name)
  }));
  const byName = new Map(rows.map(p => [p.name.toLowerCase(), p]));
  const ordered = [];
  for (const def of SUBSCRIPTION_PLANS) {
    const found = byName.get(def.name.toLowerCase());
    if (found) {
      ordered.push({ ...found, price: found.price > 0 ? found.price : def.price, durationDays: planDurationDays(found.months || def.months, found.name) });
      byName.delete(def.name.toLowerCase());
    } else {
      ordered.push({ ...def });
    }
  }
  for (const extra of byName.values()) ordered.push(extra);
  return ordered;
}
function findPlanConfig(planName, plans) {
  const target = String(planName || '').trim().toLowerCase();
  if (!target) return null;
  return (plans || SUBSCRIPTION_PLANS).find(p => p.name.toLowerCase() === target) || null;
}
const PAYMENT_MODES = ['UPI', 'NEFT', 'IMPS', 'RTGS', 'Bank Transfer'];
const DEFAULT_BANK_DETAILS = {
  accountHolder: 'PaddyLedger Technologies',
  accountNumber: 'Configure in Admin Portal',
  ifsc: 'Configure in Admin Portal',
  bankName: 'Configure in Admin Portal',
  branch: 'Configure in Admin Portal',
  upiId: 'paddyledger@upi'
};
const ALLOWED_RECEIPT_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
const escHtml = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

async function getBankDetails() {
  let saved = {};
  try {
    const row = await db.get("SELECT value FROM platform_settings WHERE key='bank_details'");
    if (row) saved = JSON.parse(row.value);
  } catch {}
  return {
    accountHolder: saved.accountHolder || DEFAULT_BANK_DETAILS.accountHolder,
    accountNumber: saved.accountNumber || DEFAULT_BANK_DETAILS.accountNumber,
    ifsc: saved.ifsc || DEFAULT_BANK_DETAILS.ifsc,
    bankName: saved.bankName || DEFAULT_BANK_DETAILS.bankName,
    branch: saved.branch || DEFAULT_BANK_DETAILS.branch,
    upiId: saved.upiId || DEFAULT_BANK_DETAILS.upiId
  };
}

function validateReceiptUpload(body) {
  const mime = String(body?.receiptMime || '').trim().toLowerCase();
  if (!ALLOWED_RECEIPT_MIMES.has(mime)) {
    fail(400, 'Upload a valid PNG, JPEG, WebP image or PDF receipt.');
  }
  const rawBase64 = String(body?.receiptBase64 || '').trim();
  if (!rawBase64) fail(400, 'Payment screenshot or transaction receipt is required.');
  const stripped = rawBase64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  let buf;
  try {
    buf = Buffer.from(stripped, 'base64');
  } catch {
    fail(400, 'Receipt file encoding is invalid.');
  }
  if (!buf.length) fail(400, 'Receipt file is empty.');
  if (buf.length > 2 * 1024 * 1024) fail(400, 'Receipt file must be 2 MB or smaller.');
  let validMagic = false;
  if (mime === 'image/png') {
    validMagic = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  } else if (mime === 'image/jpeg') {
    validMagic = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  } else if (mime === 'image/webp') {
    validMagic = buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  } else if (mime === 'application/pdf') {
    validMagic = buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (!validMagic) fail(400, 'Uploaded receipt file content does not match the declared file type.');
  const cleanName = String(body?.receiptName || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'receipt';
  return { receiptName: cleanName, receiptMime: mime, receiptData: buf.toString('base64') };
}

function serializeManualPayment(row) {
  const pStart = row.period_start ? Date.parse(row.period_start) : NaN;
  const pEnd = row.period_end ? Date.parse(row.period_end) : NaN;
  const computedDays = Number.isFinite(pStart) && Number.isFinite(pEnd) && pEnd > pStart
    ? Math.round((pEnd - pStart) / 86400000)
    : planDurationDays(0, row.plan);
  return {
    id: row.id,
    companyId: row.company_id,
    companyName: row.companyName || '',
    ownerName: row.ownerName || '',
    ownerEmail: row.ownerEmail || '',
    submittedBy: row.submitted_by,
    submittedByName: row.submittedByName || '',
    plan: row.plan,
    durationDays: computedDays,
    subscriptionFee: Number(row.subscription_fee ?? 0),
    maintenanceFee: Number(row.maintenance_fee ?? 0),
    amount: Number(row.amount ?? 0),
    paymentMode: row.payment_mode,
    utrNumber: row.utr_number,
    paidAt: row.paid_at,
    notes: row.notes || '',
    receiptName: row.receipt_name || '',
    receiptMime: row.receipt_mime || '',
    hasReceipt: Boolean(row.receipt_name || row.receipt_mime),
    status: row.status,
    adminNote: row.admin_note || '',
    reviewedBy: row.reviewed_by || null,
    reviewedByName: row.reviewedByName || '',
    reviewedAt: row.reviewed_at || null,
    invoiceNumber: row.invoice_number || '',
    periodStart: row.period_start || null,
    periodEnd: row.period_end || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function renderSubscriptionInvoiceHtml(pay, comp, ownerRow, bank) {
  const fmtDt = iso => iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';
  const fmtDtTime = iso => iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';
  const pStart = pay.period_start ? Date.parse(pay.period_start) : NaN;
  const pEnd = pay.period_end ? Date.parse(pay.period_end) : NaN;
  const days = Number.isFinite(pStart) && Number.isFinite(pEnd) && pEnd > pStart
    ? Math.round((pEnd - pStart) / 86400000)
    : planDurationDays(0, pay.plan);
  const maintFee = Number(pay.maintenance_fee ?? 0);
  const subFee = Number(pay.subscription_fee ?? pay.amount ?? 0);
  const planName = pay.plan || 'Monthly';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Invoice ${escHtml(pay.invoice_number)} · PaddyLedger</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;padding:28px 16px;background:#f4f5f0;color:#1d3326;font-family:Inter,Segoe UI,Arial,sans-serif;line-height:1.5}
  .inv{max-width:760px;margin:0 auto;background:#fff;border:1px solid #d9e1d2;border-radius:16px;overflow:hidden;box-shadow:0 8px 28px rgba(24,62,48,.06)}
  .head{background:#183e30;color:#fff;padding:28px 32px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
  .brand{font-size:22px;font-weight:700;letter-spacing:-.02em}
  .tag{display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;background:#d8eb9c;color:#183e30;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
  .inv-meta{text-align:right;font-size:13px;color:#e6efdf}
  .inv-meta .num{font-size:18px;font-weight:700;color:#fff;margin-bottom:4px}
  .body{padding:28px 32px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-bottom:24px}
  .box{background:#f8faf5;border:1px solid #e2e8db;border-radius:12px;padding:16px}
  .label{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#556b5d;margin-bottom:6px}
  table{width:100%;border-collapse:collapse;margin:16px 0}
  th,td{padding:12px 14px;border-bottom:1px solid #e5ece0;text-align:left;font-size:14px}
  th{background:#f4f7f1;color:#3d5446;font-size:12px;text-transform:uppercase;letter-spacing:.05em}
  .num-col{text-align:right;font-variant-numeric:tabular-nums}
  .total-row td{font-size:16px;font-weight:700;background:#f2f6eb;border-top:2px solid #183e30;border-bottom:0;color:#183e30}
  .foot{padding:18px 32px;background:#f8faf5;border-top:1px solid #e2e8db;font-size:12px;color:#536658;display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px}
  @media print{body{background:#fff;padding:0}.inv{border:0;box-shadow:none;border-radius:0}}
  @media(max-width:600px){.grid{grid-template-columns:1fr}.head,.body,.foot{padding:20px}.inv-meta{text-align:left}}
</style>
</head>
<body>
  <article class="inv">
    <header class="head">
      <div>
        <div class="brand">PaddyLedger</div>
        <div style="font-size:13px;color:#cfe0c5;margin-top:2px">Trader Workspace · Subscription Invoice</div>
        <div class="tag">Paid &amp; Verified</div>
      </div>
      <div class="inv-meta">
        <div class="num">${escHtml(pay.invoice_number)}</div>
        <div>Issued: ${escHtml(fmtDt(pay.reviewed_at || pay.updated_at))}</div>
        <div>Validity: ${escHtml(fmtDt(pay.period_start))} – ${escHtml(fmtDt(pay.period_end))} (${escHtml(days)} days)</div>
      </div>
    </header>
    <section class="body">
      <div class="grid">
        <div class="box">
          <div class="label">Billed To</div>
          <div style="font-weight:700;font-size:15px">${escHtml(comp?.name || 'Trader Company')}</div>
          <div>${escHtml(ownerRow?.name || 'Owner')}</div>
          <div style="color:#536658;font-size:13px">${escHtml(ownerRow?.email || '')}</div>
        </div>
        <div class="box">
          <div class="label">Payment Reference</div>
          <div><strong>Mode:</strong> ${escHtml(pay.payment_mode)}</div>
          <div><strong>UTR / Txn ID:</strong> ${escHtml(pay.utr_number)}</div>
          <div><strong>Paid On:</strong> ${escHtml(fmtDtTime(pay.paid_at))}</div>
          <div><strong>Verified On:</strong> ${escHtml(fmtDtTime(pay.reviewed_at))}</div>
        </div>
      </div>
      <table>
        <thead>
          <tr><th>Description</th><th>Billing Period</th><th class="num-col">Amount</th></tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>${escHtml(planName)} Subscription</strong><div style="font-size:12px;color:#536658">PaddyLedger Trader Workspace (${escHtml(days)}-day access)</div></td>
            <td>${escHtml(fmtDt(pay.period_start))} – ${escHtml(fmtDt(pay.period_end))}</td>
            <td class="num-col">${escHtml(inr(subFee))}</td>
          </tr>
          ${maintFee > 0 ? `<tr>
            <td><strong>Maintenance Charges</strong><div style="font-size:12px;color:#536658">Hosting, backups, security &amp; automated alerts</div></td>
            <td>${escHtml(planName)}</td>
            <td class="num-col">${escHtml(inr(maintFee))}</td>
          </tr>` : ''}
          <tr class="total-row">
            <td colspan="2">Total Paid</td>
            <td class="num-col">${escHtml(inr(pay.amount))}</td>
          </tr>
        </tbody>
      </table>
      <div class="box" style="margin-top:20px">
        <div class="label">Received Into Company Bank Account</div>
        <div style="font-size:13px">
          <strong>${escHtml(bank.accountHolder)}</strong> · ${escHtml(bank.bankName)} (${escHtml(bank.branch)})<br>
          A/C: ${escHtml(bank.accountNumber)} · IFSC: ${escHtml(bank.ifsc)} · UPI: ${escHtml(bank.upiId)}
        </div>
      </div>
      ${pay.admin_note ? `<p style="margin-top:16px;font-size:13px;color:#3d5446"><strong>Verification note:</strong> ${escHtml(pay.admin_note)}</p>` : ''}
    </section>
    <footer class="foot">
      <span>This is a computer-generated invoice issued after manual bank verification by PaddyLedger Admin.</span>
      <span>No payment gateway used</span>
    </footer>
  </article>
</body>
</html>`;
}

async function logSubPaymentAudit(paymentId, companyId, actor, action, detailsObj) {
  await db.run(
    'INSERT INTO subscription_payment_audit(payment_id, company_id, actor_id, actor_name, action, details, at) VALUES(?,?,?,?,?,?,?)',
    [paymentId, companyId, actor.id, actor.name || actor.email || 'User', action, JSON.stringify(detailsObj || {}), now()]
  );
}
function maybeCompressAndSend(req, res, status, headers, payloadBuf) {
  const accept = String(req?.headers?.['accept-encoding'] || '');
  const canGzip = !isVercel && payloadBuf.length >= 1024 && /\bgzip\b/.test(accept);
  if (canGzip) {
    const gz = zlib.gzipSync(payloadBuf);
    res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding', 'Content-Length': gz.length });
    res.end(req?.method === 'HEAD' ? undefined : gz);
  } else {
    res.writeHead(status, { ...headers, 'Content-Length': payloadBuf.length });
    res.end(req?.method === 'HEAD' ? undefined : payloadBuf);
  }
}
function json(res, status, value) {
  const buf = Buffer.from(JSON.stringify(value), 'utf8');
  maybeCompressAndSend(res._req, res, status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }, buf);
}
const TEAM_ROLES = new Set(['employee', 'co_owner']);
function isOwnerOrCoOwner(u) { return Boolean(u && (u.role === 'owner' || u.role === 'co_owner')); }
function owner(u) { if (!isOwnerOrCoOwner(u)) fail(403, 'Owner access required.'); }
function admin(u) { if (u.role !== 'admin') fail(403, 'Platform admin access required.'); }
const attempts = new Map();
function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (fwd ? String(fwd).split(',')[0].trim() : '') || req.socket?.remoteAddress || 'unknown';
}
function memoryRateLimit(bucket, max, windowMs) {
  const t = Date.now();
  if (attempts.size > 5000) {
    for (const [k, v] of attempts.entries()) {
      if (t >= v.resetAt) attempts.delete(k);
    }
    if (attempts.size > 5000) attempts.clear();
  }
  const entry = attempts.get(bucket);
  if (!entry || t >= entry.resetAt) {
    attempts.set(bucket, { count: 1, resetAt: t + windowMs });
    return;
  }
  entry.count++;
  if (entry.count > max) fail(429, 'Too many attempts. Try again in a minute.');
}
async function checkRateLimit(req, scope, max = 25, windowMs = 60000, keySuffix = '') {
  const ip = clientIp(req);
  const bucket = (scope + ':' + ip + (keySuffix ? ':' + keySuffix : '')).slice(0, 180);
  const t = Date.now();
  const resetAt = t + windowMs;
  try {
    if (Math.random() < 0.02) {
      await db.run('DELETE FROM rate_limits WHERE reset_at < ?', [t]);
    }
    const existing = await db.get('SELECT count, reset_at FROM rate_limits WHERE bucket=?', [bucket]);
    if (!existing || Number(existing.reset_at) <= t) {
      await db.run(
        'INSERT INTO rate_limits(bucket, count, reset_at) VALUES(?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET count=1, reset_at=EXCLUDED.reset_at',
        [bucket, resetAt]
      );
      return;
    }
    const nextCount = Number(existing.count) + 1;
    await db.run('UPDATE rate_limits SET count=? WHERE bucket=?', [nextCount, bucket]);
    if (nextCount > max) fail(429, 'Too many attempts. Try again later.');
  } catch (err) {
    if (err && err.status === 429) throw err;
    memoryRateLimit(bucket, max, windowMs);
  }
}
function throttle(req) {
  memoryRateLimit('legacy:' + clientIp(req), 25, 60000);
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
  if (route === '/api/health' && method === 'GET') {
    const dbHealth = await db.healthCheck();
    const mem = process.memoryUsage();
    return json(res, dbHealth.ok ? 200 : 503, {
      status: dbHealth.ok ? 'ok' : 'degraded',
      uptimeSec: Math.floor(process.uptime()),
      storage: dbHealth.engine,
      persistent: dbHealth.persistent,
      concurrencySafe: dbHealth.concurrencySafe,
      dbLatencyMs: dbHealth.latencyMs,
      memoryMb: Math.round((mem.rss / 1048576) * 100) / 100,
      timestamp: now()
    });
  }
  if (route === '/api/ready' && method === 'GET') {
    const dbHealth = await db.healthCheck();
    return json(res, dbHealth.ok ? 200 : 503, { ready: dbHealth.ok, engine: dbHealth.engine });
  }
  if (route === '/api/meta' && method === 'GET') {
    if (db.engine === 'blob-sqlite') await db.sync();
    const cached = await cache.get('meta');
    if (cached) return json(res, 200, cached);
    const hasAdmin = !!await db.get("SELECT id FROM users WHERE role='admin'");
    const payload = { ok: true, hasAdmin, storage: db.engine, persistent: db.isPersistent };
    await cache.set('meta', payload, 10000);
    return json(res, 200, payload);
  }
  if (route === '/api/cron/daily-automation' && method === 'GET') {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || req.headers.authorization !== 'Bearer ' + cronSecret) {
      fail(401, 'Unauthorized.');
    }
    const result = await runDailyAutomation({ executionId: req.headers['x-vercel-id'] || null });
    return json(res, 200, result);
  }
  if (route === '/api/admin/setup' && method === 'POST') {
    await checkRateLimit(req, 'admin_setup', 5, 60000);
    if (await db.get("SELECT id FROM users WHERE role='admin'")) fail(409, 'Platform admin already exists. Please sign in.');
    const b = await readBody(req), name = str(b.name, 'Name'), mail = email(b.email), pass = password(b.password);
    const uid = await transaction(async () => makeUser(null, name, mail, pass, 'admin'));
    const u = await db.get('SELECT * FROM users WHERE id=?', [uid]);
    cache.del('meta');
    metrics.recordAuth('admin_setup', 'success');
    await session(res, uid);
    return json(res, 201, { user: publicUser(u) });
  }
  if (route === '/api/login' && method === 'POST') {
    await checkRateLimit(req, 'login_ip', 15, 60000);
    const b = await readBody(req), mail = email(b.email);
    await checkRateLimit(req, 'login_email', 10, 60000, mail);
    let u = await db.get('SELECT * FROM users WHERE email=? AND active=1 AND deleted_at IS NULL', [mail]);
    if (!u && db.engine === 'blob-sqlite') {
      await db.sync();
      u = await db.get('SELECT * FROM users WHERE email=? AND active=1 AND deleted_at IS NULL', [mail]);
    }
    if (typeof b.password !== 'string' || b.password.length > 200 || !u || u.deleted_at || !await verifyPassword(b.password, u.password)) {
      metrics.recordAuth('login', 'failure');
      fail(401, 'Incorrect email or password.');
    }
    if (b.portal === 'admin' && u.role !== 'admin') {
      metrics.recordAuth('admin_login', 'failure');
      fail(403, 'Platform admin account required for the Admin Portal.');
    }
    metrics.recordAuth(b.portal === 'admin' ? 'admin_login' : 'login', 'success');
    await session(res, u.id); return json(res, 200, { user: publicUser(u) });
  }
  if (route === '/api/recover/request' && method === 'POST') {
    await checkRateLimit(req, 'recover_req', 5, 15 * 60000);
    const b = await readBody(req), mail = email(b.email);
    const u = await db.get('SELECT id, company_id, name, email, role FROM users WHERE email=? AND active=1 AND deleted_at IS NULL', [mail]);
    if (u && b.portal === 'admin' && u.role !== 'admin') fail(403, 'Platform admin account required for the Admin Portal.');
    const genericMsg = 'If an active account exists for this email, a 6-digit verification code has been sent.';
    if (u) {
      const code = security.generateOtp(6);
      const codeHash = security.hashToken(code);
      const expiresAt = Date.now() + 15 * 60000;
      await transaction(async () => {
        await db.run('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0', [u.id]);
        await db.run(
          'INSERT INTO password_resets(user_id, email, code_hash, expires, attempts, used, created_at) VALUES(?,?,?,?,0,0,?)',
          [u.id, u.email, codeHash, expiresAt, now()]
        );
      });
      const compName = u.company_id ? ((await db.get('SELECT name FROM companies WHERE id=?', [u.company_id]))?.name || 'PaddyLedger') : 'PaddyLedger Admin';
      await dispatchEmail({
        companyId: u.company_id ?? null,
        eventType: 'password_reset_otp',
        recipients: [u.email],
        build: (viewUrl, sender) => mailer.passwordResetEmail(u.name, code, compName, viewUrl, sender)
      });
      metrics.recordAuth('recover_request', 'success');
    }
    return json(res, 200, { ok: true, message: genericMsg });
  }
  if (route === '/api/recover' && method === 'POST') {
    await checkRateLimit(req, 'recover_verify', 10, 15 * 60000);
    const b = await readBody(req), mail = email(b.email), pass = password(b.password);
    const rawCode = typeof b.code === 'string' ? b.code.trim() : '';
    if (!/^\d{6}$/.test(rawCode)) fail(400, 'Enter the 6-digit verification code sent to your email.');
    const u = await db.get('SELECT id, role FROM users WHERE email=? AND active=1 AND deleted_at IS NULL', [mail]);
    if (!u) fail(400, 'Verification code is invalid or expired. Request a new code.');
    if (b.portal === 'admin' && u.role !== 'admin') fail(403, 'Platform admin account required for the Admin Portal.');
    const resetRow = await db.get(
      'SELECT * FROM password_resets WHERE user_id=? AND used=0 ORDER BY id DESC LIMIT 1',
      [u.id]
    );
    if (!resetRow || Number(resetRow.expires) < Date.now()) {
      fail(400, 'Verification code is invalid or expired. Request a new code.');
    }
    if (Number(resetRow.attempts || 0) >= 5) {
      fail(429, 'Too many invalid attempts. Request a new code.');
    }
    if (!security.timingSafeEqualHex(security.hashToken(rawCode), resetRow.code_hash)) {
      await db.run('UPDATE password_resets SET attempts=attempts+1 WHERE id=?', [resetRow.id]);
      metrics.recordAuth('recover', 'failure');
      fail(401, 'Verification code is incorrect.');
    }
    const newHash = await hashPassword(pass);
    await transaction(async () => {
      await db.run('UPDATE users SET password=? WHERE id=?', [newHash, u.id]);
      await db.run('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0', [u.id]);
      await db.run('DELETE FROM sessions WHERE user_id=?', [u.id]);
    });
    metrics.recordAuth('recover', 'success');
    return json(res, 200, { ok: true });
  }
  if (route === '/api/signup' && method === 'POST') {
    await checkRateLimit(req, 'signup_ip', 10, 60000);
    const b = await readBody(req), name = str(b.name, 'Name'), business = str(b.company, 'Company name');
    const mail = email(b.email), pass = password(b.password);
    const uid = await transaction(async () => {
      const expiry = new Date(Date.now() + 14 * 86400000).toISOString();
      const cid = await db.insert('INSERT INTO companies(name,settings,expires) VALUES(?,?,?)', [business, JSON.stringify(defaults()), expiry]);
      await notify(null, 'admin', 'New company registered', business + ' signed up (' + name + ')', 'company', cid);
      return makeUser(cid, name, mail, pass, 'owner');
    });
    cache.invalidateAdmin();
    metrics.recordAuth('signup', 'success');
    const u = await db.get('SELECT * FROM users WHERE id=?', [uid]);
    await dispatchEmail({
      companyId: u.company_id, eventType: 'welcome',
      recipients: [mail, ...(await adminEmails())],
      build: (viewUrl, sender) => mailer.welcomeEmail(business, name, mail, viewUrl, sender)
    });
    await session(res, uid); return json(res, 201, { user: publicUser(u) });
  }
  const u = await sessionUser(req);
  if (!u) fail(401, 'Please log in.');
  if (route === '/api/logout' && method === 'POST') {
    const token = /(?:^|;\s*)paddy_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    if (token) await db.run('DELETE FROM sessions WHERE token=?', [security.hashToken(token)]);
    res.setHeader('Set-Cookie', 'paddy_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + (process.env.SECURE_COOKIES === '1' || isVercel ? '; Secure' : ''));
    return json(res, 200, { ok: true });
  }
  if (route === '/api/me' && method === 'GET') return json(res, 200, { user: publicUser(u) });
  const emailMatch = /^\/api\/emails\/(\d+)$/.exec(route);
  if (emailMatch && method === 'GET') {
    const eid = Number(emailMatch[1]);
    const row = u.role === 'admin'
      ? await db.get('SELECT * FROM email_logs WHERE id=?', [eid])
      : await db.get('SELECT * FROM email_logs WHERE id=? AND company_id=?', [eid, u.company_id]);
    if (!row) fail(404, 'Email not found.');
    return json(res, 200, { email: row });
  }
  if (route === '/api/notifications/read' && method === 'POST') {
    const b = await readBody(req);
    if (u.role === 'admin') {
      if (b.id) await db.run('UPDATE notifications SET is_read=1 WHERE id=? AND company_id IS NULL', [Number(b.id)]);
      else await db.run('UPDATE notifications SET is_read=1 WHERE company_id IS NULL');
    } else {
      if (b.id) await db.run('UPDATE notifications SET is_read=1 WHERE id=? AND company_id=?', [Number(b.id), u.company_id]);
      else await db.run('UPDATE notifications SET is_read=1 WHERE company_id=?', [u.company_id]);
    }
    return json(res, 200, { ok: true });
  }
  const subReceiptMatch = /^\/api\/subscription\/payments\/(\d+)\/receipt$/.exec(route);
  if (subReceiptMatch && method === 'GET') {
    const pid = Number(subReceiptMatch[1]);
    if (u.role !== 'admin') owner(u);
    const row = u.role === 'admin'
      ? await db.get('SELECT company_id, receipt_name, receipt_mime, receipt_data FROM manual_subscription_payments WHERE id=?', [pid])
      : await db.get('SELECT company_id, receipt_name, receipt_mime, receipt_data FROM manual_subscription_payments WHERE id=? AND company_id=?', [pid, u.company_id]);
    if (!row || !row.receipt_data) fail(404, 'Receipt not found.');
    const buf = Buffer.from(row.receipt_data, 'base64');
    const safeFile = String(row.receipt_name || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.writeHead(200, {
      'Content-Type': row.receipt_mime || 'application/octet-stream',
      'Content-Disposition': 'inline; filename="' + safeFile + '"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Length': buf.length
    });
    return res.end(buf);
  }
  const subInvoiceMatch = /^\/api\/subscription\/payments\/(\d+)\/invoice$/.exec(route);
  if (subInvoiceMatch && method === 'GET') {
    const pid = Number(subInvoiceMatch[1]);
    if (u.role !== 'admin') owner(u);
    const row = u.role === 'admin'
      ? await db.get('SELECT * FROM manual_subscription_payments WHERE id=?', [pid])
      : await db.get('SELECT * FROM manual_subscription_payments WHERE id=? AND company_id=?', [pid, u.company_id]);
    if (!row) fail(404, 'Payment record not found.');
    if (row.status !== 'Approved') fail(400, 'Invoice is only available for approved payments.');
    const compRow = await db.get('SELECT id, name FROM companies WHERE id=?', [row.company_id]);
    const ownerRow = await db.get("SELECT name, email FROM users WHERE company_id=? AND role='owner' ORDER BY id LIMIT 1", [row.company_id]);
    const bank = await getBankDetails();
    const htmlBuf = Buffer.from(renderSubscriptionInvoiceHtml(row, compRow, ownerRow, bank), 'utf8');
    const download = url.searchParams.get('download') === '1';
    const invName = String(row.invoice_number || ('PL-INV-' + row.id)).replace(/[^a-zA-Z0-9_-]/g, '_');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(download ? { 'Content-Disposition': 'attachment; filename="' + invName + '.html"' } : {}),
      'Content-Length': htmlBuf.length
    });
    return res.end(htmlBuf);
  }
  if ((route === '/api/admin/metrics' || route === '/api/admin/emails/retry' || route === '/api/admin/bank-details' || route.startsWith('/api/admin/subscription-payments/')) && u.role !== 'admin') admin(u);
  if (u.role === 'admin') {
    const buildCompanySummary = (cRow, ownerRow, teamStat, pRows, sRows, pendingRequests) => {
      const boughtQtl = pRows.reduce((s, p) => s + Number(p.quintals || 0), 0);
      const soldQtl = sRows.reduce((s, x) => s + Number(x.quintals || 0), 0);
      const lastDates = [...pRows.map(p => p.createdAt), ...sRows.map(x => x.createdAt)].filter(Boolean).sort();
      const nowMs = Date.now(), expMs = Date.parse(cRow.expires);
      const status = !cRow.active ? 'Suspended' : expMs < nowMs ? 'Expired' : expMs <= nowMs + 7 * 86400000 ? 'Expiring soon' : 'Active';
      return {
        id: cRow.id, name: cRow.name, plan: cRow.plan, expires: cRow.expires, active: Boolean(cRow.active), status,
        ownerId: ownerRow?.id || null, ownerName: ownerRow?.name || '—', ownerEmail: ownerRow?.email || '—',
        teamCount: Number(teamStat?.total || 0), activeUsers: Number(teamStat?.active || 0),
        pendingRequests: Number(pendingRequests || 0),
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
    const summarizeCompaniesBatch = async companyRows => {
      if (!companyRows.length) return [];
      const [allOwners, allTeamStats, allPurchasesRaw, allSalesRaw, allPending] = await Promise.all([
        db.all("SELECT company_id, id, name, email FROM users WHERE role='owner' AND company_id IS NOT NULL ORDER BY id"),
        db.all('SELECT company_id, COUNT(*) AS total, SUM(CASE WHEN active=1 THEN 1 ELSE 0 END) AS active FROM users WHERE company_id IS NOT NULL AND deleted_at IS NULL GROUP BY company_id'),
        db.all('SELECT * FROM purchases ORDER BY id DESC'),
        db.all('SELECT * FROM sales ORDER BY id DESC'),
        db.all('SELECT company_id, COUNT(*) AS n FROM subscription_requests WHERE resolved=0 GROUP BY company_id')
      ]);
      const [allPurchases, allSales] = await Promise.all([
        serializePurchasesBatch(allPurchasesRaw),
        serializeSalesBatch(allSalesRaw)
      ]);
      const ownerMap = new Map();
      for (const o of allOwners) if (!ownerMap.has(o.company_id)) ownerMap.set(o.company_id, o);
      const teamMap = new Map(allTeamStats.map(t => [t.company_id, t]));
      const reqMap = new Map(allPending.map(r => [r.company_id, Number(r.n || 0)]));
      const pMap = new Map();
      for (let i = 0; i < allPurchasesRaw.length; i++) {
        const cid = allPurchasesRaw[i].company_id;
        if (!pMap.has(cid)) pMap.set(cid, []);
        pMap.get(cid).push(allPurchases[i]);
      }
      const sMap = new Map();
      for (let i = 0; i < allSalesRaw.length; i++) {
        const cid = allSalesRaw[i].company_id;
        if (!sMap.has(cid)) sMap.set(cid, []);
        sMap.get(cid).push(allSales[i]);
      }
      return companyRows.map(cRow => buildCompanySummary(cRow, ownerMap.get(cRow.id), teamMap.get(cRow.id), pMap.get(cRow.id) || [], sMap.get(cRow.id) || [], reqMap.get(cRow.id) || 0));
    };
    const summarizeCompany = async cRow => {
      const [ownerRow, teamCounts, pRowsRaw, sRowsRaw, pendingRequestsRow] = await Promise.all([
        db.get("SELECT id,name,email FROM users WHERE company_id=? AND role='owner' ORDER BY id LIMIT 1", [cRow.id]),
        db.get('SELECT COUNT(*) AS total, SUM(CASE WHEN active=1 THEN 1 ELSE 0 END) AS active FROM users WHERE company_id=? AND deleted_at IS NULL', [cRow.id]),
        db.all('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC', [cRow.id]),
        db.all('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC', [cRow.id]),
        db.get('SELECT COUNT(*) AS n FROM subscription_requests WHERE company_id=? AND resolved=0', [cRow.id])
      ]);
      const [pRows, sRows] = await Promise.all([serializePurchasesBatch(pRowsRaw), serializeSalesBatch(sRowsRaw)]);
      return buildCompanySummary(cRow, ownerRow, teamCounts, pRows, sRows, pendingRequestsRow?.n || 0);
    };
    if (route === '/api/admin/metrics' && method === 'GET') {
      const [dbHealth, eqRow] = await Promise.all([
        db.healthCheck(),
        db.get("SELECT SUM(CASE WHEN status='queued' THEN 1 ELSE 0 END) AS queued, SUM(CASE WHEN status='retry' THEN 1 ELSE 0 END) AS retry, SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed FROM email_logs")
      ]);
      return json(res, 200, {
        ...metrics.snapshot(),
        cache: cache.stats(),
        db: dbHealth,
        appSecretConfigured: security.hasExplicitAppSecret(),
        emailQueue: {
          queued: Number(eqRow?.queued || 0),
          retry: Number(eqRow?.retry || 0),
          sent: Number(eqRow?.sent || 0),
          failed: Number(eqRow?.failed || 0)
        }
      });
    }
    if (route === '/api/admin/emails/retry' && method === 'POST') {
      const b = await readBody(req);
      if (b.includeFailed) {
        await db.run("UPDATE email_logs SET status='retry', next_retry_at=?, attempts=0 WHERE status='failed'", [now()]);
      } else {
        await db.run("UPDATE email_logs SET next_retry_at=? WHERE status='retry'", [now()]);
      }
      const result = await processEmailQueue(50);
      return json(res, 200, { ok: true, ...result });
    }
    if (route === '/api/admin' && method === 'GET') {
      const companyRows = await db.all('SELECT id,name,plan,expires,active FROM companies ORDER BY id DESC');
      const companies = await summarizeCompaniesBatch(companyRows);
      const emailCounts = await db.get("SELECT SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS sent, SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed FROM email_logs");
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
      const plans = await getSubscriptionPlans();
      const requests = await db.all('SELECT r.*,c.name AS "companyName" FROM subscription_requests r JOIN companies c ON c.id=r.company_id ORDER BY r.id DESC');
      const payments = (await db.all('SELECT p.*,c.name AS "companyName" FROM subscription_payments p JOIN companies c ON c.id=p.company_id ORDER BY p.id DESC LIMIT 100')).map(p => ({ ...p, amount: Number(p.amount || 0) }));
      const revenueRow = await db.get('SELECT COALESCE(SUM(amount),0) AS total FROM subscription_payments');
      const notifications = await db.all('SELECT * FROM notifications WHERE company_id IS NULL ORDER BY id DESC LIMIT 50');
      const emails = await db.all('SELECT id,company_id,view_token,event_type,recipients,subject,status,error,created_at,sent_at FROM email_logs ORDER BY id DESC LIMIT 50');
      const manualPaymentsRaw = await db.all(`
        SELECT m.id, m.company_id, m.submitted_by, m.plan, m.subscription_fee, m.maintenance_fee, m.amount,
               m.payment_mode, m.utr_number, m.paid_at, m.notes, m.receipt_name, m.receipt_mime, m.status,
               m.admin_note, m.reviewed_by, m.reviewed_at, m.invoice_number, m.period_start, m.period_end,
               m.created_at, m.updated_at,
               c.name AS "companyName",
               su.name AS "submittedByName",
               su.email AS "ownerEmail",
               ru.name AS "reviewedByName"
        FROM manual_subscription_payments m
        JOIN companies c ON c.id = m.company_id
        LEFT JOIN users su ON su.id = m.submitted_by
        LEFT JOIN users ru ON ru.id = m.reviewed_by
        ORDER BY m.id DESC LIMIT 100
      `);
      const manualPayments = manualPaymentsRaw.map(r => ({ ...serializeManualPayment(r), ownerName: r.submittedByName || '—' }));
      const subscriptionAudit = (await db.all(`
        SELECT a.*, c.name AS "companyName"
        FROM subscription_payment_audit a
        JOIN companies c ON c.id = a.company_id
        ORDER BY a.id DESC LIMIT 100
      `)).map(a => ({ ...a, details: (() => { try { return JSON.parse(a.details || '{}'); } catch { return {}; } })() }));
      return json(res, 200, {
        companies, platformStats, plans, requests, payments,
        revenue: Number(revenueRow?.total || 0),
        notifications, emails,
        bankDetails: await getBankDetails(),
        subscriptionPricing: { trialDays: TRIAL_DAYS, plans },
        manualPayments,
        subscriptionAudit,
        storage: { engine: db.engine, persistent: db.isPersistent },
        emailSettings: await publicEmailSettings(),
        festivals: mailer.FESTIVALS.map(f => ({ id: f.id, en: f.en, te: f.te, hi: f.hi }))
      });
    }
    if (route === '/api/admin/bank-details' && method === 'PUT') {
      const b = await readBody(req);
      const next = {
        accountHolder: str(b.accountHolder, 'Account Holder Name', 160),
        accountNumber: str(b.accountNumber, 'Account Number', 60),
        ifsc: str(b.ifsc, 'IFSC Code', 20).toUpperCase(),
        bankName: str(b.bankName, 'Bank Name', 120),
        branch: str(b.branch, 'Branch', 120),
        upiId: str(b.upiId, 'UPI ID', 120)
      };
      await db.run(
        "INSERT INTO platform_settings(key,value) VALUES('bank_details',?) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",
        [JSON.stringify(next)]
      );
      cache.invalidateAdmin();
      return json(res, 200, { ok: true, bankDetails: next });
    }
    const adminSubPayMatch = /^\/api\/admin\/subscription-payments\/(\d+)\/(approve|reject)$/.exec(route);
    if (adminSubPayMatch && method === 'PATCH') {
      const pid = Number(adminSubPayMatch[1]);
      const action = adminSubPayMatch[2];
      const b = await readBody(req);
      const adminNote = action === 'reject' ? str(b.adminNote, 'Rejection reason', 300) : optStr(b.adminNote, 300);
      let payRow, compName = '', periodStart = null, periodEnd = null, invoiceNumber = '', approvedPlan = 'Monthly', approvedDays = 30;
      const allPlans = await getSubscriptionPlans();
      await transaction(async () => {
        payRow = await db.get('SELECT * FROM manual_subscription_payments WHERE id=?', [pid]);
        if (!payRow) fail(404, 'Subscription payment not found.');
        if (payRow.status !== 'Pending') fail(409, 'Payment has already been ' + payRow.status.toLowerCase() + '.');
        await db.lockRow('companies', payRow.company_id);
        const compRow = await db.get('SELECT id, name, expires FROM companies WHERE id=?', [payRow.company_id]);
        if (!compRow) fail(404, 'Company not found.');
        compName = compRow.name;
        const planCfg = findPlanConfig(payRow.plan, allPlans) || { name: payRow.plan || 'Monthly', durationDays: planDurationDays(0, payRow.plan) };
        approvedPlan = planCfg.name;
        approvedDays = planCfg.durationDays;
        const nowIso = now();
        if (action === 'approve') {
          const curExpMs = Date.parse(compRow.expires);
          const baseMs = Number.isFinite(curExpMs) && curExpMs > Date.now() ? curExpMs : Date.now();
          periodStart = new Date(baseMs).toISOString();
          periodEnd = new Date(baseMs + approvedDays * 86400000).toISOString();
          invoiceNumber = 'PL-INV-' + nowIso.slice(0, 7).replace('-', '') + '-' + String(pid).padStart(4, '0');
          await db.run(
            `UPDATE manual_subscription_payments
             SET status='Approved', admin_note=?, reviewed_by=?, reviewed_at=?, invoice_number=?, period_start=?, period_end=?, updated_at=?
             WHERE id=?`,
            [adminNote, u.id, nowIso, invoiceNumber, periodStart, periodEnd, nowIso, pid]
          );
          await db.run('UPDATE companies SET plan=?, expires=?, active=1 WHERE id=?', [approvedPlan, periodEnd, payRow.company_id]);
          await db.run('INSERT INTO subscription_payments(company_id,plan,amount,at) VALUES(?,?,?,?)',
            [payRow.company_id, approvedPlan, Number(payRow.amount ?? 0), nowIso]);
          await db.run('UPDATE subscription_requests SET resolved=1 WHERE company_id=? AND resolved=0', [payRow.company_id]);
          await logSubPaymentAudit(pid, payRow.company_id, u, 'Approved payment', {
            plan: approvedPlan, durationDays: approvedDays,
            utrNumber: payRow.utr_number, paymentMode: payRow.payment_mode, amount: Number(payRow.amount ?? 0),
            invoiceNumber, periodStart, periodEnd, adminNote
          });
          await notify(payRow.company_id, 'admin', 'Subscription payment approved',
            'Invoice ' + invoiceNumber + ' · ' + approvedPlan + ' (' + approvedDays + ' days) · ' + inr(payRow.amount) + ' verified. Active until ' + periodEnd.slice(0, 10) + (adminNote ? ' · ' + adminNote : ''),
            'subscription', payRow.company_id);
        } else {
          await db.run(
            `UPDATE manual_subscription_payments
             SET status='Rejected', admin_note=?, reviewed_by=?, reviewed_at=?, updated_at=?
             WHERE id=?`,
            [adminNote, u.id, nowIso, nowIso, pid]
          );
          await logSubPaymentAudit(pid, payRow.company_id, u, 'Rejected payment', {
            plan: approvedPlan, durationDays: approvedDays,
            utrNumber: payRow.utr_number, paymentMode: payRow.payment_mode, amount: Number(payRow.amount ?? 0),
            adminNote
          });
          await notify(payRow.company_id, 'admin', 'Subscription payment rejected',
            'UTR ' + payRow.utr_number + ' was rejected: ' + adminNote,
            'subscription', payRow.company_id);
        }
      });
      cache.invalidateCompany(payRow.company_id);
      cache.invalidateAdmin();
      metrics.recordBusiness(action === 'approve' ? 'subscription.approved' : 'subscription.rejected', 'success');
      const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role IN ('owner','co_owner') AND active=1", [payRow.company_id])).map(r => r.email);
      await dispatchEmail({
        companyId: payRow.company_id,
        eventType: action === 'approve' ? 'subscription_approved' : 'subscription_rejected',
        recipients: [...owners, ...(await adminEmails())],
        build: (viewUrl, sender) => action === 'approve'
          ? mailer.subscriptionUpdateEmail(compName, approvedPlan, periodEnd, Number(payRow.amount ?? 0), true, 'Invoice ' + invoiceNumber + ' (' + approvedDays + ' days)' + (adminNote ? ' · ' + adminNote : ''), viewUrl, sender)
          : mailer.adminNoticeEmail(compName, 'Subscription payment rejected', 'Your manual payment (UTR: ' + payRow.utr_number + ') was rejected by Admin. Reason: ' + adminNote, viewUrl, sender)
      });
      return json(res, 200, action === 'approve' ? { ok: true, plan: approvedPlan, durationDays: approvedDays, invoiceNumber, periodStart, periodEnd } : { ok: true });
    }
    const detailMatch = /^\/api\/admin\/companies\/(\d+)$/.exec(route);
    if (detailMatch && method === 'GET') {
      const cid = Number(detailMatch[1]);
      const cRow = await db.get('SELECT id,name,plan,expires,active FROM companies WHERE id=?', [cid]);
      if (!cRow) fail(404, 'Company not found.');
      const recentPurchasesRaw = await db.all('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC LIMIT 15', [cid]);
      const recentSalesRaw = await db.all('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC LIMIT 10', [cid]);
      return json(res, 200, {
        company: await summarizeCompany(cRow),
        team: await db.all('SELECT id,name,email,role,active FROM users WHERE company_id=? AND deleted_at IS NULL ORDER BY id', [cid]),
        recentPurchases: await serializePurchasesBatch(recentPurchasesRaw),
        recentSales: await serializeSalesBatch(recentSalesRaw),
        payments: (await db.all('SELECT * FROM subscription_payments WHERE company_id=? ORDER BY id DESC LIMIT 30', [cid])).map(p => ({ ...p, amount: Number(p.amount || 0) })),
        requests: await db.all('SELECT * FROM subscription_requests WHERE company_id=? ORDER BY id DESC LIMIT 20', [cid]),
        emails: await db.all('SELECT id,company_id,view_token,event_type,recipients,subject,status,error,created_at,sent_at FROM email_logs WHERE company_id=? ORDER BY id DESC LIMIT 15', [cid])
      });
    }
    const resetOwnerMatch = /^\/api\/admin\/companies\/(\d+)\/reset-owner-password$/.exec(route);
    if (resetOwnerMatch && method === 'POST') {
      const cid = Number(resetOwnerMatch[1]);
      const b = await readBody(req);
      const newPass = password(b.password);
      const ownerRow = await db.get("SELECT id,name,email FROM users WHERE company_id=? AND role='owner' ORDER BY id LIMIT 1", [cid]);
      if (!ownerRow) fail(404, 'Company owner not found.');
      const newHash = await hashPassword(newPass);
      await transaction(async () => {
        await db.run('UPDATE users SET password=? WHERE id=?', [newHash, ownerRow.id]);
        await db.run('DELETE FROM sessions WHERE user_id=?', [ownerRow.id]);
        await notify(cid, 'admin', 'Owner password reset', 'Your owner password was reset by the platform administrator.', 'subscription', cid);
      });
      return json(res, 200, { ok: true });
    }
    if (route === '/api/admin/email-settings' && method === 'PUT') {
      const b = await readBody(req);
      const prev = await getEmailSettings();
      const next = {
        companyEmail: email(b.companyEmail || prev.companyEmail),
        smtpHost: str(b.smtpHost || prev.smtpHost, 'SMTP host', 160),
        smtpPort: num(b.smtpPort || prev.smtpPort, 'SMTP port', 1, 65535, true),
        smtpUser: str(b.smtpUser || b.companyEmail || prev.smtpUser, 'SMTP username', 254),
        smtpPass: security.encryptSecret(typeof b.smtpPass === 'string' && b.smtpPass.trim() ? b.smtpPass.trim() : prev.smtpPass),
        autoPaymentAlerts: Boolean(b.autoPaymentAlerts),
        autoFestivalGreetings: Boolean(b.autoFestivalGreetings),
        publicUrl: optStr(b.publicUrl, 250)
      };
      await db.run("INSERT INTO platform_settings(key,value) VALUES('email',?) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [JSON.stringify(next)]);
      return json(res, 200, { ok: true, emailSettings: await publicEmailSettings() });
    }
    if (route === '/api/admin/email-test' && method === 'POST') {
      const b = await readBody(req);
      const cfg = await getEmailSettings();
      const target = optEmail(b.to) || cfg.companyEmail;
      const logged = await dispatchEmail({
        companyId: null, eventType: 'test',
        recipients: [target],
        build: (viewUrl, sender) => mailer.adminNoticeEmail('PaddyLedger', 'Automated Email Test', 'Your 3-language automated email service (English, Telugu, Hindi) is configured and ready.', viewUrl, sender)
      });
      const emailInfo = logged ? { id: logged.id, viewToken: logged.viewToken, status: logged.status } : null;
      return json(res, 201, { ok: true, email: emailInfo });
    }
    if (route === '/api/admin/festivals/send' && method === 'POST') {
      const b = await readBody(req);
      const result = await runAutomatedFestivals(str(b.festivalId, 'Festival', 60));
      return json(res, 201, { ok: true, ...result });
    }
    if (route === '/api/admin/reminders/run' && method === 'POST') {
      const result = await runAutomatedReminders(true);
      return json(res, 200, { ok: true, ...result });
    }
    if (route === '/api/admin/plans' && method === 'POST') {
      const b = await readBody(req), name = str(b.name, 'Plan name', 40);
      const pricePaise = cents(num(b.price, 'Plan price', 0, 1e7));
      const months = num(b.months, 'Months', 1, 120, true);
      await db.run('INSERT INTO plans(name,price,months) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET price=EXCLUDED.price, months=EXCLUDED.months', [name, pricePaise, months]);
      cache.del('plans');
      cache.invalidateAdmin();
      await notify(null, 'admin', 'Plan pricing updated', name + ' set to ' + inr(pricePaise) + ' / ' + months + ' mo', 'plan', null);
      return json(res, 200, { ok: true });
    }
    if (route === '/api/admin/notifications' && method === 'POST') {
      const b = await readBody(req);
      const title = str(b.title, 'Title', 120);
      const msg = str(b.body, 'Message', 500);
      const targets = [];
      await transaction(async () => {
        if (b.companyId === 'all') {
          for (const row of await db.all('SELECT id,name FROM companies WHERE active=1')) {
            await notify(row.id, 'admin', title, msg, 'subscription', row.id);
            targets.push(row);
          }
        } else {
          const cid = num(b.companyId, 'Company', 1, 1e9, true);
          const row = await db.get('SELECT id,name FROM companies WHERE id=?', [cid]);
          if (!row) fail(404, 'Company not found.');
          await notify(cid, 'admin', title, msg, 'subscription', cid);
          targets.push(row);
        }
      });
      for (const row of targets) {
        const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role IN ('owner','co_owner') AND active=1", [row.id])).map(r => r.email);
        await dispatchEmail({
          companyId: row.id, eventType: 'admin_notice',
          recipients: [...owners, ...(await adminEmails())],
          build: (viewUrl, sender) => mailer.adminNoticeEmail(row.name, title, msg, viewUrl, sender)
        });
      }
      return json(res, 201, { ok: true });
    }
    const m = /^\/api\/admin\/companies\/(\d+)$/.exec(route);
    if (m && method === 'PATCH') {
      const b = await readBody(req);
      const plan = str(b.plan, 'Plan');
      if (!await db.get('SELECT name FROM plans WHERE name=?', [plan])) fail(400, 'Unknown plan.');
      const cid = Number(m[1]), expires = timestamp(b.expires, 'Expiry');
      const amount = cents(num(b.amount ?? 0, 'Subscription payment', 0, 1e7));
      const note = optStr(b.note, 300);
      let compName = '';
      await transaction(async () => {
        const existingComp = await db.get('SELECT name FROM companies WHERE id=?', [cid]);
        if (!existingComp) fail(404, 'Company not found.');
        compName = existingComp.name;
        await db.run('UPDATE companies SET plan=?, expires=?, active=? WHERE id=?', [plan, expires, b.active ? 1 : 0, cid]);
        if (amount) await db.run('INSERT INTO subscription_payments(company_id,plan,amount,at) VALUES(?,?,?,?)', [cid, plan, amount, now()]);
        await db.run('UPDATE subscription_requests SET resolved=1 WHERE company_id=? AND plan=?', [cid, plan]);
        const summary = 'Plan: ' + plan + ' · Valid until ' + expires.slice(0, 10) +
          (amount ? ' · Payment ' + inr(amount) + ' recorded' : '') +
          (!b.active ? ' · Account suspended' : '') +
          (note ? ' · ' + note : '');
        await notify(cid, 'admin', 'Subscription updated by Admin', summary, 'subscription', cid);
      });
      const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role IN ('owner','co_owner') AND active=1", [cid])).map(r => r.email);
      await dispatchEmail({
        companyId: cid, eventType: 'subscription_update',
        recipients: [...owners, ...(await adminEmails())],
        build: (viewUrl, sender) => mailer.subscriptionUpdateEmail(compName, plan, expires, amount, Boolean(b.active), note, viewUrl, sender)
      });
      return json(res, 200, { ok: true });
    }
    fail(403, 'Company access required.');
  }
  const c = await company(u.company_id);
  if (!c || !c.active) fail(403, 'Company account is suspended.');
  if (route === '/api/data' && method === 'GET') {
    const [purchasesRaw, salesRaw, teamRows, requests, notifications, emails, binRows] = await Promise.all([
      db.all('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC', [c.id]),
      db.all('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC', [c.id]),
      db.all('SELECT id,name,email,role,active,pin_hash FROM users WHERE company_id=? AND deleted_at IS NULL ORDER BY id', [c.id]),
      db.all('SELECT * FROM subscription_requests WHERE company_id=? ORDER BY id DESC', [c.id]),
      db.all('SELECT * FROM notifications WHERE company_id=? ORDER BY id DESC LIMIT 50', [c.id]),
      db.all('SELECT id,company_id,view_token,event_type,recipients,subject,status,error,created_at,sent_at FROM email_logs WHERE company_id=? ORDER BY id DESC LIMIT 30', [c.id]),
      db.all('SELECT * FROM deleted_records WHERE company_id=? ORDER BY id DESC LIMIT 200', [c.id])
    ]);
    const [purchases, sales] = await Promise.all([
      serializePurchasesBatch(purchasesRaw),
      serializeSalesBatch(salesRaw)
    ]);
    const team = teamRows.map(({ pin_hash, ...rest }) => ({
      ...rest,
      hasPin: Boolean(pin_hash) || (rest.role === 'owner' && c.hasSettingsPin)
    }));
    let plans = await cache.get('plans');
    if (!plans) {
      plans = await getSubscriptionPlans();
      await cache.set('plans', plans, 60000);
    }
    const manualPaymentsRaw = await db.all(`
      SELECT m.id, m.company_id, m.submitted_by, m.plan, m.subscription_fee, m.maintenance_fee, m.amount,
             m.payment_mode, m.utr_number, m.paid_at, m.notes, m.receipt_name, m.receipt_mime, m.status,
             m.admin_note, m.reviewed_by, m.reviewed_at, m.invoice_number, m.period_start, m.period_end,
             m.created_at, m.updated_at,
             su.name AS "submittedByName",
             ru.name AS "reviewedByName"
      FROM manual_subscription_payments m
      LEFT JOIN users su ON su.id = m.submitted_by
      LEFT JOIN users ru ON ru.id = m.reviewed_by
      WHERE m.company_id = ?
      ORDER BY m.id DESC LIMIT 50
    `, [c.id]);
    const manualPayments = manualPaymentsRaw.map(serializeManualPayment);
    const subscriptionAudit = (await db.all(
      'SELECT * FROM subscription_payment_audit WHERE company_id=? ORDER BY id DESC LIMIT 50',
      [c.id]
    )).map(a => ({ ...a, details: (() => { try { return JSON.parse(a.details || '{}'); } catch { return {}; } })() }));
    const bin = binRows.map(serializeBinRow);
    const bankDetails = await getBankDetails();
    return json(res, 200, { user: publicUser(u), company: c, purchases, sales, team, requests, notifications, emails, plans, bankDetails, subscriptionPricing: { trialDays: TRIAL_DAYS, plans }, manualPayments, subscriptionAudit, bin });
  }
  if (route === '/api/bin' && method === 'GET') {
    const page = Math.max(1, Number(url.searchParams.get('page') || 1) || 1);
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 100) || 100));
    const typeFilter = String(url.searchParams.get('type') || '').trim().toLowerCase();
    const search = String(url.searchParams.get('search') || '').trim().toLowerCase();
    const rows = await db.all('SELECT * FROM deleted_records WHERE company_id=? ORDER BY id DESC', [c.id]);
    let all = rows.map(serializeBinRow);
    if (typeFilter && typeFilter !== 'all') all = all.filter(r => r.entityType === typeFilter);
    if (search) all = all.filter(r => [r.title, r.summary, r.entityType, r.deletedByName, r.deletedAt].some(x => String(x || '').toLowerCase().includes(search)));
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const items = all.slice((page - 1) * limit, page * limit);
    return json(res, 200, { items, total, page, limit, totalPages });
  }
  if (route === '/api/subscription/payments' && method === 'POST') {
    owner(u);
    await checkRateLimit(req, 'sub_pay', 15, 60000);
    const b = await readBody(req, 3500000);
    const allPlans = await getSubscriptionPlans();
    const planCfg = findPlanConfig(b.plan, allPlans);
    if (!planCfg) fail(400, 'Select a valid subscription plan (Monthly, 6 Months, or Annually).');
    const paymentMode = str(b.paymentMode, 'Payment mode', 30);
    if (!PAYMENT_MODES.includes(paymentMode)) fail(400, 'Select a valid payment mode (UPI, NEFT, IMPS, RTGS, or Bank Transfer).');
    const utrNumber = str(b.utrNumber, 'UTR / Transaction ID', 64).toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9_-]{6,64}$/.test(utrNumber)) fail(400, 'Enter a valid UTR / Transaction ID (6–64 alphanumeric characters).');
    const paidAt = timestamp(b.paidAt || now(), 'Payment date & time');
    const notes = optStr(b.notes, 300);
    const requestKey = optStr(b.requestKey, 100);
    const receipt = validateReceiptUpload(b);
    let deduplicated = false;
    let newId;
    await transaction(async () => {
      if (requestKey) {
        const existingKey = await db.get(
          'SELECT id FROM manual_subscription_payments WHERE company_id=? AND request_key=?',
          [c.id, requestKey]
        );
        if (existingKey) { newId = existingKey.id; deduplicated = true; return; }
      }
      const dupUtr = await db.get(
        "SELECT id FROM manual_subscription_payments WHERE utr_number=? AND status IN ('Pending','Approved')",
        [utrNumber]
      );
      if (dupUtr) fail(409, 'This UTR / Transaction ID has already been submitted.');
      const stamp = now();
      newId = await db.insert(
        `INSERT INTO manual_subscription_payments(
          company_id, submitted_by, plan, subscription_fee, maintenance_fee, amount,
          payment_mode, utr_number, paid_at, notes, receipt_name, receipt_mime, receipt_data,
          status, request_key, created_at, updated_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'Pending',?,?,?)`,
        [
          c.id, u.id, planCfg.name,
          planCfg.price, 0, planCfg.price,
          paymentMode, utrNumber, paidAt, notes,
          receipt.receiptName, receipt.receiptMime, receipt.receiptData,
          requestKey, stamp, stamp
        ]
      );
      await logSubPaymentAudit(newId, c.id, u, 'Submitted payment', {
        plan: planCfg.name, durationDays: planCfg.durationDays,
        utrNumber, paymentMode, amount: planCfg.price,
        subscriptionFee: planCfg.price,
        maintenanceFee: 0,
        receiptName: receipt.receiptName
      });
      await notify(null, 'admin', 'Manual subscription payment submitted',
        c.name + ' submitted ' + inr(planCfg.price) + ' for ' + planCfg.name + ' via ' + paymentMode + ' (UTR: ' + utrNumber + ')',
        'subscription', c.id);
    });
    if (deduplicated) return json(res, 201, { ok: true, id: newId, status: 'Pending', deduplicated: true });
    cache.invalidateCompany(c.id);
    cache.invalidateAdmin();
    metrics.recordBusiness('subscription.submitted', 'success');
    const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role IN ('owner','co_owner') AND active=1", [c.id])).map(r => r.email);
    await dispatchEmail({
      companyId: c.id, eventType: 'subscription_payment_submitted',
      recipients: [...owners, ...(await adminEmails())],
      build: (viewUrl, sender) => mailer.manualPaymentSubmittedEmail(c.name, u.name, {
        plan: planCfg.name,
        durationDays: planCfg.durationDays,
        subscriptionFee: planCfg.price,
        maintenanceFee: 0,
        amount: planCfg.price,
        paymentMode, utrNumber
      }, viewUrl, sender)
    });
    return json(res, 201, { ok: true, id: newId, status: 'Pending', plan: planCfg.name, amount: planCfg.price, durationDays: planCfg.durationDays });
  }
  if (route === '/api/purchases' && method === 'GET') {
    const page = Math.max(1, Number(url.searchParams.get('page') || 1) || 1);
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50) || 50));
    const search = String(url.searchParams.get('search') || '').trim().toLowerCase();
    const statusFilter = String(url.searchParams.get('status') || '').trim();
    const varietyFilter = String(url.searchParams.get('variety') || '').trim();
    const from = url.searchParams.get('from') || '';
    const to = url.searchParams.get('to') || '';
    const purchasesRaw = await db.all('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC', [c.id]);
    let all = await serializePurchasesBatch(purchasesRaw);
    if (search) all = all.filter(p => [p.farmer, p.farmerId, p.location, p.phone, p.variety, p.employee, '#' + p.id].some(x => String(x || '').toLowerCase().includes(search)));
    if (statusFilter && statusFilter !== 'All statuses') all = all.filter(p => statusFilter === 'Overdue' ? p.overdue : p.status === statusFilter);
    if (varietyFilter) all = all.filter(p => p.variety === varietyFilter);
    if (from) all = all.filter(p => String(p.purchaseAt || '').slice(0, 10) >= from);
    if (to) all = all.filter(p => String(p.purchaseAt || '').slice(0, 10) <= to);
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const items = all.slice((page - 1) * limit, page * limit);
    return json(res, 200, { items, total, page, limit, totalPages });
  }
  if (route === '/api/sales' && method === 'GET') {
    const page = Math.max(1, Number(url.searchParams.get('page') || 1) || 1);
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50) || 50));
    const search = String(url.searchParams.get('search') || '').trim().toLowerCase();
    const statusFilter = String(url.searchParams.get('status') || '').trim();
    const salesRaw = await db.all('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC', [c.id]);
    let all = await serializeSalesBatch(salesRaw);
    if (search) all = all.filter(s => [
      s.buyer, s.location, s.vehicle, s.variety, '#' + s.id,
      ...(s.dispatches || []).flatMap(d => [d.vehicleNumber, d.dropLocation, d.driverMobile1, d.driverMobile2, d.paymentReceivedBy])
    ].some(x => String(x || '').toLowerCase().includes(search)));
    if (statusFilter && statusFilter !== 'All statuses') all = all.filter(s => s.status === statusFilter);
    const total = all.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const items = all.slice((page - 1) * limit, page * limit);
    return json(res, 200, { items, total, page, limit, totalPages });
  }
  if (route === '/api/dashboard/summary' && method === 'GET') {
    const cacheKey = 'summary:' + c.id;
    const cached = await cache.get(cacheKey);
    if (cached) return json(res, 200, { ...cached, cached: true });
    const [purchasesRaw, salesRaw] = await Promise.all([
      db.all('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC', [c.id]),
      db.all('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC', [c.id])
    ]);
    const [purchases, sales] = await Promise.all([serializePurchasesBatch(purchasesRaw), serializeSalesBatch(salesRaw)]);
    const farmers = new Set(purchases.map(p => String(p.farmer || '').trim().toLowerCase()).filter(Boolean));
    const boughtQtl = purchases.reduce((s, p) => s + Number(p.quintals || 0), 0);
    const soldQtl = sales.reduce((s, x) => s + Number(x.quintals || 0), 0);
    const summary = {
      totalGross: purchases.reduce((s, p) => s + Number(p.gross || 0), 0),
      totalNet: purchases.reduce((s, p) => s + Number(p.net || 0), 0),
      totalPaid: purchases.reduce((s, p) => s + Number(p.paid || 0), 0),
      totalDue: purchases.reduce((s, p) => s + Number(p.due || 0), 0),
      totalBags: purchases.reduce((s, p) => s + Number(p.bags || 0), 0),
      totalExtraKg: Math.round(purchases.reduce((s, p) => s + Number(p.extraKg || 0), 0) * 1000) / 1000,
      totalQuintals: Math.round(boughtQtl * 1000) / 1000,
      purchaseCount: purchases.length,
      overdueCount: purchases.filter(p => p.overdue).length,
      farmerCount: farmers.size,
      salesNet: sales.reduce((s, x) => s + Number(x.net || 0), 0),
      salesDue: sales.reduce((s, x) => s + Number(x.due || 0), 0),
      stockQuintals: Math.round((boughtQtl - soldQtl) * 1000) / 1000,
      cached: false
    };
    await cache.set(cacheKey, summary, 30000);
    return json(res, 200, summary);
  }
  if (route === '/api/subscription/request' && method === 'POST') {
    owner(u); const b = await readBody(req), plan = str(b.plan, 'Plan');
    if (!await db.get('SELECT name FROM plans WHERE name=?', [plan])) fail(400, 'Unknown plan.');
    if (!await db.get('SELECT id FROM subscription_requests WHERE company_id=? AND plan=? AND resolved=0', [c.id, plan])) {
      await db.run('INSERT INTO subscription_requests(company_id,plan,created_at) VALUES(?,?,?)', [c.id, plan, now()]);
      await notify(null, 'admin', 'Subscription request', c.name + ' requested ' + plan + ' plan', 'company', c.id);
    }
    return json(res, 201, { ok: true });
  }
  if (route === '/api/settings' && method === 'PUT') {
    owner(u);
    const b = await readBody(req);
    if (!Array.isArray(b.varieties) || b.varieties.length < 1 || b.varieties.length > 100) fail(400, 'Add at least one variety.');
    const existingRow = await db.get('SELECT settings FROM companies WHERE id=?', [c.id]);
    const existingParsed = existingRow ? JSON.parse(existingRow.settings) : {};
    const extraKgFeeEnabled = b.extraKgFeeEnabled !== undefined ? Boolean(b.extraKgFeeEnabled) : Boolean(existingParsed.extraKgFeeEnabled);
    const extraKgThreshold = (extraKgFeeEnabled || b.extraKgThreshold !== undefined)
      ? num(b.extraKgThreshold ?? existingParsed.extraKgThreshold ?? 15, 'Extra KG Threshold', 0.01, 1000)
      : Number(existingParsed.extraKgThreshold ?? 15);
    const settings = { bagWeight: num(b.bagWeight, 'Weight per bag', .01, 1000), marketFee: num(b.marketFee ?? 23, 'MF per bag', 0, 1e5),
      cashPercent: num(b.cashPercent, 'CC', 0, 100),
      extraKgFeeEnabled,
      extraKgThreshold,
      varieties: [...new Set(b.varieties.map(x => str(x, 'Variety', 80)))] };
    if (existingParsed.pinHash) settings.pinHash = existingParsed.pinHash;
    await db.run('UPDATE companies SET name=?,settings=? WHERE id=?', [str(b.name, 'Company name'), JSON.stringify(settings), c.id]);
    cache.invalidateCompany(c.id); cache.invalidateAdmin();
    return json(res, 200, { ok: true });
  }
  if (route === '/api/settings/pin/verify' && method === 'POST') {
    owner(u); await checkRateLimit(req, 'pin_verify', 15, 60000);
    const b = await readBody(req);
    const entered = pinCode(b.pin);
    const row = await db.get('SELECT settings FROM companies WHERE id=?', [c.id]);
    const parsed = row ? JSON.parse(row.settings) : {};
    if (!parsed.pinHash) fail(400, 'No Trader PIN is set yet.');
    if (!await verifyPassword(entered, parsed.pinHash)) {
      metrics.recordAuth('settings_pin', 'failure');
      fail(401, 'Incorrect Trader PIN.');
    }
    return json(res, 200, { ok: true });
  }
  if (route === '/api/settings/pin' && method === 'PUT') {
    owner(u); await checkRateLimit(req, 'pin_update', 15, 60000);
    const b = await readBody(req);
    const newPin = pinCode(b.pin);
    const row = await db.get('SELECT settings FROM companies WHERE id=?', [c.id]);
    const parsed = row ? JSON.parse(row.settings) : {};
    if (parsed.pinHash) {
      const validCurrent = typeof b.currentPin === 'string' && /^\d{4,6}$/.test(b.currentPin.trim()) && await verifyPassword(b.currentPin.trim(), parsed.pinHash);
      const validPass = typeof b.accountPassword === 'string' && b.accountPassword.length <= 200 && await verifyPassword(b.accountPassword, u.password);
      if (!validCurrent && !validPass) fail(401, 'Incorrect current PIN or account password.');
    }
    parsed.pinHash = await hashPassword(newPin);
    await db.run('UPDATE companies SET settings=? WHERE id=?', [JSON.stringify(parsed), c.id]);
    await db.run('UPDATE users SET pin_hash=? WHERE id=?', [parsed.pinHash, u.id]);
    return json(res, 200, { ok: true, hasSettingsPin: true });
  }
  if (route === '/api/settings/pin/reset' && method === 'POST') {
    owner(u); await checkRateLimit(req, 'pin_reset', 10, 60000);
    const b = await readBody(req);
    if (typeof b.accountPassword !== 'string' || b.accountPassword.length > 200 || !await verifyPassword(b.accountPassword, u.password)) {
      fail(401, 'Incorrect account password.');
    }
    const newPin = pinCode(b.pin);
    const row = await db.get('SELECT settings FROM companies WHERE id=?', [c.id]);
    const parsed = row ? JSON.parse(row.settings) : {};
    parsed.pinHash = await hashPassword(newPin);
    await db.run('UPDATE companies SET settings=? WHERE id=?', [JSON.stringify(parsed), c.id]);
    await db.run('UPDATE users SET pin_hash=? WHERE id=?', [parsed.pinHash, u.id]);
    return json(res, 200, { ok: true, hasSettingsPin: true });
  }
  if (route === '/api/team' && method === 'POST') {
    owner(u);
    const b = await readBody(req);
    const role = b.role ? String(b.role).trim() : 'employee';
    if (!TEAM_ROLES.has(role)) fail(400, 'Select a valid team role (Employee or Co-owner).');
    await makeUser(c.id, str(b.name, 'Member name'), email(b.email), password(b.password), role, b.pin || '');
    cache.invalidateCompany(c.id); cache.invalidateAdmin();
    return json(res, 201, { ok: true, role });
  }
  if (route === '/api/team/verify-pin' && method === 'POST') {
    await checkRateLimit(req, 'team_pin', 15, 60000);
    const b = await readBody(req);
    const actor = await resolveActor(req, c.id, u, b);
    return json(res, 200, { ok: true, actor: { id: actor.id, name: actor.name, role: actor.role } });
  }
  const teamMatch = /^\/api\/team\/(\d+)$/.exec(route);
  if (teamMatch && method === 'PATCH') {
    owner(u); const b = await readBody(req);
    const targetId = Number(teamMatch[1]);
    if (b.role !== undefined) {
      if (targetId === u.id) fail(400, 'You cannot change your own role.');
      const role = String(b.role).trim();
      if (!TEAM_ROLES.has(role)) fail(400, 'Select a valid team role (Employee or Co-owner).');
      const r = await db.run("UPDATE users SET role=? WHERE id=? AND company_id=? AND role IN ('employee','co_owner') AND deleted_at IS NULL",
        [role, targetId, c.id]);
      if (!r.changes) fail(404, 'Team member not found.');
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      return json(res, 200, { ok: true, role });
    }
    if (b.pin !== undefined) {
      const r = await db.run("UPDATE users SET pin_hash=? WHERE id=? AND company_id=? AND role IN ('employee','co_owner') AND deleted_at IS NULL",
        [await hashPassword(pinCode(String(b.pin))), targetId, c.id]);
      if (!r.changes) fail(404, 'Team member not found.');
      return json(res, 200, { ok: true });
    }
    if (b.password) {
      const r = await db.run("UPDATE users SET password=? WHERE id=? AND company_id=? AND role IN ('employee','co_owner') AND deleted_at IS NULL",
        [await hashPassword(password(b.password)), targetId, c.id]);
      if (!r.changes) fail(404, 'Team member not found.');
      await db.run('DELETE FROM sessions WHERE user_id=?', [targetId]);
      return json(res, 200, { ok: true });
    }
    if (targetId === u.id && !b.active) fail(400, 'You cannot disable your own account.');
    const r = await db.run("UPDATE users SET active=? WHERE id=? AND company_id=? AND role IN ('employee','co_owner') AND deleted_at IS NULL", [b.active ? 1 : 0, targetId, c.id]);
    if (!r.changes) fail(404, 'Team member not found.');
    if (!b.active) await db.run('DELETE FROM sessions WHERE user_id=?', [targetId]);
    cache.invalidateCompany(c.id); cache.invalidateAdmin();
    return json(res, 200, { ok: true });
  }
  if (teamMatch && method === 'DELETE') {
    owner(u);
    const targetId = Number(teamMatch[1]);
    if (targetId === u.id) fail(400, 'You cannot delete your own account.');
    await transaction(async () => {
      const target = await db.get(
        "SELECT id,name,email,role,active,pin_hash FROM users WHERE id=? AND company_id=? AND role IN ('employee','co_owner') AND deleted_at IS NULL",
        [targetId, c.id]
      );
      if (!target) fail(404, 'Team member not found.');
      const stamp = now();
      const archivedEmail = 'deleted_' + target.id + '_' + Date.now() + '_' + target.email;
      await logDeletedRecord(
        c.id, 'employee', target.id, target.name,
        (target.role === 'co_owner' ? 'Co-owner' : 'Employee') + ' · ' + target.email,
        u,
        { id: target.id, name: target.name, email: target.email, role: target.role, active: Boolean(target.active), hasPin: Boolean(target.pin_hash), deletedAt: stamp }
      );
      await db.run('DELETE FROM sessions WHERE user_id=?', [target.id]);
      await db.run('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0', [target.id]);
      await db.run("UPDATE users SET active=0, deleted_at=?, pin_hash='', email=? WHERE id=? AND company_id=?",
        [stamp, archivedEmail, target.id, c.id]);
      await notify(c.id, 'admin', 'Team member deleted', target.name + ' (' + target.email + ') deleted by ' + u.name, 'bin', target.id);
    });
    cache.invalidateCompany(c.id); cache.invalidateAdmin();
    metrics.recordBusiness('team.deleted', 'success');
    return json(res, 200, { ok: true });
  }
  if (route === '/api/purchases' && method === 'POST') {
    if (Date.parse(c.expires) < Date.now()) fail(403, 'Subscription expired. Contact the platform administrator.');
    const b = await readBody(req);
    const actor = await resolveActor(req, c.id, u, b);
    const id = await addPurchase(c.id, actor.id, b);
    cache.invalidateCompany(c.id); cache.invalidateAdmin();
    metrics.recordBusiness('purchases.created', 'success');
    return json(res, 201, { id });
  }
  const m = /^\/api\/purchases\/(\d+)(?:\/(payments|audit|commitment|installments)(?:\/(\d+)(?:\/(pay))?)?)?$/.exec(route);
  if (m) {
    const id = Number(m[1]), p = await getPurchase(id, c.id), sub = m[2], instParam = m[3] ? Number(m[3]) : null, instAct = m[4] || '';
    if (sub === 'installments' && !instParam && method === 'POST') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      const reqKey = b.requestKey ? str(b.requestKey, 'Installment reference', 100) : '';
      let createdInst;
      let deduplicated = false;
      const instId = await transaction(async () => {
        await db.lockRow('purchases', id, c.id);
        if (reqKey) {
          const existingInst = await db.get('SELECT id FROM purchase_installments WHERE purchase_id=? AND request_key=?', [id, reqKey]);
          if (existingInst) { deduplicated = true; return existingInst.id; }
        }
        const current = await getPurchase(id, c.id);
        const d = JSON.parse(current.details);
        const ccOnGpv = Boolean(d.ccOnGpv ?? (d.cashApplicable ?? (Number(d.cash || 0) > 0)));
        const existingInsts = await db.all('SELECT * FROM purchase_installments WHERE purchase_id=? ORDER BY seq, id', [id]);
        const standalone = await db.all('SELECT * FROM payments WHERE purchase_id=? AND installment_id IS NULL', [id]);
        const nextSeq = existingInsts.length ? Math.max(...existingInsts.map(x => Number(x.seq))) + 1 : 1;
        const norm = normalizeInstallment(b, nextSeq, { ccOnGpv, defaultCcPercent: d.cashPercent ?? 1 });
        const existingGross = existingInsts.reduce((s, x) => s + Number(x.amount || 0), 0) +
          standalone.reduce((s, x) => s + Number(x.gross_amount || x.amount || 0), 0);
        if (existingGross + norm.amount > Number(d.gross || 0)) fail(400, 'Total of all installments cannot exceed Gross Purchase Value (GPV).');
        const totalCC = ccOnGpv
          ? Math.round(Number(d.gross || 0) * Number(d.cashPercent ?? 1) / 100)
          : (existingInsts.reduce((s, x) => s + Number(x.cc_amount || 0), 0) + standalone.reduce((s, x) => s + Number(x.cc_amount || 0), 0) + norm.ccAmount);
        const mf = Number(d.marketFee ?? ((d.daduvai || 0) + (d.labour || 0)));
        const projectedNet = Number(d.gross || 0) - mf - totalCC;
        const existingNet = existingInsts.reduce((s, x) => s + Number(x.net_amount || 0), 0) +
          standalone.reduce((s, x) => s + Number(x.amount || 0), 0);
        if (existingNet + norm.netAmount > projectedNet) fail(400, 'Total installments exceed the Net payable amount.');
        const stamp = now();
        const newInstId = await db.insert(
          `INSERT INTO purchase_installments(purchase_id,seq,amount,cc_applicable,cc_percent,cc_amount,net_amount,method,status,scheduled_at,notes,payment_id,created_by,created_at,updated_at,request_key)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [id, norm.seq, norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, norm.netAmount, norm.method, norm.status, norm.scheduledAt, norm.notes, null, actor.id, stamp, stamp, reqKey]
        );
        if (norm.status === 'PAID') {
          const payKey = reqKey ? ('inst-k-' + reqKey) : ('inst-' + newInstId);
          const payNotes = norm.notes || ('Installment #' + norm.seq + (norm.ccApplicable ? ' · CC ' + norm.ccPercent + '%' : ''));
          const payId = await db.insert(
            `INSERT INTO payments(purchase_id,user_id,amount,paid_at,method,notes,request_key,gross_amount,cc_applicable,cc_percent,cc_amount,installment_id)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
            [id, actor.id, norm.netAmount, norm.scheduledAt, norm.method, payNotes, payKey, norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, newInstId]
          );
          await db.run('UPDATE purchase_installments SET payment_id=? WHERE id=?', [payId, newInstId]);
          await audit(id, actor.id, 'Recorded payment', { amount: norm.netAmount, grossAmount: norm.amount, ccAmount: norm.ccAmount, paidAt: norm.scheduledAt, method: norm.method });
          await notify(c.id, 'payment', 'Payment recorded',
            inr(norm.netAmount) + ' paid to ' + d.farmer + ' (' + norm.method + ') by ' + actor.name + (norm.ccAmount ? ' · CC ' + inr(norm.ccAmount) : ''),
            'purchase', id);
        } else {
          await audit(id, actor.id, 'Added installment', { seq: norm.seq, amount: norm.amount, ccAmount: norm.ccAmount, scheduledAt: norm.scheduledAt });
          await notify(c.id, 'reminder', 'Installment scheduled',
            d.farmer + ' · Installment #' + norm.seq + ' · ' + inr(norm.netAmount) + ' by ' + actor.name,
            'purchase', id);
        }
        await recalcPurchaseTotals(id);
        createdInst = norm;
        return newInstId;
      });
      if (deduplicated) return json(res, 201, { ok: true, id: instId, deduplicated: true });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      metrics.recordBusiness('installments.created', 'success');
      const fullAfter = await serializePurchase(await getPurchase(id, c.id));
      await dispatchEmail({
        companyId: c.id,
        eventType: createdInst.status === 'PAID' ? 'payment_recorded' : 'commitment_updated',
        recipients: await purchaseRecipients(c.id, fullAfter.farmerEmail, actor.id),
        build: (viewUrl, sender) => createdInst.status === 'PAID'
          ? mailer.paymentRecordedEmail(fullAfter, { amount: createdInst.netAmount, method: createdInst.method }, actor.name, c.name, viewUrl, sender)
          : mailer.commitmentUpdatedEmail(fullAfter, actor.name, c.name, viewUrl, sender)
      });
      return json(res, 201, { ok: true, id: instId });
    }
    if (sub === 'installments' && instParam && instAct === 'pay' && method === 'PATCH') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      let paidNorm;
      await transaction(async () => {
        await db.lockRow('purchases', id, c.id);
        const inst = await db.get('SELECT * FROM purchase_installments WHERE id=? AND purchase_id=?', [instParam, id]);
        if (!inst) fail(404, 'Installment not found.');
        if (inst.status === 'PAID') fail(400, 'Installment is already paid.');
        const current = await getPurchase(id, c.id);
        const d = JSON.parse(current.details);
        const ccOnGpv = Boolean(d.ccOnGpv ?? (d.cashApplicable ?? (Number(d.cash || 0) > 0)));
        const norm = normalizeInstallment({
          amount: b.amount !== undefined ? b.amount : Number(inst.amount) / 100,
          method: b.method || inst.method,
          status: 'PAID',
          scheduledAt: b.scheduledAt || b.paidAt || now(),
          ccApplicable: b.ccApplicable !== undefined ? b.ccApplicable === true : Boolean(inst.cc_applicable),
          ccPercent: b.ccPercent !== undefined ? b.ccPercent : Number(inst.cc_percent),
          notes: b.notes !== undefined ? b.notes : inst.notes
        }, Number(inst.seq), { ccOnGpv, defaultCcPercent: d.cashPercent ?? 1 });
        const otherInsts = await db.all('SELECT * FROM purchase_installments WHERE purchase_id=? AND id<>?', [id, instParam]);
        const standalone = await db.all('SELECT * FROM payments WHERE purchase_id=? AND installment_id IS NULL', [id]);
        const otherGross = otherInsts.reduce((s, x) => s + Number(x.amount || 0), 0) +
          standalone.reduce((s, x) => s + Number(x.gross_amount || x.amount || 0), 0);
        if (otherGross + norm.amount > Number(d.gross || 0)) fail(400, 'Total of all installments cannot exceed Gross Purchase Value (GPV).');
        const totalCC = ccOnGpv
          ? Math.round(Number(d.gross || 0) * Number(d.cashPercent ?? 1) / 100)
          : (otherInsts.reduce((s, x) => s + Number(x.cc_amount || 0), 0) + standalone.reduce((s, x) => s + Number(x.cc_amount || 0), 0) + norm.ccAmount);
        const mf = Number(d.marketFee ?? ((d.daduvai || 0) + (d.labour || 0)));
        const projectedNet = Number(d.gross || 0) - mf - totalCC;
        const otherNet = otherInsts.reduce((s, x) => s + Number(x.net_amount || 0), 0) +
          standalone.reduce((s, x) => s + Number(x.amount || 0), 0);
        if (otherNet + norm.netAmount > projectedNet) fail(400, 'Total installments exceed the Net payable amount.');
        const reqKey = b.requestKey ? str(b.requestKey, 'Payment reference', 100) : ('inst-pay-' + instParam);
        const payNotes = norm.notes || ('Installment #' + norm.seq + (norm.ccApplicable ? ' · CC ' + norm.ccPercent + '%' : ''));
        const payId = await db.insert(
          `INSERT INTO payments(purchase_id,user_id,amount,paid_at,method,notes,request_key,gross_amount,cc_applicable,cc_percent,cc_amount,installment_id)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
          [id, actor.id, norm.netAmount, norm.scheduledAt, norm.method, payNotes, reqKey, norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, instParam]
        );
        await db.run(
          `UPDATE purchase_installments SET amount=?, cc_applicable=?, cc_percent=?, cc_amount=?, net_amount=?, method=?, status='PAID', scheduled_at=?, notes=?, payment_id=?, updated_at=? WHERE id=?`,
          [norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, norm.netAmount, norm.method, norm.scheduledAt, norm.notes, payId, now(), instParam]
        );
        await recalcPurchaseTotals(id);
        await audit(id, actor.id, 'Recorded payment', { amount: norm.netAmount, grossAmount: norm.amount, ccAmount: norm.ccAmount, paidAt: norm.scheduledAt, method: norm.method });
        await notify(c.id, 'payment', 'Payment recorded',
          inr(norm.netAmount) + ' paid to ' + d.farmer + ' (' + norm.method + ') by ' + actor.name + (norm.ccAmount ? ' · CC ' + inr(norm.ccAmount) : ''),
          'purchase', id);
        paidNorm = norm;
      });
      const fullAfter = await serializePurchase(await getPurchase(id, c.id));
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      metrics.recordBusiness('payments.recorded', 'success');
      await dispatchEmail({
        companyId: c.id, eventType: 'payment_recorded',
        recipients: await purchaseRecipients(c.id, fullAfter.farmerEmail, actor.id),
        build: (viewUrl, sender) => mailer.paymentRecordedEmail(fullAfter, { amount: paidNorm.netAmount, method: paidNorm.method }, actor.name, c.name, viewUrl, sender)
      });
      return json(res, 200, { ok: true });
    }
    if (sub === 'installments' && instParam && !instAct && method === 'PATCH') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      let changes = [];
      await transaction(async () => {
        await db.lockRow('purchases', id, c.id);
        const inst = await db.get('SELECT * FROM purchase_installments WHERE id=? AND purchase_id=?', [instParam, id]);
        if (!inst) fail(404, 'Installment not found.');
        const current = await getPurchase(id, c.id);
        const d = JSON.parse(current.details);
        const ccOnGpv = Boolean(d.ccOnGpv ?? (d.cashApplicable ?? (Number(d.cash || 0) > 0)));
        const norm = normalizeInstallment({
          amount: b.amount !== undefined ? b.amount : Number(inst.amount) / 100,
          method: b.method !== undefined ? b.method : inst.method,
          status: b.status !== undefined ? b.status : inst.status,
          scheduledAt: b.scheduledAt !== undefined ? b.scheduledAt : inst.scheduled_at,
          ccApplicable: b.ccApplicable !== undefined ? b.ccApplicable === true : Boolean(inst.cc_applicable),
          ccPercent: b.ccPercent !== undefined ? b.ccPercent : Number(inst.cc_percent),
          notes: b.notes !== undefined ? b.notes : inst.notes
        }, Number(inst.seq), { ccOnGpv, defaultCcPercent: d.cashPercent ?? 1 });
        const otherInsts = await db.all('SELECT * FROM purchase_installments WHERE purchase_id=? AND id<>?', [id, instParam]);
        const standalone = await db.all('SELECT * FROM payments WHERE purchase_id=? AND installment_id IS NULL', [id]);
        const otherGross = otherInsts.reduce((s, x) => s + Number(x.amount || 0), 0) +
          standalone.reduce((s, x) => s + Number(x.gross_amount || x.amount || 0), 0);
        if (otherGross + norm.amount > Number(d.gross || 0)) fail(400, 'Total of all installments cannot exceed Gross Purchase Value (GPV).');
        const totalCC = ccOnGpv
          ? Math.round(Number(d.gross || 0) * Number(d.cashPercent ?? 1) / 100)
          : (otherInsts.reduce((s, x) => s + Number(x.cc_amount || 0), 0) + standalone.reduce((s, x) => s + Number(x.cc_amount || 0), 0) + norm.ccAmount);
        const mf = Number(d.marketFee ?? ((d.daduvai || 0) + (d.labour || 0)));
        const projectedNet = Number(d.gross || 0) - mf - totalCC;
        const otherNet = otherInsts.reduce((s, x) => s + Number(x.net_amount || 0), 0) +
          standalone.reduce((s, x) => s + Number(x.amount || 0), 0);
        if (otherNet + norm.netAmount > projectedNet) fail(400, 'Total installments exceed the Net payable amount.');
        const payNotes = norm.notes || ('Installment #' + norm.seq + (norm.ccApplicable ? ' · CC ' + norm.ccPercent + '%' : ''));
        const oldPaymentId = inst.payment_id || null;
        let paymentId = oldPaymentId;
        let deleteOldPaymentId = null;
        if (norm.status === 'PAID') {
          if (oldPaymentId) {
            await db.run(
              `UPDATE payments SET user_id=?, amount=?, paid_at=?, method=?, notes=?, gross_amount=?, cc_applicable=?, cc_percent=?, cc_amount=? WHERE id=?`,
              [actor.id, norm.netAmount, norm.scheduledAt, norm.method, payNotes, norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, oldPaymentId]
            );
          } else {
            const reqKey = 'inst-edit-' + instParam + '-' + Date.now();
            paymentId = await db.insert(
              `INSERT INTO payments(purchase_id,user_id,amount,paid_at,method,notes,request_key,gross_amount,cc_applicable,cc_percent,cc_amount,installment_id)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
              [id, actor.id, norm.netAmount, norm.scheduledAt, norm.method, payNotes, reqKey, norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, instParam]
            );
          }
        } else {
          if (oldPaymentId) deleteOldPaymentId = oldPaymentId;
          paymentId = null;
        }
        await db.run(
          `UPDATE purchase_installments SET amount=?, cc_applicable=?, cc_percent=?, cc_amount=?, net_amount=?, method=?, status=?, scheduled_at=?, notes=?, payment_id=?, updated_at=? WHERE id=?`,
          [norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, norm.netAmount, norm.method, norm.status, norm.scheduledAt, norm.notes, paymentId, now(), instParam]
        );
        if (deleteOldPaymentId) {
          await db.run('DELETE FROM payments WHERE id=?', [deleteOldPaymentId]);
        }
        await recalcPurchaseTotals(id);
        const diffs = [
          ['instAmount', Number(inst.amount || 0), norm.amount],
          ['instMethod', inst.method, norm.method],
          ['instStatus', inst.status, norm.status],
          ['instScheduledAt', inst.scheduled_at, norm.scheduledAt],
          ['instCcApplicable', Boolean(inst.cc_applicable), norm.ccApplicable],
          ['instCcPercent', Number(inst.cc_percent || 0), norm.ccPercent],
          ['instCcAmount', Number(inst.cc_amount || 0), norm.ccAmount],
          ['instNetAmount', Number(inst.net_amount || 0), norm.netAmount],
          ['instNotes', inst.notes || '', norm.notes]
        ];
        changes = diffs.filter(([, a, bVal]) => a !== bVal).map(([field, oldVal, newVal]) => ({ field, old: oldVal, new: newVal }));
        if (changes.length) {
          await audit(id, actor.id, 'Edited installment #' + inst.seq, changes);
          await notify(c.id, 'payment', 'Installment updated', d.farmer + ' · Installment #' + inst.seq + ' updated by ' + actor.name, 'purchase', id);
        }
      });
      if (changes.length) {
        cache.invalidateCompany(c.id); cache.invalidateAdmin();
        const fullAfter = await serializePurchase(await getPurchase(id, c.id));
        await dispatchEmail({
          companyId: c.id, eventType: 'purchase_updated',
          recipients: await purchaseRecipients(c.id, fullAfter.farmerEmail, actor.id),
          build: (viewUrl, sender) => mailer.purchaseUpdatedEmail(fullAfter, changes, actor.name, c.name, viewUrl, sender)
        });
      }
      return json(res, 200, { ok: true });
    }
    if (sub === 'installments' && instParam && !instAct && method === 'DELETE') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      await transaction(async () => {
        await db.lockRow('purchases', id, c.id);
        const inst = await db.get('SELECT * FROM purchase_installments WHERE id=? AND purchase_id=?', [instParam, id]);
        if (!inst) fail(404, 'Installment not found.');
        if (inst.status === 'PAID') fail(400, 'Paid installments cannot be deleted.');
        const current = await getPurchase(id, c.id);
        const d = JSON.parse(current.details);
        await logDeletedRecord(
          c.id, 'installment', instParam,
          'Installment #' + inst.seq + ' · ' + d.farmer,
          'Purchase #' + id + ' · ' + inr(inst.net_amount) + ' (' + inst.method + ', ' + inst.status + ')',
          actor,
          {
            id: inst.id, purchaseId: id, farmer: d.farmer,
            farmerId: d.farmerId || farmerIdFromPhone(d.phone || ''),
            seq: Number(inst.seq), amount: Number(inst.amount || 0),
            ccApplicable: Boolean(inst.cc_applicable), ccPercent: Number(inst.cc_percent || 0),
            ccAmount: Number(inst.cc_amount || 0), netAmount: Number(inst.net_amount || 0),
            method: inst.method, status: inst.status, scheduledAt: inst.scheduled_at, notes: inst.notes || ''
          }
        );
        await db.run('DELETE FROM purchase_installments WHERE id=?', [instParam]);
        await recalcPurchaseTotals(id);
        await audit(id, actor.id, 'Deleted installment', { seq: inst.seq, amount: Number(inst.amount || 0) });
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      return json(res, 200, { ok: true });
    }
    if (!sub && method === 'DELETE') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      await transaction(async () => {
        await db.lockRow('purchases', id, c.id);
        const current = await getPurchase(id, c.id);
        const serialized = await serializePurchase(current);
        const auditRows = (await db.all('SELECT a.*, u.name AS "userName" FROM audit a JOIN users u ON u.id=a.user_id WHERE purchase_id=? ORDER BY a.id DESC', [id]))
          .map(x => ({ ...x, changes: (() => { try { return JSON.parse(x.changes || '[]'); } catch { return []; } })() }));
        await logDeletedRecord(
          c.id, 'purchase', id,
          'Purchase #' + id + ' · ' + serialized.farmer,
          serialized.variety + ' · ' + serialized.bags + ' bags' + (serialized.extraKg ? ' + ' + serialized.extraKg + ' kg' : '') + ' · GPV ' + inr(serialized.gross) + ' · Net ' + inr(serialized.net),
          actor,
          { ...serialized, audit: auditRows }
        );
        await db.run('DELETE FROM purchase_installments WHERE purchase_id=?', [id]);
        await db.run('DELETE FROM payments WHERE purchase_id=?', [id]);
        await db.run('DELETE FROM purchase_requests WHERE purchase_id=?', [id]);
        await db.run('DELETE FROM audit WHERE purchase_id=?', [id]);
        await db.run('DELETE FROM purchases WHERE id=? AND company_id=?', [id, c.id]);
        await notify(c.id, 'admin', 'Purchase deleted', 'Purchase #' + id + ' (' + serialized.farmer + ') deleted by ' + actor.name, 'bin', id);
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      metrics.recordBusiness('purchases.deleted', 'success');
      return json(res, 200, { ok: true });
    }
    if (sub === 'audit' && method === 'GET') {
      const rows = await db.all('SELECT a.*, u.name AS "userName" FROM audit a JOIN users u ON u.id=a.user_id WHERE purchase_id=? ORDER BY a.id DESC', [id]);
      return json(res, 200, { audit: rows.map(x => ({ ...x, changes: JSON.parse(x.changes) })) });
    }
    if (sub === 'payments' && method === 'POST') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      await transaction(async () => {
        await db.lockRow('purchases', id, c.id);
        return writePayment(id, actor.id, b);
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      metrics.recordBusiness('payments.recorded', 'success');
      return json(res, 201, { ok: true });
    }
    if (sub === 'commitment' && method === 'PATCH') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      await transaction(async () => {
        await db.lockRow('purchases', id, c.id);
        const remainingDue = Math.max(0, JSON.parse(p.details).net - (await paid(id)));
        const { commitments, dueAt } = parseCommitments(b, remainingDue);
        await db.run('UPDATE purchases SET due_at=?, commitments=? WHERE id=?', [dueAt, JSON.stringify(commitments), id]);
        await audit(id, actor.id, 'Updated commitment', { old: p.due_at, new: dueAt, count: commitments.length });
        const farmer = JSON.parse(p.details).farmer;
        await notify(c.id, 'reminder', 'Commitment updated', farmer + ' · ' + (commitments.length ? commitments.length + ' settlement(s) scheduled' : 'Commitment cleared') + ' by ' + actor.name, 'purchase', id);
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      const fullCommit = await serializePurchase(await getPurchase(id, c.id));
      await dispatchEmail({
        companyId: c.id, eventType: 'commitment_updated',
        recipients: await purchaseRecipients(c.id, fullCommit.farmerEmail, actor.id),
        build: (viewUrl, sender) => mailer.commitmentUpdatedEmail(fullCommit, actor.name, c.name, viewUrl, sender)
      });
      return json(res, 200, { ok: true });
    }
    if (!sub && method === 'PATCH') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      let changedList = [];
      await transaction(async () => {
        await db.lockRow('purchases', id, c.id);
        const current = await getPurchase(id, c.id);
        if (b.revision !== undefined && Number(b.revision) !== Number(current.revision)) fail(409, 'This purchase changed. Reopen it before editing.');
        const old = JSON.parse(current.details);
        const settings = { ...c.settings, varieties: [...new Set([...c.settings.varieties, old.variety])] };
        const updated = calculate(b, settings);
        const existingInsts = await db.all('SELECT * FROM purchase_installments WHERE purchase_id=?', [id]);
        const standalone = await db.all('SELECT * FROM payments WHERE purchase_id=? AND installment_id IS NULL', [id]);
        if (updated.ccOnGpv) {
          const hasPaidCc = existingInsts.some(x => x.status === 'PAID' && Number(x.cc_amount || 0) > 0) ||
            standalone.some(x => Number(x.cc_amount || 0) > 0);
          if (hasPaidCc) fail(400, 'Individual CC was already deducted on a paid installment. Cannot enable CC on GPV to avoid duplicate deduction.');
          await db.run("UPDATE purchase_installments SET cc_applicable=0, cc_amount=0, net_amount=amount, updated_at=? WHERE purchase_id=? AND status='DUE'", [now(), id]);
        }
        const totalExistingGross = existingInsts.reduce((s, x) => s + Number(x.amount || 0), 0) +
          standalone.reduce((s, x) => s + Number(x.gross_amount || x.amount || 0), 0);
        if (existingInsts.length > 0 && totalExistingGross > updated.gross) {
          fail(400, 'Total of existing installments exceeds the updated Gross Purchase Value (GPV).');
        }
        const labels = ['farmer','location','phone','farmerId','farmerEmail','notes','price','bags','bagWeight','extraKg','variety','feesApplicable','marketFeeRate','extraFeeBag','feeBags','marketFee','ccOnGpv','cashApplicable','cashPercent','purchaseAt'];
        changedList = labels.filter(k => (old[k] ?? '') !== (updated[k] ?? '')).map(k => ({ field: k, old: old[k] ?? '', new: updated[k] ?? '' }));
        await db.run('UPDATE purchases SET details=?, revision=revision+1 WHERE id=?', [JSON.stringify(updated), id]);
        await recalcPurchaseTotals(id);
        if (changedList.length) await audit(id, actor.id, 'Edited purchase', changedList);
      });
      if (changedList.length) {
        cache.invalidateCompany(c.id); cache.invalidateAdmin();
        const fullUpdated = await serializePurchase(await getPurchase(id, c.id));
        await dispatchEmail({
          companyId: c.id, eventType: 'purchase_updated',
          recipients: await purchaseRecipients(c.id, fullUpdated.farmerEmail, actor.id),
          build: (viewUrl, sender) => mailer.purchaseUpdatedEmail(fullUpdated, changedList, actor.name, c.name, viewUrl, sender)
        });
      }
      return json(res, 200, { ok: true });
    }
  }
  if (route === '/api/sales' && method === 'POST') {
    if (Date.parse(c.expires) < Date.now()) fail(403, 'Subscription expired. Contact the platform administrator.');
    const id = await addSale(c.id, u.id, await readBody(req));
    cache.invalidateCompany(c.id); cache.invalidateAdmin();
    metrics.recordBusiness('sales.created', 'success');
    return json(res, 201, { id });
  }
  const sm = /^\/api\/sales\/(\d+)(?:\/(payments|dispatches|audit)(?:\/(\d+))?)?$/.exec(route);
  if (sm) {
    const id = Number(sm[1]);
    await getSale(id, c.id);
    const sub = sm[2];
    const dispId = sm[3] ? Number(sm[3]) : null;
    if (sub === 'audit' && method === 'GET') {
      const rows = await db.all('SELECT a.*, u.name AS "userName" FROM sale_audit a JOIN users u ON u.id=a.user_id WHERE sale_id=? ORDER BY a.id DESC', [id]);
      return json(res, 200, { audit: rows.map(x => ({ ...x, changes: (() => { try { return JSON.parse(x.changes || '[]'); } catch { return []; } })() })) });
    }
    if (sub === 'payments' && method === 'POST') {
      const b = await readBody(req);
      await transaction(async () => {
        await db.lockRow('sales', id, c.id);
        return writeSalePayment(id, u.id, b);
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      metrics.recordBusiness('sales.payment_recorded', 'success');
      return json(res, 201, { ok: true });
    }
    if (sub === 'dispatches' && !dispId && method === 'POST') {
      const b = await readBody(req);
      const newDispId = await transaction(async () => {
        await db.lockRow('sales', id, c.id);
        const maxRow = await db.get('SELECT COALESCE(MAX(seq),0) AS n FROM sale_dispatches WHERE sale_id=?', [id]);
        return insertSaleDispatch(id, c.id, u.id, b, Number(maxRow?.n || 0) + 1);
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      metrics.recordBusiness('sales.dispatch_created', 'success');
      return json(res, 201, { id: newDispId });
    }
    if (sub === 'dispatches' && dispId && method === 'PATCH') {
      const b = await readBody(req);
      await transaction(async () => {
        await db.lockRow('sales', id, c.id);
        const existing = await db.get('SELECT * FROM sale_dispatches WHERE id=? AND sale_id=?', [dispId, id]);
        if (!existing) fail(404, 'Dispatch not found.');
        const d = normalizeSaleDispatch(b, Number(existing.seq));
        const stamp = now();
        let nextPaymentId = existing.payment_id || null;
        if (d.paymentStatus === 'PAID' && d.dispatchValue > 0) {
          const note = formatDispatchPaymentNote(d);
          if (nextPaymentId) {
            await db.run(
              'UPDATE sale_payments SET amount=?, paid_at=?, method=?, notes=? WHERE id=? AND sale_id=?',
              [d.dispatchValue, d.dispatchedAt, d.paymentMethod, note, nextPaymentId, id]
            );
          } else {
            nextPaymentId = await db.insert(
              'INSERT INTO sale_payments(sale_id,user_id,amount,paid_at,method,notes,request_key) VALUES(?,?,?,?,?,?,?)',
              [id, u.id, d.dispatchValue, d.dispatchedAt, d.paymentMethod, note, 'dispatch:' + dispId + ':' + Date.now()]
            );
          }
        } else if (nextPaymentId) {
          await db.run('DELETE FROM sale_payments WHERE id=? AND sale_id=?', [nextPaymentId, id]);
          nextPaymentId = null;
        }
        await db.run(
          `UPDATE sale_dispatches
           SET vehicle_number=?, drop_location=?, driver_mobile_1=?, driver_mobile_2=?,
               bags=?, weight_kg=?, travel_expenses=?, dispatch_value=?, dispatched_at=?, notes=?,
               payment_method=?, payment_status=?, payment_received_by=?, payment_id=?, updated_at=?
           WHERE id=? AND sale_id=?`,
          [
            d.vehicleNumber, d.dropLocation, d.driverMobile1, d.driverMobile2,
            d.bags, d.weightKg, d.travelExpenses, d.dispatchValue, d.dispatchedAt, d.notes,
            d.paymentMethod, d.paymentStatus, d.paymentReceivedBy, nextPaymentId, stamp,
            dispId, id
          ]
        );
        const dispChecks = [
          ['vehicleNumber', existing.vehicle_number || '', d.vehicleNumber],
          ['dropLocation', existing.drop_location || '', d.dropLocation],
          ['driverMobile1', existing.driver_mobile_1 || '', d.driverMobile1],
          ['driverMobile2', existing.driver_mobile_2 || '', d.driverMobile2],
          ['bags', Number(existing.bags || 0), d.bags],
          ['weightKg', Number(existing.weight_kg || 0), d.weightKg],
          ['travelExpenses', Number(existing.travel_expenses || 0), d.travelExpenses],
          ['dispatchValue', Number(existing.dispatch_value || 0), d.dispatchValue],
          ['dispatchedAt', existing.dispatched_at || '', d.dispatchedAt],
          ['paymentMethod', existing.payment_method || '', d.paymentMethod],
          ['paymentStatus', existing.payment_status || '', d.paymentStatus],
          ['paymentReceivedBy', existing.payment_received_by || '', d.paymentReceivedBy],
          ['notes', existing.notes || '', d.notes]
        ];
        const dispChanges = dispChecks.filter(([, o, n]) => String(o) !== String(n)).map(([field, o, n]) => ({ field, old: o, new: n }));
        if (dispChanges.length) await saleAudit(id, u.id, 'Edited dispatch #' + existing.seq, dispChanges);
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      return json(res, 200, { ok: true });
    }
    if (sub === 'dispatches' && dispId && method === 'DELETE') {
      await transaction(async () => {
        await db.lockRow('sales', id, c.id);
        const existing = await db.get('SELECT * FROM sale_dispatches WHERE id=? AND sale_id=?', [dispId, id]);
        if (!existing) fail(404, 'Dispatch not found.');
        if (existing.payment_status === 'PAID') fail(400, 'Cannot delete a PAID dispatch. Change status to DUE first.');
        const saleRow = await getSale(id, c.id);
        const sd = JSON.parse(saleRow.details);
        await logDeletedRecord(
          c.id, 'dispatch', dispId,
          'Dispatch #' + existing.seq + ' · ' + (existing.vehicle_number || sd.buyer),
          sd.buyer + ' · ' + (existing.drop_location || '') + ' · ' + Number(existing.bags || 0) + ' bags · ' + inr(existing.dispatch_value),
          u,
          {
            id: existing.id, saleId: id, buyer: sd.buyer, seq: Number(existing.seq),
            vehicleNumber: existing.vehicle_number || '', dropLocation: existing.drop_location || '',
            driverMobile1: existing.driver_mobile_1 || '', driverMobile2: existing.driver_mobile_2 || '',
            bags: Number(existing.bags || 0), weightKg: Number(existing.weight_kg || 0),
            travelExpenses: Number(existing.travel_expenses || 0), dispatchValue: Number(existing.dispatch_value || 0),
            dispatchedAt: existing.dispatched_at, notes: existing.notes || '',
            paymentMethod: existing.payment_method, paymentStatus: existing.payment_status,
            paymentReceivedBy: existing.payment_received_by || ''
          }
        );
        await saleAudit(id, u.id, 'Deleted dispatch', { seq: Number(existing.seq), vehicleNumber: existing.vehicle_number || '', dispatchValue: Number(existing.dispatch_value || 0) });
        await db.run('DELETE FROM sale_dispatches WHERE id=? AND sale_id=?', [dispId, id]);
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      return json(res, 200, { ok: true });
    }
    if (!sub && method === 'DELETE') {
      await transaction(async () => {
        await db.lockRow('sales', id, c.id);
        const current = await getSale(id, c.id);
        const full = await serializeSale(current);
        const auditRows = (await db.all('SELECT a.*, u.name AS "userName" FROM sale_audit a JOIN users u ON u.id=a.user_id WHERE sale_id=? ORDER BY a.id DESC', [id]))
          .map(x => ({ ...x, changes: (() => { try { return JSON.parse(x.changes || '[]'); } catch { return []; } })() }));
        await logDeletedRecord(
          c.id, 'sale', id,
          'Buyer #' + id + ' · ' + full.buyer,
          full.variety + ' · ' + full.bags + ' bags · Net ' + inr(full.net),
          u,
          { ...full, audit: auditRows }
        );
        await db.run('DELETE FROM sale_dispatches WHERE sale_id=?', [id]);
        await db.run('DELETE FROM sale_payments WHERE sale_id=?', [id]);
        await db.run('DELETE FROM sale_requests WHERE sale_id=?', [id]);
        await db.run('DELETE FROM sale_audit WHERE sale_id=?', [id]);
        await db.run('DELETE FROM sales WHERE id=? AND company_id=?', [id, c.id]);
        await notify(c.id, 'admin', 'Buyer deleted', 'Buyer #' + id + ' (' + full.buyer + ') deleted by ' + u.name, 'bin', id);
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      metrics.recordBusiness('sales.deleted', 'success');
      return json(res, 200, { ok: true });
    }
    if (!sub && method === 'PATCH') {
      const b = await readBody(req);
      await transaction(async () => {
        await db.lockRow('sales', id, c.id);
        const current = await getSale(id, c.id);
        if (b.revision !== undefined && Number(b.revision) !== Number(current.revision)) fail(409, 'This buyer record changed. Reopen it before editing.');
        const old = JSON.parse(current.details);
        const settings = { ...c.settings, varieties: [...new Set([...c.settings.varieties, old.variety])] };
        const updated = calculateSale(b, settings);
        const sLabels = ['buyer','location','phone','buyerEmail','vehicle','notes','price','bags','bagWeight','extraKg','variety','transport','saleAt'];
        const changedList = sLabels.filter(k => (old[k] ?? '') !== (updated[k] ?? '')).map(k => ({ field: k, old: old[k] ?? '', new: updated[k] ?? '' }));
        await db.run('UPDATE sales SET details=?, revision=revision+1 WHERE id=?', [JSON.stringify(updated), id]);
        if (changedList.length) await saleAudit(id, u.id, 'Edited buyer', changedList);
        if (Array.isArray(b.dispatches) && b.dispatches.length > 0) {
          const maxRow = await db.get('SELECT COALESCE(MAX(seq),0) AS n FROM sale_dispatches WHERE sale_id=?', [id]);
          let nextSeq = Number(maxRow?.n || 0);
          for (const item of b.dispatches) {
            nextSeq++;
            await insertSaleDispatch(id, c.id, u.id, item, nextSeq);
          }
        }
      });
      cache.invalidateCompany(c.id); cache.invalidateAdmin();
      return json(res, 200, { ok: true });
    }
  }
  fail(404, 'Endpoint not found.');
}

const backupDir = process.env.BACKUP_DIR || path.join(dataDir, 'backups');
async function dailyBackup() {
  if (isVercel || db.engine !== 'sqlite' || process.env.DISABLE_BACKUP === '1') return;
  try {
    fs.mkdirSync(backupDir, { recursive: true });
    const target = path.join(backupDir, 'paddy-' + now().slice(0, 10) + '.sqlite');
    if (!fs.existsSync(target)) await db.backup(target);
  } catch (e) { console.error('Daily backup failed:', e.message); }
}
async function runAutomatedReminders(force = false, opts = {}) {
  const cfg = await getEmailSettings();
  if (!force && !cfg.autoPaymentAlerts) return { remindersSent: 0 };
  const { ymd } = mailer.istDateParts();
  const nowMs = Date.now();
  const soonMs = nowMs + 2 * 86400000;
  let remindersSent = 0;
  const deliveries = [];
  for (const cRow of await db.all('SELECT * FROM companies WHERE active=1')) {
    const pRows = await db.all('SELECT * FROM purchases WHERE company_id=?', [cRow.id]);
    const purchases = await serializePurchasesBatch(pRows);
    for (const p of purchases) {
      if (!(p.due > 0)) continue;
      const hasInst = Array.isArray(p.installments) && p.installments.length > 0;
      const list = hasInst
        ? p.installments.filter(i => i.status === 'DUE').map(i => ({ dueAt: i.scheduledAt, amount: i.netAmount }))
        : (p.commitments.length ? p.commitments : (p.dueAt ? [{ dueAt: p.dueAt, amount: p.due }] : []));
      let remPaid = hasInst ? 0 : Number(p.paid || 0);
      for (const s of list) {
        if (!hasInst && remPaid >= s.amount) { remPaid -= s.amount; continue; }
        const dueMs = Date.parse(s.dueAt);
        if (dueMs > soonMs) continue;
        const overdue = dueMs < nowMs;
        const runKey = 'rem:' + p.id + ':' + s.dueAt.slice(0, 10) + ':' + ymd;
        if (!force && await db.get('SELECT run_key FROM automated_runs WHERE run_key=?', [runKey])) continue;
        await db.run('INSERT INTO automated_runs(run_key,ran_at) VALUES(?,?) ON CONFLICT(run_key) DO UPDATE SET ran_at=EXCLUDED.ran_at', [runKey, now()]);
        await notify(cRow.id, 'reminder', overdue ? 'Overdue settlement' : 'Upcoming reminder',
          p.farmer + ' · Purchase #' + p.id + ' · ' + inr(s.amount) + ' (' + s.dueAt.slice(0, 10) + ')', 'purchase', p.id);
        const res = await dispatchEmail({
          companyId: cRow.id, eventType: overdue ? 'payment_overdue' : 'payment_reminder',
          recipients: await purchaseRecipients(cRow.id, p.farmerEmail, p.createdBy),
          build: (viewUrl, sender) => mailer.paymentReminderEmail(p, s, overdue, cRow.name, viewUrl, sender)
        });
        if (res?.delivery) deliveries.push(res.delivery);
        remindersSent++;
      }
    }
    const expMs = Date.parse(cRow.expires);
    if (expMs <= nowMs + 5 * 86400000) {
      const subKey = 'sub:' + cRow.id + ':' + ymd;
      if (force || !await db.get('SELECT run_key FROM automated_runs WHERE run_key=?', [subKey])) {
        await db.run('INSERT INTO automated_runs(run_key,ran_at) VALUES(?,?) ON CONFLICT(run_key) DO UPDATE SET ran_at=EXCLUDED.ran_at', [subKey, now()]);
        const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role IN ('owner','co_owner') AND active=1", [cRow.id])).map(r => r.email);
        const res = await dispatchEmail({
          companyId: cRow.id, eventType: 'subscription_reminder',
          recipients: [...owners, ...(await adminEmails())],
          build: (viewUrl, sender) => mailer.subscriptionUpdateEmail(cRow.name, cRow.plan, cRow.expires, 0, Boolean(cRow.active), expMs < nowMs ? 'Your subscription has expired. Please renew.' : 'Your subscription is expiring soon.', viewUrl, sender)
        });
        if (res?.delivery) deliveries.push(res.delivery);
        remindersSent++;
      }
    }
  }
  if (opts.awaitDelivery && deliveries.length) await Promise.allSettled(deliveries);
  return { remindersSent };
}
async function runAutomatedFestivals(forceFestivalId = null, opts = {}) {
  const cfg = await getEmailSettings();
  if (!forceFestivalId && !cfg.autoFestivalGreetings) return { festival: null, count: 0 };
  const { year } = mailer.istDateParts();
  const festival = forceFestivalId
    ? mailer.FESTIVALS.find(f => f.id === forceFestivalId)
    : mailer.getTodayFestival();
  if (!festival) return { festival: null, count: 0 };
  const runKey = 'fest:' + festival.id + ':' + year;
  if (!forceFestivalId && await db.get('SELECT run_key FROM automated_runs WHERE run_key=?', [runKey])) {
    return { festival: festival.id, count: 0 };
  }
  if (!forceFestivalId) await db.run('INSERT INTO automated_runs(run_key,ran_at) VALUES(?,?) ON CONFLICT(run_key) DO UPDATE SET ran_at=EXCLUDED.ran_at', [runKey, now()]);
  let count = 0;
  const deliveries = [];
  for (const cRow of await db.all('SELECT id,name FROM companies WHERE active=1')) {
    const farmerMails = (await db.all('SELECT details FROM purchases WHERE company_id=?', [cRow.id]))
      .map(r => { try { return JSON.parse(r.details).farmerEmail; } catch { return ''; } }).filter(Boolean);
    const recipients = [...new Set([...(await companyEmails(cRow.id)), ...farmerMails, ...(await adminEmails())])];
    if (recipients.length) {
      const res = await dispatchEmail({
        companyId: cRow.id, eventType: 'festival_' + festival.id,
        recipients,
        build: (viewUrl, sender) => mailer.festivalEmail(festival, cRow.name, viewUrl, sender)
      });
      if (res?.delivery) deliveries.push(res.delivery);
      count += recipients.length;
    }
  }
  if (!count) {
    const admins = await adminEmails();
    const res = await dispatchEmail({
      companyId: null, eventType: 'festival_' + festival.id,
      recipients: admins,
      build: (viewUrl, sender) => mailer.festivalEmail(festival, 'PaddyLedger', viewUrl, sender)
    });
    if (res?.delivery) deliveries.push(res.delivery);
    count = admins.length;
  }
  if (opts.awaitDelivery && deliveries.length) await Promise.allSettled(deliveries);
  return { festival: festival.en, count };
}
async function runDailyAutomation(metadata = {}) {
  await ensureInit();
  const executionId = metadata?.executionId ? String(metadata.executionId) : null;
  if (executionId) {
    const execKey = 'exec:' + executionId;
    if (await db.get('SELECT run_key FROM automated_runs WHERE run_key=?', [execKey])) {
      return { ok: true, skipped: true, executionId };
    }
    await db.run('INSERT INTO automated_runs(run_key,ran_at) VALUES(?,?) ON CONFLICT(run_key) DO UPDATE SET ran_at=EXCLUDED.ran_at', [execKey, now()]);
  }
  const emailQueue = await processEmailQueue(30);
  const reminders = await runAutomatedReminders(false, { awaitDelivery: true });
  const festivals = await runAutomatedFestivals(null, { awaitDelivery: true });
  return { ok: true, executionId, emailQueue, reminders, festivals };
}
const staticFiles = { '/': ['index.html','text/html'], '/admin': ['index.html','text/html'], '/i18n.js': ['i18n.js','text/javascript'],
  '/email-view.js': ['email-view.js','text/javascript'], '/app.js': ['app.js','text/javascript'],
  '/style.css': ['style.css','text/css'], '/mark.svg': ['mark.svg','image/svg+xml'], '/logo.png': ['logo.png','image/png'] };
async function handleRequest(req, res) {
  const startMs = performance.now();
  const reqId = req.headers['x-request-id'] || crypto.randomBytes(8).toString('hex');
  res._req = req;
  res.setHeader('X-Request-Id', reqId);
  for (const [hk, hv] of Object.entries(security.SECURITY_HEADERS)) {
    res.setHeader(hk, hv);
  }
  let routeLabel = req.url || '/';
  let statusCode = 200;
  try {
    await ensureInit();
    const url = new URL(req.url, 'http://localhost');
    const rewritten = url.searchParams.get('__path');
    if (rewritten && (url.pathname === '/api/index.js' || url.pathname === '/api/index')) {
      url.pathname = rewritten.startsWith('/') ? rewritten : '/' + rewritten;
      url.searchParams.delete('__path');
    }
    routeLabel = url.pathname;
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const ev = /^\/email\/([a-f0-9]{24})$/.exec(url.pathname);
    if (ev && req.method === 'GET') {
      const row = await db.get('SELECT subject, html FROM email_logs WHERE view_token=?', [ev[1]]);
      if (!row) { statusCode = 404; res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<h1>Email not found</h1>'); }
      const htmlBuf = Buffer.from('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PaddyLedger Email</title><script src="/email-view.js" defer></script></head><body style="margin:0;background:#f4f5f0">' + row.html + '</body></html>', 'utf8');
      return maybeCompressAndSend(req, res, 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, htmlBuf);
    }
    const fm = /^\/festivals\/([a-z0-9_-]+\.gif)$/.exec(url.pathname);
    if (fm && ['GET','HEAD'].includes(req.method)) {
      const fPath = path.join(__dirname, 'public', 'festivals', fm[1]);
      if (!fs.existsSync(fPath)) { statusCode = 404; return json(res, 404, { error: 'Not found.' }); }
      const gifBuf = fs.readFileSync(fPath);
      res.writeHead(200, { 'Content-Type': 'image/gif', 'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400', 'Content-Length': gifBuf.length });
      return res.end(req.method === 'HEAD' ? undefined : gifBuf);
    }
    const file = staticFiles[url.pathname];
    if (!file || !['GET','HEAD'].includes(req.method)) { statusCode = 404; return json(res, 404, { error: 'Not found.' }); }
    const fileBuf = fs.readFileSync(path.join(__dirname, 'public', file[0]));
    const isMedia = file[1].startsWith('image/');
    const cacheCtrl = isMedia ? 'public, max-age=604800, stale-while-revalidate=86400' : 'public, max-age=0, must-revalidate';
    return maybeCompressAndSend(req, res, 200, {
      'Content-Type': file[1] + (isMedia ? '' : '; charset=utf-8'),
      'Cache-Control': cacheCtrl
    }, fileBuf);
  } catch (e) {
    statusCode = e.status || 500;
    if (!e.status) logger.error('Unhandled request error', { reqId, method: req.method, route: routeLabel, err: e });
    if (!res.headersSent) json(res, statusCode, { error: e.status ? e.message : 'Something went wrong. Please try again.' });
  } finally {
    const finalStatus = res.statusCode || statusCode;
    const durationMs = Math.round((performance.now() - startMs) * 100) / 100;
    metrics.recordRequest({ route: routeLabel, method: req.method, status: finalStatus, durationMs });
    if (routeLabel.startsWith('/api/') && routeLabel !== '/api/health' && routeLabel !== '/api/ready') {
      logger.info('api_request', { reqId, method: req.method, route: routeLabel, status: finalStatus, durationMs });
    }
  }
}
handleRequest.runDailyAutomation = runDailyAutomation;
handleRequest.processEmailQueue = processEmailQueue;
handleRequest.db = db;
module.exports = handleRequest;
if (require.main === module) {
  ensureInit().then(() => {
    if (!isVercel && db.engine === 'sqlite' && process.env.DISABLE_BACKUP !== '1') {
      dailyBackup();
      setInterval(dailyBackup, 60 * 60 * 1000).unref();
    }
    if (!isVercel && process.env.DISABLE_AUTOMATION !== '1') {
      setTimeout(() => {
        processEmailQueue().catch(e => logger.error('Email queue error', { error: e.message }));
        runAutomatedReminders().catch(e => logger.error('Automation error', { error: e.message }));
        runAutomatedFestivals().catch(e => logger.error('Automation error', { error: e.message }));
      }, 5000).unref();
      setInterval(() => {
        processEmailQueue().catch(e => logger.error('Email queue error', { error: e.message }));
      }, 5 * 60 * 1000).unref();
      setInterval(() => {
        runAutomatedReminders().catch(e => logger.error('Automation error', { error: e.message }));
        runAutomatedFestivals().catch(e => logger.error('Automation error', { error: e.message }));
      }, 60 * 60 * 1000).unref();
    }
    const server = http.createServer(handleRequest);
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;
    server.requestTimeout = 30000;
    server.listen(port, host, () => {
      actualServerPort = server.address().port;
      logger.info('server_started', {
        traderUrl: 'http://localhost:' + actualServerPort,
        adminUrl: 'http://localhost:' + actualServerPort + '/admin',
        database: db.engine,
        persistent: db.isPersistent,
        appSecretConfigured: security.hasExplicitAppSecret()
      });
      console.log('PaddyLedger Trader Portal: http://localhost:' + actualServerPort);
      console.log('PaddyLedger Admin Portal:  http://localhost:' + actualServerPort + '/admin');
      console.log('PaddyLedger Database:      ' + db.engine + (db.isPersistent ? ' (persistent)' : ' (ephemeral)'));
    });
    const shutdown = signal => {
      logger.info('server_shutdown_start', { signal });
      const forceTimer = setTimeout(() => {
        logger.warn('server_shutdown_forced', { signal });
        process.exit(1);
      }, 10000);
      forceTimer.unref();
      server.close(async () => {
        try { await db.close(); } catch (e) { logger.error('db_close_error', { error: e.message }); }
        logger.info('server_shutdown_complete', { signal });
        process.exit(0);
      });
    };
    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));
  }).catch(err => {
    logger.error('server_init_failed', { err });
    process.exit(1);
  });
}
