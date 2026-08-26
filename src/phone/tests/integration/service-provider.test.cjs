'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PhoneServiceProvider, PhoneFacade } = require('../../integration.cjs');
const { RecordingProvider, phoneOptions } = require('../helpers.cjs');
const { FakeRedis } = require('../fixtures/FakeRedis.cjs');

class ContainerApp {
  constructor(config, redis = null) {
    this.values = new Map();
    if (redis) this.values.set('redis', redis);
    this.factories = new Map();
    this.tags = [];
    this.values.set('config', { get: (key) => key === 'phone' ? config : undefined });
  }
  singleton(key, factory) { this.factories.set(key, { factory, value: undefined }); }
  resolve(key) {
    if (this.values.has(key)) return this.values.get(key);
    const entry = this.factories.get(key);
    if (!entry) return null;
    if (entry.value === undefined) entry.value = entry.factory();
    return entry.value;
  }
  tag(value, tag) { this.tags.push({ value, tag }); }
}

test('RawNode service provider binds manager, facade, queue, receipts, inbound, outbox, verification, metrics, health, and console commands', async () => {
  const gateway = new RecordingProvider({ name: 'gateway' });
  const redis = new FakeRedis();
  const app = new ContainerApp(phoneOptions(gateway, {
    idempotency: { driver: 'redis', required: true, prefix: 'service:', leaseMs: 1_000, pollMs: 5 },
  }), redis);
  const provider = new PhoneServiceProvider(app);
  provider.register();

  const phone = app.resolve('phone');
  assert.ok(phone);
  assert.ok(app.resolve('phone.manager'));
  assert.ok(app.resolve('phone.queue'));
  assert.ok(app.resolve('phone.receipts'));
  assert.ok(app.resolve('phone.inbound'));
  assert.ok(app.resolve('phone.outbox'));
  assert.ok(app.resolve('phone.verification'));
  assert.ok(app.resolve('phone.metrics'));
  assert.ok(app.resolve('phone.health'));
  assert.equal(app.resolve('phone.manager').idempotency.snapshot().store.type, 'redis');
  assert.equal(app.tags.filter((entry) => entry.tag === 'console.command').length, 2);
  assert.equal(app.phone(), phone);

  const raw = await PhoneFacade.sendSMS({ to: '+15551234567', message: 'facade', idempotencyKey: 'service:facade:cjs' });
  assert.equal(raw.id, 'gateway-1');
  await provider.tearDown();
});
