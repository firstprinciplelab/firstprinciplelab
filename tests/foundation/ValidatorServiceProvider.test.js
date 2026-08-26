'use strict';

// tests/foundation/providers/ValidatorServiceProvider.test.js

import test from 'node:test';
import assert from 'node:assert/strict';

import ServiceContainer from '../../../src/foundation/ServiceContainer.js';
import { ValidatorServiceProvider } from '../../../src/foundation/providers/ValidatorServiceProvider.js';

class TestApplication {
  constructor() {
    this.rootPath = process.cwd();
    this.container = new ServiceContainer((key) => key);
    this.container.instance('app', this);
    this.container.instance('container', this.container);
  }

  bind(...args) { return this.container.bind(...args); }
  singleton(...args) { return this.container.singleton(...args); }
  instance(...args) { return this.container.instance(...args); }
  resolve(...args) { return this.container.resolve(...args); }
}

function getByPath(root, key, fallback) {
  let current = root;
  for (const part of String(key).split('.')) current = current?.[part];
  return current === undefined ? fallback : current;
}

test('ValidatorServiceProvider preserves compatibility and boots enterprise services', async (t) => {
  const app = new TestApplication();
  const emitted = [];

  const config = {
    app: { locale: 'en' },
    validator: {
      profile: 'enterprise',
      provider: {
        enabled: true,
        failFast: true,
        eagerManager: true,
        eagerEmail: false,
        freezeRegistry: false,
        runHealthCheckOnBoot: true,
        runCompatibilityCheckOnBoot: true,
        registerCommands: true,
        registerAppHelpers: true,
        logReady: false,
      },
      database: { enabled: false, required: false },
      email: { eager: false, smtp: { enabled: false } },
      extensions: {
        duplicate: 'reject',
        rules: {
          startsWithRaw: {
            code: 'STARTS_WITH_RAW',
            validate(value) {
              return typeof value === 'string' && value.startsWith('raw');
            },
          },
        },
      },
    },
  };

  app.instance('config', {
    get(key, fallback) { return getByPath(config, key, fallback); },
  });
  app.instance('logger', {
    debug() {},
    info() {},
    warn() {},
    error() {},
  });
  app.instance('events', {
    getContextId() { return 'validator-provider-test'; },
    async dispatch(name, payload) { emitted.push({ name, payload }); },
  });

  // RawMongo owns this generic name in the full framework. The validator provider
  // must never overwrite it.
  class MongoValidatorBinding {}
  app.instance('Validator', MongoValidatorBinding);

  const provider = new ValidatorServiceProvider(app);
  provider.register();
  app.container.registerProvider(provider);

  t.after(async () => {
    await app.container.teardownProviders();
  });

  assert.equal(app.resolve('validator'), app.resolve('validator.schema'));
  assert.equal(app.resolve('validator.primitive'), app.resolve('validator.class.Validator'));
  assert.equal(app.resolve('Validator'), MongoValidatorBinding);
  assert.equal(app.resolve('validation'), app.resolve('validator.manager'));
  assert.equal(typeof app.validate, 'function');
  assert.equal(typeof app.validateAsync, 'function');
  assert.equal(typeof app.validationContext, 'function');

  await app.container.initProviders();
  await app.container.bootProviders();

  const passing = await app.validateAsync(
    {
      username: 'required|string|startsWithRaw',
      email: 'required|string|email',
      age: 'required|number|min:18',
    },
    { username: 'rawnode', email: 'hello@rawnode.org', age: 30 },
  );

  assert.equal(passing.isValid, true, JSON.stringify(passing.errors));

  const failing = await app.validateAsync(
    { username: 'required|string|startsWithRaw' },
    { username: 'node' },
  );

  assert.equal(failing.isValid, false);
  assert.equal(failing.issues[0].code, 'STARTS_WITH_RAW');

  const context = app.validationContext();
  assert.equal(context.requestId, 'validator-provider-test');
  assert.equal(context.transport, 'application');

  const health = await provider.health();
  assert.equal(health.ok, true, JSON.stringify(health));
  assert.equal(health.profile, 'enterprise');

  const taggedCommands = app.container.keysTagged?.('console.command') || [];
  assert.equal(taggedCommands.length, 9);
  assert.equal(emitted.some((event) => event.name === 'validator:provider:ready'), true);
});