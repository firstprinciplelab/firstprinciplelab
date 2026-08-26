'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { FakerServiceProvider, FakerFacade } from '../src/index.js';

class FakeApp {
  constructor(config = {}) {
    this.bindings = new Map();
    this.instances = new Map();
    this.singleton('config', () => ({ get: (key) => config[key] }));
    this.singleton('events', () => ({ dispatched: [], dispatch(name, payload) { this.dispatched.push({ name, payload }); } }));
  }
  singleton(key, factory) { this.bindings.set(key, factory); }
  resolve(key) {
    if (!this.instances.has(key)) {
      const factory = this.bindings.get(key);
      if (!factory) throw new Error(`Missing binding ${key}`);
      this.instances.set(key, factory());
    }
    return this.instances.get(key);
  }
}

test('service provider binds one shared RawNode faker instance and facade', async () => {
  const app = new FakeApp({ faker: { seed: 'provider', locale: 'en' } });
  const provider = new FakerServiceProvider(app);
  provider.register();
  await provider.boot();
  const faker = app.resolve('faker');
  assert.equal(app.faker(), faker);
  assert.equal(app.resolve('faker.factory'), faker.factory);
  assert.equal(app.resolve('faker.schema'), faker.schema);
  assert.equal(app.resolve('command.faker.doctor').signature, 'faker:doctor');
  assert.equal(app.resolve('command.faker.preview').signature, 'faker:preview');
  assert.equal(app.resolve('command.faker.scenario').signature, 'faker:scenario');
  assert.equal(app.resolve('command.faker.seed').signature, 'faker:seed');
  assert.equal(app.resolve('command.faker.export').signature, 'faker:export');
  assert.equal(app.resolve('command.faker.metrics').signature, 'faker:metrics');
  FakerFacade.setApplication(app);
  assert.equal(typeof FakerFacade.name.fullName(), 'string');
  assert.ok(app.resolve('events').dispatched.some((entry) => entry.name === 'faker:ready'));
  await provider.teardown();
  assert.equal(faker.closed, true);
});
