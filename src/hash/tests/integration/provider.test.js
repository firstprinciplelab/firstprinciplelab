'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { HashServiceProvider } from '../../integrations/HashServiceProvider.js';

class FakeApp {
  constructor(config = {}) { this.factories = new Map(); this.instances = new Map([['config', { get: (key) => config[key] }], ['logger', { info() {} }]]); this.tags = []; }
  singleton(key, factory) { this.factories.set(key, factory); }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    if (!this.factories.has(key)) throw new Error(`missing ${key}`);
    const value = this.factories.get(key)(this);
    this.instances.set(key, value);
    return value;
  }
  tag(key, tag) { this.tags.push([key, tag]); }
}

test('service provider binds one application-scoped canonical runtime and auth adapter', async () => {
  const app = new FakeApp({ hash: { profile: 'testing', production: false, validateOnBoot: false } });
  // Simulate AuthServiceProvider's priority-8 legacy binding. Hash runs at
  // priority 9 and must replace that factory before AuthManager is resolved.
  app.singleton('auth.hasher', () => ({ legacy: true }));
  const provider = new HashServiceProvider(app);
  assert.equal(HashServiceProvider.priority, 9);
  provider.register();
  const manager = app.resolve('hash.manager');
  assert.equal(app.resolve('hash'), manager);
  assert.equal(app.resolve('hash.password'), manager.passwordService);
  assert.equal(app.resolve('hash.digest'), manager.digestService);
  const commandBindings = app.tags.filter(([, tag]) => tag === 'console.command').map(([key]) => key);
  assert.equal(commandBindings.length, 8);
  assert.ok(commandBindings.includes('command.hash.migrate-plan'));
  const auth = app.resolve('auth.hasher');
  assert.equal(auth, app.resolve('hash.auth'));
  assert.equal(auth.legacy, undefined);
  const record = await auth.make('secret');
  assert.equal(await auth.check('secret', record), true);
  await provider.tearDown();
  assert.equal(manager.ready, false);
});
