'use strict';

import { sanitizeObject } from '../support.js';

export class SdspaDiagnostics {
  constructor(options = {}) {
    this.app = options.app || null;
    this.manager = options.manager || null;
    this.configuration = options.configuration || null;
    this.health = options.health || null;
    this.metrics = options.metrics || null;
    this.trace = options.trace || null;
  }

  async doctor() {
    const health = await this.health?.check?.() || { ok: false, status: 'unhealthy', issues: [{ level: 'error', code: 'SDSPA_HEALTH_MISSING' }] };
    const manager = this.manager?.snapshot?.() || null;
    const configuration = this.configuration?.toJSON?.() || this.configuration || null;
    const issues = [...(health.issues || [])];
    if (configuration?.client?.scriptPath !== '/assets/js/rawnode-sdspa.js') issues.push({ level: 'warning', code: 'SDSPA_CLIENT_PATH_NONCANONICAL', message: `Configured client path is '${configuration?.client?.scriptPath || '(missing)'}'.` });
    if (!configuration?.assets?.waitForStyles) issues.push({ level: 'warning', code: 'SDSPA_STYLE_READINESS_DISABLED', message: 'Styles are not awaited before page readiness.' });
    if (configuration?.assets?.allowInlineScripts) issues.push({ level: 'error', code: 'SDSPA_INLINE_SCRIPT_ENABLED', message: 'Inline SDSPA scripts are enabled.' });
    return sanitizeObject({
      ok: !issues.some((issue) => issue.level === 'error'),
      checkedAt: new Date().toISOString(),
      status: health.status,
      issues,
      manager,
      metrics: this.metrics?.snapshot?.() || null,
      trace: this.trace?.snapshot?.() || null,
    }, { maxDepth: 32, maxKeys: 20_000, maxArray: 10_000 });
  }

  snapshot() {
    return sanitizeObject({
      manager: this.manager?.snapshot?.() || null,
      configuration: this.configuration?.toJSON?.() || this.configuration || null,
      metrics: this.metrics?.snapshot?.() || null,
      trace: this.trace?.snapshot?.() || null,
    }, { maxDepth: 32, maxKeys: 20_000, maxArray: 10_000 });
  }
}

export default SdspaDiagnostics;
