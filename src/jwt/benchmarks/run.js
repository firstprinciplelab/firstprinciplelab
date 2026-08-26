#!/usr/bin/env node
'use strict';

import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { JwtRuntime } from '../src/jwt/runtime/JwtRuntime.js';
import { encrypt, decryptJwe } from '../src/jwt/jwe/index.js';

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value === undefined || value.startsWith('--') ? true : value;
}
function finite(value, fallback, min = 1, max = 10_000_000) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.trunc(number))) : fallback;
}
function percentile(values, fraction) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
}

async function benchmark(name, iterations, operation, warmup = 100) {
  for (let index = 0; index < Math.min(warmup, iterations); index++) await operation(index);
  const batches = [];
  const batchSize = Math.max(1, Math.min(1000, Math.floor(iterations / 20) || 1));
  const startCpu = process.cpuUsage();
  const eluStart = performance.eventLoopUtilization();
  const start = performance.now();
  let batchStart = start;
  for (let index = 0; index < iterations; index++) {
    await operation(index);
    if ((index + 1) % batchSize === 0 || index + 1 === iterations) {
      const now = performance.now();
      batches.push((now - batchStart) / Math.min(batchSize, index + 1));
      batchStart = now;
    }
  }
  const durationMs = performance.now() - start;
  const cpu = process.cpuUsage(startCpu);
  const elu = performance.eventLoopUtilization(eluStart);
  return {
    name,
    iterations,
    durationMs: Number(durationMs.toFixed(3)),
    operationsPerSecond: Math.round(iterations / durationMs * 1000),
    averageMicroseconds: Number((durationMs * 1000 / iterations).toFixed(3)),
    batchP50Microseconds: Number((percentile(batches, 0.50) * 1000).toFixed(3)),
    batchP95Microseconds: Number((percentile(batches, 0.95) * 1000).toFixed(3)),
    cpuMs: Number(((cpu.user + cpu.system) / 1000).toFixed(3)),
    eventLoopUtilization: Number(elu.utilization.toFixed(6)),
  };
}

const iterations = finite(arg('iterations', process.env.JWT_BENCH_ITERATIONS), 5000, 100, 1_000_000);
const asymmetricIterations = finite(arg('asymmetric-iterations', process.env.JWT_BENCH_ASYMMETRIC_ITERATIONS), Math.max(100, Math.floor(iterations / 5)), 10, 100_000);
const jweIterations = finite(arg('jwe-iterations', process.env.JWT_BENCH_JWE_ITERATIONS), Math.max(100, Math.floor(iterations / 5)), 10, 100_000);
const json = arg('json', false) === true;

const hmacKey = randomBytes(32);
const hsRuntime = new JwtRuntime({
  compatibility: 'production',
  key: hmacKey,
  sign: { algorithm: 'HS256', algorithms: ['HS256'] },
  verify: { algorithms: ['HS256'] },
  metrics: false,
  audit: { historyLimit: 0, diagnostics: false },
});
const hsToken = await hsRuntime.sign({ sub: 'benchmark', aud: 'api', iss: 'bench' });

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const rsRuntime = new JwtRuntime({
  compatibility: 'production',
  signKey: rsa.privateKey,
  verifyKey: rsa.publicKey,
  sign: { algorithm: 'RS256', algorithms: ['RS256'] },
  verify: { algorithms: ['RS256'] },
  metrics: false,
  audit: { historyLimit: 0, diagnostics: false },
});
const rsToken = await rsRuntime.sign({ sub: 'benchmark' });
const jweToken = await encrypt({ sub: 'benchmark', scope: ['read'] }, hmacKey, { alg: 'dir' });
const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();

const results = [];
try {
  results.push(await benchmark('HS256 sign', iterations, () => hsRuntime.sign({ sub: 'benchmark' })));
  results.push(await benchmark('HS256 verify', iterations, () => hsRuntime.verify(hsToken)));
  results.push(await benchmark('RS256 verify', asymmetricIterations, () => rsRuntime.verify(rsToken)));
  results.push(await benchmark('A256GCM JWE decrypt', jweIterations, () => decryptJwe(jweToken, hmacKey)));
} finally {
  await hsRuntime.close();
  await rsRuntime.close();
  delay.disable();
}

const report = {
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  configuration: { iterations, asymmetricIterations, jweIterations },
  eventLoopDelay: {
    meanMs: Number((delay.mean / 1e6).toFixed(3)),
    p95Ms: Number((delay.percentile(95) / 1e6).toFixed(3)),
    maxMs: Number((delay.max / 1e6).toFixed(3)),
  },
  results,
};

if (json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
else {
  console.table(results);
  console.log('Event-loop delay:', report.eventLoopDelay);
}
