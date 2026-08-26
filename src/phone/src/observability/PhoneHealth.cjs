"use strict";

class PhoneHealth {
  constructor(manager) { this.manager = manager; }

  async check(options = {}) {
    const providers = {};
    let healthy = true;
    for (const [name, provider] of this.manager.providers) {
      try { providers[name] = await provider.health?.(options) || { provider: name, healthy: true }; }
      catch (error) { healthy = false; providers[name] = { provider: name, healthy: false, error: { code: error.code || null, message: error.message } }; }
      if (providers[name].healthy === false) healthy = false;
    }
    const configuredDefault = this.manager.providers.has(this.manager.router.defaultProvider);
    if (!configuredDefault) healthy = false;
    return {
      healthy,
      profile: this.manager.profile.name,
      defaultProvider: this.manager.router.defaultProvider,
      configuredDefault,
      providers,
      circuits: Object.fromEntries(Array.from(this.manager.circuits, ([name, circuit]) => [name, circuit.snapshot()])),
      bulkheads: Object.fromEntries(Array.from(this.manager.bulkheads, ([name, bulkhead]) => [name, bulkhead.snapshot()])),
      queue: this.manager.worker?.snapshot?.() || this.manager.queueManager?.snapshot?.() || null,
      rateLimiter: this.manager.rateLimiter?.snapshot?.() || null,
      idempotency: this.manager.idempotency?.snapshot?.() || null,
      receipts: this.manager.receipts?.snapshot?.() || null,
      verification: this.manager.verification?.snapshot?.() || null,
      inbound: this.manager.inbound?.snapshot?.() || null,
      outbox: this.manager.outbox?.snapshot?.() || null,
      at: Date.now(),
    };
  }

  async doctor() {
    const health = await this.check();
    const errors = [];
    const warnings = [];
    if (!health.configuredDefault) errors.push(`Default provider is not configured: ${health.defaultProvider}`);
    if (this.manager.profile.durableSchedulingRequired && !this.manager.hasExternalQueueStore) warnings.push('Production profile uses an in-memory queue unless queueStore is injected; scheduled messages will not survive a process restart.');
    if (this.manager.configuration.get('webhooks.requireSignature') !== true && this.manager.profile.name === 'production') errors.push('Webhook signatures must be required in production profile.');
    if (!this.manager.configuration.get('verification.secret') && this.manager.profile.name === 'production') warnings.push('Verification secret was not configured; an ephemeral process-local secret is being used.');
    return { ok: errors.length === 0, errors, warnings, health };
  }
}

module.exports = { PhoneHealth };
