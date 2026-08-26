#!/usr/bin/env node
'use strict';

import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import {
  AuthManager,
  AuthPrincipal,
  AuthenticationResult,
  AuthExecutionContext,
  CredentialBroker,
  MemoryAtomicStore,
} from '../index.js';

function integerArg(name, fallback, minimum = 1) {
  const index = process.argv.indexOf(name);
  const value = index === -1 ? fallback : Number(process.argv[index + 1]);
  return Number.isSafeInteger(value) && value >= minimum ? value : fallback;
}

function stringArg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : String(process.argv[index + 1] || fallback);
}

const iterations = integerArg('--iterations', Number(process.env.ITERATIONS || 100_000));
const warmup = integerArg('--warmup', Number(process.env.WARMUP || Math.min(10_000, Math.max(1_000, iterations / 10))));
const yieldEvery = integerArg('--yield-every', Number(process.env.YIELD_EVERY || 128));
const scenario = stringArg('--scenario', process.env.SCENARIO || 'all');
const json = process.argv.includes('--json');
const supported = new Set(['all', 'principal', 'context', 'credential', 'atomic', 'pipeline']);
if (!supported.has(scenario)) throw new Error(`Unknown scenario '${scenario}'. Use: ${[...supported].join(', ')}`);

const silentLogger = Object.freeze({ debug() {}, info() {}, warn() {}, error() {}, log() {} });
const fakeHasher = Object.freeze({
  async hash(value) { return `fake$${value}`; },
  async verify(value, hash) { return hash === `fake$${value}`; },
  needsRehash() { return false; },
});

function createManager() {
  return new AuthManager({
    profile: 'test',
    defaults: { guard: 'web', provider: 'users' },
    guards: {
      web: { driver: 'session', provider: 'users', remember: false, sessionKey: 'login_web' },
    },
    providers: {
      users: {
        driver: 'memory',
        passwordField: 'password_hash',
        statusField: 'status',
        activeValue: 'active',
        users: [{ id: 'benchmark-user', email: 'bench@example.test', password_hash: 'fake$password', status: 'active' }],
      },
    },
    hashing: { secret: '0123456789abcdef0123456789abcdef' },
    keys: { masterKey: '0123456789abcdef0123456789abcdef' },
    mfa: { enabled: false, store: 'memory' },
    atomic: { driver: 'memory', required: true },
    diagnostics: { failFast: false },
    security: { allowMemoryProviderInProduction: true },
  }, { hasher: fakeHasher, logger: silentLogger });
}

async function measure(name, operation, count = iterations) {
  for (let index = 0; index < warmup; index++) await operation(index, true);
  const loop = monitorEventLoopDelay({ resolution: 1 });
  loop.enable();
  await immediate();
  const utilizationStart = performance.eventLoopUtilization();
  const started = performance.now();
  for (let index = 0; index < count; index++) {
    await operation(index, false);
    if ((index + 1) % yieldEvery === 0) await immediate();
  }
  const elapsedMs = performance.now() - started;
  const utilization = performance.eventLoopUtilization(utilizationStart);
  await immediate();
  loop.disable();
  return Object.freeze({
    name,
    iterations: count,
    elapsedMs,
    operationsPerSecond: count / (elapsedMs / 1_000),
    averageMicroseconds: (elapsedMs * 1_000) / count,
    eventLoopUtilization: utilization.utilization,
    eventLoopDelayMs: {
      mean: Number.isFinite(loop.mean) ? loop.mean / 1e6 : 0,
      p95: Number.isFinite(loop.percentile(95)) ? loop.percentile(95) / 1e6 : 0,
      p99: Number.isFinite(loop.percentile(99)) ? loop.percentile(99) / 1e6 : 0,
      max: Number.isFinite(loop.max) ? loop.max / 1e6 : 0,
    },
  });
}

const immediate = () => new Promise((resolve) => setImmediate(resolve));

const cases = [];
const selected = (name) => scenario === 'all' || scenario === name;

if (selected('principal')) {
  cases.push(await measure('principal+result', () => {
    const principal = AuthPrincipal.fromUser(
      { id: 'u-1', email: 'user@example.test', roles: ['admin'] },
      { guard: 'web', mechanism: 'password', assurance: 1, abilities: ['users.read'] },
    );
    const result = AuthenticationResult.authenticated(principal, { guard: 'web', mechanism: 'password' });
    if (!result.authenticated) throw new Error('Principal/result benchmark invariant failed.');
  }));
}

if (selected('context')) {
  cases.push(await measure('execution-context+snapshot', (index) => {
    const context = new AuthExecutionContext({
      requestId: `request-${index & 1023}`,
      tenantId: `tenant-${index & 15}`,
      protocol: 'http',
    }, { timeoutMs: 5_000 });
    const snapshot = context.set('route', '/bench').snapshot();
    if (snapshot.protocol !== 'http') throw new Error('Execution-context benchmark invariant failed.');
  }));
}

if (selected('credential')) {
  const broker = new CredentialBroker({ conflictPolicy: 'reject' });
  const request = { headers: { authorization: 'Bearer benchmark-token' }, method: 'GET', url: '/bench' };
  cases.push(await measure('credential-broker', async () => {
    const result = await broker.extract({ request });
    if (!result.ok || result.selected?.value !== 'benchmark-token') throw new Error('Credential benchmark invariant failed.');
  }));
}

if (selected('atomic')) {
  const store = new MemoryAtomicStore({ maxEntries: 32 });
  cases.push(await measure('atomic-increment', async () => {
    const result = await store.increment('benchmark-counter', 1, { ttlMs: 60_000 });
    if (!Number.isFinite(result.value)) throw new Error('Atomic-store benchmark invariant failed.');
  }));
  await store.close();
}

if (selected('pipeline')) {
  const auth = createManager();
  let sequence = 0;
  try {
    cases.push(await measure('password-pipeline', async () => {
      sequence++;
      const req = {
        id: `pipeline-${sequence}`,
        method: 'POST',
        url: '/login',
        headers: {},
        session: new Map(),
        tenantId: 'benchmark',
      };
      const result = await auth.authenticateCredentials(
        { req, request: req, session: req.session, tenantId: req.tenantId },
        { email: 'bench@example.test', password: 'password' },
        { guard: 'web', persist: false, throttle: false },
      );
      if (!result.authenticated) throw new Error(`Pipeline benchmark failed: ${result.status}`);
    }, Math.max(1_000, Math.min(iterations, 25_000))));
  } finally {
    await auth.close();
  }
}

const report = Object.freeze({
  schemaVersion: 1,
  benchmark: 'rawnode-identity-platform',
  generatedAt: new Date().toISOString(),
  node: process.versions.node,
  platform: process.platform,
  arch: process.arch,
  scenario,
  requestedIterations: iterations,
  warmup,
  yieldEvery,
  cases,
});

if (json) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  process.stdout.write('RawNode Identity Platform benchmark\n');
  process.stdout.write(`Node ${report.node} · ${report.platform}/${report.arch}\n\n`);
  for (const value of cases) {
    process.stdout.write(`${value.name}\n`);
    process.stdout.write(`  ${Math.round(value.operationsPerSecond).toLocaleString()} ops/s\n`);
    process.stdout.write(`  ${value.averageMicroseconds.toFixed(3)} µs/op\n`);
    process.stdout.write(`  event-loop p99 ${value.eventLoopDelayMs.p99.toFixed(3)} ms · utilization ${(value.eventLoopUtilization * 100).toFixed(1)}%\n\n`);
  }
}
