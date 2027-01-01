const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { AsyncLocalStorage } = require('node:async_hooks');
const { performance } = require('node:perf_hooks');
const metrics = require('./lib/metrics');

let attachDatabasePool;
try { ({ attachDatabasePool } = require('@vercel/functions')); } catch {}

const isVercel = Boolean(process.env.VERCEL);

function postgresUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
}

function blobToken() {
  return (isVercel || process.env.USE_BLOB_STORAGE === '1') ? (process.env.BLOB_READ_WRITE_TOKEN || '') : '';
}

function activeEngine() {
  if (postgresUrl()) return 'postgres';
  if (blobToken()) return 'blob-sqlite';
  return 'sqlite';
}

function toPgSql(sql) {
  let out = '';
  let idx = 0;
  let inQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inQuote && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inQuote = !inQuote;
      }
      continue;
    }
    if (ch === '?' && !inQuote) {
      idx++;
      out += '$' + idx;
    } else {
      out += ch;
    }
  }
  return out;
}

const PG_DDL = [
  `DROP TABLE IF EXISTS recovery`,
  `CREATE TABLE IF NOT EXISTS companies (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    settings TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'Trial',
    expires TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    company_id INTEGER REFERENCES companies(id),
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    pin_hash TEXT NOT NULL DEFAULT '',
    deleted_at TEXT
  )`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TEXT`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    expires BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS purchases (
    id SERIAL PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    details TEXT NOT NULL,
    due_at TEXT,
    commitments TEXT NOT NULL DEFAULT '[]',
    revision INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id SERIAL PRIMARY KEY,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    amount BIGINT NOT NULL,
    paid_at TEXT NOT NULL,
    method TEXT NOT NULL,
    notes TEXT NOT NULL,
    request_key TEXT NOT NULL,
    gross_amount BIGINT NOT NULL DEFAULT 0,
    cc_applicable INTEGER NOT NULL DEFAULT 0,
    cc_percent DOUBLE PRECISION NOT NULL DEFAULT 0,
    cc_amount BIGINT NOT NULL DEFAULT 0,
    installment_id INTEGER,
    UNIQUE(purchase_id, request_key)
  )`,
  `ALTER TABLE payments ADD COLUMN IF NOT EXISTS gross_amount BIGINT NOT NULL DEFAULT 0`,
  `ALTER TABLE payments ADD COLUMN IF NOT EXISTS cc_applicable INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE payments ADD COLUMN IF NOT EXISTS cc_percent DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE payments ADD COLUMN IF NOT EXISTS cc_amount BIGINT NOT NULL DEFAULT 0`,
  `ALTER TABLE payments ADD COLUMN IF NOT EXISTS installment_id INTEGER`,
  `CREATE TABLE IF NOT EXISTS purchase_installments (
    id SERIAL PRIMARY KEY,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    seq INTEGER NOT NULL,
    amount BIGINT NOT NULL,
    cc_applicable INTEGER NOT NULL DEFAULT 0,
    cc_percent DOUBLE PRECISION NOT NULL DEFAULT 1,
    cc_amount BIGINT NOT NULL DEFAULT 0,
    net_amount BIGINT NOT NULL,
    method TEXT NOT NULL,
    status TEXT NOT NULL,
    scheduled_at TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    payment_id INTEGER REFERENCES payments(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS purchase_requests (
    company_id INTEGER NOT NULL REFERENCES companies(id),
    request_key TEXT NOT NULL,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    PRIMARY KEY(company_id, request_key)
  )`,
  `CREATE TABLE IF NOT EXISTS audit (
    id SERIAL PRIMARY KEY,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    at TEXT NOT NULL,
    action TEXT NOT NULL,
    changes TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS plans (
    name TEXT PRIMARY KEY,
    price BIGINT NOT NULL,
    months INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS subscription_requests (
    id SERIAL PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    plan TEXT NOT NULL,
    created_at TEXT NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS subscription_payments (
    id SERIAL PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    plan TEXT NOT NULL,
    amount BIGINT NOT NULL,
    at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sales (
    id SERIAL PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    details TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE IF NOT EXISTS sale_payments (
    id SERIAL PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    amount BIGINT NOT NULL,
    paid_at TEXT NOT NULL,
    method TEXT NOT NULL,
    notes TEXT NOT NULL,
    request_key TEXT NOT NULL,
    UNIQUE(sale_id, request_key)
  )`,
  `CREATE TABLE IF NOT EXISTS sale_requests (
    company_id INTEGER NOT NULL REFERENCES companies(id),
    request_key TEXT NOT NULL,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    PRIMARY KEY(company_id, request_key)
  )`,
  `CREATE TABLE IF NOT EXISTS sale_dispatches (
    id SERIAL PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    seq INTEGER NOT NULL,
    vehicle_number TEXT NOT NULL DEFAULT '',
    drop_location TEXT NOT NULL DEFAULT '',
    driver_mobile_1 TEXT NOT NULL,
    driver_mobile_2 TEXT NOT NULL DEFAULT '',
    bags INTEGER NOT NULL DEFAULT 0,
    weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
    travel_expenses BIGINT NOT NULL DEFAULT 0,
    dispatch_value BIGINT NOT NULL DEFAULT 0,
    dispatched_at TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
    payment_status TEXT NOT NULL DEFAULT 'DUE',
    payment_received_by TEXT NOT NULL DEFAULT '',
    payment_id INTEGER REFERENCES sale_payments(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    company_id INTEGER REFERENCES companies(id),
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    ref_type TEXT NOT NULL DEFAULT '',
    ref_id INTEGER,
    created_at TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS platform_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_logs (
    id SERIAL PRIMARY KEY,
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
  )`,
  `CREATE TABLE IF NOT EXISTS automated_runs (
    run_key TEXT PRIMARY KEY,
    ran_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS password_resets (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires BIGINT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    bucket TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS manual_subscription_payments (
    id SERIAL PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    submitted_by INTEGER NOT NULL REFERENCES users(id),
    plan TEXT NOT NULL DEFAULT 'Monthly',
    subscription_fee BIGINT NOT NULL DEFAULT 79900,
    maintenance_fee BIGINT NOT NULL DEFAULT 0,
    amount BIGINT NOT NULL DEFAULT 79900,
    payment_mode TEXT NOT NULL,
    utr_number TEXT NOT NULL,
    paid_at TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    receipt_name TEXT NOT NULL DEFAULT '',
    receipt_mime TEXT NOT NULL DEFAULT '',
    receipt_data TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    admin_note TEXT NOT NULL DEFAULT '',
    reviewed_by INTEGER REFERENCES users(id),
    reviewed_at TEXT,
    invoice_number TEXT NOT NULL DEFAULT '',
    period_start TEXT,
    period_end TEXT,
    request_key TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS subscription_payment_audit (
    id SERIAL PRIMARY KEY,
    payment_id INTEGER NOT NULL REFERENCES manual_subscription_payments(id),
    company_id INTEGER NOT NULL REFERENCES companies(id),
    actor_id INTEGER NOT NULL REFERENCES users(id),
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL,
    at TEXT NOT NULL
  )`,
  `ALTER TABLE purchase_installments ADD COLUMN IF NOT EXISTS request_key TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3`,
  `ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS next_retry_at TEXT`,
  `ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS idempotency_key TEXT NOT NULL DEFAULT ''`,
  `INSERT INTO plans(name, price, months) VALUES ('Monthly', 79900, 1), ('6 Months', 549900, 6), ('Annually', 999900, 12) ON CONFLICT (name) DO NOTHING`,
  `UPDATE plans SET price=79900 WHERE name='Monthly' AND price IN (0, 200000)`,
  `DELETE FROM plans WHERE name='Yearly' AND price=0`,
  `CREATE INDEX IF NOT EXISTS purchases_company ON purchases(company_id)`,
  `CREATE INDEX IF NOT EXISTS purchases_company_id ON purchases(company_id, id DESC)`,
  `CREATE INDEX IF NOT EXISTS payments_purchase ON payments(purchase_id)`,
  `CREATE INDEX IF NOT EXISTS payments_installment ON payments(installment_id)`,
  `CREATE INDEX IF NOT EXISTS installments_purchase ON purchase_installments(purchase_id)`,
  `CREATE INDEX IF NOT EXISTS installments_purchase_status ON purchase_installments(purchase_id, status)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS installments_purchase_reqkey ON purchase_installments(purchase_id, request_key) WHERE request_key <> ''`,
  `CREATE INDEX IF NOT EXISTS audit_purchase ON audit(purchase_id)`,
  `CREATE INDEX IF NOT EXISTS sales_company ON sales(company_id)`,
  `CREATE INDEX IF NOT EXISTS sales_company_id ON sales(company_id, id DESC)`,
  `CREATE INDEX IF NOT EXISTS sale_payments_sale ON sale_payments(sale_id)`,
  `CREATE TABLE IF NOT EXISTS sale_audit (
    id SERIAL PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    at TEXT NOT NULL,
    action TEXT NOT NULL,
    changes TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sale_audit_sale ON sale_audit(sale_id)`,
  `CREATE INDEX IF NOT EXISTS sale_dispatches_sale ON sale_dispatches(sale_id)`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires)`,
  `CREATE INDEX IF NOT EXISTS users_company_active ON users(company_id, active)`,
  `CREATE INDEX IF NOT EXISTS notifications_company ON notifications(company_id, id DESC)`,
  `CREATE INDEX IF NOT EXISTS email_logs_company ON email_logs(company_id, id DESC)`,
  `CREATE INDEX IF NOT EXISTS email_logs_retry ON email_logs(status, next_retry_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS email_logs_idemp ON email_logs(idempotency_key) WHERE idempotency_key <> ''`,
  `CREATE INDEX IF NOT EXISTS password_resets_email ON password_resets(email, used)`,
  `CREATE INDEX IF NOT EXISTS msp_company ON manual_subscription_payments(company_id, id DESC)`,
  `CREATE INDEX IF NOT EXISTS msp_status ON manual_subscription_payments(status, id DESC)`,
  `CREATE INDEX IF NOT EXISTS msp_utr ON manual_subscription_payments(utr_number)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS msp_reqkey ON manual_subscription_payments(company_id, request_key) WHERE request_key <> ''`,
  `CREATE INDEX IF NOT EXISTS spa_payment ON subscription_payment_audit(payment_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS deleted_records (
    id SERIAL PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    entity_type TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    deleted_by INTEGER REFERENCES users(id),
    deleted_by_name TEXT NOT NULL,
    deleted_by_role TEXT NOT NULL DEFAULT '',
    deleted_at TEXT NOT NULL,
    snapshot TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS deleted_records_company ON deleted_records(company_id, id DESC)`,
  `CREATE INDEX IF NOT EXISTS deleted_records_type ON deleted_records(company_id, entity_type, id DESC)`,
  `CREATE INDEX IF NOT EXISTS spa_company ON subscription_payment_audit(company_id, id DESC)`
];

const SQLITE_DDL = `
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS companies (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, settings TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'Trial', expires TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, company_id INTEGER REFERENCES companies(id),
    name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1, pin_hash TEXT NOT NULL DEFAULT '', deleted_at TEXT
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
    gross_amount INTEGER NOT NULL DEFAULT 0,
    cc_applicable INTEGER NOT NULL DEFAULT 0,
    cc_percent REAL NOT NULL DEFAULT 0,
    cc_amount INTEGER NOT NULL DEFAULT 0,
    installment_id INTEGER,
    UNIQUE(purchase_id, request_key)
  );
  CREATE TABLE IF NOT EXISTS purchase_installments (
    id INTEGER PRIMARY KEY,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    seq INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    cc_applicable INTEGER NOT NULL DEFAULT 0,
    cc_percent REAL NOT NULL DEFAULT 1,
    cc_amount INTEGER NOT NULL DEFAULT 0,
    net_amount INTEGER NOT NULL,
    method TEXT NOT NULL,
    status TEXT NOT NULL,
    scheduled_at TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    payment_id INTEGER REFERENCES payments(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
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
  CREATE TABLE IF NOT EXISTS sale_dispatches (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    seq INTEGER NOT NULL,
    vehicle_number TEXT NOT NULL DEFAULT '',
    drop_location TEXT NOT NULL DEFAULT '',
    driver_mobile_1 TEXT NOT NULL,
    driver_mobile_2 TEXT NOT NULL DEFAULT '',
    bags INTEGER NOT NULL DEFAULT 0,
    weight_kg REAL NOT NULL DEFAULT 0,
    travel_expenses INTEGER NOT NULL DEFAULT 0,
    dispatch_value INTEGER NOT NULL DEFAULT 0,
    dispatched_at TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT 'Bank Transfer',
    payment_status TEXT NOT NULL DEFAULT 'DUE',
    payment_received_by TEXT NOT NULL DEFAULT '',
    payment_id INTEGER REFERENCES sale_payments(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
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
  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS rate_limits (
    bucket TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS manual_subscription_payments (
    id INTEGER PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    submitted_by INTEGER NOT NULL REFERENCES users(id),
    plan TEXT NOT NULL DEFAULT 'Monthly',
    subscription_fee INTEGER NOT NULL DEFAULT 79900,
    maintenance_fee INTEGER NOT NULL DEFAULT 0,
    amount INTEGER NOT NULL DEFAULT 79900,
    payment_mode TEXT NOT NULL,
    utr_number TEXT NOT NULL,
    paid_at TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    receipt_name TEXT NOT NULL DEFAULT '',
    receipt_mime TEXT NOT NULL DEFAULT '',
    receipt_data TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    admin_note TEXT NOT NULL DEFAULT '',
    reviewed_by INTEGER REFERENCES users(id),
    reviewed_at TEXT,
    invoice_number TEXT NOT NULL DEFAULT '',
    period_start TEXT,
    period_end TEXT,
    request_key TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS subscription_payment_audit (
    id INTEGER PRIMARY KEY,
    payment_id INTEGER NOT NULL REFERENCES manual_subscription_payments(id),
    company_id INTEGER NOT NULL REFERENCES companies(id),
    actor_id INTEGER NOT NULL REFERENCES users(id),
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT NOT NULL,
    at TEXT NOT NULL
  );
  INSERT INTO plans(name, price, months) VALUES ('Monthly', 79900, 1), ('6 Months', 549900, 6), ('Annually', 999900, 12) ON CONFLICT(name) DO NOTHING;
  UPDATE plans SET price=79900 WHERE name='Monthly' AND price IN (0, 200000);
  DELETE FROM plans WHERE name='Yearly' AND price=0;
  CREATE INDEX IF NOT EXISTS purchases_company ON purchases(company_id);
  CREATE INDEX IF NOT EXISTS purchases_company_id ON purchases(company_id, id DESC);
  CREATE INDEX IF NOT EXISTS payments_purchase ON payments(purchase_id);
  CREATE INDEX IF NOT EXISTS payments_installment ON payments(installment_id);
  CREATE INDEX IF NOT EXISTS installments_purchase ON purchase_installments(purchase_id);
  CREATE INDEX IF NOT EXISTS installments_purchase_status ON purchase_installments(purchase_id, status);
  CREATE INDEX IF NOT EXISTS audit_purchase ON audit(purchase_id);
  CREATE INDEX IF NOT EXISTS sales_company ON sales(company_id);
  CREATE INDEX IF NOT EXISTS sales_company_id ON sales(company_id, id DESC);
  CREATE INDEX IF NOT EXISTS sale_payments_sale ON sale_payments(sale_id);
  CREATE TABLE IF NOT EXISTS sale_audit (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    at TEXT NOT NULL,
    action TEXT NOT NULL,
    changes TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sale_audit_sale ON sale_audit(sale_id);
  CREATE INDEX IF NOT EXISTS sale_dispatches_sale ON sale_dispatches(sale_id);
  CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
  CREATE INDEX IF NOT EXISTS users_company_active ON users(company_id, active);
  CREATE INDEX IF NOT EXISTS notifications_company ON notifications(company_id, id DESC);
  CREATE INDEX IF NOT EXISTS email_logs_company ON email_logs(company_id, id DESC);
  CREATE INDEX IF NOT EXISTS password_resets_email ON password_resets(email, used);
  CREATE INDEX IF NOT EXISTS msp_company ON manual_subscription_payments(company_id, id DESC);
  CREATE INDEX IF NOT EXISTS msp_status ON manual_subscription_payments(status, id DESC);
  CREATE INDEX IF NOT EXISTS msp_utr ON manual_subscription_payments(utr_number);
  CREATE UNIQUE INDEX IF NOT EXISTS msp_reqkey ON manual_subscription_payments(company_id, request_key) WHERE request_key <> '';
  CREATE INDEX IF NOT EXISTS spa_payment ON subscription_payment_audit(payment_id, id DESC);
  CREATE TABLE IF NOT EXISTS deleted_records (
    id INTEGER PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    entity_type TEXT NOT NULL,
    entity_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    deleted_by INTEGER REFERENCES users(id),
    deleted_by_name TEXT NOT NULL,
    deleted_by_role TEXT NOT NULL DEFAULT '',
    deleted_at TEXT NOT NULL,
    snapshot TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS deleted_records_company ON deleted_records(company_id, id DESC);
  CREATE INDEX IF NOT EXISTS deleted_records_type ON deleted_records(company_id, entity_type, id DESC);
  CREATE INDEX IF NOT EXISTS spa_company ON subscription_payment_audit(company_id, id DESC);
`;

const SQLITE_MIGRATION_INDEXES = `
  CREATE UNIQUE INDEX IF NOT EXISTS installments_purchase_reqkey ON purchase_installments(purchase_id, request_key) WHERE request_key <> '';
  CREATE INDEX IF NOT EXISTS email_logs_retry ON email_logs(status, next_retry_at);
  CREATE UNIQUE INDEX IF NOT EXISTS email_logs_idemp ON email_logs(idempotency_key) WHERE idempotency_key <> '';
`;

function migrateSqliteSchema(conn) {
  if (!conn.prepare('PRAGMA table_info(purchases)').all().some(c => c.name === 'revision'))
    conn.exec('ALTER TABLE purchases ADD COLUMN revision INTEGER NOT NULL DEFAULT 1');
  if (!conn.prepare('PRAGMA table_info(purchases)').all().some(c => c.name === 'commitments'))
    conn.exec("ALTER TABLE purchases ADD COLUMN commitments TEXT NOT NULL DEFAULT '[]'");
  if (!conn.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'pin_hash'))
    conn.exec("ALTER TABLE users ADD COLUMN pin_hash TEXT NOT NULL DEFAULT ''");
  if (!conn.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'deleted_at'))
    conn.exec("ALTER TABLE users ADD COLUMN deleted_at TEXT");
  const payCols = conn.prepare('PRAGMA table_info(payments)').all().map(c => c.name);
  if (!payCols.includes('gross_amount')) conn.exec('ALTER TABLE payments ADD COLUMN gross_amount INTEGER NOT NULL DEFAULT 0');
  if (!payCols.includes('cc_applicable')) conn.exec('ALTER TABLE payments ADD COLUMN cc_applicable INTEGER NOT NULL DEFAULT 0');
  if (!payCols.includes('cc_percent')) conn.exec('ALTER TABLE payments ADD COLUMN cc_percent REAL NOT NULL DEFAULT 0');
  if (!payCols.includes('cc_amount')) conn.exec('ALTER TABLE payments ADD COLUMN cc_amount INTEGER NOT NULL DEFAULT 0');
  if (!payCols.includes('installment_id')) conn.exec('ALTER TABLE payments ADD COLUMN installment_id INTEGER');
  const instCols = conn.prepare('PRAGMA table_info(purchase_installments)').all().map(c => c.name);
  if (!instCols.includes('request_key')) conn.exec("ALTER TABLE purchase_installments ADD COLUMN request_key TEXT NOT NULL DEFAULT ''");
  const emailCols = conn.prepare('PRAGMA table_info(email_logs)').all().map(c => c.name);
  if (!emailCols.includes('attempts')) conn.exec('ALTER TABLE email_logs ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0');
  if (!emailCols.includes('max_attempts')) conn.exec('ALTER TABLE email_logs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3');
  if (!emailCols.includes('next_retry_at')) conn.exec('ALTER TABLE email_logs ADD COLUMN next_retry_at TEXT');
  if (!emailCols.includes('idempotency_key')) conn.exec("ALTER TABLE email_logs ADD COLUMN idempotency_key TEXT NOT NULL DEFAULT ''");
  conn.exec("INSERT INTO plans(name, price, months) VALUES ('Monthly', 79900, 1), ('6 Months', 549900, 6), ('Annually', 999900, 12) ON CONFLICT(name) DO NOTHING");
  conn.exec("UPDATE plans SET price=79900 WHERE name='Monthly' AND price IN (0, 200000)");
  conn.exec("DELETE FROM plans WHERE name='Yearly' AND price=0");
  conn.exec(SQLITE_MIGRATION_INDEXES);
}

const LOCKABLE_TABLES = new Set(['purchases', 'sales', 'companies']);

function createPostgresAdapter(pool) {
  const als = new AsyncLocalStorage();
  const executor = () => als.getStore() || pool;
  async function query(sql, params = []) {
    const t0 = performance.now();
    try {
      const res = await executor().query(toPgSql(sql), params);
      metrics.recordDb(performance.now() - t0, true);
      return res;
    } catch (err) {
      metrics.recordDb(performance.now() - t0, false);
      throw err;
    }
  }
  return {
    async init() {
      const client = await pool.connect();
      try {
        for (const stmt of PG_DDL) await client.query(stmt);
      } finally {
        client.release();
      }
    },
    async lockRow(table, id, companyId = null) {
      if (!LOCKABLE_TABLES.has(table)) throw Error('Invalid lock table: ' + table);
      if (table === 'companies') {
        await query('SELECT id FROM companies WHERE id=? FOR UPDATE', [id]);
      } else {
        await query(`SELECT id FROM ${table} WHERE id=? AND company_id=? FOR UPDATE`, [id, companyId]);
      }
    },
    async get(sql, params = []) {
      const res = await query(sql, params);
      return res.rows[0] || null;
    },
    async all(sql, params = []) {
      const res = await query(sql, params);
      return res.rows || [];
    },
    async run(sql, params = []) {
      const res = await query(sql, params);
      return { changes: Number(res.rowCount || 0) };
    },
    async insert(sql, params = []) {
      const q = /\bRETURNING\b/i.test(sql) ? sql : sql.trim().replace(/;+$/, '') + ' RETURNING id';
      const res = await query(q, params);
      const id = res.rows?.[0]?.id;
      return id === undefined || id === null ? null : Number(id);
    },
    async tx(fn) {
      if (als.getStore()) return fn();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await als.run(client, fn);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try { await client.query('ROLLBACK'); } catch {}
        throw err;
      } finally {
        client.release();
      }
    },
    async backup() {},
    async close() {
      if (typeof pool.end === 'function') await pool.end();
    }
  };
}

let sqliteDb = null;
let sqliteBackupFn = null;
let pgPool = null;
let adapter = null;
let initPromise = null;
let sqliteTxChain = Promise.resolve();
const sqliteAls = new AsyncLocalStorage();

function createSqliteAdapter() {
  const { DatabaseSync, backup } = require('node:sqlite');
  sqliteBackupFn = backup;
  const dataDir = isVercel ? path.join(os.tmpdir(), 'paddyledger') : path.join(__dirname, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  sqliteDb = new DatabaseSync(process.env.DB_PATH || path.join(dataDir, 'app.sqlite'));
  return {
    async init() {
      sqliteDb.exec(SQLITE_DDL);
      migrateSqliteSchema(sqliteDb);
    },
    async lockRow() {},
    async get(sql, params = []) {
      const t0 = performance.now();
      try {
        const res = sqliteDb.prepare(sql).get(...params) || null;
        metrics.recordDb(performance.now() - t0, true);
        return res;
      } catch (err) {
        metrics.recordDb(performance.now() - t0, false);
        throw err;
      }
    },
    async all(sql, params = []) {
      const t0 = performance.now();
      try {
        const res = sqliteDb.prepare(sql).all(...params);
        metrics.recordDb(performance.now() - t0, true);
        return res;
      } catch (err) {
        metrics.recordDb(performance.now() - t0, false);
        throw err;
      }
    },
    async run(sql, params = []) {
      const t0 = performance.now();
      try {
        const r = sqliteDb.prepare(sql).run(...params);
        metrics.recordDb(performance.now() - t0, true);
        return { changes: Number(r.changes || 0) };
      } catch (err) {
        metrics.recordDb(performance.now() - t0, false);
        throw err;
      }
    },
    async insert(sql, params = []) {
      const t0 = performance.now();
      try {
        const r = sqliteDb.prepare(sql).run(...params);
        metrics.recordDb(performance.now() - t0, true);
        return Number(r.lastInsertRowid);
      } catch (err) {
        metrics.recordDb(performance.now() - t0, false);
        throw err;
      }
    },
    async tx(fn) {
      if (sqliteAls.getStore()) return fn();
      let release;
      const prev = sqliteTxChain;
      sqliteTxChain = new Promise(resolve => { release = resolve; });
      await prev;
      try {
        sqliteDb.exec('BEGIN IMMEDIATE');
        try {
          const result = await sqliteAls.run('sqlite-tx', fn);
          sqliteDb.exec('COMMIT');
          return result;
        } catch (err) {
          try { sqliteDb.exec('ROLLBACK'); } catch {}
          throw err;
        }
      } finally {
        release();
      }
    },
    async backup(targetPath) {
      if (sqliteDb && sqliteBackupFn) await sqliteBackupFn(sqliteDb, targetPath);
    },
    async close() {
      if (sqliteDb) { sqliteDb.close(); sqliteDb = null; }
    }
  };
}

async function streamToBuffer(stream) {
  const chunks = [];
  if (stream && typeof stream.getReader === 'function') {
    const reader = stream.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
    }
  } else if (stream) {
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function createBlobSqliteAdapter(blobClient, opts = {}) {
  const { DatabaseSync } = require('node:sqlite');
  const pathname = opts.pathname || 'paddyledger/app.sqlite';
  const dir = opts.dataDir || (isVercel ? path.join(os.tmpdir(), 'paddyledger') : path.join(__dirname, 'data'));
  fs.mkdirSync(dir, { recursive: true });
  const dbPath = opts.dbPath || process.env.DB_PATH || path.join(dir, 'app.sqlite');
  const blobDdl = SQLITE_DDL.replace('PRAGMA journal_mode=WAL;', 'PRAGMA journal_mode=DELETE;');
  const als = new AsyncLocalStorage();
  let lockChain = Promise.resolve();
  let conn = null;
  let lastEtag = null;
  let lastSyncMs = 0;

  async function withLock(fn) {
    let release;
    const prev = lockChain;
    lockChain = new Promise(resolve => { release = resolve; });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  function ensureSchema() {
    conn.exec(blobDdl);
    migrateSqliteSchema(conn);
  }

  function openConn() {
    conn = new DatabaseSync(dbPath);
    conn.exec('PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON;');
  }

  async function loadFromBlob(force = false) {
    const getOpts = { access: 'private', useCache: false };
    if (lastEtag && !force) getOpts.ifNoneMatch = lastEtag;
    let res;
    try {
      res = await blobClient.get(pathname, getOpts);
    } catch (err) {
      if (err && (err.name === 'BlobNotFoundError' || err.status === 404)) {
        lastSyncMs = Date.now();
        return false;
      }
      throw err;
    }
    lastSyncMs = Date.now();
    if (!res || res.statusCode === 404 || res.statusCode === 304) return false;
    if (res.statusCode === 200 && res.stream) {
      const buf = await streamToBuffer(res.stream);
      if (buf.length > 0) {
        if (conn) { conn.close(); conn = null; }
        const tmpPath = dbPath + '.tmp';
        fs.writeFileSync(tmpPath, buf);
        for (const ext of ['-wal', '-shm']) {
          try { fs.rmSync(dbPath + ext, { force: true }); } catch {}
        }
        fs.renameSync(tmpPath, dbPath);
        openConn();
        ensureSchema();
        lastEtag = res.blob?.etag || null;
        return true;
      }
    }
    return false;
  }

  async function saveToBlob() {
    const buf = fs.readFileSync(dbPath);
    let lastErr;
    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const putRes = await blobClient.put(pathname, buf, {
          access: 'private',
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'application/octet-stream'
        });
        if (putRes?.etag) lastEtag = putRes.etag;
        lastSyncMs = Date.now();
        return;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await new Promise(r => setTimeout(r, 150 * (attempt + 1)));
      }
    }
    throw lastErr;
  }

  return {
    async init() {
      return withLock(async () => {
        const loaded = await loadFromBlob(true);
        if (!loaded) {
          openConn();
          ensureSchema();
        }
      });
    },
    async lockRow() {},
    async sync(force = false) {
      if (als.getStore()) return false;
      if (!force && Date.now() - lastSyncMs < 1500) return false;
      return withLock(() => loadFromBlob(force));
    },
    async get(sql, params = []) {
      if (als.getStore()) return conn.prepare(sql).get(...params) || null;
      return withLock(() => conn.prepare(sql).get(...params) || null);
    },
    async all(sql, params = []) {
      if (als.getStore()) return conn.prepare(sql).all(...params);
      return withLock(() => conn.prepare(sql).all(...params));
    },
    async run(sql, params = []) {
      if (als.getStore()) {
        const r = conn.prepare(sql).run(...params);
        return { changes: Number(r.changes || 0) };
      }
      return withLock(async () => {
        const r = conn.prepare(sql).run(...params);
        await saveToBlob();
        return { changes: Number(r.changes || 0) };
      });
    },
    async insert(sql, params = []) {
      if (als.getStore()) {
        const r = conn.prepare(sql).run(...params);
        return Number(r.lastInsertRowid);
      }
      return withLock(async () => {
        const r = conn.prepare(sql).run(...params);
        await saveToBlob();
        return Number(r.lastInsertRowid);
      });
    },
    async tx(fn) {
      if (als.getStore()) return fn();
      return withLock(async () => {
        conn.exec('BEGIN IMMEDIATE');
        let result;
        try {
          result = await als.run('blob-tx', fn);
          conn.exec('COMMIT');
        } catch (err) {
          try { conn.exec('ROLLBACK'); } catch {}
          throw err;
        }
        await saveToBlob();
        return result;
      });
    },
    async backup() {},
    async close() {
      await withLock(() => {
        if (conn) { conn.close(); conn = null; }
      });
    }
  };
}

function getDataDir() {
  return isVercel ? path.join(os.tmpdir(), 'paddyledger') : path.join(__dirname, 'data');
}

async function init() {
  if (!initPromise) {
    initPromise = (async () => {
      const engine = activeEngine();
      if (engine === 'postgres') {
        const { Pool } = require('@neondatabase/serverless');
        pgPool = new Pool({
          connectionString: postgresUrl(),
          max: Number(process.env.PG_POOL_MAX || 10),
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000
        });
        pgPool.on('error', err => console.error('Postgres pool error:', err.message));
        if (typeof attachDatabasePool === 'function') {
          try { attachDatabasePool(pgPool); } catch {}
        }
        adapter = createPostgresAdapter(pgPool);
      } else if (engine === 'blob-sqlite') {
        const blobClient = require('@vercel/blob');
        adapter = createBlobSqliteAdapter(blobClient);
      } else {
        adapter = createSqliteAdapter();
      }
      await adapter.init();
      return adapter;
    })().catch(err => {
      initPromise = null;
      adapter = null;
      throw err;
    });
  }
  return initPromise;
}

module.exports = {
  get engine() { return activeEngine(); },
  get isPersistent() { return activeEngine() !== 'sqlite' || !isVercel; },
  dataDir: getDataDir(),
  toPgSql,
  createPostgresAdapter,
  createBlobSqliteAdapter,
  init,
  async sync(force = false) {
    const a = await init();
    if (typeof a.sync === 'function') return a.sync(force);
    return false;
  },
  async get(sql, params) { return (await init()).get(sql, params); },
  async all(sql, params) { return (await init()).all(sql, params); },
  async run(sql, params) { return (await init()).run(sql, params); },
  async insert(sql, params) { return (await init()).insert(sql, params); },
  async tx(fn) { return (await init()).tx(fn); },
  async lockRow(table, id, companyId = null) {
    const a = await init();
    if (typeof a.lockRow === 'function') return a.lockRow(table, id, companyId);
  },
  async healthCheck() {
    const engine = activeEngine();
    const persistent = engine !== 'sqlite' || !isVercel;
    const concurrencySafe = engine === 'postgres' || !isVercel;
    const t0 = performance.now();
    try {
      await (await init()).get('SELECT 1 AS ok');
      return {
        ok: true,
        engine,
        persistent,
        concurrencySafe,
        latencyMs: Math.round((performance.now() - t0) * 100) / 100
      };
    } catch (err) {
      return {
        ok: false,
        engine,
        persistent,
        concurrencySafe,
        latencyMs: Math.round((performance.now() - t0) * 100) / 100,
        error: String(err.message || err)
      };
    }
  },
  async backup(targetPath) { return (await init()).backup(targetPath); },
  async close() {
    if (adapter) {
      await adapter.close();
      adapter = null;
      initPromise = null;
      pgPool = null;
    }
  }
};
