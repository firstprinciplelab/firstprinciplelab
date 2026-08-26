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
    this.view = options.view || this.manager?.view || null;
  }

  async doctor() {
    const health = await this.health?.check?.() || { ok: false, status: 'unhealthy', issues: [{ level: 'error', code: 'SDSPA_HEALTH_MISSING' }] };
    const manager = this.manager?.snapshot?.() || null;
    const configuration = this.configuration?.toJSON?.() || this.configuration || null;
    const issues = [...(health.issues || [])];
    if (configuration?.client?.scriptPath !== '/assets/js/rawnode-sdspa.js') issues.push({ level: 'warning', code: 'SDSPA_CLIENT_PATH_NONCANONICAL', message: `Configured client path is '${configuration?.client?.scriptPath || '(missing)'}'.` });
    if (!configuration?.assets?.waitForStyles) issues.push({ level: 'warning', code: 'SDSPA_STYLE_READINESS_DISABLED', message: 'Styles are not awaited before page readiness.' });
    if (configuration?.assets?.allowInlineScripts) issues.push({ level: 'error', code: 'SDSPA_INLINE_SCRIPT_ENABLED', message: 'Inline SDSPA scripts are enabled.' });
    const formats = this.view?.capabilities?.() || {};
    const defaultFormat = String(configuration?.view?.defaultFormat || 'rnv');
    if (formats[defaultFormat] !== true) {
      issues.push({
        level: 'error',
        code: 'SDSPA_DEFAULT_VIEW_FORMAT_UNAVAILABLE',
        message: `Default SDSPA view format '${defaultFormat}' is not available.`,
      });
    }
    if (configuration?.view?.inferFromExtension === false) {
      issues.push({
        level: 'suggestion',
        code: 'SDSPA_VIEW_EXTENSION_INFERENCE_DISABLED',
        message: 'View-extension inference is disabled; Markdown routes must declare format explicitly.',
      });
    }
    return sanitizeObject({
      ok: !issues.some((issue) => issue.level === 'error'),
      checkedAt: new Date().toISOString(),
      status: health.status,
      issues,
      manager,
      metrics: this.metrics?.snapshot?.() || null,
      trace: this.trace?.snapshot?.() || null,
      viewFormats: this.view?.snapshot?.() || { available: formats },
    }, { maxDepth: 32, maxKeys: 20_000, maxArray: 10_000 });
  }

  snapshot() {
    return sanitizeObject({
      manager: this.manager?.snapshot?.() || null,
      configuration: this.configuration?.toJSON?.() || this.configuration || null,
      metrics: this.metrics?.snapshot?.() || null,
      trace: this.trace?.snapshot?.() || null,
      viewFormats: this.view?.snapshot?.() || null,
    }, { maxDepth: 32, maxKeys: 20_000, maxArray: 10_000 });
  }
}

export default SdspaDiagnostics;
