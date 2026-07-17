'use strict';

/**
 * Load Test / Benchmark Script
 *
 * 1. Seeds the database with thousands of events via direct POST requests
 * 2. Benchmarks GET /analytics and GET /dashboard/summary
 * 3. Reports p50, p95, p99 latencies
 * 4. Asserts p95 < 500ms
 */

const http = require('http');
const { promisify } = require('util');
const sleep = promisify(setTimeout);

const BASE_URL = process.env.API_URL || 'http://localhost:8000';
const SEED_COUNT = parseInt(process.env.SEED_COUNT || '5000', 10);
const BENCHMARK_ITERATIONS = parseInt(process.env.BENCH_ITERATIONS || '100', 10);
const CONCURRENCY = parseInt(process.env.CONCURRENCY || '10', 10);

// ── HTTP helpers ──────────────────────────────────────────────────────────────

function httpRequest(method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const payload = body ? JSON.stringify(body) : null;

    const options = {
      hostname: url.hostname,
      port: url.port || 80,
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
    };

    const start = Date.now();
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        const duration = Date.now() - start;
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data), duration });
        } catch {
          resolve({ status: res.statusCode, body: data, duration });
        }
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// ── Percentile calculation ────────────────────────────────────────────────────

function percentile(sorted, p) {
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

function stats(durations) {
  const sorted = [...durations].sort((a, b) => a - b);
  return {
    min: sorted[0],
    p50: percentile(sorted, 50),
    p75: percentile(sorted, 75),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted[sorted.length - 1],
    avg: Math.round(durations.reduce((a, b) => a + b, 0) / durations.length),
  };
}

// ── Seeding ───────────────────────────────────────────────────────────────────

const EVENT_TYPES = ['pageview', 'click', 'signup', 'purchase', 'logout'];

async function seedEvents() {
  console.log(`\n📥 Seeding ${SEED_COUNT} events (concurrency: ${CONCURRENCY})...`);

  let seeded = 0;
  let failed = 0;
  const startTime = Date.now();

  // Spread events over the last 48 hours for historical data
  for (let batch = 0; batch < Math.ceil(SEED_COUNT / CONCURRENCY); batch++) {
    const promises = [];
    for (let i = 0; i < CONCURRENCY && seeded + i < SEED_COUNT; i++) {
      const hoursAgo = Math.random() * 48;
      const timestamp = new Date(Date.now() - hoursAgo * 3600000).toISOString();
      const event_type = EVENT_TYPES[Math.floor(Math.random() * EVENT_TYPES.length)];

      promises.push(
        httpRequest('POST', '/events', {
          event_type,
          timestamp,
          metadata: {
            url: `/page-${Math.floor(Math.random() * 100)}`,
            user_id: `user-${Math.floor(Math.random() * 1000)}`,
          },
        }).then((res) => {
          if (res.status === 201) seeded++;
          else failed++;
        }).catch(() => failed++)
      );
    }
    await Promise.all(promises);

    if ((batch + 1) % 20 === 0) {
      process.stdout.write(`  → Seeded ${seeded}/${SEED_COUNT} (${failed} failed)\r`);
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`  ✅ Seeded ${seeded} events, ${failed} failed in ${elapsed}s`);
  return seeded;
}

// ── Benchmark ─────────────────────────────────────────────────────────────────

async function benchmark(name, requestFn, iterations) {
  console.log(`\n⏱  Benchmarking ${name} (${iterations} requests)...`);
  const durations = [];
  let errors = 0;

  for (let i = 0; i < iterations; i++) {
    try {
      const res = await requestFn();
      if (res.status >= 400) {
        errors++;
      } else {
        durations.push(res.duration);
      }
    } catch (err) {
      errors++;
    }
    // Small delay to avoid overwhelming the server
    await sleep(50);
  }

  if (durations.length === 0) {
    console.log(`  ❌ All ${errors} requests failed.`);
    return { success: false };
  }

  const s = stats(durations);
  console.log(`  Requests: ${durations.length} ok, ${errors} errors`);
  console.log(`  Min:  ${s.min}ms`);
  console.log(`  Avg:  ${s.avg}ms`);
  console.log(`  p50:  ${s.p50}ms`);
  console.log(`  p75:  ${s.p75}ms`);
  console.log(`  p95:  ${s.p95}ms  ${s.p95 < 500 ? '✅' : '❌ >500ms THRESHOLD'}`);
  console.log(`  p99:  ${s.p99}ms`);
  console.log(`  Max:  ${s.max}ms`);

  return { ...s, errors, success: s.p95 < 500 };
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('╔══════════════════════════════════════════╗');
  console.log('║  Time-Series Analytics API Benchmark     ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log(`Target: ${BASE_URL}`);

  // 1. Health check
  console.log('\n🔍 Checking API health...');
  try {
    const health = await httpRequest('GET', '/health');
    if (health.status !== 200) {
      console.error('❌ API is not healthy. Exiting.');
      process.exit(1);
    }
    console.log('  ✅ API is healthy.');
  } catch (err) {
    console.error(`❌ Cannot reach API at ${BASE_URL}:`, err.message);
    process.exit(1);
  }

  // 2. Seed events
  await seedEvents();

  // 3. Pause to let cron pick up (optional — just benchmark raw query speed)
  console.log('\n⏳ Waiting 2 seconds before benchmarking...');
  await sleep(2000);

  // 4. Benchmark analytics endpoint
  const now = new Date();
  const start = new Date(now.getTime() - 24 * 3600000);
  const analyticsPath = `/analytics?start_date=${encodeURIComponent(start.toISOString())}&end_date=${encodeURIComponent(now.toISOString())}&interval=hour`;

  const analyticsResult = await benchmark(
    'GET /analytics (24h, hour interval)',
    () => httpRequest('GET', analyticsPath),
    BENCHMARK_ITERATIONS
  );

  // 5. Benchmark dashboard endpoint (should be fast due to caching)
  const dashboardResult = await benchmark(
    'GET /dashboard/summary (cached after 1st request)',
    () => httpRequest('GET', '/dashboard/summary'),
    BENCHMARK_ITERATIONS
  );

  // 6. Summary
  console.log('\n══════════════════ SUMMARY ══════════════════');
  const allPassed = analyticsResult.success && dashboardResult.success;
  if (allPassed) {
    console.log('✅ ALL BENCHMARKS PASSED — p95 latency is under 500ms');
  } else {
    console.log('❌ SOME BENCHMARKS EXCEEDED 500ms p95 THRESHOLD');
  }
  console.log('═════════════════════════════════════════════\n');

  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
