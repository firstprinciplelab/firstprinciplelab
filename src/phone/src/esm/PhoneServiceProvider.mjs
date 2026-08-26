
'use strict';

import { Phone } from './Phone.mjs';
import { PhoneManager } from './PhoneManager.mjs';
import { PHONE_COMMANDS } from './console/commands.mjs';

function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; } }
function configGet(config, key, fallback = undefined) { try { const value = config?.get?.(key); return value === undefined ? fallback : value; } catch { return fallback; } }
function singleton(app, key, factory) { if (typeof app?.singleton === 'function') return app.singleton(key, factory); if (typeof app?.bind === 'function') return app.bind(key, factory, { singleton: true }); throw new Error(`Application cannot bind singleton [${key}]`); }

export class PhoneServiceProvider {
  static dependencies = ['app'];
  static priority = 35;
  constructor(app) { this.app = app; this.manager = null; }

  register() {
    const app = this.app;
    singleton(app, 'phone.manager', () => {
      if (this.manager) return this.manager;
      const config = safeResolve(app, 'config');
      const options = configGet(config, 'phone', {}) || {};
      const logger = safeResolve(app, 'logger');
      const events = safeResolve(app, 'events');
      const redis = safeResolve(app, 'redis');
      const queue = { ...(options.queue || {}) };
      const rateLimit = { ...(options.rateLimit || {}) };
      const idempotency = { ...(options.idempotency || {}) };
      if (redis && queue.driver && String(queue.driver).startsWith('redis') && !queue.client) queue.client = redis;
      if (redis && rateLimit.driver === 'redis' && !rateLimit.redisClient) rateLimit.redisClient = redis;
      if (redis && idempotency.driver === 'redis' && !idempotency.client && !idempotency.redisClient) idempotency.client = redis;
      const idempotencyStore = safeResolve(app, 'phone.idempotency.store');
      this.manager = new PhoneManager({ ...options, queue, rateLimit, idempotency, idempotencyStore, logger: options.logger || logger, externalEvents: events });
      return this.manager;
    });
    singleton(app, 'phone', () => new Phone(safeResolve(app, 'phone.manager')));
    singleton(app, 'phone.queue', () => safeResolve(app, 'phone.manager').queue);
    singleton(app, 'phone.receipts', () => safeResolve(app, 'phone.manager').receipts);
    singleton(app, 'phone.inbound', () => safeResolve(app, 'phone.manager').inbound);
    singleton(app, 'phone.outbox', () => safeResolve(app, 'phone.manager').outbox);
    singleton(app, 'phone.verification', () => safeResolve(app, 'phone.manager').verification);
    singleton(app, 'phone.metrics', () => safeResolve(app, 'phone.manager').metrics);
    singleton(app, 'phone.health', () => safeResolve(app, 'phone.manager').health);
    for (const Command of PHONE_COMMANDS) {
      const key = `console.command.${new Command(app).signature.split(/\s+/)[0]}`;
      singleton(app, key, () => new Command(app));
      try { app?.tag?.(key, 'console.command'); } catch {}
    }
    if (typeof app.phone !== 'function') Object.defineProperty(app, 'phone', { configurable: true, value: () => safeResolve(app, 'phone') });
  }

  async boot() {
    const manager = safeResolve(this.app, 'phone.manager');
    const queueConfig = manager?.configuration?.get?.('queue', {});
    if (queueConfig?.autoStart === true && manager.queue.enabled) {
      const worker = manager.createWorker(queueConfig); await worker.start();
    }
  }
  async tearDown() { await this.manager?.close?.(); }
}

export default PhoneServiceProvider;
