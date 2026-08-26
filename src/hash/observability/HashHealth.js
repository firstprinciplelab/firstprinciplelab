'use strict';

import * as crypto from 'node:crypto';
import { zeroize } from '../enc/Encoding.js';

export class HashHealth {
  constructor(runtime) {
    this.runtime = runtime;
    this.lastSelfTest = null;
  }

  snapshot() {
    const runtime = this.runtime;
    const scheduler = runtime.scheduler?.snapshot?.() || null;
    const workerPool = runtime.workerPool?.snapshot?.() || null;
    const capabilities = runtime.capabilities();
    const resolvedPolicy = runtime.resolvePolicy?.() || runtime.effectivePolicy;
    const policy = resolvedPolicy?.toJSON?.() || null;
    const runtimeFips = typeof crypto.getFips === 'function' ? crypto.getFips() === 1 : false;
    const problems = [];
    if (!runtime.ready) problems.push({ code: 'HASH_CLOSED', severity: 'critical' });
    if (policy?.fipsRequired && runtime.options.enforceRuntimeFips && !runtimeFips) problems.push({ code: 'HASH_FIPS_RUNTIME_DISABLED', severity: 'critical' });
    if (policy?.algorithm === 'argon2id' && capabilities.argon2id !== true) problems.push({ code: 'HASH_ARGON2_UNAVAILABLE', severity: 'critical' });
    if (scheduler?.maxQueue > 0 && scheduler.queued >= scheduler.maxQueue) problems.push({ code: 'HASH_QUEUE_SATURATED', severity: 'critical' });
    else if (scheduler?.maxQueue > 0 && scheduler.queued / scheduler.maxQueue >= 0.8) problems.push({ code: 'HASH_QUEUE_HIGH_WATERMARK', severity: 'warning' });
    if (workerPool?.started > 0 && workerPool.busy >= workerPool.started && workerPool.queued > 0) problems.push({ code: 'HASH_WORKER_POOL_SATURATED', severity: 'warning' });
    return Object.freeze({
      ok: problems.every((problem) => problem.severity !== 'critical'),
      ready: runtime.ready,
      profile: runtime.profileName,
      policy,
      fips: Object.freeze({ enforced: runtime.getFIPSOnly(), runtime: runtimeFips }),
      capabilities,
      pepper: runtime.keyring?.status?.() || null,
      scheduler,
      workerPool,
      selfTest: this.lastSelfTest,
      problems: Object.freeze(problems),
      timestamp: new Date().toISOString(),
    });
  }

  async selfTest() {
    const started = Date.now();
    const failures = [];
    try {
      const digest = this.runtime.digestService.sum('rawnode-hash-self-test', { algo: 'sha256', enc: 'hex' });
      if (digest !== '50da32ab7f822a83bf53cb6ec61e7eaf12d90f83b22666a60bd53ab821f49113') failures.push({ code: 'HASH_SELFTEST_SHA256' });
    } catch (error) { failures.push({ code: 'HASH_SELFTEST_SHA256', message: error.message }); }
    try {
      const signature = this.runtime.macService.sign('key', 'data', { algo: 'sha256', enc: 'hex' });
      if (!this.runtime.macService.verify('key', 'data', signature, { algo: 'sha256', enc: 'hex' })) failures.push({ code: 'HASH_SELFTEST_HMAC' });
    } catch (error) { failures.push({ code: 'HASH_SELFTEST_HMAC', message: error.message }); }
    let derived;
    try {
      derived = await this.runtime.derive({
        algorithm: 'pbkdf2',
        password: Buffer.from('password'),
        salt: Buffer.from('salt'),
        params: { iter: 1, dkLen: 32, digest: 'sha256' },
      }, { operation: 'hash.self-test.pbkdf2', timeoutMs: 10_000, bytes: 12 });
      if (derived.toString('hex') !== '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b') {
        failures.push({ code: 'HASH_SELFTEST_PBKDF2' });
      }
    } catch (error) {
      failures.push({ code: 'HASH_SELFTEST_PBKDF2', message: error.message });
    } finally {
      zeroize(derived);
    }
    this.lastSelfTest = Object.freeze({ ok: failures.length === 0, failures: Object.freeze(failures), durationMs: Date.now() - started, timestamp: new Date().toISOString() });
    return this.lastSelfTest;
  }
}

export default HashHealth;
