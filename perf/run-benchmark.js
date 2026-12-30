#!/usr/bin/env node
/**
 * Isolated Staging Load Test & Concurrency Race-Condition Benchmark for PaddyLedger.
 * Spawns a temporary server against a brand-new temp SQLite database (never touches live
 * production or local data/app.sqlite), seeds realistic multi-tenant data, executes
 * 10 / 50 / 100 concurrent virtual-user stages, and verifies overpayment protection
 * under 10 simultaneous payment requests.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function summarize(name, durations, errors, wallMs) {
  const sorted = [...durations].sort((a, b) => a - b);
  const sum = sorted.reduce((s, n) => s + n, 0);
  const total = durations.length;
  return {
    name,
    requests: total,
    errors,
    errorRatePct: total ? Math.round((errors / total) * 10000) / 100 : 0,
    rps: wallMs > 0 ? Math.round((total / (wallMs / 1000)) * 100) / 100 : 0,
    avgMs: total ? Math.round((sum / total) * 100) / 100 : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    wallMs: Math.round(wallMs)
  };
}

async function runPool(concurrency, totalRequests, workerFn) {
  const durations = [];
  let errors = 0;
  let nextIdx = 0;
  const t0 = performance.now();
  const runners = Array.from({ length: concurrency }, async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= totalRequests) break;
      const start = performance.now();
      try {
        const ok = await workerFn(idx);
        if (!ok) errors++;
      } catch {
        errors++;
      } finally {
        durations.push(performance.now() - start);
      }
    }
  });
  await Promise.all(runners);
  return { durations, errors, wallMs: performance.now() - t0 };
}

async function main() {
  const appDir = path.join(__dirname, '..');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paddyledger-bench-'));
  const dbPath = path.join(tmpDir, 'bench.sqlite');
  const child = spawn(process.execPath, ['server.js'], {
    cwd: appDir,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: '0',
      DB_PATH: dbPath,
      DISABLE_BACKUP: '1',
      DISABLE_AUTOMATION: '1',
      DISABLE_SMTP: '1',
      LOG_LEVEL: 'silent'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stderr = '';
  child.stderr.on('data', b => { stderr += b; });

  async function req(base, route, method = 'GET', body, cookie, ip) {
    const res = await fetch(base + '/api/' + route, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(ip ? { 'x-forwarded-for': ip } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000)
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch {}
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], data };
  }

  try {
    const base = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Startup timeout: ' + stderr)), 15000);
      child.stdout.on('data', b => {
        const m = /http:\/\/(?:localhost|127\.0\.0\.1):(\d+)/.exec(String(b));
        if (m) { clearTimeout(timer); resolve('http://127.0.0.1:' + m[1]); }
      });
      child.on('exit', code => { clearTimeout(timer); reject(Error('Exited ' + code + ': ' + stderr)); });
    });

    // Seed 5 companies, 100 purchases total (20 per company), 50 sales total (10 per company)
    const companies = [];
    for (let c = 1; c <= 5; c++) {
      const s = await req(base, 'signup', 'POST', {
        name: `Owner ${c}`, company: `Bench Farm ${c}`,
        email: `owner${c}@bench.local`, password: 'BenchPassword123!'
      }, null, `10.10.0.${c}`);
      if (s.status !== 201) throw Error('Seed signup failed: ' + s.status);
      companies.push({ idx: c, cookie: s.cookie });
      for (let p = 1; p <= 20; p++) {
        const pr = await req(base, 'purchases', 'POST', {
          farmer: `Farmer ${p}`, location: `Village ${p % 5}`, phone: `98480${String(10000 + c * 100 + p)}`, price: 2200,
          bags: 25, bagWeight: 65, extraKg: p % 20, variety: 'Common',
          feesApplicable: true, ccOnGpv: p % 2 === 0, requestKey: `seed-p-${c}-${p}`
        }, s.cookie, `10.10.0.${c}`);
        if (pr.status !== 201) throw Error('Seed purchase failed: ' + pr.status);
      }
      for (let sl = 1; sl <= 10; sl++) {
        const sr = await req(base, 'sales', 'POST', {
          buyer: `Mill ${sl}`, location: 'Hub', variety: 'Common',
          bags: 15, bagWeight: 65, extraKg: 0, price: 2380, transport: 400,
          requestKey: `seed-s-${c}-${sl}`
        }, s.cookie, `10.10.0.${c}`);
        if (sr.status !== 201) throw Error('Seed sale failed: ' + sr.status);
      }
    }

    const primaryCookie = companies[0].cookie;
    const results = [];

    // 1. Health check @ 50 concurrent
    const healthRun = await runPool(50, 200, async () => (await req(base, 'health')).status === 200);
    results.push(summarize('GET /api/health (50 VU)', healthRun.durations, healthRun.errors, healthRun.wallMs));

    // 2. Dashboard summary cached @ 10, 50, 100 concurrent
    for (const vu of [10, 50, 100]) {
      const total = vu === 100 ? 400 : vu === 50 ? 250 : 100;
      const r = await runPool(vu, total, async idx => {
        const c = companies[idx % companies.length];
        return (await req(base, 'dashboard/summary', 'GET', null, c.cookie)).status === 200;
      });
      results.push(summarize(`GET /api/dashboard/summary (${vu} VU)`, r.durations, r.errors, r.wallMs));
    }

    // 3. Paginated purchases @ 10, 50, 100 concurrent
    for (const vu of [10, 50, 100]) {
      const total = vu === 100 ? 300 : vu === 50 ? 200 : 80;
      const r = await runPool(vu, total, async idx => {
        const c = companies[idx % companies.length];
        return (await req(base, 'purchases?page=1&limit=10', 'GET', null, c.cookie)).status === 200;
      });
      results.push(summarize(`GET /api/purchases?page=1&limit=10 (${vu} VU)`, r.durations, r.errors, r.wallMs));
    }

    // 4. Full workspace hydration GET /api/data @ 50 concurrent
    const dataRun = await runPool(50, 150, async idx => {
      const c = companies[idx % companies.length];
      return (await req(base, 'data', 'GET', null, c.cookie)).status === 200;
    });
    results.push(summarize('GET /api/data (50 VU)', dataRun.durations, dataRun.errors, dataRun.wallMs));

    // 5. Purchase writes @ 20 concurrent
    const writeRun = await runPool(20, 40, async idx => {
      const c = companies[idx % companies.length];
      const res = await req(base, 'purchases', 'POST', {
        farmer: `Bench Writer ${idx}`, location: 'Yard', phone: `98481${String(10000 + idx)}`, price: 2150,
        bags: 10, bagWeight: 65, extraKg: 0, variety: 'Common',
        feesApplicable: true, ccOnGpv: false, requestKey: `bench-write-${idx}`
      }, c.cookie, `10.20.0.${(idx % 200) + 1}`);
      return res.status === 201;
    });
    results.push(summarize('POST /api/purchases (20 VU)', writeRun.durations, writeRun.errors, writeRun.wallMs));

    // 6. Concurrent payment race-condition test (10 parallel payments trying to pay full net each)
    const racePurchase = await req(base, 'purchases', 'POST', {
      farmer: 'Race Test Farmer', location: 'Guntur', phone: '9848999999', price: 2000,
      bags: 10, bagWeight: 100, extraKg: 0, variety: 'Common',
      feesApplicable: false, ccOnGpv: false, requestKey: 'race-test-1'
    }, primaryCookie, '10.30.0.1');
    const raceId = racePurchase.data.id; // GPV/Net = ₹20,000.00 (2,000,000 paise)
    const racePayments = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        req(base, `purchases/${raceId}/payments`, 'POST', {
          amount: 10000, method: 'Cash', requestKey: `race-pay-${i}`
        }, primaryCookie, '10.30.0.2')
      )
    );
    const raceSucceeded = racePayments.filter(r => r.status === 201).length;
    const raceRejected = racePayments.filter(r => r.status === 400).length;
    const afterRaceData = await req(base, 'data', 'GET', null, primaryCookie);
    const afterRacePurchase = afterRaceData.data.purchases.find(p => p.id === raceId);

    const healthSnap = (await req(base, 'health')).data;
    const output = {
      timestamp: new Date().toISOString(),
      nodeVersion: process.version,
      storage: healthSnap.storage,
      memoryMb: healthSnap.memoryMb,
      seeded: { companies: 5, purchases: 100, sales: 50 },
      workloads: results,
      concurrencyRaceTest: {
        purchaseNetPaise: afterRacePurchase.net,
        parallelAttempts: 10,
        attemptAmountEachPaise: 1000000,
        succeeded201: raceSucceeded,
        rejected400: raceRejected,
        finalPaidPaise: afterRacePurchase.paid,
        finalDuePaise: afterRacePurchase.due,
        overpaidPaise: afterRacePurchase.overpaid,
        passed: raceSucceeded === 2 && raceRejected === 8 && afterRacePurchase.overpaid === 0 && afterRacePurchase.due === 0
      }
    };

    console.log(JSON.stringify(output, null, 2));
    if (!output.concurrencyRaceTest.passed) {
      throw Error('Concurrency overpayment race test FAILED!');
    }
  } finally {
    child.kill();
    await new Promise(resolve => child.exitCode !== null ? resolve() : child.once('exit', resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error('Benchmark error:', err.message || err);
  process.exit(1);
});
