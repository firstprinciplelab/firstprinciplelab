import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PhoneServiceProvider,
  RawMongoVerificationStore,
  normalizePhoneSettings,
} from '../../../src/foundation/providers/PhoneServiceProvider.js';
import { FakeProvider } from '#phone';

class Container {
  constructor() {
    this.bindings = new Map();
    this.instances = new Map();
    this.tags = new Map();
  }
  has(key) { return this.instances.has(key) || this.bindings.has(key); }
  instance(key, value) { this.instances.set(key, value); return value; }
  singleton(key, factory) { this.bindings.set(key, { factory, singleton: true }); return this; }
  bind(key, factory) { this.bindings.set(key, { factory, singleton: false }); return this; }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    const entry = this.bindings.get(key);
    if (!entry) throw new Error(`Unbound: ${key}`);
    const value = typeof entry.factory === 'function' ? entry.factory(this) : entry.factory;
    if (entry.singleton) this.instances.set(key, value);
    return value;
  }
  tag(key, tag) {
    const list = this.tags.get(tag) || [];
    list.push(key);
    this.tags.set(tag, list);
  }
  tagged(tag) { return (this.tags.get(tag) || []).map((key) => this.resolve(key)); }
}

class App {
  constructor(config = {}) {
    this.container = new Container();
    this.environment = 'development';
    this.rootPath = process.cwd();
    this._config = config;
    this.instance('app', this);
    this.instance('config', {
      get: (path, fallback) => {
        const parts = String(path).split('.');
        let current = this._config;
        for (const part of parts) {
          if (current == null || !(part in Object(current))) return fallback;
          current = current[part];
        }
        return current === undefined ? fallback : current;
      },
    });
    this.instance('logger', {
      debug() {}, info() {}, warn() {}, error() {}, log() {},
    });
    this.events = [];
    this.instance('events', {
      dispatch: async (name, payload) => { this.events.push({ name, payload }); },
    });
    this.readiness = new Map();
    this.instance('app.readiness', {
      register: (name, check, meta) => this.readiness.set(name, { check, meta }),
    });
    this.resources = new Map();
    this.instance('runtime.pm', {
      registerResource: (name, resource) => this.resources.set(name, resource),
    });
  }
  singleton(...args) { return this.container.singleton(...args); }
  bind(...args) { return this.container.bind(...args); }
  instance(...args) { return this.container.instance(...args); }
  resolve(key) { return this.container.resolve(key); }
  bound(key) { return this.container.has(key); }
  tag(key, name) { return this.container.tag(key, name); }
  tagged(name) { return this.container.tagged(name); }
}

function baseConfig(overrides = {}) {
  return {
    phone: {
      profile: 'v1',
      defaultProvider: 'log',
      providers: { log: {} },
      foundation: {
        enabled: true,
        failFast: true,
        healthCheckOnBoot: true,
        healthProbeOnBoot: false,
        bootSummary: false,
        registerCommands: true,
        registerReadiness: true,
        registerRuntimeResource: true,
      },
      ...overrides,
    },
  };
}

test('registers, boots, sends, exposes helpers, health, commands and closes', async () => {
  const app = new App(baseConfig());
  const provider = new PhoneServiceProvider(app);
  provider.register();

  assert.equal(app.bound('phone'), true);
  assert.equal(app.bound('phone.manager'), true);
  assert.equal(app.bound('phone.runtime'), true);
  assert.equal(typeof app.phone, 'function');
  assert.equal(typeof app.phoneHealth, 'function');

  await provider.boot();

  const phone = app.resolve('phone');
  const raw = await phone.sendSMS({ to: '+15551234567', message: 'provider integration smoke test' });
  assert.equal(raw.status, 'logged');
  const detailed = await phone.sendDetailed({ to: '+15551234567', message: 'provider integration detail test' });
  assert.equal(detailed.provider, 'log');
  assert.equal(detailed.status, 'accepted');

  const health = await app.resolve('phone.health.check')();
  assert.equal(health.ok, true);
  assert.equal(app.readiness.has('phone'), true);
  assert.equal(app.resources.has('phone'), true);

  const commands = app.tagged('console.command');
  assert.equal(commands.length, 4);

  const diagnostics = app.resolve('phone.diagnostics')();
  assert.equal(diagnostics.enabled, true);
  assert.equal(diagnostics.initialized, true);

  await provider.teardown();
  assert.equal(provider.runtime.state, 'closed');
  assert.ok(app.events.some((entry) => entry.name === 'phone:provider:ready'));
  assert.ok(app.events.some((entry) => entry.name === 'phone:provider:closed'));
});

test('supports disabled mode without instantiating the manager', async () => {
  const app = new App(baseConfig({ foundation: { enabled: false, required: false, registerCommands: false, bootSummary: false } }));
  const provider = new PhoneServiceProvider(app);
  provider.register();
  await provider.boot();
  assert.equal(provider.runtime.managerInstance, null);
  const health = await provider.runtime.health();
  assert.equal(health.disabled, true);
  assert.equal(health.ok, true);
  await provider.teardown();
});

