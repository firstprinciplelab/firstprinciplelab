"use strict";

const defaultConfig = require('../config/phone.cjs');
const { Phone } = require('./Phone.cjs');
const { PhoneManager } = require('./PhoneManager.cjs');
const { PhoneFacade } = require('./PhoneFacade.cjs');
const { PhoneDoctorCommand } = require('./console/PhoneDoctorCommand.cjs');
const { PhoneProvidersCommand } = require('./console/PhoneProvidersCommand.cjs');
const { deepMerge } = require('./support/utilities.cjs');

class PhoneServiceProvider {
  static dependencies = ['app'];
  static priority = 30;

  constructor(app) { this.app = app; this.manager = null; }

  register() {
    const configService = safeResolve(this.app, 'config');
    const configured = configService?.get?.('phone') || configService?.get?.('services.phone') || {};
    const phoneConfig = deepMerge(defaultConfig, configured);
    const redis = safeResolve(this.app, 'redis');
    if (redis && phoneConfig.idempotency?.driver === 'redis' && !phoneConfig.idempotency.client && !phoneConfig.idempotency.redisClient) {
      phoneConfig.idempotency.client = redis;
    }
    const options = deepMerge(phoneConfig, {
      logger: safeResolve(this.app, 'logger'),
      events: safeResolve(this.app, 'events'),
      queueStore: safeResolve(this.app, 'phone.queue.store'),
      rateLimitStore: safeResolve(this.app, 'phone.rate-limit.store'),
      idempotencyStore: safeResolve(this.app, 'phone.idempotency.store'),
      receiptStore: safeResolve(this.app, 'phone.receipts.store'),
      verificationRepository: safeResolve(this.app, 'phone.verification.repository'),
      inboundStore: safeResolve(this.app, 'phone.inbound.store'),
      keywordRouter: safeResolve(this.app, 'phone.inbound.router'),
      outboxStore: safeResolve(this.app, 'phone.outbox.store'),
    });
    bindSingleton(this.app, 'phone.manager', () => this.manager ||= new PhoneManager(options));
    bindSingleton(this.app, 'phone', () => new Phone(safeResolve(this.app, 'phone.manager')));
    bindSingleton(this.app, 'phone.queue', () => safeResolve(this.app, 'phone.manager').queueManager);
    bindSingleton(this.app, 'phone.receipts', () => safeResolve(this.app, 'phone.manager').receipts);
    bindSingleton(this.app, 'phone.inbound', () => safeResolve(this.app, 'phone.manager').inbound);
    bindSingleton(this.app, 'phone.outbox', () => safeResolve(this.app, 'phone.manager').outbox);
    bindSingleton(this.app, 'phone.verification', () => safeResolve(this.app, 'phone.manager').verification);
    bindSingleton(this.app, 'phone.metrics', () => safeResolve(this.app, 'phone.manager').metrics);
    bindSingleton(this.app, 'phone.health', () => safeResolve(this.app, 'phone.manager').healthManager);
    PhoneFacade.setApplication(this.app);
    if (typeof this.app.phone !== 'function') Object.defineProperty(this.app, 'phone', { configurable: true, value: () => safeResolve(this.app, 'phone') });
    tag(this.app, PhoneDoctorCommand, 'console.command');
    tag(this.app, PhoneProvidersCommand, 'console.command');
  }

  async boot() {
    const manager = safeResolve(this.app, 'phone.manager');
    if (manager?.config?.queue?.autoStart) manager.startWorker();
  }

  async tearDown() { await safeResolve(this.app, 'phone.manager')?.close?.(); }
  async close() { return this.tearDown(); }
}

function safeResolve(app, key) { try { return app?.resolve?.(key) ?? null; } catch { return null; } }
function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, { singleton: true });
  if (app?.container?.singleton) return app.container.singleton(key, factory);
  throw new Error(`RawNode application cannot bind singleton: ${key}`);
}
function tag(app, value, name) {
  try { if (typeof app?.tag === 'function') return app.tag(value, name); } catch {}
  try { if (typeof app?.container?.tag === 'function') return app.container.tag(value, name); } catch {}
}

module.exports = { PhoneServiceProvider, PhoneDoctorCommand, PhoneProvidersCommand };
