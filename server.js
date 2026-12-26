const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./db');
const mailer = require('./mailer');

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
function pinCode(v) {
  if (typeof v !== 'string' || !/^\d{4,6}$/.test(v.trim())) fail(400, 'Trader PIN must be 4–6 digits.');
  return v.trim();
}
async function makeUser(companyId, name, mail, pass, role, pin = '') {
  if (await db.get('SELECT id FROM users WHERE email=?', [mail])) fail(409, 'This email is already registered.');
  const pinHash = pin ? hashPassword(pinCode(pin)) : '';
  return db.insert('INSERT INTO users(company_id,name,email,password,role,pin_hash) VALUES(?,?,?,?,?,?)',
    [companyId, name, mail, hashPassword(pass), role, pinHash]);
}
async function resolveActor(req, cid, currentUser, body) {
  const actorId = body && body.actedBy ? Number(body.actedBy) : currentUser.id;
  if (!Number.isInteger(actorId) || actorId < 1) fail(400, 'Select an active employee.');
  const actor = await db.get('SELECT * FROM users WHERE id=? AND company_id=? AND active=1', [actorId, cid]);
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
    if (!verifyPassword(cleanPin, expectedHash)) {
      throttle(req);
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
function calculate(body, settings) {
  const ccOnGpv = body.ccOnGpv !== undefined
    ? body.ccOnGpv === true
    : (body.cashApplicable === undefined ? (body.feesApplicable === true) : body.cashApplicable === true);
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
async function serializePurchase(p) {
  const rawPayments = await db.all(`SELECT p.*, u.name AS "userName" FROM payments p JOIN users u ON u.id=p.user_id
    WHERE purchase_id=? ORDER BY paid_at, p.id`, [p.id]);
  const payments = rawPayments.map(x => ({
    ...x,
    amount: Number(x.amount || 0),
    grossAmount: Number(x.gross_amount || x.amount || 0),
    ccApplicable: Boolean(x.cc_applicable),
    ccPercent: Number(x.cc_percent || 0),
    ccAmount: Number(x.cc_amount || 0),
    installmentId: x.installment_id || null
  }));
  const rawInsts = await db.all(`SELECT i.*, u.name AS "userName" FROM purchase_installments i LEFT JOIN users u ON u.id=i.created_by
    WHERE purchase_id=? ORDER BY seq, i.id`, [p.id]);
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
  const creator = await db.get('SELECT name FROM users WHERE id=?', [p.created_by]);
  return { id: p.id, revision: Number(p.revision), createdAt: p.created_at, createdBy: p.created_by,
    employee: creator ? creator.name : '—',
    ...d, ccOnGpv, cashApplicable: ccOnGpv,
    dueAt: p.due_at, commitments, installments, payments, paid: totalPaid, paidGross, due, overpaid,
    status: overpaid > 0 ? 'Overpaid' : due <= 0 ? 'Paid' : totalPaid > 0 ? 'Partially Paid' : 'Unpaid',
    overdue };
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
    smtpPass: saved.smtpPass || process.env.SMTP_PASS || '',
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
  const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role='owner' AND active=1", [cid])).map(r => r.email);
  const actor = actorId ? (await db.get('SELECT email FROM users WHERE id=?', [actorId]))?.email : '';
  return [...new Set([farmerEmail, ...owners, actor, ...(await adminEmails())].filter(Boolean).map(x => String(x).toLowerCase()))];
}
async function dispatchEmail({ companyId, eventType, recipients, build }) {
  const to = [...new Set((recipients || []).filter(Boolean).map(x => String(x).trim().toLowerCase()))];
  if (!to.length) return null;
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
    'INSERT INTO email_logs(company_id,view_token,event_type,recipients,subject,html,status,error,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    [companyId ?? null, token, eventType, to.join(', '), String(subject).slice(0, 300), html, status, '', now()]
  );
  let delivery = Promise.resolve();
  if (canSend) {
    delivery = mailer.sendSmtpEmail(cfg, { to, subject, html }).then(async () => {
      await db.run("UPDATE email_logs SET status='sent', sent_at=?, error='' WHERE id=?", [now(), logId]);
    }).catch(async err => {
      await db.run("UPDATE email_logs SET status='failed', error=? WHERE id=?", [String(err.message || err).slice(0, 300), logId]);
    });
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
async function serializeSale(s) {
  const rawPayments = await db.all(`SELECT p.*, u.name AS "userName" FROM sale_payments p JOIN users u ON u.id=p.user_id
    WHERE sale_id=? ORDER BY paid_at, p.id`, [s.id]);
  const payments = rawPayments.map(x => ({ ...x, amount: Number(x.amount || 0) }));
  const d = JSON.parse(s.details);
  const received = payments.reduce((sum, x) => sum + x.amount, 0);
  const due = Math.max(0, d.net - received), overpaid = Math.max(0, received - d.net);
  const creator = await db.get('SELECT name FROM users WHERE id=?', [s.created_by]);
  return { id: s.id, revision: Number(s.revision), createdAt: s.created_at, createdBy: s.created_by,
    employee: creator ? creator.name : '—',
    ...d, payments, received, due, overpaid,
    status: overpaid > 0 ? 'Overpaid' : due <= 0 ? 'Received' : received > 0 ? 'Partially Received' : 'Pending' };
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
  await db.run('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)', [crypto.createHash('sha256').update(token).digest('hex'), uid, Date.now() + 7 * 86400000]);
  res.setHeader('Set-Cookie', 'paddy_session=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800' + (process.env.SECURE_COOKIES === '1' || isVercel ? '; Secure' : ''));
}
async function sessionUser(req) {
  const token = /(?:^|;\s*)paddy_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (!token) return null;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const q = `SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token=? AND s.expires>? AND u.active=1`;
  let u = await db.get(q, [hash, Date.now()]);
  if (!u && db.engine === 'blob-sqlite') {
    await db.sync();
    u = await db.get(q, [hash, Date.now()]);
  }
  return u;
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
    if (db.engine === 'blob-sqlite') await db.sync();
    const hasAdmin = !!await db.get("SELECT id FROM users WHERE role='admin'");
    return json(res, 200, { ok: true, hasAdmin, storage: db.engine, persistent: db.isPersistent });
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
    throttle(req);
    if (await db.get("SELECT id FROM users WHERE role='admin'")) fail(409, 'Platform admin already exists. Please sign in.');
    const b = await readBody(req), name = str(b.name, 'Name'), mail = email(b.email), pass = password(b.password);
    const uid = await transaction(async () => makeUser(null, name, mail, pass, 'admin'));
    const u = await db.get('SELECT * FROM users WHERE id=?', [uid]);
    await session(res, uid);
    return json(res, 201, { user: publicUser(u) });
  }
  if (route === '/api/login' && method === 'POST') {
    throttle(req);
    const b = await readBody(req), mail = email(b.email);
    let u = await db.get('SELECT * FROM users WHERE email=? AND active=1', [mail]);
    if (!u && db.engine === 'blob-sqlite') {
      await db.sync();
      u = await db.get('SELECT * FROM users WHERE email=? AND active=1', [mail]);
    }
    if (typeof b.password !== 'string' || b.password.length > 200 || !u || !verifyPassword(b.password, u.password)) fail(401, 'Incorrect email or password.');
    if (b.portal === 'admin' && u.role !== 'admin') fail(403, 'Platform admin account required for the Admin Portal.');
    await session(res, u.id); return json(res, 200, { user: publicUser(u) });
  }
  if (route === '/api/recover' && method === 'POST') {
    throttle(req);
    const b = await readBody(req), mail = email(b.email), pass = password(b.password);
    const u = await db.get('SELECT id, role FROM users WHERE email=? AND active=1', [mail]);
    if (!u) fail(404, 'No active account found with this email.');
    if (b.portal === 'admin' && u.role !== 'admin') fail(403, 'Platform admin account required for the Admin Portal.');
    await transaction(async () => {
      await db.run('UPDATE users SET password=? WHERE id=?', [hashPassword(pass), u.id]);
      await db.run('DELETE FROM sessions WHERE user_id=?', [u.id]);
    });
    return json(res, 200, { ok: true });
  }
  if (route === '/api/signup' && method === 'POST') {
    throttle(req);
    const b = await readBody(req), name = str(b.name, 'Name'), business = str(b.company, 'Company name');
    const mail = email(b.email), pass = password(b.password);
    const uid = await transaction(async () => {
      const expiry = new Date(Date.now() + 14 * 86400000).toISOString();
      const cid = await db.insert('INSERT INTO companies(name,settings,expires) VALUES(?,?,?)', [business, JSON.stringify(defaults()), expiry]);
      await notify(null, 'admin', 'New company registered', business + ' signed up (' + name + ')', 'company', cid);
      return makeUser(cid, name, mail, pass, 'owner');
    });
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
    if (token) await db.run('DELETE FROM sessions WHERE token=?', [crypto.createHash('sha256').update(token).digest('hex')]);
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
  if (u.role === 'admin') {
    const summarizeCompany = async cRow => {
      const ownerRow = await db.get("SELECT id,name,email FROM users WHERE company_id=? AND role='owner' ORDER BY id LIMIT 1", [cRow.id]);
      const teamCounts = await db.get('SELECT COUNT(*) AS total, SUM(CASE WHEN active=1 THEN 1 ELSE 0 END) AS active FROM users WHERE company_id=?', [cRow.id]);
      const pRowsRaw = await db.all('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC', [cRow.id]);
      const pRows = await Promise.all(pRowsRaw.map(serializePurchase));
      const sRowsRaw = await db.all('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC', [cRow.id]);
      const sRows = await Promise.all(sRowsRaw.map(serializeSale));
      const pendingRequestsRow = await db.get('SELECT COUNT(*) AS n FROM subscription_requests WHERE company_id=? AND resolved=0', [cRow.id]);
      const pendingRequests = Number(pendingRequestsRow?.n || 0);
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
      const companyRows = await db.all('SELECT id,name,plan,expires,active FROM companies ORDER BY id DESC');
      const companies = await Promise.all(companyRows.map(summarizeCompany));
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
      const plans = (await db.all('SELECT * FROM plans')).map(p => ({ ...p, price: Number(p.price || 0), months: Number(p.months || 0) }));
      const requests = await db.all('SELECT r.*,c.name AS "companyName" FROM subscription_requests r JOIN companies c ON c.id=r.company_id ORDER BY r.id DESC');
      const payments = (await db.all('SELECT p.*,c.name AS "companyName" FROM subscription_payments p JOIN companies c ON c.id=p.company_id ORDER BY p.id DESC LIMIT 100')).map(p => ({ ...p, amount: Number(p.amount || 0) }));
      const revenueRow = await db.get('SELECT COALESCE(SUM(amount),0) AS total FROM subscription_payments');
      const notifications = await db.all('SELECT * FROM notifications WHERE company_id IS NULL ORDER BY id DESC LIMIT 50');
      const emails = await db.all('SELECT id,company_id,view_token,event_type,recipients,subject,status,error,created_at,sent_at FROM email_logs ORDER BY id DESC LIMIT 50');
      return json(res, 200, {
        companies, platformStats, plans, requests, payments,
        revenue: Number(revenueRow?.total || 0),
        notifications, emails,
        storage: { engine: db.engine, persistent: db.isPersistent },
        emailSettings: await publicEmailSettings(),
        festivals: mailer.FESTIVALS.map(f => ({ id: f.id, en: f.en, te: f.te, hi: f.hi }))
      });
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
        team: await db.all('SELECT id,name,email,role,active FROM users WHERE company_id=? ORDER BY id', [cid]),
        recentPurchases: await Promise.all(recentPurchasesRaw.map(serializePurchase)),
        recentSales: await Promise.all(recentSalesRaw.map(serializeSale)),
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
      await transaction(async () => {
        await db.run('UPDATE users SET password=? WHERE id=?', [hashPassword(newPass), ownerRow.id]);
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
        smtpPass: typeof b.smtpPass === 'string' && b.smtpPass.trim() ? b.smtpPass.trim() : prev.smtpPass,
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
        const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role='owner' AND active=1", [row.id])).map(r => r.email);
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
      const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role='owner' AND active=1", [cid])).map(r => r.email);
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
    const purchasesRaw = await db.all('SELECT * FROM purchases WHERE company_id=? ORDER BY id DESC', [c.id]);
    const purchases = await Promise.all(purchasesRaw.map(serializePurchase));
    const salesRaw = await db.all('SELECT * FROM sales WHERE company_id=? ORDER BY id DESC', [c.id]);
    const sales = await Promise.all(salesRaw.map(serializeSale));
    const teamRows = await db.all('SELECT id,name,email,role,active,pin_hash FROM users WHERE company_id=? ORDER BY id', [c.id]);
    const team = teamRows.map(({ pin_hash, ...rest }) => ({
      ...rest,
      hasPin: Boolean(pin_hash) || (rest.role === 'owner' && c.hasSettingsPin)
    }));
    const requests = await db.all('SELECT * FROM subscription_requests WHERE company_id=? ORDER BY id DESC', [c.id]);
    const notifications = await db.all('SELECT * FROM notifications WHERE company_id=? ORDER BY id DESC LIMIT 50', [c.id]);
    const emails = await db.all('SELECT id,company_id,view_token,event_type,recipients,subject,status,error,created_at,sent_at FROM email_logs WHERE company_id=? ORDER BY id DESC LIMIT 30', [c.id]);
    const plans = (await db.all('SELECT * FROM plans')).map(p => ({ ...p, price: Number(p.price || 0), months: Number(p.months || 0) }));
    return json(res, 200, { user: publicUser(u), company: c, purchases, sales, team, requests, notifications, emails, plans });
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
    return json(res, 200, { ok: true });
  }
  if (route === '/api/settings/pin/verify' && method === 'POST') {
    owner(u); throttle(req);
    const b = await readBody(req);
    const entered = pinCode(b.pin);
    const row = await db.get('SELECT settings FROM companies WHERE id=?', [c.id]);
    const parsed = row ? JSON.parse(row.settings) : {};
    if (!parsed.pinHash) fail(400, 'No Trader PIN is set yet.');
    if (!verifyPassword(entered, parsed.pinHash)) fail(401, 'Incorrect Trader PIN.');
    return json(res, 200, { ok: true });
  }
  if (route === '/api/settings/pin' && method === 'PUT') {
    owner(u); throttle(req);
    const b = await readBody(req);
    const newPin = pinCode(b.pin);
    const row = await db.get('SELECT settings FROM companies WHERE id=?', [c.id]);
    const parsed = row ? JSON.parse(row.settings) : {};
    if (parsed.pinHash) {
      const validCurrent = typeof b.currentPin === 'string' && /^\d{4,6}$/.test(b.currentPin.trim()) && verifyPassword(b.currentPin.trim(), parsed.pinHash);
      const validPass = typeof b.accountPassword === 'string' && b.accountPassword.length <= 200 && verifyPassword(b.accountPassword, u.password);
      if (!validCurrent && !validPass) fail(401, 'Incorrect current PIN or account password.');
    }
    parsed.pinHash = hashPassword(newPin);
    await db.run('UPDATE companies SET settings=? WHERE id=?', [JSON.stringify(parsed), c.id]);
    await db.run('UPDATE users SET pin_hash=? WHERE id=?', [parsed.pinHash, u.id]);
    return json(res, 200, { ok: true, hasSettingsPin: true });
  }
  if (route === '/api/settings/pin/reset' && method === 'POST') {
    owner(u); throttle(req);
    const b = await readBody(req);
    if (typeof b.accountPassword !== 'string' || b.accountPassword.length > 200 || !verifyPassword(b.accountPassword, u.password)) {
      fail(401, 'Incorrect account password.');
    }
    const newPin = pinCode(b.pin);
    const row = await db.get('SELECT settings FROM companies WHERE id=?', [c.id]);
    const parsed = row ? JSON.parse(row.settings) : {};
    parsed.pinHash = hashPassword(newPin);
    await db.run('UPDATE companies SET settings=? WHERE id=?', [JSON.stringify(parsed), c.id]);
    await db.run('UPDATE users SET pin_hash=? WHERE id=?', [parsed.pinHash, u.id]);
    return json(res, 200, { ok: true, hasSettingsPin: true });
  }
  if (route === '/api/team' && method === 'POST') {
    owner(u);
    const b = await readBody(req);
    await makeUser(c.id, str(b.name, 'Employee name'), email(b.email), password(b.password), 'employee', b.pin || '');
    return json(res, 201, { ok: true });
  }
  if (route === '/api/team/verify-pin' && method === 'POST') {
    const b = await readBody(req);
    const actor = await resolveActor(req, c.id, u, b);
    return json(res, 200, { ok: true, actor: { id: actor.id, name: actor.name } });
  }
  const teamMatch = /^\/api\/team\/(\d+)$/.exec(route);
  if (teamMatch && method === 'PATCH') {
    owner(u); const b = await readBody(req);
    if (b.pin !== undefined) {
      const r = await db.run("UPDATE users SET pin_hash=? WHERE id=? AND company_id=? AND role='employee'",
        [hashPassword(pinCode(String(b.pin))), Number(teamMatch[1]), c.id]);
      if (!r.changes) fail(404, 'Employee not found.');
      return json(res, 200, { ok: true });
    }
    if (b.password) {
      const r = await db.run("UPDATE users SET password=? WHERE id=? AND company_id=? AND role='employee'",
        [hashPassword(password(b.password)), Number(teamMatch[1]), c.id]);
      if (!r.changes) fail(404, 'Employee not found.');
      await db.run('DELETE FROM sessions WHERE user_id=?', [Number(teamMatch[1])]);
      return json(res, 200, { ok: true });
    }
    const r = await db.run("UPDATE users SET active=? WHERE id=? AND company_id=? AND role='employee'", [b.active ? 1 : 0, Number(teamMatch[1]), c.id]);
    if (!r.changes) fail(404, 'Employee not found.');
    return json(res, 200, { ok: true });
  }
  if (route === '/api/purchases' && method === 'POST') {
    if (Date.parse(c.expires) < Date.now()) fail(403, 'Subscription expired. Contact the platform administrator.');
    const b = await readBody(req);
    const actor = await resolveActor(req, c.id, u, b);
    const id = await addPurchase(c.id, actor.id, b);
    return json(res, 201, { id });
  }
  const m = /^\/api\/purchases\/(\d+)(?:\/(payments|audit|commitment|installments)(?:\/(\d+)(?:\/(pay))?)?)?$/.exec(route);
  if (m) {
    const id = Number(m[1]), p = await getPurchase(id, c.id), sub = m[2], instParam = m[3] ? Number(m[3]) : null, instAct = m[4] || '';
    if (sub === 'installments' && !instParam && method === 'POST') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      let createdInst;
      const instId = await transaction(async () => {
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
          `INSERT INTO purchase_installments(purchase_id,seq,amount,cc_applicable,cc_percent,cc_amount,net_amount,method,status,scheduled_at,notes,payment_id,created_by,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [id, norm.seq, norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, norm.netAmount, norm.method, norm.status, norm.scheduledAt, norm.notes, null, actor.id, stamp, stamp]
        );
        if (norm.status === 'PAID') {
          const reqKey = b.requestKey ? str(b.requestKey, 'Payment reference', 100) : ('inst-' + newInstId);
          const payNotes = norm.notes || ('Installment #' + norm.seq + (norm.ccApplicable ? ' · CC ' + norm.ccPercent + '%' : ''));
          const payId = await db.insert(
            `INSERT INTO payments(purchase_id,user_id,amount,paid_at,method,notes,request_key,gross_amount,cc_applicable,cc_percent,cc_amount,installment_id)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
            [id, actor.id, norm.netAmount, norm.scheduledAt, norm.method, payNotes, reqKey, norm.amount, norm.ccApplicable ? 1 : 0, norm.ccPercent, norm.ccAmount, newInstId]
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
        const inst = await db.get('SELECT * FROM purchase_installments WHERE id=? AND purchase_id=?', [instParam, id]);
        if (!inst) fail(404, 'Installment not found.');
        if (inst.status === 'PAID') fail(400, 'Paid installments cannot be deleted.');
        await db.run('DELETE FROM purchase_installments WHERE id=?', [instParam]);
        await recalcPurchaseTotals(id);
        await audit(id, actor.id, 'Deleted installment', { seq: inst.seq, amount: Number(inst.amount || 0) });
      });
      return json(res, 200, { ok: true });
    }
    if (sub === 'audit' && method === 'GET') {
      const rows = await db.all('SELECT a.*, u.name AS "userName" FROM audit a JOIN users u ON u.id=a.user_id WHERE purchase_id=? ORDER BY a.id DESC', [id]);
      return json(res, 200, { audit: rows.map(x => ({ ...x, changes: JSON.parse(x.changes) })) });
    }
    if (sub === 'payments' && method === 'POST') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      await addPayment(id, actor.id, b); return json(res, 201, { ok: true });
    }
    if (sub === 'commitment' && method === 'PATCH') {
      const b = await readBody(req);
      const actor = await resolveActor(req, c.id, u, b);
      const remainingDue = Math.max(0, JSON.parse(p.details).net - (await paid(id)));
      const { commitments, dueAt } = parseCommitments(b, remainingDue);
      await transaction(async () => {
        await db.run('UPDATE purchases SET due_at=?, commitments=? WHERE id=?', [dueAt, JSON.stringify(commitments), id]);
        await audit(id, actor.id, 'Updated commitment', { old: p.due_at, new: dueAt, count: commitments.length });
        const farmer = JSON.parse(p.details).farmer;
        await notify(c.id, 'reminder', 'Commitment updated', farmer + ' · ' + (commitments.length ? commitments.length + ' settlement(s) scheduled' : 'Commitment cleared') + ' by ' + actor.name, 'purchase', id);
      });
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
        const labels = ['farmer','location','phone','farmerEmail','notes','price','bags','bagWeight','extraKg','variety','feesApplicable','marketFeeRate','extraFeeBag','feeBags','marketFee','ccOnGpv','cashApplicable','cashPercent','purchaseAt'];
        changedList = labels.filter(k => (old[k] ?? '') !== (updated[k] ?? '')).map(k => ({ field: k, old: old[k] ?? '', new: updated[k] ?? '' }));
        await db.run('UPDATE purchases SET details=?, revision=revision+1 WHERE id=?', [JSON.stringify(updated), id]);
        await recalcPurchaseTotals(id);
        if (changedList.length) await audit(id, actor.id, 'Edited purchase', changedList);
      });
      if (changedList.length) {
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
    return json(res, 201, { id });
  }
  const sm = /^\/api\/sales\/(\d+)(?:\/(payments))?$/.exec(route);
  if (sm) {
    const id = Number(sm[1]);
    await getSale(id, c.id);
    const sub = sm[2];
    if (sub === 'payments' && method === 'POST') {
      const b = await readBody(req);
      await transaction(async () => writeSalePayment(id, u.id, b));
      return json(res, 201, { ok: true });
    }
    if (!sub && method === 'PATCH') {
      const b = await readBody(req);
      await transaction(async () => {
        const current = await getSale(id, c.id);
        if (b.revision !== undefined && Number(b.revision) !== Number(current.revision)) fail(409, 'This dispatch changed. Reopen it before editing.');
        const old = JSON.parse(current.details);
        const settings = { ...c.settings, varieties: [...new Set([...c.settings.varieties, old.variety])] };
        const updated = calculateSale(b, settings);
        await db.run('UPDATE sales SET details=?, revision=revision+1 WHERE id=?', [JSON.stringify(updated), id]);
      });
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
    const purchases = await Promise.all(pRows.map(serializePurchase));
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
        const owners = (await db.all("SELECT email FROM users WHERE company_id=? AND role='owner' AND active=1", [cRow.id])).map(r => r.email);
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
  const reminders = await runAutomatedReminders(false, { awaitDelivery: true });
  const festivals = await runAutomatedFestivals(null, { awaitDelivery: true });
  return { ok: true, executionId, reminders, festivals };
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
    await ensureInit();
    const url = new URL(req.url, 'http://localhost');
    const rewritten = url.searchParams.get('__path');
    if (rewritten && (url.pathname === '/api/index.js' || url.pathname === '/api/index')) {
      url.pathname = rewritten.startsWith('/') ? rewritten : '/' + rewritten;
      url.searchParams.delete('__path');
    }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const ev = /^\/email\/([a-f0-9]{24})$/.exec(url.pathname);
    if (ev && req.method === 'GET') {
      const row = await db.get('SELECT subject, html FROM email_logs WHERE view_token=?', [ev[1]]);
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
handleRequest.runDailyAutomation = runDailyAutomation;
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
        runAutomatedReminders().catch(e => console.error('Automation error:', e.message));
        runAutomatedFestivals().catch(e => console.error('Automation error:', e.message));
      }, 5000).unref();
      setInterval(() => {
        runAutomatedReminders().catch(e => console.error('Automation error:', e.message));
        runAutomatedFestivals().catch(e => console.error('Automation error:', e.message));
      }, 60 * 60 * 1000).unref();
    }
    const server = http.createServer(handleRequest);
    server.listen(port, host, () => {
      actualServerPort = server.address().port;
      console.log('PaddyLedger Trader Portal: http://localhost:' + actualServerPort);
      console.log('PaddyLedger Admin Portal:  http://localhost:' + actualServerPort + '/admin');
      console.log('PaddyLedger Database:      ' + db.engine + (db.isPersistent ? ' (persistent)' : ' (ephemeral)'));
    });
  }).catch(err => {
    console.error('Failed to initialize PaddyLedger:', err);
    process.exit(1);
  });
}