test('injects a custom rate-limit store via the correct manager option', async () => {
  const app = new App(baseConfig());
  const store = {
    async acquire() { return { allowed: true, remaining: 100, retryAfterMs: 0 }; },
    async close() {},
  };
  app.instance('phone.rate-limit.store', store);
  const provider = new PhoneServiceProvider(app);
  provider.register();
  const manager = app.resolve('phone.manager');
  assert.equal(manager.rateLimiter.store, store);
  await provider.teardown();
});

test('RawMongo verification store never writes immutable _id during updates', async () => {
  const calls = [];
  const collection = {
    async updateOne(filter, update, options) { calls.push({ filter, update, options }); return { acknowledged: true }; },
    async findOne() { return null; },
    async deleteOne() { return { deletedCount: 1 }; },
  };
  const store = new RawMongoVerificationStore(collection, { fingerprintSecret: 'x'.repeat(32) });
  await store.set('challenge-1', {
    _id: 'mongo-id',
    id: 'challenge-1',
    tenantId: 'tenant-a',
    recipient: '+15551234567',
    createdAt: Date.now(),
  });
  assert.equal('_id' in calls[0].update.$set, false);
  assert.equal(calls[0].update.$set.id, 'challenge-1');
});

test('derives enterprise-safe defaults from a production environment', () => {
  const app = new App({});
  app.environment = 'production';
  const config = app.resolve('config');
  const settings = normalizePhoneSettings(config, app, {
    APP_ENV: 'production',
    APP_KEY: 'k'.repeat(64),
    PHONE_PROVIDER: 'twilio',
    TWILIO_ACCOUNT_SID: 'AC123',
    TWILIO_AUTH_TOKEN: 'secret-token',
    TWILIO_FROM_NUMBER: '+15551234567',
  });
  assert.equal(settings.profile, 'production');
  assert.equal(settings.foundation.failFast, true);
  assert.equal(settings.foundation.strictConfig, true);
  assert.equal(settings.policies.enabled, true);
  assert.equal(settings.receipts.requireVerification, true);
  assert.equal(settings.inbound.requireVerification, true);
  assert.equal(settings.verification.requireSecret, true);
});

test('rejects non-delivery providers in production by default', () => {
  const app = new App({ phone: { defaultProvider: 'log', providers: { log: {} } } });
  app.environment = 'production';
  assert.throws(
    () => new PhoneServiceProvider(app).register(),
    (error) => error?.code === 'PHONE_NON_DELIVERY_PROVIDER_FORBIDDEN',
  );
});

test('discovers tagged custom providers and makes them directly configurable', async () => {
  const app = new App({
    phone: {
      defaultProvider: 'tenant-sms',
      foundation: { healthCheckOnBoot: false, bootSummary: false },
    },
  });
  const custom = new FakeProvider({ name: 'tenant-sms' });
  custom.providerName = 'tenant-sms';
  app.instance('tenant.sms.provider', custom);
  app.tag('tenant.sms.provider', 'phone.provider');

  const provider = new PhoneServiceProvider(app);
  provider.register();
  await provider.boot();
  const result = await app.resolve('phone').sendDetailed({ to: '+15551234567', message: 'custom provider' });
  assert.equal(result.provider, 'tenant-sms');
  assert.equal(custom.sent.length, 1);
  await provider.teardown();
});

test('auto-wires RawMongo-backed enterprise stores', async () => {
  class Collection {
    constructor(name) { this.name = name; this.calls = []; }
    async updateOne(...args) { this.calls.push(['updateOne', ...args]); return { acknowledged: true, upsertedCount: 1 }; }
    async findOne() { return null; }
    async insertOne(value) { this.calls.push(['insertOne', value]); return { acknowledged: true, insertedId: value?._id || 'id' }; }
    async deleteOne() { return { deletedCount: 1 }; }
    async findOneAndUpdate() { return { value: null }; }
    async find() { return { toArray: async () => [] }; }
  }
  const collections = new Map();
  const mongo = {
    collection(name) {
      if (!collections.has(name)) collections.set(name, new Collection(name));
      return collections.get(name);
    },
  };
  const app = new App(baseConfig({
    idempotency: { driver: 'rawmongo' },
    queue: { enabled: false, driver: 'rawmongo' },
    outbox: { enabled: false, driver: 'rawmongo' },
    receipts: { driver: 'rawmongo' },
    inbound: { driver: 'rawmongo' },
    verification: { driver: 'rawmongo', secret: 'v'.repeat(64) },
    audit: { enabled: true, driver: 'rawmongo' },
    foundation: { healthCheckOnBoot: false, bootSummary: false },
  }));
  app.instance('mongo', mongo);
  const provider = new PhoneServiceProvider(app);
  provider.register();
  const manager = app.resolve('phone.manager');
  assert.equal(manager.queue.store.constructor.name, 'RawMongoQueueStore');
  assert.equal(manager.outbox.store.constructor.name, 'RawMongoOutboxStore');
  assert.equal(manager.receipts.store.constructor.name, 'RawMongoReceiptStore');
  assert.equal(manager.inbound.store.constructor.name, 'RawMongoInboundStore');
  assert.equal(manager.verification.store.constructor.name, 'RawMongoVerificationStore');
  assert.equal(manager.idempotency.store.constructor.name, 'RawMongoIdempotencyStore');
  await provider.teardown();
});

