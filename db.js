const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { AsyncLocalStorage } = require('node:async_hooks');

let attachDatabasePool;
try { ({ attachDatabasePool } = require('@vercel/functions')); } catch {}

const isVercel = Boolean(process.env.VERCEL);

function postgresUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
}

function activeEngine() {
  return postgresUrl() ? 'postgres' : 'sqlite';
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
    active INTEGER NOT NULL DEFAULT 1
  )`,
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
    UNIQUE(purchase_id, request_key)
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
  `INSERT INTO plans(name, price, months) VALUES ('Monthly', 0, 1), ('Yearly', 0, 12) ON CONFLICT (name) DO NOTHING`,
  `CREATE INDEX IF NOT EXISTS purchases_company ON purchases(company_id)`,
  `CREATE INDEX IF NOT EXISTS payments_purchase ON payments(purchase_id)`,
  `CREATE INDEX IF NOT EXISTS audit_purchase ON audit(purchase_id)`,
  `CREATE INDEX IF NOT EXISTS sales_company ON sales(company_id)`,
  `CREATE INDEX IF NOT EXISTS sale_payments_sale ON sale_payments(sale_id)`,
  `CREATE INDEX IF NOT EXISTS notifications_company ON notifications(company_id, id DESC)`,
  `CREATE INDEX IF NOT EXISTS email_logs_company ON email_logs(company_id, id DESC)`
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
  INSERT INTO plans(name, price, months) VALUES ('Monthly', 0, 1), ('Yearly', 0, 12) ON CONFLICT(name) DO NOTHING;
  CREATE INDEX IF NOT EXISTS purchases_company ON purchases(company_id);
  CREATE INDEX IF NOT EXISTS payments_purchase ON payments(purchase_id);
  CREATE INDEX IF NOT EXISTS audit_purchase ON audit(purchase_id);
  CREATE INDEX IF NOT EXISTS sales_company ON sales(company_id);
  CREATE INDEX IF NOT EXISTS sale_payments_sale ON sale_payments(sale_id);
  CREATE INDEX IF NOT EXISTS notifications_company ON notifications(company_id, id DESC);
  CREATE INDEX IF NOT EXISTS email_logs_company ON email_logs(company_id, id DESC);
`;

function createPostgresAdapter(pool) {
  const als = new AsyncLocalStorage();
  const executor = () => als.getStore() || pool;
  async function query(sql, params = []) {
    return executor().query(toPgSql(sql), params);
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
      if (!sqliteDb.prepare('PRAGMA table_info(purchases)').all().some(c => c.name === 'revision'))
        sqliteDb.exec('ALTER TABLE purchases ADD COLUMN revision INTEGER NOT NULL DEFAULT 1');
      if (!sqliteDb.prepare('PRAGMA table_info(purchases)').all().some(c => c.name === 'commitments'))
        sqliteDb.exec("ALTER TABLE purchases ADD COLUMN commitments TEXT NOT NULL DEFAULT '[]'");
    },
    async get(sql, params = []) {
      return sqliteDb.prepare(sql).get(...params) || null;
    },
    async all(sql, params = []) {
      return sqliteDb.prepare(sql).all(...params);
    },
    async run(sql, params = []) {
      const r = sqliteDb.prepare(sql).run(...params);
      return { changes: Number(r.changes || 0) };
    },
    async insert(sql, params = []) {
      const r = sqliteDb.prepare(sql).run(...params);
      return Number(r.lastInsertRowid);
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

function getDataDir() {
  return isVercel ? path.join(os.tmpdir(), 'paddyledger') : path.join(__dirname, 'data');
}

async function init() {
  if (!initPromise) {
    initPromise = (async () => {
      if (activeEngine() === 'postgres') {
        const { Pool } = require('@neondatabase/serverless');
        pgPool = new Pool({ connectionString: postgresUrl() });
        if (typeof attachDatabasePool === 'function') {
          try { attachDatabasePool(pgPool); } catch {}
        }
        adapter = createPostgresAdapter(pgPool);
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
  get isPersistent() { return activeEngine() === 'postgres' || !isVercel; },
  dataDir: getDataDir(),
  toPgSql,
  createPostgresAdapter,
  init,
  async get(sql, params) { return (await init()).get(sql, params); },
  async all(sql, params) { return (await init()).all(sql, params); },
  async run(sql, params) { return (await init()).run(sql, params); },
  async insert(sql, params) { return (await init()).insert(sql, params); },
  async tx(fn) { return (await init()).tx(fn); },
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
