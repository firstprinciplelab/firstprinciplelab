'use strict';

import { performance } from 'node:perf_hooks';
import { PaymentManager } from '../PaymentManager.mjs';
import { FakePaymentProvider } from '../providers/fake/FakePaymentProvider.mjs';

class PaymentCommand {
  constructor(app) { this.app = app; }
  manager() { return resolveManager(this.app); }
  emit(value, options = {}) { return output(value, options); }
}

export class PaymentDoctorCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:doctor'; this.description = 'Inspect payment providers, durable stores, policy, queue, and health.'; }
  async handle(options = {}) { return this.emit(await this.manager().doctor(), options); }
}

export class PaymentHealthCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:health'; this.description = 'Run provider, store, queue, circuit, bulkhead, and ledger health checks.'; }
  async handle(options = {}) { return this.emit(await this.manager().health(), options); }
}

export class PaymentProvidersCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:providers'; this.description = 'List registered payment providers, capabilities, and health.'; }
  async handle(options = {}) {
    const manager = this.manager();
    return this.emit({ providers: manager.registry.list(), health: await manager.registry.health() }, options);
  }
}

export class PaymentMetricsCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:metrics'; this.description = 'Print payment metrics in JSON or Prometheus format.'; }
  async handle(options = {}) {
    const manager = this.manager();
    const value = options.prometheus === true ? manager.prometheus() : manager.metrics.snapshot();
    return this.emit(value, options);
  }
}

export class PaymentReportCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:report'; this.description = 'Summarize payment outcomes, providers, operations, statuses, and currencies.'; }
  async handle(options = {}) { return this.emit(await this.manager().reports.summary(options), options); }
}

export class PaymentAttemptsCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:attempts {operationId?}'; this.description = 'Inspect provider attempts without exposing sensitive payloads.'; }
  async handle(operationId = null, options = {}) {
    return this.emit(await this.manager().reports.attempts({ ...options, operationId: operationId || options.operationId }), options);
  }
}

export class PaymentLedgerVerifyCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:ledger:verify'; this.description = 'Verify the tamper-evident payment ledger hash chain.'; }
  async handle(options = {}) { return this.emit(await this.manager().ledger.verify(options), options); }
}

export class PaymentOutboxFlushCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:outbox:flush {limit?}'; this.description = 'Retry pending payment outbox events.'; }
  async handle(limit = 100, options = {}) { return this.emit(await this.manager().flushOutbox(Number(limit) || 100), options); }
}

export class PaymentWebhooksFailedCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:webhooks:failed'; this.description = 'List failed payment webhook inbox records.'; }
  async handle(options = {}) {
    return this.emit(await this.manager().webhookInbox.list({ status: 'failed', limit: Number(options.limit) || 100 }), options);
  }
}

export class PaymentWebhookReplayCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:webhooks:replay {provider} {eventId}'; this.description = 'Replay one verified webhook inbox event.'; }
  async handle(provider, eventId, options = {}) {
    if (!provider || !eventId) throw new Error('payment:webhooks:replay requires provider and eventId.');
    return this.emit(await this.manager().webhooks.replay(provider, eventId, options), options);
  }
}

export class PaymentReconcileCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:reconcile {provider?}'; this.description = 'Compare local payment state with provider state and emit mismatch events.'; }
  async handle(provider = null, options = {}) {
    return this.emit(await this.manager().reconciliation.reconcile({ ...options, provider: provider || options.provider }), options);
  }
}

export class PaymentBenchCommand extends PaymentCommand {
  constructor(app) { super(app); this.signature = 'payment:bench {iterations?}'; this.description = 'Benchmark orchestration overhead against the isolated fake provider.'; }
  async handle(iterations = 1_000, options = {}) {
    const count = Math.max(1, Number(iterations || options.iterations || 1_000));
    const provider = new FakePaymentProvider();
    const manager = new PaymentManager({
      profile: 'strict',
      default: 'fake',
      providers: { fake: { enabled: true } },
      events: { persistOutbox: false },
      outbox: { enabled: false, autoStart: false },
    }, { providers: { fake: provider }, startOutbox: false });
    try {
      const started = performance.now();
      for (let index = 0; index < count; index++) {
        await manager.execute('payments.create', 'fake', { amount: 100, currency: 'USD' }, {
          idempotencyKey: `payment-bench-${index}`,
        });
      }
      const durationMs = performance.now() - started;
      return this.emit({
        iterations: count,
        durationMs,
        operationsPerSecond: Math.round(count / durationMs * 1_000),
        providerEffects: provider.count('payments.create'),
        note: 'Measures RawNode payment orchestration, not external provider network latency.',
      }, options);
    } finally {
      await manager.close({ force: true, flushOutbox: false });
    }
  }
}

export const PAYMENT_COMMANDS = Object.freeze([
  PaymentDoctorCommand,
  PaymentHealthCommand,
  PaymentProvidersCommand,
  PaymentMetricsCommand,
  PaymentReportCommand,
  PaymentAttemptsCommand,
  PaymentLedgerVerifyCommand,
  PaymentOutboxFlushCommand,
  PaymentWebhooksFailedCommand,
  PaymentWebhookReplayCommand,
  PaymentReconcileCommand,
  PaymentBenchCommand,
]);

function resolveManager(app) {
  if (app?.execute && app?.registry) return app;
  if (typeof app?.resolve === 'function') {
    const manager = app.resolve('payment.manager') || app.resolve('payment');
    if (manager) return manager;
  }
  throw new Error('Payment manager is not available.');
}

function output(value, options = {}) {
  if (options.returnValue === true) return value;
  if (typeof value === 'string') process.stdout.write(value.endsWith('\n') ? value : `${value}\n`);
  else process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  return value;
}