test('auto-wires Redis-backed rate limiting, idempotency, and queue stores', async () => {
  const redis = {};
  const app = new App(baseConfig({
    rateLimit: { driver: 'redis' },
    idempotency: { driver: 'redis' },
    queue: { enabled: false, driver: 'redis-stream' },
    foundation: { healthCheckOnBoot: false, bootSummary: false },
  }));
  app.instance('redis', redis);
  const provider = new PhoneServiceProvider(app);
  provider.register();
  const manager = app.resolve('phone.manager');
  assert.equal(manager.rateLimiter.store.constructor.name, 'RedisRateLimitStore');
  assert.equal(manager.idempotency.store.constructor.name, 'RedisIdempotencyStore');
  assert.equal(manager.queue.store.constructor.name, 'RedisStreamQueueStore');
  await provider.teardown();
});

test('starts and drains configured in-memory workers without leaking them', async () => {
  const app = new App(baseConfig({
    queue: {
      enabled: true,
      driver: 'memory',
      autoStart: true,
      workers: 2,
      pollMs: 5,
      concurrency: 1,
    },
    foundation: { healthCheckOnBoot: false, bootSummary: false },
  }));
  const provider = new PhoneServiceProvider(app);
  provider.register();
  await provider.boot();
  assert.equal(provider.runtime.workers.size, 2);
  await provider.teardown();
  assert.equal(provider.runtime.workers.size, 0);
  assert.equal(provider.runtime.state, 'closed');
});

test('publishes redacted settings without leaking carrier credentials', () => {
  const app = new App(baseConfig({
    defaultProvider: 'twilio',
    providers: {
      twilio: {
        accountSid: 'AC-redaction-test',
        authToken: 'super-secret-token-value',
        fromNumber: '+15551234567',
      },
    },
    foundation: { healthCheckOnBoot: false, bootSummary: false },
  }));
  const provider = new PhoneServiceProvider(app);
  provider.register();
  const settings = app.resolve('phone.settings');
  const serialized = JSON.stringify(settings);
  assert.equal(serialized.includes('super-secret-token-value'), false);
  assert.equal(settings.providers.twilio.configured, true);
  assert.ok(settings.providers.twilio.secretFields.includes('authToken'));
});

test('rejects volatile production queues and insecure production TLS by default', () => {
  const makeApp = (phone) => {
    const app = new App({ phone });
    app.environment = 'production';
    const fake = new FakeProvider({ name: 'carrier' });
    fake.providerName = 'carrier';
    app.instance('carrier.provider', fake);
    app.tag('carrier.provider', 'phone.provider');
    return app;
  };

  assert.throws(
    () => new PhoneServiceProvider(makeApp({
      profile: 'production',
      defaultProvider: 'carrier',
      queue: { enabled: true, driver: 'memory' },
      verification: { secret: 'v'.repeat(64) },
    })).register(),
    (error) => error?.code === 'PHONE_VOLATILE_STORE_FORBIDDEN',
  );

  assert.throws(
    () => new PhoneServiceProvider(makeApp({
      profile: 'production',
      defaultProvider: 'carrier',
      transport: { rejectUnauthorized: false },
      verification: { secret: 'v'.repeat(64) },
    })).register(),
    (error) => error?.code === 'PHONE_INSECURE_TLS_FORBIDDEN',
  );
});

test('resolves custom providers from explicit container bindings', async () => {
  const app = new App(baseConfig({
    defaultProvider: 'bound-sms',
    providers: { 'bound-sms': {} },
    customProviders: { 'bound-sms': { binding: 'tenant.phone.provider' } },
    foundation: { healthCheckOnBoot: false, bootSummary: false },
  }));
  const fake = new FakeProvider({ name: 'bound-sms' });
  app.instance('tenant.phone.provider', fake);
  const provider = new PhoneServiceProvider(app);
  provider.register();
  const result = await app.resolve('phone').sendDetailed({ to: '+15551234567', message: 'bound provider' });
  assert.equal(result.provider, 'bound-sms');
  assert.equal(fake.sent.length, 1);
  await provider.teardown();
});

test('rejects outbox auto-flush unless both queue and outbox are enabled', () => {
  const app = new App(baseConfig({
    outbox: { enabled: true, autoFlush: true },
    queue: { enabled: false },
  }));
  assert.throws(
    () => new PhoneServiceProvider(app).register(),
    (error) => error?.code === 'PHONE_OUTBOX_AUTOFLUSH_INVALID',
  );
});