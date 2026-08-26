'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PhoneServiceProvider, PhoneFacade, FakeProvider } from '../../index.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { FakeRedis } = require('../fixtures/FakeRedis.cjs');

class ContainerApp {
  constructor(config, events, redis = null) {
    this.values = new Map([
      ['config', { get: (key) => key === 'phone' ? config : undefined }],
      ['events', events],
    ]);
    if (redis) this.values.set('redis', redis);
    this.factories = new Map();
    this.tags = [];
  }
  singleton(key, factory) { this.factories.set(key, { factory, value: undefined }); }
  bind(key, factory) { this.singleton(key, factory); }
  resolve(key) {
    if (this.values.has(key)) return this.values.get(key);
    const entry = this.factories.get(key);
    if (!entry) return null;
    if (entry.value === undefined) entry.value = entry.factory();
    return entry.value;
  }
  tag(value, tag) { this.tags.push({ value, tag }); }
}

test('native ESM service provider exposes the complete enterprise binding surface and bridges RawNode events', async () => {
  const fake = new FakeProvider({ name: 'fake' });
  const external = { events: [], async dispatch(name, payload) { this.events.push({ name, payload }); } };
  const redis = new FakeRedis();
  const app = new ContainerApp({
    profile: 'v1',
    defaultProvider: 'fake',
    providers: { fake: {} },
    customProviders: { fake },
    retryOptions: { attempts: 1, delay: 0 },
    queue: { enabled: true, driver: 'memory' },
    outbox: { enabled: true, driver: 'memory' },
    idempotency: { driver: 'redis', required: true, prefix: 'service:', leaseMs: 1_000, pollMs: 5 },
    verification: { secret: 'service-provider-test-secret' },
    logging: { enabled: false },
  }, external, redis);

  const provider = new PhoneServiceProvider(app);
  provider.register();
  const phone = app.resolve('phone');

  for (const key of ['phone.manager', 'phone.queue', 'phone.receipts', 'phone.inbound', 'phone.outbox', 'phone.verification', 'phone.metrics', 'phone.health']) {
    assert.ok(app.resolve(key), key);
  }
  assert.equal(app.phone(), phone);
  assert.equal(app.resolve('phone.manager').idempotency.snapshot().store.type, 'redis');
  assert.ok(app.tags.some((entry) => entry.tag === 'console.command'));

  const result = await phone.sendDetailed({ to: '+15555550123', message: 'event bridge', idempotencyKey: 'service:event:esm' });
  assert.equal(result.ok, true);
  assert.ok(external.events.some((entry) => entry.name === 'phone:message:accepted'));

  PhoneFacade.setApplication(app);
  const raw = await PhoneFacade.sendSMS({ to: '+15555550123', message: 'facade bridge', idempotencyKey: 'service:facade:esm' });
  assert.ok(raw);
  await provider.tearDown();
});
