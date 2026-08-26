'use strict';

// tests/integration/PaymentServiceProvider.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import ServiceContainer from '#foundation/ServiceContainer.js';
import PaymentServiceProvider, {
  PaymentServiceProviderConfigurationError,
} from '#providers/PaymentServiceProvider.js';

class TestRouter {
  constructor() {
    this.routes = [];
    this.current = null;
  }

  has(method, path) {
    return this.routes.some((route) => route.method === method && route.path === path);
  }

  post(path, handler) {
    const route = {
      method: 'POST',
      path,
      handler,
      name: null,
      withoutSession: false,
      raw: false,
      meta: {},
    };
    this.routes.push(route);
    this.current = route;
    return this;
  }

  name(value) { this.current.name = value; return this; }
  withoutSession() { this.current.withoutSession = true; return this; }
  raw() { this.current.raw = true; return this; }
  meta(value) { Object.assign(this.current.meta, value); return this; }
}

class TestReadinessRegistry {
  constructor() { this.checks = new Map(); }
  register(name, check, options = {}) { this.checks.set(name, { check, options }); return this; }
  unregister(name) { return this.checks.delete(name); }
}

class TestApplication {
  constructor(paymentConfig, options = {}) {
    this.container = new ServiceContainer({ profile: 'v1' });
    this.nodeId = 'payment-provider-test';
    this.container.instance('app', this);
    this.container.instance('config', {
      get: (key, fallback) => key === 'payment' ? paymentConfig : fallback,
    });
    this.container.instance('logger', {
      debug() {},
      info() {},
      warn() {},
      error() {},
    });
    this.container.instance('events', new EventEmitter());
    this.container.instance('router', options.router || new TestRouter());
    this.container.instance('app.readiness', options.readiness || new TestReadinessRegistry());
  }

  singleton(...args) { return this.container.singleton(...args); }
  instance(...args) { return this.container.instance(...args); }
  alias(...args) { return this.container.alias(...args); }
  tag(...args) { return this.container.tag(...args); }
  resolve(...args) { return this.container.resolve(...args); }
  bound(key) { return this.container.has(key); }

  tryResolve(key, fallback = null) {
    try {
      return this.container.has(key) ? this.container.resolve(key) : fallback;
    } catch {
      return fallback;
    }
  }
}

function sandboxConfig(overrides = {}) {
  return {
    profile: 'v1',
    environment: 'sandbox',
    default: 'fake',
    providers: {
      stripe: { enabled: false },
      fake: { enabled: true },
    },
    queue: { driver: 'memory', worker: false },
    stores: {
      payment: 'memory',
      ledger: 'memory',
      idempotency: 'memory',
      webhooks: 'memory',
      outbox: 'memory',
    },
    webhooks: {
      enabled: true,
      path: '/webhooks/payment/:provider',
      processAsync: false,
    },
    outbox: { enabled: false, autoStart: false },
    framework: {
      enabled: true,
      eager: true,
      failFast: true,
      strictConfig: true,
      healthCheckOnBoot: true,
      startQueueWorker: false,
      startOutbox: false,
      registerRoutes: true,
      registerCommands: true,
      registerReadiness: true,
      registerAppHelpers: true,
      bindingCollision: 'error',
      routeCollision: 'error',
    },
    ...overrides,
  };
}

test('registers canonical manager, aliases, subsystems, commands, and app helpers', async () => {
  const app = new TestApplication(sandboxConfig());
  const provider = new PaymentServiceProvider(app);

  provider.register();

  assert.equal(app.resolve('payment'), app.resolve('payment.manager'));
  assert.equal(app.resolve('payments'), app.resolve('payment.manager'));
  assert.equal(app.resolve('pay'), app.resolve('payment.manager'));
  assert.equal(app.resolve('payment.providers'), app.resolve('payment.manager').registry);
  assert.equal(typeof app.resolve('payment.execute'), 'function');
  assert.equal(typeof app.resolve('payment.doctor'), 'function');
  assert.equal(typeof app.payment, 'function');
  assert.equal(typeof app.pay, 'function');
  assert.equal(typeof app.paymentHealth, 'function');
  assert.ok(app.container.keysTagged('console.command').some((key) => String(key).startsWith('command.payment.')));

  await provider.teardown();
});

test('boots raw webhook route, readiness probes, and preserves legacy return values', async () => {
  const app = new TestApplication(sandboxConfig());
  const provider = new PaymentServiceProvider(app);
  provider.register();
  await provider.boot();

  const manager = app.resolve('payment.manager');
  const raw = await manager.processPayment('fake', { amount: 1_250, currency: 'usd' });

  assert.equal(raw.amount, 1_250);
  assert.equal(raw.currency, 'usd');

  const normalized = await app.payment('fake')
    .charge(2_500, 'usd')
    .idempotencyKey('provider-test-1')
    .execute();

  assert.equal(normalized.amount, 2_500);
  assert.equal(normalized.currency, 'USD');
  assert.equal(normalized.provider, 'fake');

  const router = app.resolve('router');
  assert.equal(router.routes.length, 1);
  assert.equal(router.routes[0].path, '/webhooks/payment/:provider');
  assert.equal(router.routes[0].raw, true);
  assert.equal(router.routes[0].withoutSession, true);
  assert.equal(router.routes[0].name, 'payment.webhooks.receive');
  assert.equal(router.routes[0].meta.securitySensitive, true);

  const readiness = app.resolve('app.readiness');
  assert.ok(readiness.checks.has('payment'));
  assert.ok(readiness.checks.has('payment-runtime'));
  assert.equal((await readiness.checks.get('payment').check()).ok, true);

  await provider.teardown();
  assert.equal(manager.closed, true);
  assert.equal(readiness.checks.size, 0);
});

test('rejects memory-backed financial stores in production profile', () => {
  const app = new TestApplication(sandboxConfig({
    profile: 'production',
    environment: 'production',
    providers: {
      stripe: { enabled: false },
      fake: { enabled: true },
    },
    framework: {
      enabled: true,
      failFast: true,
      strictConfig: true,
      allowMemoryStores: false,
      registerRoutes: false,
      registerReadiness: false,
    },
  }));

  const provider = new PaymentServiceProvider(app);
  assert.throws(
    () => provider.register(),
    (error) => error instanceof PaymentServiceProviderConfigurationError
      && error.code === 'PAYMENT_POLICY_VALIDATION_FAILED',
  );
});

test('rejects webhook route collisions when configured to fail closed', async () => {
  const router = new TestRouter();
  router.post('/webhooks/payment/:provider', async () => {});

  const app = new TestApplication(sandboxConfig(), { router });
  const provider = new PaymentServiceProvider(app);
  provider.register();

  await assert.rejects(
    () => provider.boot(),
    (error) => error instanceof PaymentServiceProviderConfigurationError
      && error.code === 'PAYMENT_WEBHOOK_ROUTE_COLLISION',
  );

  await provider.teardown();
});

test('fails registration when payment is required but disabled', () => {
  const app = new TestApplication(sandboxConfig({
    framework: {
      enabled: false,
      required: true,
      strictConfig: true,
      failFast: true,
    },
  }));

  const provider = new PaymentServiceProvider(app);
  assert.throws(
    () => provider.register(),
    (error) => error instanceof PaymentServiceProviderConfigurationError
      && error.code === 'PAYMENT_REQUIRED_BUT_DISABLED',
  );
});