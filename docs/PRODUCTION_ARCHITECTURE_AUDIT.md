# PaddyLedger — Production Architecture Audit & Hardening Report

**Application:** PaddyLedger – Trader Workspace  
**Live Deployment:** https://paddy-ledger-sable.vercel.app/  
**Audit Date:** 2026-12-26  
**Repository Commit Baseline:** `7bd5ac4` (+ local hardened changes, not yet pushed)  
**Test Environment:** Windows / Node.js `v22.14.0` / Local SQLite staging (`perf/run-benchmark.js` + `node --test test.js`)

> **Important Production-Readiness Honesty Notice**  
> This audit upgrades the codebase with critical security, reliability, caching, indexing, observability, and migration foundations verified against local automated tests and a 100-VU local staging benchmark. **However, PaddyLedger is NOT yet verified for 500–5,000 concurrent production users on Vercel until:**
> 1. `DATABASE_URL` (PostgreSQL / Neon or AWS RDS) replaces Blob-backed SQLite on Vercel for true multi-instance concurrency safety,
> 2. `APP_SECRET` is explicitly configured in production environment variables,
> 3. `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (or ElastiCache Redis) is configured for distributed caching across serverless instances, and
> 4. `perf/k6-load-test.js` is executed against a real PostgreSQL staging deployment.

---

## Issue Register (Initial Audit Findings)

| ID | Severity | Area | Finding | Status |
|---|---|---|---|---|
| SEC-01 | **Critical** | Auth / Recovery | `POST /api/recover` reset any active user's password (including platform admin) using only email + new password with no ownership proof. | **Fixed** (2-step 6-digit SHA-256 OTP via email, 15-min expiry, 5-attempt lockout, single-use, anti-enumeration) |
| SEC-02 | **Critical** | Secrets / DB | `platform_settings.email.smtpPass` was stored in plaintext JSON in the database. | **Fixed** (AES-256-GCM encryption at rest `enc:v1:...` via `lib/security.js`; legacy plaintext fallback for safe migration) |
| SEC-03 | **High** | Availability / Auth | Synchronous `crypto.scryptSync` blocked the Node.js event loop under concurrent logins/PIN checks. | **Fixed** (Async `crypto.scrypt` in `lib/security.js`, identical `salt:hex` format) |
| SEC-04 | **High** | Rate Limiting | In-memory `Map` throttle was unbounded, reset on every serverless cold start, and not shared across instances. | **Fixed** (DB-backed sliding-window `rate_limits` table + bounded 5,000-key memory fallback) |
| SEC-05 | **High** | Security Headers | Missing `Strict-Transport-Security`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-DNS-Prefetch-Control`, and Vercel edge `headers`. | **Fixed** (Applied in `lib/security.js`, `server.js`, `vercel.json`, and `infra/nginx.conf`) |
| SEC-06 | **High** | XSS / Export | `exportCsv()` did not neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`). | **Fixed** (Prefixed formula-leading non-numeric cells with `'`) |
| SEC-07 | **High** | RBAC / Sessions | Deactivating an employee (`PATCH /api/team/:id`) did not revoke active sessions immediately. | **Fixed** (Added `DELETE FROM sessions WHERE user_id=?` on deactivation) |
| SEC-08 | **High** | Data Integrity / Vercel | Vercel production currently warns about Blob-backed SQLite not being concurrency-safe under multi-instance parallel writes. | **Mitigated** (`lockRow` `FOR UPDATE` added for Postgres + `scripts/migrate-sqlite-to-pg.js` created; provisioning managed Postgres required) |
| PERF-01 | **High** | DB / Queries | N+1 queries in `GET /api/data`, `GET /api/admin` (O(C × P) queries), and `runAutomatedReminders`. | **Fixed** (`serializePurchasesBatch`, `serializeSalesBatch`, `summarizeCompaniesBatch` chunked at 400 IDs) |
| PERF-02 | **High** | DB / Indexes | Missing composite and lookup indexes on `sessions`, `users`, `purchases`, `sales`, `purchase_installments`, `payments`, `email_logs`, `password_resets`. | **Fixed** (11 new indexes including partial unique indexes in both Postgres & SQLite) |
| PERF-03 | **Medium** | API Payload | `GET /api/data` always returned all purchases/sales with no pagination or summary endpoint. | **Fixed** (Added `GET /api/purchases`, `GET /api/sales`, and cached `GET /api/dashboard/summary` with write invalidation) |
| PERF-04 | **Medium** | Bandwidth | No gzip compression on Node.js responses ≥ 1 KB; static assets used `no-cache`. | **Fixed** (`zlib.gzipSync` in `server.js` + `Cache-Control: public, max-age=604800, stale-while-revalidate=86400` for media) |
| REL-01 | **Medium** | Idempotency | `POST /api/purchases/:id/installments` did not enforce `request_key` uniqueness. | **Fixed** (Added `purchase_installments.request_key`, partial unique index, frontend UUID key generation) |
| REL-02 | **Medium** | Email Queue | Failed SMTP deliveries stayed permanently `failed` with no retries or deduplication key. | **Fixed** (`attempts`, `max_attempts=3`, `next_retry_at`, `idempotency_key`, exponential backoff, `processEmailQueue`, `POST /api/admin/emails/retry`) |
| REL-03 | **Medium** | Observability | No `/api/health`, `/api/ready`, `/api/admin/metrics`, structured JSON logging, redaction, or graceful shutdown. | **Fixed** (`lib/logger.js`, `lib/metrics.js`, health/readiness/metrics endpoints, `X-Request-Id`, HTTP timeouts, `SIGTERM`/`SIGINT`) |
| REL-04 | **Low** | Frontend Resilience | `fetch()` calls had no timeout or safe GET retry. | **Fixed** (`AbortController` 15s timeout + 1 retry on transient GET network errors) |

