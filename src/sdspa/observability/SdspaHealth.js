'use strict';

export class SdspaHealth {
  constructor(options = {}) {
    this.manager = options.manager || null;
    this.manifest = options.manifest || this.manager?.manifest || null;
    this.metrics = options.metrics || this.manager?.metrics || null;
    this.configuration = options.configuration || null;
    this.view = options.view || this.manager?.view || null;
    this.config = this.configuration?.value || options.config || this.manager?.config?.() || {};
  }

  async check() {
    const issues = [];
    if (!this.manager) issues.push({ level: 'error', code: 'SDSPA_MANAGER_MISSING', message: 'Canonical SDSPA manager is not registered.' });
    if (!this.manifest) issues.push({ level: 'error', code: 'SDSPA_MANIFEST_MISSING', message: 'SDSPA manifest is not registered.' });
    if (!this.config?.client?.scriptPath) issues.push({ level: 'error', code: 'SDSPA_CLIENT_SCRIPT_MISSING', message: 'SDSPA client script path is not configured.' });
    if (!String(this.config?.target || '#app').trim()) issues.push({ level: 'error', code: 'SDSPA_TARGET_MISSING', message: 'SDSPA page target is not configured.' });
    const formats = this.view?.capabilities?.() || {};
    const defaultFormat = String(this.config?.view?.defaultFormat || 'rnv');
    if (formats[defaultFormat] !== true) {
      issues.push({
        level: 'error',
        code: 'SDSPA_DEFAULT_VIEW_FORMAT_UNAVAILABLE',
        message: `Default SDSPA view format '${defaultFormat}' cannot be rendered by the registered RawNode View service.`,
      });
    }
    for (const format of this.config?.view?.allowedFormats || []) {
      if (formats[format] === false) {
        issues.push({
          level: 'warning',
          code: 'SDSPA_VIEW_FORMAT_CAPABILITY_UNAVAILABLE',
          message: `Enabled SDSPA view format '${format}' is unavailable in the registered RawNode View service.`,
        });
      }
    }
    if (this.manager?.closed) issues.push({ level: 'warning', code: 'SDSPA_MANAGER_CLOSED', message: 'SDSPA manager is closed.' });
    const status = this.config.enabled === false ? 'disabled' : issues.some((issue) => issue.level === 'error') ? 'unhealthy' : issues.length ? 'degraded' : 'ready';
    return {
      status,
      ok: status === 'ready' || status === 'disabled' || status === 'degraded',
      checkedAt: new Date().toISOString(),
      issues,
      manifest: this.manifest?.snapshot?.() || null,
      metrics: this.metrics?.snapshot?.() || null,
      manager: this.manager ? { enabled: this.manager.isEnabled?.(), closed: this.manager.closed === true, lastError: this.manager.lastError || null } : null,
      viewFormats: this.view?.snapshot?.() || { available: formats },
    };
  }
}
export default SdspaHealth;
