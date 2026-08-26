'use strict';

export class HashDiagnostics {
  constructor(runtime) { this.runtime = runtime; }

  async doctor(options = {}) {
    const health = this.runtime.healthService.snapshot();
    const selfTest = options.selfTest === false ? this.runtime.healthService.lastSelfTest : await this.runtime.healthService.selfTest();
    const findings = [...health.problems];
    const policy = this.runtime.resolvePolicy?.() || this.runtime.effectivePolicy;
    if (policy.testOnly && this.runtime.options.production === true) findings.push({ code: 'HASH_TEST_PROFILE_IN_PRODUCTION', severity: 'critical' });
    if (!this.runtime.keyring.hasPepper()) findings.push({ code: 'HASH_PEPPER_NOT_CONFIGURED', severity: 'warning' });
    if (this.runtime.options.execution.mode === 'worker' && this.runtime.workerPool.size < 1) findings.push({ code: 'HASH_WORKER_POOL_DISABLED', severity: 'critical' });
    if (!selfTest?.ok) findings.push({ code: 'HASH_SELF_TEST_FAILED', severity: 'critical' });
    return Object.freeze({
      ok: findings.every((finding) => finding.severity !== 'critical'),
      profile: this.runtime.profileName,
      capabilities: this.runtime.capabilities(),
      policy: policy.toJSON(),
      keyring: this.runtime.keyring.status(),
      scheduler: this.runtime.scheduler.snapshot(),
      workerPool: this.runtime.workerPool.snapshot(),
      selfTest,
      findings: Object.freeze(findings),
      timestamp: new Date().toISOString(),
    });
  }
}

export default HashDiagnostics;