---

## 1. Current System Architecture

Before this audit, PaddyLedger operated as a monolithic Node.js HTTP server (`server.js`, 1,610 lines) serving both REST APIs and vanilla JS/CSS static assets (`public/`), wrapped in a Vercel serverless adapter (`api/index.js`). Database persistence supported three modes via `db.js`: local `node:sqlite`, Vercel Blob-backed SQLite (`@vercel/blob`), and PostgreSQL (`@neondatabase/serverless`, dormant until `DATABASE_URL` is configured).

### Component Inspection Status
- **Fully implemented:** Multi-tenant company isolation (`company_id`), Purchases (GPV, Extra KG threshold market fees, CC on GPV vs per-installment CC, audit history), Mill Dispatches & Sales, Team management with per-employee PIN & owner Trader PIN, Trilingual UI (`en`, `te`, `hi`), Trilingual automated emails & festival GIFs, Vercel Cron daily automation.
- **Partially implemented (now upgraded):** PostgreSQL support (code existed, migration script & `FOR UPDATE` locking added), Rate limiting (memory-only → DB-backed), Error handling/logging (console → structured JSON with redaction), Email queue (fire-and-forget → retry queue with backoff).
- **Previously missing (now implemented):** 2-step email OTP password reset, encryption at rest for SMTP secrets, batch hydration (N+1 elimination), paginated APIs, write-invalidated KPI summary cache, health/readiness/metrics endpoints, Nginx/Docker Compose reference configs, k6 + Node.js load tests.
- **Requires external provisioning:** Managed PostgreSQL (`DATABASE_URL`), Upstash Redis (`UPSTASH_REDIS_REST_*`), explicit `APP_SECRET`, and (if migrating to AWS) EC2/ECS/RDS/ALB/CloudWatch.

```mermaid
flowchart LR
  User["Trader / Admin Browser (Desktop & Mobile)"] -->|HTTPS| Vercel["Vercel Edge CDN & Rewrites"]
  Vercel -->|Static Assets| Public["public/ (index.html, app.js, i18n.js, style.css, GIFs)"]
  Vercel -->|/api/* & /email/*| Fn["api/index.js -> server.js (Serverless Function)"]
  Fn --> Libs["lib/ (logger, security, cache, metrics)"]
  Fn --> DB["db.js"]
  DB -->|Default local| SQLite["Local node:sqlite (WAL)"]
  DB -->|Current Vercel fallback| Blob["Vercel Private Blob (app.sqlite)"]
  DB -->|Target prod| PG["PostgreSQL (Neon / RDS)"]
  Fn -->|TLS 465| SMTP["Gmail SMTP (mailer.js)"]
  Cron["Vercel Cron (daily 02:30 UTC)"] -->|/api/cron/daily-automation| Fn
```

