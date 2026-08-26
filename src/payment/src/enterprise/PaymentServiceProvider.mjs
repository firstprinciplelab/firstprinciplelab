'use strict';

import { PaymentManager } from './PaymentManager.mjs';
import { PAYMENT_COMMANDS } from './console/commands.mjs';

const COMMAND_TAG = 'console.command';

/** RawNode framework integration for the enterprise payment runtime. */
export class PaymentServiceProvider {
  static dependencies = ['app'];
  static priority = 25;

  constructor(app) {
    this.app = app;
    this.manager = null;
    this.commands = [];
    this.queueWorker = null;
    this.queueAbortController = null;
  }

  register() {
    const app = this.app;
    bindSingleton(app, 'payment.manager', () => {
      if (this.manager) return this.manager;
      const config = resolvePaymentConfig(app);
      this.manager = new PaymentManager(config, {
        logger: safeResolve(app, 'logger'),
        events: safeResolve(app, 'events'),
        redis: safeResolve(app, 'redis'),
        database: safeResolve(app, 'db') || safeResolve(app, 'database') || safeResolve(app, 'rawmongo'),
        auditSink: safeResolve(app, 'audit') || safeResolve(app, 'audit.sink'),
        nodeId: process.env.NODE_ID,
        resolveWebhookTenant: safeResolve(app, 'payment.webhook.tenantResolver'),
      });
      return this.manager;
    });

    bindAlias(app, 'payment', 'payment.manager');
    bindSubsystem(app, 'payment.providers', (manager) => manager.registry);
    bindSubsystem(app, 'payment.transport', (manager) => manager.transport);
    bindSubsystem(app, 'payment.store', (manager) => manager.paymentStore);
    bindSubsystem(app, 'payment.attempts', (manager) => manager.attemptStore);
    bindSubsystem(app, 'payment.ledger', (manager) => manager.ledger);
    bindSubsystem(app, 'payment.idempotency', (manager) => manager.idempotency);
    bindSubsystem(app, 'payment.webhooks', (manager) => manager.webhooks);
    bindSubsystem(app, 'payment.webhook.controller', (manager) => manager.webhookController);
    bindSubsystem(app, 'payment.queue', (manager) => manager.queue);
    bindSubsystem(app, 'payment.events', (manager) => manager.events);
    bindSubsystem(app, 'payment.outbox', (manager) => manager.outbox);
    bindSubsystem(app, 'payment.outbox.dispatcher', (manager) => manager.outboxDispatcher);
    bindSubsystem(app, 'payment.metrics', (manager) => manager.metrics);
    bindSubsystem(app, 'payment.audit', (manager) => manager.audit);
    bindSubsystem(app, 'payment.health', (manager) => manager.healthService);
    bindSubsystem(app, 'payment.reports', (manager) => manager.reports);
    bindSubsystem(app, 'payment.reconciliation', (manager) => manager.reconciliation);
    bindSubsystem(app, 'payment.exchange', (manager) => manager.exchange);

    for (const Command of PAYMENT_COMMANDS) {
      const probe = new Command(app);
      const commandName = probe.signature.split(/\s+/)[0];
      const key = `payment.command.${commandName}`;
      bindSingleton(app, key, () => new Command(app));
      tag(app, key, COMMAND_TAG);
      this.commands.push(key);
    }
  }

  async boot() {
    const manager = resolve(this.app, 'payment.manager');
    const router = safeResolve(this.app, 'router');
    if (manager.configuration.get('webhooks.enabled') && router && typeof router.post === 'function') {
      manager.webhookController.register(router, manager.configuration.get('webhooks.path'));
    }

    const queueConfig = manager.configuration.get('queue', {});
    if (queueConfig.worker === true && typeof manager.queue?.work === 'function') {
      this.queueAbortController = new AbortController();
      this.queueWorker = manager.queue.work(
        (message) => manager.handleQueuedMessage(message),
        { signal: this.queueAbortController.signal },
      ).catch((error) => {
        if (!this.queueAbortController?.signal.aborted) {
          manager.logger?.error?.('Payment queue worker stopped unexpectedly.', {
            error: error?.message || String(error),
          });
        }
      });
    }

    return manager.doctor();
  }

  async terminate() {
    this.queueAbortController?.abort(new Error('Payment service provider is terminating.'));
    const manager = this.manager || safeResolve(this.app, 'payment.manager');
    await manager?.close?.({ timeoutMs: 30_000, force: true });
    await this.queueWorker?.catch?.(() => {});
    this.queueWorker = null;
    this.queueAbortController = null;
  }
}

function bindSubsystem(app, key, selector) {
  return bindSingleton(app, key, () => selector(resolve(app, 'payment.manager')));
}

function resolvePaymentConfig(app) {
  const repository = safeResolve(app, 'config');
  if (repository?.get) return repository.get('payment') || {};
  return repository?.payment || {};
}

function resolve(app, key) {
  const value = app?.resolve?.(key) ?? app?.container?.resolve?.(key);
  if (value === undefined || value === null) {
    throw new Error(`Application binding [${key}] is not available.`);
  }
  return value;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, { singleton: true });
  throw new Error(`Application container cannot bind [${key}].`);
}

function bindAlias(app, alias, target) {
  if (typeof app?.alias === 'function') return app.alias(target, alias);
  if (typeof app?.container?.alias === 'function') return app.container.alias(target, alias);
  return bindSingleton(app, alias, () => resolve(app, target));
}

function tag(app, key, name) {
  try {
    if (typeof app?.tag === 'function') return app.tag(key, name);
    if (typeof app?.container?.tag === 'function') return app.container.tag(key, name);
  } catch {}
  return null;
}

export default PaymentServiceProvider;
