'use strict';

import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { zeroize } from '../enc/Encoding.js';

export class HashBenchmarker {
  constructor(manager) {
    if (!manager?.sum) throw new TypeError('HashBenchmarker requires a Hash manager');
    this.manager = manager;
  }

  async run(options = {}) {
    const iterations = integer(options.iterations, 10_000, 1, 1_000_000);
    const histogram = monitorEventLoopDelay({ resolution: integer(options.resolutionMs, 10, 1, 1000) });
    histogram.enable();
    try {
      const digest = measure(iterations, (index) => this.manager.sum(`value-${index}`, { algorithm: 'sha256', encoding: 'hex' }));
      const hmac = measure(iterations, (index) => this.manager.hmacSign('benchmark-key', `value-${index}`, { algorithm: 'sha256', encoding: 'hex' }));
      const password = await this._password(options);
      await new Promise((resolve) => setImmediate(resolve));
      return Object.freeze({
        iterations,
        digest,
        hmac,
        password,
        eventLoop: Object.freeze({
          minMs: nsToMs(histogram.min),
          meanMs: nsToMs(histogram.mean),
          p50Ms: nsToMs(histogram.percentile(50)),
          p95Ms: nsToMs(histogram.percentile(95)),
          p99Ms: nsToMs(histogram.percentile(99)),
          maxMs: nsToMs(histogram.max),
        }),
        scheduler: this.manager.scheduler.snapshot(),
        workers: this.manager.workerPool.snapshot(),
        runtime: Object.freeze({ node: process.version, openssl: process.versions.openssl, platform: process.platform, arch: process.arch }),
        generatedAt: new Date().toISOString(),
      });
    } finally {
      histogram.disable();
    }
  }

  async _password(options) {
    const runs = integer(options.passwordRuns, 1, 1, 1000);
    const durations = [];
    for (let index = 0; index < runs; index++) {
      let derived;
      const started = performance.now();
      try {
        derived = await this.manager.derive({
          algorithm: 'pbkdf2',
          password: Buffer.from('rawnode-benchmark-password'),
          salt: Buffer.alloc(16, index & 0xff),
          params: { iter: integer(options.pbkdf2Iterations, 100_000, 1, 5_000_000), dkLen: 32, digest: 'sha256' },
        }, { operation: 'hash.benchmark.password', mode: options.executionMode, timeoutMs: options.timeoutMs || 120_000, bytes: 42 });
      } finally {
        durations.push(performance.now() - started);
        zeroize(derived);
      }
    }
    const total = durations.reduce((sum, value) => sum + value, 0);
    return Object.freeze({ runs, averageMs: total / runs, minMs: Math.min(...durations), maxMs: Math.max(...durations) });
  }
}

function measure(iterations, callback) {
  const started = performance.now();
  for (let index = 0; index < iterations; index++) callback(index);
  const durationMs = performance.now() - started;
  return Object.freeze({ durationMs, operationsPerSecond: iterations / (durationMs / 1000), nanosecondsPerOperation: durationMs * 1e6 / iterations });
}
function nsToMs(value) { return Number.isFinite(value) ? value / 1e6 : 0; }
function integer(value, fallback, min, max) { const n = Number(value); return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback; }
export default HashBenchmarker;