---

## 2. Recommended Production Architecture

For reliable multi-instance scaling on **Vercel + Neon/RDS** (lowest operational cost) or **AWS ECS/EC2**:

```mermaid
flowchart TD
  Client["Browsers (Traders, Employees, Admin)"] -->|HTTPS / TLS 1.3| Edge["Vercel Edge CDN or AWS CloudFront + WAF"]
  Edge --> LB["Vercel Serverless Pool / AWS ALB + Nginx"]
  LB --> API1["PaddyLedger API Instance 1 (Stateless Node 24)"]
  LB --> API2["PaddyLedger API Instance 2 (Stateless Node 24)"]
  API1 & API2 --> Cache["Upstash Redis / ElastiCache Redis (Summary, Meta, Plans)"]
  API1 & API2 --> PGPool["PgBouncer / Neon Serverless Pool"]
  PGPool --> PGPrimary[("PostgreSQL 16 Primary (Multi-AZ)")]
  PGPrimary --> PGReplica[("Read Replica (Reports / Analytics)")]
  API1 --> Queue["Durable Email Retry Queue (email_logs / AWS SQS)"]
  Queue --> Worker["Email & Reminder Scheduler (Cron / Worker)"]
  Worker --> SMTP["SES / Gmail SMTP"]
  API1 & API2 --> Obs["Structured Logs & Metrics (Vercel Observability / CloudWatch)"]
```

