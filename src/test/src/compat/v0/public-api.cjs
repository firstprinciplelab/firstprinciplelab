'use strict';

const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const colors = require('./colors.cjs');
const { createMockFunction } = require('./mocking.cjs');
const REGISTRY_SYMBOL = Symbol.for('rawnode.test.registry');
const EXPECT_SYMBOL = Symbol.for('rawnode.test.expect');
const MOCK_FACADE_SYMBOL = Symbol.for('rawnode.test.mockFacade');

function id(...parts) { return crypto.createHash('sha1').update(parts.join('\0')).digest('hex').slice(0, 16); }
function tags(value) { return Array.from(new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map(String))); }

class BridgeRegistry {
  constructor() {
    this.file = process.argv[1] || '<inline-cjs>';
    this.config = {};
    this.ordinal = 0;
    this.root = this._suite('', null, {});
    this.current = this.root;
    this.fixtures = new Map();
    this.hasOnly = false;
    this.sealed = false;
  }
  _suite(name, parent, options) {
    const path = parent ? [...parent.path, name] : name ? [name] : [];
    return { type: 'suite', id: id(this.file, 'suite', path.join(' > '), this.ordinal++), name, path, parent, mode: options.mode || 'normal', tags: tags(options.tags), meta: options.meta || {}, items: [], hooks: { beforeAll: [], afterAll: [], beforeEach: [], afterEach: [] } };
  }
  describe(name, callback, options = {}) {
    const suite = this._suite(String(name), this.current, options);
    this.current.items.push(suite);
    if (suite.mode === 'only') this.hasOnly = true;
    const previous = this.current;
    this.current = suite;
    try { const result = callback(); if (result && typeof result.then === 'function') throw new Error('Async suite declarations are not supported.'); }
    finally { this.current = previous; }
    return suite;
  }
  test(name, handler, options = {}) {
    const test = { type: 'test', id: id(this.file, 'test', [...this.current.path, name].join(' > '), this.ordinal), name: String(name), path: [...this.current.path, String(name)], suiteId: this.current.id, handler: handler || (async () => {}), mode: options.mode || 'normal', tags: tags([...(this.current.tags || []), ...(options.tags || [])]), meta: options.meta || {}, concurrent: options.concurrent === true, expectedFailure: options.expectedFailure === true, timeout: options.timeout || 5000, retries: Number(options.retries) || 0, retryDelay: Number(options.retryDelay) || 0, retryBackoff: Number(options.retryBackoff) || 1, fixtures: tags(options.fixtures), ordinal: this.ordinal++ };
    if (test.mode === 'only') this.hasOnly = true;
    this.current.items.push(test);
    return test;
  }
  hook(type, handler, options = {}) { const hook = { type: 'hook', id: id(this.file, 'hook', type, this.ordinal), hookType: type, handler, timeout: options.timeout || 5000, ordinal: this.ordinal++ }; this.current.hooks[type].push(hook); return hook; }
  fixture(name, factory, options = {}) { const definition = { name, factory, dependencies: tags(options.dependencies || options.deps), scope: options.scope || 'test', timeout: options.timeout || 10000, automatic: options.automatic === true, ordinal: this.ordinal++ }; this.fixtures.set(name, definition); return definition; }
  each(rows, mode = 'normal') { return (name, handler, options = {}) => Array.from(rows).map((row, index) => this.test(String(name).replace(/%#/g, index), () => handler(...(Array.isArray(row) ? row : [row])), { ...options, mode })); }
  testCase(name, handler, options = {}) {
    const registry = this; const state = { ...options };
    const builder = { tag(...v) { state.tags = [...(state.tags || []), ...v.flat()]; return this; }, timeout(v) { state.timeout = v; return this; }, retry(v) { state.retries = v; return this; }, concurrent() { state.concurrent = true; return this; }, sequential() { state.concurrent = false; return this; }, fails() { state.expectedFailure = true; return this; }, using(...v) { state.fixtures = [...(state.fixtures || []), ...v.flat()]; return this; }, register() { registry.test(name, handler, state); return this; } };
    return builder;
  }
  seal() { this.sealed = true; return this; }
}

function registry() {
  if (!globalThis[REGISTRY_SYMBOL]) globalThis[REGISTRY_SYMBOL] = new BridgeRegistry();
  return globalThis[REGISTRY_SYMBOL];
}
function registerSuite(mode, name, callback, options) { return registry().describe(name, callback, { ...(options || {}), mode }); }
function registerTest(mode, name, handler, options) { return registry().test(name, handler, { ...(options || {}), mode }); }

function describe(name, callback, options) { return registerSuite('normal', name, callback, options); }
describe.only = (name, callback, options) => registerSuite('only', name, callback, options);
describe.skip = (name, callback, options) => registerSuite('skip', name, callback, options);
describe.todo = (name, options) => registerSuite('todo', name, () => {}, options);
describe.each = (rows) => (name, callback, options) => Array.from(rows).map((row, index) => describe(String(name).replace(/%#/g, index), () => callback(...(Array.isArray(row) ? row : [row])), options));

function test(name, handler, options) { return registerTest('normal', name, handler, options); }
test.only = (name, handler, options) => registerTest('only', name, handler, options);
test.skip = (name, handler, options) => registerTest('skip', name, handler, options);
test.todo = (name, options) => registerTest('todo', name, null, options);
test.concurrent = (name, handler, options) => registerTest('normal', name, handler, { ...(options || {}), concurrent: true });
test.sequential = (name, handler, options) => registerTest('normal', name, handler, { ...(options || {}), concurrent: false });
test.fails = (name, handler, options) => registerTest('normal', name, handler, { ...(options || {}), expectedFailure: true });
test.skipIf = (condition) => condition ? test.skip : test;
test.runIf = (condition) => condition ? test : test.skip;
test.each = (rows) => registry().each(rows, 'normal');
test.case = (name, handler, options) => registry().testCase(name, handler, options);

function expect(...args) {
  const implementation = globalThis[EXPECT_SYMBOL];
  if (!implementation) throw new Error('expect() is only available while RawNode Test is executing.');
  return implementation(...args);
}
for (const name of ['soft', 'extend', 'assertions', 'hasAssertions', 'any', 'anything', 'objectContaining', 'arrayContaining', 'stringContaining', 'stringMatching', 'closeTo']) {
  Object.defineProperty(expect, name, { enumerable: true, get: () => globalThis[EXPECT_SYMBOL]?.[name] });
}
Object.defineProperty(expect, 'not', { enumerable: true, get: () => globalThis[EXPECT_SYMBOL]?.not });

function createMock(implementation) {
  const facade = globalThis[MOCK_FACADE_SYMBOL];
  return facade?.fn ? facade.fn(implementation) : createMockFunction(implementation);
}
const mock = new Proxy(createMock, {
  apply(_target, _thisArg, args) { return createMock(args[0]); },
  get(_target, property) {
    if (property === 'fn') return createMock;
    const facade = globalThis[MOCK_FACADE_SYMBOL];
    if (facade && property in facade) {
      const value = facade[property];
      return typeof value === 'function' ? value.bind(facade) : value;
    }
    if (property === 'createMock' || property === 'createMockFunction') return createMock;
    return undefined;
  },
});

const api = {
  describe, suite: describe, test, it: test,
  beforeAll: (handler, options) => registry().hook('beforeAll', handler, options),
  afterAll: (handler, options) => registry().hook('afterAll', handler, options),
  beforeEach: (handler, options) => registry().hook('beforeEach', handler, options),
  afterEach: (handler, options) => registry().hook('afterEach', handler, options),
  fixture: (name, factory, options) => registry().fixture(name, factory, options),
  expect,
  assert,
  mock,
  createMock,
  colors,
  each: test.each,
  mockModule: (specifier, factory) => {
    const facade = globalThis[MOCK_FACADE_SYMBOL];
    if (!facade?.module) throw Object.assign(new Error('mockModule() requires a running RawNode Test.'), { code: 'RNT_MOCK_CONTEXT_REQUIRED' });
    return facade.module(specifier, factory);
  },
  stubTimers: (options) => {
    const facade = globalThis[MOCK_FACADE_SYMBOL];
    if (!facade?.useFakeTimers) throw Object.assign(new Error('stubTimers() requires a running RawNode Test.'), { code: 'RNT_MOCK_CONTEXT_REQUIRED' });
    return facade.useFakeTimers(options);
  },
  toMatchSnapshot: (value, name) => expect(value).toMatchSnapshot(name),
  benchmark: (options = {}) => import('../../compat/legacyHelpers.mjs').then((module) => module.benchmark(options)),
  generateDetailedCoverageReport: (input, options = {}) => import('../../compat/legacyHelpers.mjs').then((module) => module.generateDetailedCoverageReport(input, options)),
  generateLCOVReport: (input, options = {}) => import('../../compat/legacyHelpers.mjs').then((module) => module.generateLCOVReport(input, options)),
  runRegistered: (options = {}) => import('../../runtime/InlineRunner.mjs').then((module) => module.runRegistered({ ...options, registry: registry() })),
  run: async (options = {}) => {
    const active = registry();
    if (active.root.items.length) return import('../../runtime/InlineRunner.mjs').then((module) => module.runRegistered({ ...options, registry: active }));
    return import('../../foundation/TestApplication.mjs').then((module) => module.run(options));
  },
  defineConfig: (value) => value,
};
module.exports = api;
