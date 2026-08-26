'use strict';

function createProviderBridge({ name, modulePath, exportName, required = [] }) {
  return class ProviderBridge {
    constructor(config = {}, logger = null) {
      for (const field of required) if (config[field] == null || config[field] === '') throw new Error(`${name} configuration requires ${required.join(', ')}`);
      this.name = name; this.config = config; this.logger = logger; this._providerPromise = null;
      Object.assign(this, config);
    }
    _provider() {
      if (!this._providerPromise) this._providerPromise = import(modulePath).then((mod) => new mod[exportName](this.config, { logger: this.logger }));
      return this._providerPromise;
    }
    async sendSMS(to, message, options = {}) { const provider = await this._provider(); return provider.sendSMS(to, message, options); }
    async health() { return (await this._provider()).health(); }
    async verifyWebhook(request) { return (await this._provider()).verifyWebhook(request); }
    async parseWebhook(request) { return (await this._provider()).parseWebhook(request); }
    async close() { if (this._providerPromise) return (await this._providerPromise).close?.(); }
  };
}

module.exports = createProviderBridge;
