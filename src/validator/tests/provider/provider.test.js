'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const api = require('../../index.cjs');
const ValidatorServiceProvider = require('../../ValidatorServiceProvider');

class TestApplication {
  constructor(rootPath) {
    this.rootPath = rootPath;
    this.basePath = rootPath;
    this.container = this;
    this.bindings = new Map();
    this.tags = new Map();
    this.instance('app', this);
  }
  instance(key, value) { this.bindings.set(key, { kind: 'instance', value }); return this; }
  singleton(key, factory) { this.bindings.set(key, { kind: 'singleton', factory, resolved: false, value: undefined }); return this; }
  bind(key, factory) { this.bindings.set(key, { kind: 'transient', factory }); return this; }
  has(key) { return this.bindings.has(key); }
  bound(key) { return this.has(key); }
  resolve(key) {
    const record = this.bindings.get(key);
    if (!record) return null;
    if (record.kind === 'instance') return record.value;
    if (record.kind === 'transient') return record.factory(this);
    if (!record.resolved) { record.value = record.factory(this); record.resolved = true; }
    return record.value;
  }
  tag(key, value) { const values = this.tags.get(value) || new Set(); values.add(key); this.tags.set(value, values); return this; }
  consoleNamespace() { return this; }
}

test('service provider preserves constructor identities and composes enterprise services without starting Studio', async (t) => {
  const app = new TestApplication(process.cwd());
  app.instance('events', new EventEmitter());
  app.instance('logger', { debug() {}, info() {}, warn() {}, error() {} });
  app.instance('config', {
    get(key) {
      if (key === 'validator') return {
        profile: 'strict',
        observability: { enabled: false, emitEvents: false },
        studio: { enabled: true, discovery: { enabled: false } },
        compatibility: { checkOnBoot: false },
        manifest: { verifyOnBoot: false },
      };
      return undefined;
    },
  });

  const provider = new ValidatorServiceProvider(app);
  provider.register();
  t.after(() => provider.teardown());

  assert.equal(app.resolve('validator'), api.SchemaValidator);
  assert.equal(app.resolve('validator.schema'), api.SchemaValidator);
  assert.equal(app.resolve('validator.primitive'), api.Validator);
  assert.ok(app.resolve('validator.manager') instanceof api.ValidatorManager);
  const universalRuntime = app.resolve('validator.universal');
  assert.equal(typeof universalRuntime.validateAsync, 'function');
  const universalResult = await universalRuntime.validateAsync({ name: 'required|string' }, { name: 'RawNode' });
  assert.equal(universalResult.passes(), true);
  assert.equal(typeof universalRuntime.snapshot().manager.scheduler.stats, 'object');
  assert.equal(typeof app.resolve('validator.manifest').build, 'function');
  assert.equal(typeof app.resolve('validator.compatibility').doctor, 'function');
  assert.equal(typeof app.resolve('validator.remote').handleHttp, 'function');
  assert.equal(app.resolve('validator.studio').snapshot().server, null);
  assert.ok(app.tags.get('console.command')?.size > 4);

  await provider.boot();
  assert.equal(app.resolve('validator.studio').snapshot().server, null);
});
