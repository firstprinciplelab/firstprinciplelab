'use strict';

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { FakeClock } from './FakeClock.mjs';
import { EnvironmentSandbox } from './EnvironmentSandbox.mjs';
import { NetworkGuard } from './NetworkGuard.mjs';

const require = createRequire(import.meta.url);
const { CjsModuleInterceptor } = require('./CjsModuleInterceptor.cjs');

function createMockFunction(implementation = undefined, restore = null) {
  let defaultImplementation = implementation;
  const once = [];
  const mock = {
    calls: [], contexts: [], instances: [], results: [], invocationCallOrder: [], lastCall: undefined,
  };
  let order = 0;
  function fn(...args) {
    mock.calls.push(args);
    mock.contexts.push(this);
    mock.instances.push(new.target ? this : undefined);
    mock.lastCall = args;
    mock.invocationCallOrder.push(++order);
    const implementationToUse = once.length ? once.shift() : defaultImplementation;
    try {
      const value = typeof implementationToUse === 'function' ? implementationToUse.apply(this, args) : undefined;
      mock.results.push({ type: 'return', value });
      return value;
    } catch (error) {
      mock.results.push({ type: 'throw', value: error });
      throw error;
    }
  }
  Object.defineProperty(fn, 'mock', { enumerable: true, value: mock });
  Object.assign(fn, {
    mockName(name) { mock.name = String(name); return fn; },
    getMockName() { return mock.name || fn.name || 'mock'; },
    mockClear() { mock.calls.length = mock.contexts.length = mock.instances.length = mock.results.length = mock.invocationCallOrder.length = 0; mock.lastCall = undefined; return fn; },
    mockReset() { fn.mockClear(); defaultImplementation = undefined; once.length = 0; return fn; },
    mockRestore() { fn.mockReset(); restore?.(); return fn; },
    mockImplementation(value) { defaultImplementation = value; return fn; },
    mockImplementationOnce(value) { once.push(value); return fn; },
    mockReturnValue(value) { defaultImplementation = () => value; return fn; },
    mockReturnValueOnce(value) { once.push(() => value); return fn; },
    mockResolvedValue(value) { defaultImplementation = () => Promise.resolve(value); return fn; },
    mockResolvedValueOnce(value) { once.push(() => Promise.resolve(value)); return fn; },
    mockRejectedValue(value) { defaultImplementation = () => Promise.reject(value); return fn; },
    mockRejectedValueOnce(value) { once.push(() => Promise.reject(value)); return fn; },
    withImplementation(value, callback) {
      const previous = defaultImplementation;
      defaultImplementation = value;
      return Promise.resolve().then(callback).finally(() => { defaultImplementation = previous; });
    },
  });
  return fn;
}

export class MockSandbox {
  constructor(options = {}) {
    this.options = options;
    this.allowGlobalMutations = options.allowGlobalMutations !== false;
    this.contextName = options.contextName || 'concurrent test';
    this.mocks = new Set();
    this.restores = [];
    this.clock = null;
    this.environment = new EnvironmentSandbox((feature) => this._assertGlobalMutation(feature));
    this.modules = new CjsModuleInterceptor();
    this.network = null;
  }

  _assertGlobalMutation(feature) {
    if (this.allowGlobalMutations) return;
    const error = new Error(`${feature} mutates worker-global state and cannot be used from ${this.contextName}. Mark the test sequential or set testConcurrency to 1.`);
    error.code = 'RNT_CONCURRENT_GLOBAL_MUTATION';
    error.feature = feature;
    throw error;
  }

  fn(implementation) { const mock = createMockFunction(implementation); this.mocks.add(mock); return mock; }

  spyOn(object, property, accessType = undefined) {
    if (!object) throw new TypeError('spyOn(object, property) requires an object.');
    if ([globalThis, process, console].includes(object)) this._assertGlobalMutation('spying on global objects');
    const descriptor = Object.getOwnPropertyDescriptor(object, property) || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(object) || {}, property);
    if (!descriptor) throw new TypeError(`Property '${String(property)}' does not exist.`);
    let target;
    let replacement;
    if (accessType === 'get' || accessType === 'set') {
      target = descriptor[accessType];
      if (typeof target !== 'function') throw new TypeError(`Property '${String(property)}' has no ${accessType} accessor.`);
      replacement = createMockFunction(target, () => Object.defineProperty(object, property, descriptor));
      Object.defineProperty(object, property, { ...descriptor, [accessType]: replacement });
    } else {
      target = object[property];
      if (typeof target !== 'function') throw new TypeError(`Property '${String(property)}' is not a function.`);
      replacement = createMockFunction(target, () => Object.defineProperty(object, property, descriptor));
      Object.defineProperty(object, property, { ...descriptor, value: replacement });
    }
    this.mocks.add(replacement);
    this.restores.push(() => Object.defineProperty(object, property, descriptor));
    return replacement;
  }

  stub(object, property, value) {
    if ([globalThis, process, console].includes(object)) this._assertGlobalMutation('stubbing global objects');
    const descriptor = Object.getOwnPropertyDescriptor(object, property);
    Object.defineProperty(object, property, { configurable: true, writable: true, value });
    this.restores.push(() => descriptor ? Object.defineProperty(object, property, descriptor) : delete object[property]);
    return value;
  }

  module(specifier, factory) { this._assertGlobalMutation('module mocking'); return this.modules.mock(specifier, factory); }
  unmock(specifier) { return this.modules.unmock(specifier); }
  requireActual(specifier) { const restore = this.modules.unmock(specifier); const value = require(specifier); return value; }
  async importActual(specifier, parent = process.cwd()) {
    const target = specifier.startsWith('.') ? pathToFileURL(path.resolve(parent, specifier)).href : specifier;
    return import(target);
  }
  async import(specifier, parent = process.cwd()) {
    const record = this.modules.mocks.get(String(specifier));
    if (record) return typeof record.factory === 'function' ? record.factory({ request: specifier, parent }) : record.factory;
    return this.importActual(specifier, parent);
  }

  useFakeTimers(options = {}) {
    this._assertGlobalMutation('fake timers');
    if (this.clock) return this.clock;
    this.clock = new FakeClock(options).install();
    return this.clock;
  }
  useRealTimers() { this.clock?.restore(); this.clock = null; }
  setSystemTime(value) { this._assertGlobalMutation('fake timers'); if (!this.clock) this.useFakeTimers({ now: value }); else this.clock.setSystemTime(value); return this; }

  guardNetwork(options = {}) { this._assertGlobalMutation('network interception'); if (!this.network) this.network = new NetworkGuard(options).install(); return this.network; }

  clearAllMocks() { for (const mock of this.mocks) mock.mockClear?.(); }
  resetAllMocks() { for (const mock of this.mocks) mock.mockReset?.(); }
  restoreAllMocks() {
    for (const mock of Array.from(this.mocks).reverse()) { try { mock.mockRestore?.(); } catch {} }
    for (const restore of this.restores.splice(0).reverse()) { try { restore(); } catch {} }
    this.mocks.clear();
    this.useRealTimers();
    this.modules.restore();
    this.network?.restore(); this.network = null;
    this.environment.restore();
  }
  dispose() { this.restoreAllMocks(); }
}

export { createMockFunction };
