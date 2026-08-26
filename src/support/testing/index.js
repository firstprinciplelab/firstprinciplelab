'use strict';

import assert from 'node:assert/strict';
import { Facade } from '../Facade.js';
import { Pipeline } from '../Pipeline.js';
import { SupportManager } from '../SupportManager.js';

export class FakeContainer {
  constructor(values = {}) { this.values = new Map(Object.entries(values)); }
  instance(key, value) { this.values.set(key, value); return value; }
  bind(key, factory) { this.values.set(key, { factory, singleton: false }); return this; }
  singleton(key, factory) { this.values.set(key, { factory, singleton: true, resolved: false, value: undefined }); return this; }
  alias(alias, target) { this.values.set(alias, { alias: target }); return this; }
  has(key) { return this.values.has(key); }
  bound(key) { return this.has(key); }
  resolve(key) {
    if (!this.values.has(key)) throw new Error(`Service not found: ${String(key)}`);
    const entry = this.values.get(key);
    if (entry?.alias) return this.resolve(entry.alias);
    if (entry?.factory) {
      if (entry.singleton && entry.resolved) return entry.value;
      const value = entry.factory(this);
      if (entry.singleton) { entry.value = value; entry.resolved = true; }
      return value;
    }
    return entry;
  }
  make(key) { return this.resolve(key); }
  tryResolve(key, fallback = null) { try { return this.resolve(key); } catch { return fallback; } }
  async resolveAsync(key) { return await this.resolve(key); }
  async makeAsync(key) { return await this.resolve(key); }
}

export function createSupportTestApplication(values = {}, options = {}) {
  const container = values instanceof FakeContainer ? values : new FakeContainer(values);
  const app = {
    environment: 'testing',
    container,
    resolve: (key) => container.resolve(key),
    tryResolve: (key, fallback = null) => container.tryResolve(key, fallback),
    bind: (...args) => container.bind(...args),
    singleton: (...args) => container.singleton(...args),
    instance: (...args) => container.instance(...args),
    alias: (...args) => container.alias(...args),
    tag: () => app,
  };
  container.instance('app', app);
  container.instance('application', app);
  container.instance('container', container);
  const manager = new SupportManager({ app, container, configuration: { profile: options.profile || 'test', ...options } });
  container.instance('support.manager', manager);
  container.instance('support', manager);
  return { app, container, manager };
}

export async function withSupportTestApplication(values, callback, options = {}) {
  const fixture = createSupportTestApplication(values, options);
  await fixture.manager.start();
  try { return await Facade.runWithApplication(fixture.app, () => callback(fixture)); }
  finally { await fixture.manager.close(); Facade.clearApplication(fixture.app); }
}

export function facadeFake(facade, value, callback = null, options = {}) {
  if (!facade || typeof facade.fake !== 'function') throw new TypeError('facadeFake() requires a RawNode facade.');
  const execute = () => {
    facade.fake(value, options);
    if (typeof callback !== 'function') return value;
    return Promise.resolve(callback(value)).finally(() => facade.restore(options));
  };
  return execute();
}

export function createPipelineHarness(pipes = [], options = {}) {
  const container = options.container || new FakeContainer();
  const pipeline = new Pipeline(container, { ...options, name: options.name || 'test-pipeline' }).through(pipes);
  return {
    pipeline,
    async run(passable, destination = (value) => value) { return await pipeline.send(passable).then(destination); },
    explain(destination = (value) => value) { return pipeline.explain(destination); },
  };
}

export function assertFacadeResolved(facade) { assert.equal(facade.isResolved(), true, 'Expected facade root to resolve.'); return facade.getFacadeRoot(); }
export function assertFacadeFake(facade) { assert.equal(facade.isFake(), true, 'Expected facade to be faked.'); }
export function assertPipelineOrder(actual, expected) { assert.deepEqual(actual, expected, 'Pipeline order did not match.'); }
