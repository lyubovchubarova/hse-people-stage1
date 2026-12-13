// Benign lab measurement only. Uses the same seed/start/session pattern as runtime.test.mjs.
// No existing data directory, no model mode, no externally reachable socket, <= 90 HTTP requests.
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir, platform, release, arch, cpus } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { seedDemo, startServer, DEMO_PASSWORD } from '../../apps/portal/runtime/index.mjs';
const dir = await mkdtemp(join(tmpdir(), 'people-stage3-lab-'));
let app, cookie = '', csrf = '', count = 0;
const samples = [], serverLogs = [], rulesJobs = [];
async function call(path, body, group = 'setup') {
  assert.ok(++count <= 90, 'hard request budget exceeded');
  const headers = cookie ? { Cookie: cookie } : {};
  if (body !== undefined) Object.assign(headers, { 'Content-Type': 'application/json', Origin: app.url, 'X-CSRF-Token': csrf });
  const began = performance.now();
  const res = await fetch(app.url + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(5000) });
  const data = await res.json();
  samples.push({ group, path, status: res.status, duration_ms: +(performance.now() - began).toFixed(3) });
  if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
  if (data.csrf_token) csrf = data.csrf_token;
  assert.ok(res.status >= 200 && res.status < 300, `unexpected ${res.status} ${path}`);
  return data;
}
function summarize(group) {
  const s = samples.filter(x => x.group === group), sorted = s.map(x => x.duration_ms).sort((a,b) => a-b);
  const q = p => sorted[Math.max(0, Math.ceil(p * sorted.length)-1)];
  return { requests: s.length, successful: s.filter(x => x.status >= 200 && x.status < 300).length, p50_ms: q(.5), p95_ms: q(.95), p99_ms: q(.99), max_ms: sorted.at(-1), latency_definition: 'client monotonic fetch through complete JSON body; nearest-rank percentiles' };
}
const started = new Date().toISOString();
try {
  await seedDemo({ dataDir: dir });
  // rules bridge never calls CodexModel.decide(); explicit interpreter ignores provider-related config.
  app = await startServer({ dataDir: dir, host: '127.0.0.1', port: 0, python: '/usr/bin/python3', logger: e => serverLogs.push(e) });
  await call('/api/auth/session');
  await call('/api/auth/login', { email: 'coord-1@example.test', password: DEMO_PASSWORD });
  for (let i=0; i<4; i++) await call('/api/state', undefined, 'warmup');
  const work = [...Array(50)].map(() => '/api/state').concat([...Array(10)].map(() => '/health/ready'));
  let cursor = 0;
  const batchBegan = performance.now();
  await Promise.all([...Array(5)].map(async () => { while (cursor < work.length) { const path = work[cursor++]; await call(path, undefined, path === '/api/state' ? 'state' : 'ready'); } }));
  const batchMs = performance.now() - batchBegan;
  for (let i=0; i<3; i++) {
    const began = performance.now();
    const result = await call('/api/requests/REL-1002/agent-reviews', { expected_version: 1, mode: 'rules' }, 'rules_enqueue');
    let final;
    for (let poll=0; poll<6; poll++) {
      await new Promise(r => setTimeout(r, 50));
      const { job } = await call('/api/agent-reviews/' + result.job.id, undefined, 'rules_poll');
      if (!['queued','running'].includes(job.status)) { final = job; break; }
    }
    assert.equal(final?.status, 'proposed');
    assert.equal(final.review.mode, 'rules');
    rulesJobs.push({ duration_to_observed_proposal_ms: +(performance.now()-began).toFixed(3), mode: final.review.mode, status: final.status, semantic_quality_measured: false });
  }
  const result = {
    schema_version: 1, started_at: started, finished_at: new Date().toISOString(), scope: 'isolated synthetic loopback lab; not production SLO or capacity certification',
    conditions: { host: '127.0.0.1', port: 'ephemeral assigned by OS (port=0)', data: 'fresh synthetic seed in OS temp directory, removed after run', node: process.version, os: platform(), os_release: release(), arch: arch(), logical_cpus: cpus().length, http_concurrency_max: 5, request_budget: 90, actual_requests: count, warmup_requests: 4, rules_python: '/usr/bin/python3', model_calls: 0, external_network_tests: 0, tls_proxy_container_measured: false, retention_or_stress_test: false },
    script_sha256: createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex'),
    batch: { requests: 60, elapsed_ms: +batchMs.toFixed(3), observed_batch_requests_per_second: +(60/(batchMs/1000)).toFixed(3), interpretation: 'short batch completion rate, not sustainable throughput or capacity' },
    state: summarize('state'), ready: summarize('ready'), rules_enqueue: summarize('rules_enqueue'), rules_jobs: rulesJobs, samples, server_http_events: serverLogs,
    limitations: ['Single tiny synthetic dataset, short run, shared developer workstation, only one session.', 'No internet/model, binary/OCR, backup, destructive failure, long-term availability, tenant volume or human accuracy measurement.', 'Closed-loop concurrency is bounded; no production traffic mix or waiting-time distribution.', 'Nearest-rank p99 for n=50 is the maximum; it does not estimate a production tail.']
  };
  await writeFile(new URL('./lab-measurement.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ actual_requests: count, state: result.state, ready: result.ready, rules_jobs: rulesJobs, batch: result.batch }, null, 2));
} finally { if (app) await app.close(); await rm(dir, { recursive: true, force: true }); }
