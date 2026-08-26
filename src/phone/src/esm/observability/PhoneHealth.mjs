
'use strict';

export class PhoneHealth {
  constructor(manager) { this.manager = manager; }
  async check(options = {}) {
    const providers = [];
    for (const name of this.manager.registry.names()) {
      const provider = this.manager.registry.get(name);
      try {
        const status = options.probe === true ? await provider.health({ probe: true }) : { provider: name, configured: true, capabilities: [...(provider.capabilities?.() || [])] };
        providers.push({ name, ok: status?.ok !== false, ...status });
      } catch (error) { providers.push({ name, ok: false, error: { code: error?.code, message: error?.message } }); }
    }
    const defaultReady = providers.some((entry) => entry.name === this.manager.router.defaultProvider && entry.ok);
    return {
      ok: defaultReady && !this.manager.closed,
      profile: this.manager.profile.name,
      closed: this.manager.closed,
      providers,
      queue: this.manager.queue?.snapshot?.() || null,
      rateLimiter: this.manager.rateLimiter.snapshot(),
      idempotency: this.manager.idempotency.snapshot(),
      circuits: this.manager.circuitBreaker.snapshot(),
      bulkheads: this.manager.bulkhead.snapshot(),
      receipts: this.manager.receipts?.snapshot?.() || null,
      inbound: this.manager.inbound?.snapshot?.() || null,
      outbox: this.manager.outbox?.snapshot?.() || null,
      verification: this.manager.verification?.snapshot?.() || null,
      policies: this.manager.policy?.snapshot?.() || null,
    };
  }
}

export default PhoneHealth;
