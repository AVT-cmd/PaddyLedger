#!/usr/bin/env node
/**
 * Non-destructive SQLite -> PostgreSQL migration script for PaddyLedger.
 * Reads an existing local SQLite database (default: data/app.sqlite) and copies
 * all rows in foreign-key dependency order into DATABASE_URL inside a single
 * transaction with ON CONFLICT DO NOTHING and sequence resets.
 *
 * Usage:
 *   DATABASE_URL="postgres://..." node scripts/migrate-sqlite-to-pg.js [path/to/app.sqlite]
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Pool } = require('@neondatabase/serverless');
const dbMod = require('../db');

const SOURCE_PATH = path.resolve(process.argv[2] || path.join(__dirname, '..', 'data', 'app.sqlite'));
const TARGET_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';

const TABLES_IN_ORDER = [
  { name: 'companies', pk: 'id' },
  { name: 'users', pk: 'id' },
  { name: 'sessions', pk: null },
  { name: 'plans', pk: null },
  { name: 'purchases', pk: 'id' },
  { name: 'payments', pk: 'id' },
  { name: 'purchase_installments', pk: 'id' },
  { name: 'purchase_requests', pk: null },
  { name: 'audit', pk: 'id' },
  { name: 'subscription_requests', pk: 'id' },
  { name: 'subscription_payments', pk: 'id' },
  { name: 'manual_subscription_payments', pk: 'id' },
  { name: 'subscription_payment_audit', pk: 'id' },
  { name: 'sales', pk: 'id' },
  { name: 'sale_payments', pk: 'id' },
  { name: 'sale_dispatches', pk: 'id' },
  { name: 'sale_audit', pk: 'id' },
  { name: 'sale_requests', pk: null },
  { name: 'deleted_records', pk: 'id' },
  { name: 'notifications', pk: 'id' },
  { name: 'platform_settings', pk: null },
  { name: 'email_logs', pk: 'id' },
  { name: 'automated_runs', pk: null },
  { name: 'password_resets', pk: 'id' },
  { name: 'rate_limits', pk: null }
];

async function main() {
  if (!TARGET_URL) {
    console.error('Error: Set DATABASE_URL (or POSTGRES_URL) before running migration.');
    process.exit(1);
  }
  if (!fs.existsSync(SOURCE_PATH)) {
    console.error('Error: Source SQLite database not found at', SOURCE_PATH);
    process.exit(1);
  }

  console.log('Opening source SQLite (read-only):', SOURCE_PATH);
  const src = new DatabaseSync(SOURCE_PATH, { readOnly: true });
  const existingTables = new Set(
    src.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name)
  );

  const pool = new Pool({ connectionString: TARGET_URL, max: 2 });
  const pg = dbMod.createPostgresAdapter(pool);

  try {
    console.log('Ensuring target PostgreSQL schema...');
    await pg.init();

    const summary = {};
    await pg.tx(async () => {
      for (const tbl of TABLES_IN_ORDER) {
        if (!existingTables.has(tbl.name)) {
          summary[tbl.name] = 'skipped (not in source)';
          continue;
        }
        const rows = src.prepare(`SELECT * FROM ${tbl.name}`).all();
        if (!rows.length) {
          summary[tbl.name] = 0;
          continue;
        }
        const cols = Object.keys(rows[0]);
        const placeholders = cols.map(() => '?').join(', ');
        const colList = cols.map(c => `"${c}"`).join(', ');
        const insertSql = `INSERT INTO ${tbl.name} (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
        let inserted = 0;
        for (const row of rows) {
          const vals = cols.map(c => row[c]);
          const res = await pg.run(insertSql, vals);
          inserted += res.changes;
        }
        if (tbl.pk) {
          await pg.run(
            `SELECT setval(pg_get_serial_sequence('${tbl.name}', '${tbl.pk}'), COALESCE((SELECT MAX(${tbl.pk}) FROM ${tbl.name}), 1), true)`
          );
        }
        summary[tbl.name] = `${inserted}/${rows.length} inserted`;
      }
    });

    console.log('Migration complete (source SQLite untouched):');
    for (const [k, v] of Object.entries(summary)) {
      console.log(`  - ${k}: ${v}`);
    }
  } finally {
    src.close();
    await pg.close();
  }
}

main().catch(err => {
  console.error('Migration failed (rolled back):', err.message || err);
  process.exit(1);
});
