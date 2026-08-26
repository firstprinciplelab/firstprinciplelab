'use strict';

class TenantMailContext {
  constructor(mailer, tenant, options = {}) {
    this.mailer = mailer;
    this.tenant = String(tenant || 'default');
    this.options = options || {};
  }

  send(message, cfg = {}) {
    return this.mailer.send(message, this._cfg(cfg));
  }

  queue(message, cfg = {}) {
    if (typeof this.mailer.queue === 'function') return this.mailer.queue(message, this._cfg(cfg));
    return this.send(message, { ...cfg, queue: true });
  }

  route(fn) {
    if (typeof this.mailer.route === 'function') this.mailer.route(fn);
    return this;
  }

  _cfg(cfg) {
    const out = { ...(this.options.defaults || {}), ...(cfg || {}) };
    out.tenant = out.tenant || this.tenant;
    out.meta = { ...(out.meta || {}), tenant: out.tenant };
    return out;
  }
}

function withTenancy(mailer, options = {}) {
  if (!mailer || typeof mailer !== 'object') return mailer;
  if (typeof mailer.tenant !== 'function') {
    Object.defineProperty(mailer, 'tenant', {
      configurable: true,
      enumerable: false,
      value(name, cfg = {}) {
        return new TenantMailContext(this, name, { ...options, defaults: cfg });
      },
    });
  }
  return mailer;
}

module.exports = {
  TenantMailContext,
  withTenancy,
};
