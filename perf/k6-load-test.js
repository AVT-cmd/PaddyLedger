/**
 * PaddyLedger k6 Production-Grade Load Test Script
 *
 * SAFETY GUARD: Refuses to run against live/production domains unless ALLOW_TARGET=1 is explicitly set.
 * Never run destructive write workloads against live financial records.
 *
 * Usage (staging):
 *   k6 run -e BASE_URL=http://127.0.0.1:3000 -e SCENARIO=100 perf/k6-load-test.js
 *   k6 run -e BASE_URL=https://staging.example.com -e SCENARIO=500 -e ALLOW_TARGET=1 perf/k6-load-test.js
 */
import http from 'k6/http';
import { check, sleep, group } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const SCENARIO = String(__ENV.SCENARIO || '100');
const TEST_EMAIL = __ENV.TEST_EMAIL || 'loadtest@example.com';
const TEST_PASSWORD = __ENV.TEST_PASSWORD || 'LoadTestPass123!';

if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(BASE_URL) && __ENV.ALLOW_TARGET !== '1') {
  throw new Error('SAFETY STOP: Refusing to load-test non-local URL (' + BASE_URL + '). Use staging and pass -e ALLOW_TARGET=1.');
}

const SCENARIO_VUS = {
  '100': [
    { duration: '30s', target: 50 },
    { duration: '1m', target: 100 },
    { duration: '30s', target: 0 }
  ],
  '500': [
    { duration: '1m', target: 250 },
    { duration: '2m', target: 500 },
    { duration: '1m', target: 0 }
  ],
  '1000': [
    { duration: '1m', target: 500 },
    { duration: '2m', target: 1000 },
    { duration: '1m', target: 0 }
  ],
  '5000': [
    { duration: '2m', target: 1500 },
    { duration: '3m', target: 5000 },
    { duration: '1m', target: 0 }
  ]
};

export const options = {
  stages: SCENARIO_VUS[SCENARIO] || SCENARIO_VUS['100'],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<800', 'p(99)<1500'],
    'http_req_duration{endpoint:summary}': ['p(95)<250'],
    'http_req_duration{endpoint:purchases_list}': ['p(95)<400'],
    'http_req_duration{endpoint:health}': ['p(95)<150']
  }
};

export function setup() {
  const loginRes = http.post(
    BASE_URL + '/api/login',
    JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { endpoint: 'login' } }
  );
  check(loginRes, { 'setup login ok': r => r.status === 200 });
  const cookieHeader = loginRes.headers['Set-Cookie'] || loginRes.headers['set-cookie'] || '';
  const match = /paddy_session=([a-f0-9]{64})/.exec(String(cookieHeader));
  return { cookie: match ? 'paddy_session=' + match[1] : '' };
}

export default function (data) {
  const headers = {
    'Content-Type': 'application/json',
    ...(data.cookie ? { Cookie: data.cookie } : {})
  };

  group('Health & Readiness', () => {
    const res = http.get(BASE_URL + '/api/health', { tags: { endpoint: 'health' } });
    check(res, { 'health 200': r => r.status === 200 });
  });

  group('Dashboard Summary (Cached)', () => {
    const res = http.get(BASE_URL + '/api/dashboard/summary', { headers, tags: { endpoint: 'summary' } });
    check(res, { 'summary 200': r => r.status === 200 });
  });

  group('Paginated Purchases', () => {
    const res = http.get(BASE_URL + '/api/purchases?page=1&limit=25', { headers, tags: { endpoint: 'purchases_list' } });
    check(res, { 'purchases 200': r => r.status === 200 });
  });

  group('Paginated Sales', () => {
    const res = http.get(BASE_URL + '/api/sales?page=1&limit=25', { headers, tags: { endpoint: 'sales_list' } });
    check(res, { 'sales 200': r => r.status === 200 });
  });

  // Occasional write workload (10% of iterations)
  if (__ITER % 10 === 0 && __ENV.ENABLE_WRITES === '1') {
    group('Purchase & Payment Write Path', () => {
      const key = `k6-${__VU}-${__ITER}-${Date.now()}`;
      const pRes = http.post(
        BASE_URL + '/api/purchases',
        JSON.stringify({
          farmer: 'Load Farmer ' + __VU,
          location: 'Staging Yard',
          price: 2200,
          bags: 10,
          bagWeight: 65,
          extraKg: 0,
          variety: 'Common',
          feesApplicable: true,
          ccOnGpv: false,
          requestKey: key
        }),
        { headers, tags: { endpoint: 'purchase_create' } }
      );
      check(pRes, { 'purchase created 201': r => r.status === 201 });
    });
  }

  sleep(0.5);
}