**Why this separation works:**
- **Stateless API instances:** Sessions are hashed in PostgreSQL (`sessions` table), rate limits are stored in PostgreSQL (`rate_limits`), and cached summaries live in Redis with immediate write invalidation.
- **Financial safety:** Every write path runs inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` row-level locks (`db.lockRow()`), integer paise arithmetic (no floating-point drift on balances), and unique `request_key` idempotency constraints.
- **Vercel CDN vs external CDN:** Vercel's built-in global Edge CDN is **already sufficient** for PaddyLedger's static assets (`app.js` 182 KB, `i18n.js` 111 KB, `style.css` 42 KB, festival GIFs ~97–213 KB each). Adding CloudFront in front of Vercel would add latency and duplicate cost without meaningful benefit.

---

## 3. Database Architecture Report

### Schema & Integrity
- **Monetary Precision:** All persisted monetary totals (`gross`, `net`, `marketFee`, `cash`, `fees`, `amount`, `net_amount`, `cc_amount`, `expenses`, `price` in plans/subscription_payments) are stored as **integer paise** (`BIGINT` in Postgres, `INTEGER` in SQLite), eliminating IEEE-754 rounding drift.
- **Tenant Isolation:** Every business table (`purchases`, `sales`, `users`, `purchase_requests`, `sale_requests`, `subscription_requests`, `subscription_payments`, `notifications`, `email_logs`) scopes queries by `company_id`.
- **New Additive Tables & Columns (Zero Data Loss):**
  - `password_resets` (`id`, `user_id`, `email`, `code_hash`, `expires`, `attempts`, `used`, `created_at`)
  - `rate_limits` (`bucket`, `count`, `reset_at`)
  - `purchase_installments.request_key` (`TEXT NOT NULL DEFAULT ''`)
  - `email_logs` (`attempts`, `max_attempts`, `next_retry_at`, `idempotency_key`)
- **Indexes Added (11 total):**
  - `purchases_company_id (company_id, id DESC)`
  - `sales_company_id (company_id, id DESC)`
  - `sessions_user (user_id)` and `sessions_expires (expires)`
  - `users_company_active (company_id, active)`
  - `installments_purchase_status (purchase_id, status)`
  - `payments_installment (installment_id)`
  - `email_logs_retry (status, next_retry_at)`
  - `password_resets_email (email, used)`
  - Partial unique `installments_purchase_reqkey (purchase_id, request_key) WHERE request_key <> ''`
  - Partial unique `email_logs_idemp (idempotency_key) WHERE idempotency_key <> ''`
- **Row-Level Locking:** `db.lockRow(table, id, companyId)` issues `SELECT id FROM <table> WHERE id=? AND company_id=? FOR UPDATE` on PostgreSQL (with strict table whitelist) before checking balances on payment, installment, commitment, purchase edit, and sale payment transactions.
- **Connection Pooling:** `@neondatabase/serverless` `Pool` configured with `max: PG_POOL_MAX || 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 10000`.
- **SQLite → PostgreSQL Migration:** `scripts/migrate-sqlite-to-pg.js` performs a non-destructive read-only copy of local SQLite into `DATABASE_URL` in foreign-key order with `ON CONFLICT DO NOTHING` and sequence resets.
- **Remaining Normalization Recommendation (Future Phase):** `purchases.details` and `sales.details` store computed fields as JSON. Moving frequently filtered fields (`farmer`, `variety`, `purchase_at`, `gross`, `net`, `status`) to indexed SQL columns will unlock SQL-native pagination/filtering at 100k+ records per company.

---

## 4. Security Audit Report (OWASP Top 10)

| OWASP Category | Finding & Hardened Control | Result |
|---|---|---|
| **A01 Broken Access Control** | Strict `company_id` filtering on all reads/writes; `owner(u)` / `admin(u)` RBAC guards; explicit `403` guard on `/api/admin/metrics` and `/api/admin/emails/retry`; session revocation on employee deactivation. | Verified (`test.js` isolation & 403 tests) |
| **A02 Cryptographic Failures** | Async `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt) for passwords & PINs; SHA-256 hashed session tokens & OTPs; AES-256-GCM encryption at rest (`enc:v1:...`) for `smtpPass`; `timingSafeEqual` comparisons. | Verified (`enc:v1:` DB assertion) |
| **A03 Injection** | 100% parameterized SQL queries (`?` → `$1` via `toPgSql` skipping string literals); whitelist validation in `db.lockRow()`; HTML escaping (`esc()`) on all dynamic DOM/email inserts; CSV formula-injection neutralization in `exportCsv()`. | Verified |
| **A04 Insecure Design** | Fixed unauthenticated password reset (`POST /api/recover`) with 2-step 6-digit email OTP (15-min expiry, 5-attempt lockout, single-use, anti-enumeration). Idempotency keys prevent duplicate purchases/payments/installments. | Verified (`test.js`) |
| **A05 Security Misconfiguration** | Added HSTS (`max-age=63072000; includeSubDomains; preload`), CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy`, `COOP`, `X-DNS-Prefetch-Control: off` in server, `vercel.json`, and `nginx.conf`. | Verified (HTTP header assertions) |
| **A06 Vulnerable Components** | Only 3 production dependencies (`@neondatabase/serverless`, `@vercel/blob`, `@vercel/functions`), 26 total lockfile packages. No bloated third-party auth/ORM surface. | Reviewed (`package-lock.json`) |
| **A07 Identification & Auth Failures** | DB-backed sliding-window rate limiting on login, signup, admin setup, OTP request/verify, and PIN endpoints; `HttpOnly; SameSite=Lax; Secure` (prod) cookies; 7-day expiry; password/PIN change revokes old sessions. | Verified (`429` rate limit test) |
| **A08 Software & Data Integrity** | Optimistic locking (`revision`) on purchase/sale edits; pessimistic `FOR UPDATE` locking on Postgres; unique `(purchase_id, request_key)` on payments & installments; strict JSON Content-Type + Origin CSRF guard. | Verified (race test + `409` test) |
| **A09 Security Logging & Monitoring** | `lib/logger.js` emits single-line structured JSON with recursive secret redaction (`password`, `pin`, `smtpPass`, `token`, `cookie`, `code`, etc.) and `X-Request-Id` correlation. | Implemented |
| **A10 SSRF** | No user-supplied outbound HTTP fetch endpoints exist. Upstash Redis URL comes strictly from server env vars. | Clean |

**Required Action Before Production:** Set a strong random `APP_SECRET` (32+ bytes) in Vercel/AWS environment variables so AES-256-GCM encryption does not fall back to `CRON_SECRET` / `DATABASE_URL`.

---

## 5. Performance Audit Report (Empirical Staging Results)

Executed via `node perf/run-benchmark.js` against an isolated temp SQLite server seeded with **5 companies, 100 purchases, and 50 sales** (never touching live or local `data/app.sqlite`).

- **Node.js:** `v22.14.0`
- **Storage:** Local `node:sqlite` (WAL)
- **Peak RSS Memory:** `65.37 MB`

| Workload | Requests | Errors | Error % | RPS | Avg (ms) | P50 (ms) | P95 (ms) | P99 (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `GET /api/health` (50 VU) | 200 | 0 | 0% | 1,235.67 | 37.28 | 31.57 | 63.83 | 70.85 |
| `GET /api/dashboard/summary` (10 VU, cached) | 100 | 0 | 0% | 1,805.19 | 5.34 | 4.99 | 8.43 | 8.93 |
| `GET /api/dashboard/summary` (50 VU, cached) | 250 | 0 | 0% | 2,121.23 | 21.74 | 22.74 | 29.86 | 29.99 |
| `GET /api/dashboard/summary` (100 VU, cached) | 400 | 0 | 0% | 1,797.53 | 51.18 | 49.52 | 84.83 | 86.10 |
| `GET /api/purchases?page=1&limit=10` (10 VU) | 80 | 0 | 0% | 788.67 | 11.92 | 11.62 | 17.25 | 20.10 |
| `GET /api/purchases?page=1&limit=10` (50 VU) | 200 | 0 | 0% | 805.29 | 53.87 | 61.78 | 67.01 | 69.08 |
| `GET /api/purchases?page=1&limit=10` (100 VU) | 300 | 0 | 0% | 768.87 | 108.54 | 117.26 | 154.78 | 155.79 |
| `GET /api/data` (50 VU, batch-hydrated) | 150 | 0 | 0% | 468.76 | 88.18 | 104.90 | 107.95 | 108.85 |
| `POST /api/purchases` (20 VU) | 40 | 0 | 0% | 166.42 | 90.76 | 115.67 | 118.65 | 119.04 |

### Concurrency Race-Condition Verification (Overpayment Prevention)
- **Setup:** 1 purchase with Net Payable = `₹20,000.00` (`2,000,000` paise).
- **Attack:** **10 simultaneous `POST /api/purchases/:id/payments`** requests of `₹10,000.00` each (`1,000,000` paise) fired in parallel (`Promise.all`).
- **Result:** **2 succeeded (`201`)**, **8 rejected (`400`)**, Final Paid = `₹20,000.00`, Final Due = `₹0.00`, **Overpaid = `₹0.00`** (`passed: true`).

---

## 6. Scalability Report (100 / 500 / 1,000 / 5,000 Concurrent Users)

| Target Tier | Measured / Projected Status | Primary Bottleneck | Required Architecture |
|---|---|---|---|
| **100 Concurrent Users** | **Verified locally** (0% error, summary P95 `84.8 ms`, purchases P95 `154.8 ms`, memory `65 MB`). | Blob-SQLite on Vercel would serialize/overwrite under parallel writes. | **PostgreSQL (Neon/RDS)** mandatory on Vercel; single Node.js container (`1 vCPU / 1 GB`) handles reads comfortably. |
| **500 Concurrent Users** | **Not yet load-tested on Postgres** (use `perf/k6-load-test.js -e SCENARIO=500`). | DB connections + event-loop scrypt CPU during login spikes. | Managed Postgres w/ connection pooler (PgBouncer/Neon), 2+ app instances behind ALB/Nginx, Redis cache (`UPSTASH_REDIS_REST_*`). |
| **1,000 Concurrent Users** | **Not yet load-tested on Postgres** (use `SCENARIO=1000`). | Full-table JSON parsing on `GET /api/data` for large companies. | Move frontend to consume paginated `GET /api/purchases`, `GET /api/sales`, and `GET /api/dashboard/summary`; normalize JSON columns to SQL columns; 3–4 app instances. |
| **5,000 Concurrent Users** | **Not yet load-tested** (use `SCENARIO=5000`). | Single Postgres primary write IOPS & synchronous SMTP/cron work. | AWS RDS Multi-AZ + Read Replica, ElastiCache Redis cluster, AWS SQS for email/report workers, ECS Fargate auto-scaling (6–12 tasks), WAF + CloudFront/ALB. |

---

## 7. Reliability & High Availability Report

- **Health & Readiness Probes:** `GET /api/health` (DB ping, latency, storage engine, persistence & concurrency safety flags, RSS memory, uptime) and `GET /api/ready` (`200`/`503`).
- **Timeouts:** Server configured with `keepAliveTimeout = 65s`, `headersTimeout = 66s`, `requestTimeout = 30s`; client `api()` uses `AbortController` (`15s`) + 1 automatic retry on transient `GET` network failures.
- **Graceful Shutdown:** `SIGTERM`/`SIGINT` handlers stop accepting new connections, close the DB pool cleanly, and force-exit after `10s` if drained late.
- **Blob Retry:** `createBlobSqliteAdapter.saveToBlob()` retries transient network errors up to 2 times with 150ms linear backoff.
- **Email Queue Durability:** Failed SMTP deliveries enter `status='retry'` with exponential backoff (`1 min → 3 min → 9 min`, max 3 attempts) and optional `idempotency_key` deduplication; admins can trigger `POST /api/admin/emails/retry`.
- **Backup & Recovery:** Local SQLite uses hourly `dailyBackup()`. For production PostgreSQL (Neon/RDS), enable automated daily snapshots + Point-in-Time Recovery (PITR) and test monthly restores.

---

## 8. AWS Infrastructure Recommendation (and Vercel Option)

**Requires your AWS/cloud credentials, account access, and billing approval before provisioning:**

### Option A — Lowest Cost / Fastest Path (Stay on Vercel + Managed DB)
- **Hosting:** Vercel (existing `https://paddy-ledger-sable.vercel.app/`, built-in CDN).
- **Database:** Neon Postgres (or Vercel Postgres) via `DATABASE_URL` — eliminates Blob-SQLite concurrency risk.
- **Cache:** Upstash Redis (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`).
- **Observability:** Vercel Observability Plus (`@vercel/functions` `metric()` already wired in `lib/metrics.js`).
- **Credentials needed:** `DATABASE_URL`, `APP_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

### Option B — Full AWS Enterprise Stack (When Scaling Past 500–1,000+ Concurrent Users)
- **Compute:** AWS ECS Fargate (2–6 tasks, `0.5–1 vCPU / 1–2 GB RAM`, using existing `Dockerfile`).
- **Load Balancing:** AWS Application Load Balancer (HTTPS TLS 1.3 via ACM) pointing health checks to `/api/health`.
- **Database:** Amazon RDS for PostgreSQL 16 (Multi-AZ `db.t4g.medium` → `db.r6g.large` + RDS Proxy).
- **Cache:** Amazon ElastiCache for Redis (`cache.t4g.micro`).
- **Async Queue:** Amazon SQS (standard + DLQ) for email notifications, reminders, and large CSV exports.
- **Email:** Amazon SES (replaces Gmail SMTP 500 emails/day limit).
- **Secrets:** AWS Secrets Manager (`DATABASE_URL`, `APP_SECRET`, `SMTP_PASS`).
- **Monitoring:** Amazon CloudWatch Logs (already JSON-structured from `lib/logger.js`), Metrics & Alarms (5xx rate > 1%, P95 > 800 ms, RDS CPU > 75%, `email_logs` failed > 5).
- **Reference configs included in repo:** `infra/nginx.conf` and `infra/docker-compose.prod.yml`.

---

## 9. Implementation and Testing Report

| Feature / Hardening | Files Modified / Created | Reason | Implementation Summary | Verification Result |
|---|---|---|---|---|
| Modular core libraries | `lib/logger.js`, `lib/security.js`, `lib/cache.js`, `lib/metrics.js` | Separate concerns; eliminate monolith bloat | Structured redacted JSON logger, async scrypt + AES-256-GCM + headers, bounded LRU + optional Upstash Redis, Vercel `metric()` + percentile tracker | Unit & integration tested (`test.js` 5/5 passed) |
| DB hardening & indexes | `db.js`, `scripts/migrate-sqlite-to-pg.js` | Missing indexes, no row locking, no PG migration tool | `password_resets`, `rate_limits`, `request_key`, email retry cols, 11 indexes, PG pool tuning, `lockRow()` `FOR UPDATE`, `healthCheck()`, non-destructive migration script | SQLite, PG adapter & Blob tests passed |
| 2-step email OTP recovery | `server.js`, `mailer.js`, `public/app.js`, `public/i18n.js` | **Critical:** anyone could reset passwords by email alone | `POST /api/recover/request` (6-digit SHA-256 OTP, 15m TTL, anti-enum) + `POST /api/recover` (5-attempt cap, single-use, session revoke); trilingual email & UI | Tested in `test.js` (400/401/200/reuse/403/429 + en/te/hi render) |
| SMTP encryption at rest | `server.js`, `lib/security.js` | **Critical:** plaintext `smtpPass` in DB | AES-256-GCM (`enc:v1:...`) on `PUT /api/admin/email-settings`, transparent decrypt on read | Verified DB stores `enc:v1:` without plaintext |
| Batch hydration & pagination | `server.js` | Eliminate N+1 queries & unbounded payloads | `serializePurchasesBatch`, `serializeSalesBatch`, `summarizeCompaniesBatch`, `GET /api/purchases`, `GET /api/sales`, cached `GET /api/dashboard/summary` | Verified pagination, cache hit/invalidation & benchmark |
| Durable email retry queue | `server.js`, `db.js` | Lost emails on transient SMTP errors | Exponential backoff (`retry` → 3 attempts), `idempotency_key`, `processEmailQueue()`, `POST /api/admin/emails/retry` | Schema & telemetry verified |
| Security headers & rate limits | `server.js`, `vercel.json`, `lib/security.js` | Missing HSTS/Permissions-Policy & shared rate limits | Full OWASP header suite at app + Vercel Edge; DB-backed sliding-window rate limits; gzip compression; `X-Request-Id` | Headers & `429` verified in `test.js` |
| CSV formula neutralization & timeouts | `public/app.js` | Formula injection risk & hung fetches | Prefix formula-leading cells in `exportCsv()`; 15s `AbortController` timeout + 1 GET retry; installment `requestKey` UUIDs | Verified in `test.js` |
| Infra & load-testing assets | `infra/nginx.conf`, `infra/docker-compose.prod.yml`, `perf/k6-load-test.js`, `perf/run-benchmark.js` | Enable multi-instance scaling & repeatable load tests | Reference Nginx LB, Docker Compose stack, guarded k6 script (100–5,000 VU), isolated Node.js benchmark | `run-benchmark.js` passed (0% err, race test passed) |

**Test Run Output Summary:**
- `node --test paddy-trader-app/test.js`: **5/5 passed**, 0 failed (`6.68s`).
- `node paddy-trader-app/perf/run-benchmark.js`: **9/9 workloads 0% error**, concurrent payment race test **passed (`2 × 201`, `8 × 400`, `0` overpaid)**.

---

## 10. Production Deployment Checklist

- [ ] Generate and set a strong `APP_SECRET` (32+ random bytes) in production environment variables.
- [ ] Provision managed **PostgreSQL 16** (Neon / Vercel Postgres / AWS RDS Multi-AZ) and set `DATABASE_URL` + `PG_POOL_MAX`.
- [ ] Run `DATABASE_URL="..." node scripts/migrate-sqlite-to-pg.js` (if migrating any existing local SQLite data) and verify row counts.
- [ ] Provision **Upstash Redis** (or AWS ElastiCache) and set `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`.
- [ ] Set `CRON_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `COMPANY_EMAIL`, and `PUBLIC_URL`.
- [ ] Verify Vercel Edge headers and rewrites (`vercel.json`) after deploying.
- [ ] Re-save email settings once in Admin Portal so any previously stored plaintext `smtpPass` is encrypted with `enc:v1:`.
- [ ] Probe `GET /api/health` and confirm `{ "status": "ok", "storage": "postgres", "persistent": true, "concurrencySafe": true }`.
- [ ] Probe `GET /api/admin/metrics` as platform admin and verify `appSecretConfigured: true`, cache stats, and email queue counts.
- [ ] Run `k6 run -e BASE_URL=<STAGING_URL> -e SCENARIO=500 -e ALLOW_TARGET=1 perf/k6-load-test.js` against staging PostgreSQL before claiming 500+ VU readiness.
- [ ] Enable automated daily PostgreSQL backups + PITR and configure uptime monitoring alerts on `/api/health`.
- [ ] Test a real 2-step email OTP password reset end-to-end on a test account after deployment.
