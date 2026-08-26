'use strict';

import { storeCapabilities } from './store-capabilities.js';

export class SessionDiagnostics {
  constructor(manager, options = {}) {
    if (!manager) throw new TypeError('SessionDiagnostics requires a SessionManager.');
    this.manager = manager;
    this.options = options;
  }

  async snapshot() {
    return {
      generatedAt: new Date().toISOString(),
      runtime: {
        node: process.version,
        pid: process.pid,
        environment: process.env.APP_ENV || process.env.NODE_ENV || 'development',
      },
      health: await this.manager.health(),
      statistics: this.manager.stats(),
      capabilities: storeCapabilities(this.manager.store),
      configuration: this.manager.diagnostics().configuration,
      secretPolicy: this.manager.secretDiagnostics({
        production: this.manager.config.production,
        strict: this.manager.config.profile === 'strict',
      }),
      flightRecorder: this.manager.flightRecorder?.snapshot?.({ limit: this.options.flightRecorderLimit || 100 }) || null,
    };
  }

  async explain() {
    const snapshot = await this.snapshot();
    const recommendations = [];
    if (!snapshot.capabilities.atomicCompareAndSwap && this.manager.conflict !== 'last-write-wins') {
      recommendations.push({ severity: 'error', code: 'atomic_cas_missing', message: 'Selected conflict policy requires atomic compare-and-swap.' });
    }
    if (this.manager.config.production && this.manager.config.token.writeVersion < 3) {
      recommendations.push({ severity: 'warning', code: 'token_v3_disabled', message: 'Enable token envelope v3 for cryptographic expiry and audience binding.' });
    }
    if (this.manager.config.production && !this.manager.config.revocation.enabled) {
      recommendations.push({ severity: 'warning', code: 'revocation_disabled', message: 'Enable revocation epochs for immediate user and tenant logout.' });
    }
    return { ...snapshot, recommendations, ok: snapshot.health.ok && !recommendations.some((item) => item.severity === 'error') };
  }
}

export default SessionDiagnostics;
