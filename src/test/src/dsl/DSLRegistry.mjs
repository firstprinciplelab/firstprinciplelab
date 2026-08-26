'use strict';

import { createHash } from 'node:crypto';
import { parseDuration } from '../internal/duration.mjs';
import { TestBuilder } from './TestBuilder.mjs';

function idFor(...parts) {
  return createHash('sha1').update(parts.map((part) => String(part ?? '')).join('\0')).digest('hex').slice(0, 16);
}

function normalizeTags(value) {
  return Array.from(new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map(String).map((item) => item.trim()).filter(Boolean)));
}


function normalizeName(value, config, kind, { allowEmpty = false } = {}) {
  const name = String(value ?? '');
  if (!allowEmpty && !name.trim()) throw new TypeError(`${kind} name cannot be empty.`);
  if (name.includes('\0')) {
    const error = new TypeError(`${kind} name cannot contain null bytes.`);
    error.code = 'RNT_DSL_NAME_INVALID';
    throw error;
  }
  const limit = Number(config?.security?.maxTestNameBytes) || 16 * 1024;
  const bytes = Buffer.byteLength(name);
  if (bytes > limit) {
    const error = new RangeError(`${kind} name is ${bytes} bytes, exceeding the configured ${limit}-byte limit.`);
    error.code = 'RNT_DSL_NAME_TOO_LARGE';
    throw error;
  }
  return name;
}

function formatEachTitle(template, row, index) {
  const values = Array.isArray(row) ? row : [row];
  let cursor = 0;
  return String(template)
    .replace(/%[sdifjo#]/g, (token) => {
      if (token === '%#') return String(index);
      const value = values[cursor++];
      if (token === '%j' || token === '%o') {
        try { return JSON.stringify(value); } catch { return String(value); }
      }
      if (token === '%d' || token === '%i' || token === '%f') return String(Number(value));
      return String(value);
    })
    .replace(/\$([a-zA-Z_$][\w$]*)/g, (_match, key) => {
      const object = values[0];
      return object && typeof object === 'object' && key in object ? String(object[key]) : _match;
    });
}

function createSuite(name, parent, options, sourceFile, ordinal, config) {
  const normalizedName = normalizeName(name, config, 'Suite', { allowEmpty: parent === null });
  const path = parent ? [...parent.path, normalizedName] : normalizedName ? [normalizedName] : [];
  return {
    type: 'suite',
    id: idFor(sourceFile, 'suite', path.join(' > '), ordinal),
    name: normalizedName,
    path,
    parent,
    mode: options.mode || 'normal',
    tags: normalizeTags(options.tags),
    meta: { ...(options.meta || {}) },
    items: [],
    hooks: { beforeAll: [], afterAll: [], beforeEach: [], afterEach: [] },
    ordinal,
  };
}

export class DSLRegistry {
  constructor(options = {}) {
    this.file = options.file || '<inline>';
    this.config = options.config || {};
    this.ordinal = 0;
    this.root = createSuite('', null, {}, this.file, this.ordinal++, this.config);
    this.current = this.root;
    this.fixtures = new Map();
    this.hasOnly = false;
    this.sealed = false;
  }

  assertMutable() {
    if (this.sealed) {
      const error = new Error('Tests cannot be registered after collection has completed.');
      error.code = 'RNT_DSL_SEALED';
      throw error;
    }
  }

  describe(name, declaration, options = {}) {
    this.assertMutable();
    if (typeof declaration !== 'function') throw new TypeError('describe(name, declaration) requires a function.');
    const suite = createSuite(name, this.current, options, this.file, this.ordinal++, this.config);
    this.current.items.push(suite);
    if (suite.mode === 'only') this.hasOnly = true;
    const previous = this.current;
    this.current = suite;
    try {
      const result = declaration();
      if (result && typeof result.then === 'function') {
        const error = new TypeError(`Suite '${suite.path.join(' > ')}' returned a Promise. Suite declarations must be synchronous; move async work into hooks.`);
        error.code = 'RNT_ASYNC_SUITE_DECLARATION';
        throw error;
      }
    } finally {
      this.current = previous;
    }
    return suite;
  }

  test(name, handler, options = {}) {
    this.assertMutable();
    const mode = options.mode || 'normal';
    const normalizedName = normalizeName(name, this.config, 'Test');
    if (mode !== 'todo' && typeof handler !== 'function') throw new TypeError('test(name, handler) requires a function unless marked todo.');
    const test = {
      type: 'test',
      id: idFor(this.file, 'test', [...this.current.path, normalizedName].join(' > '), this.ordinal),
      name: normalizedName,
      path: [...this.current.path, normalizedName],
      suiteId: this.current.id,
      handler: typeof handler === 'function' ? handler : async () => {},
      mode,
      tags: normalizeTags([...(this.current.tags || []), ...(options.tags || [])]),
      meta: { ...(options.meta || {}) },
      concurrent: options.concurrent === true,
      expectedFailure: options.expectedFailure === true,
      timeout: parseDuration(options.timeout, this.config?.timeouts?.test ?? 5_000, { min: 0 }),
      retries: Number.isInteger(Number(options.retries)) ? Math.max(0, Number(options.retries)) : (this.config?.retries?.tests || 0),
      retryDelay: parseDuration(options.retryDelay ?? options.delayMs, this.config?.retries?.delayMs || 0, { min: 0 }),
      retryBackoff: Math.max(1, Number(options.retryBackoff ?? options.backoff ?? this.config?.retries?.backoff) || 1),
      fixtures: normalizeTags(options.fixtures),
      ordinal: this.ordinal++,
    };
    if (mode === 'only') this.hasOnly = true;
    this.current.items.push(test);
    return test;
  }

  testCase(name, handler, options = {}) { return new TestBuilder(this, name, handler, options); }

  hook(type, handler, options = {}) {
    this.assertMutable();
    if (!this.current.hooks[type]) throw new TypeError(`Unknown hook type: ${type}`);
    if (typeof handler !== 'function') throw new TypeError(`${type}(handler) requires a function.`);
    const hook = {
      type: 'hook',
      id: idFor(this.file, 'hook', this.current.id, type, this.ordinal),
      hookType: type,
      handler,
      timeout: parseDuration(options.timeout, this.config?.timeouts?.hook ?? 5_000, { min: 0 }),
      ordinal: this.ordinal++,
    };
    this.current.hooks[type].push(hook);
    return hook;
  }

  fixture(name, factory, options = {}) {
    this.assertMutable();
    const key = String(name || '').trim();
    if (!key || typeof factory !== 'function') throw new TypeError('fixture(name, factory) requires a name and function.');
    if (this.fixtures.has(key) && options.override !== true) {
      const error = new Error(`Fixture '${key}' is already registered.`);
      error.code = 'RNT_FIXTURE_DUPLICATE';
      throw error;
    }
    const definition = {
      name: key,
      factory,
      dependencies: normalizeTags(options.dependencies || options.deps),
      scope: options.scope || 'test',
      timeout: parseDuration(options.timeout, this.config?.timeouts?.fixture ?? 10_000, { min: 0 }),
      automatic: options.automatic === true || options.auto === true,
      ordinal: this.ordinal++,
    };
    this.fixtures.set(key, definition);
    return definition;
  }

  each(rows, mode = 'normal') {
    const table = Array.from(rows || []);
    return (name, handler, options = {}) => table.map((row, index) => {
      const values = Array.isArray(row) ? row : [row];
      return this.test(formatEachTitle(name, row, index), (...args) => handler(...values, ...args), { ...options, mode });
    });
  }

  seal() { this.sealed = true; return this; }

  allTests() {
    const output = [];
    const visit = (suite) => {
      for (const item of suite.items) {
        if (item.type === 'test') output.push(item);
        else visit(item);
      }
    };
    visit(this.root);
    return output;
  }

  manifest() {
    return this.allTests().map((test) => ({
      id: test.id,
      name: test.name,
      path: test.path,
      tags: test.tags,
      mode: test.mode,
      concurrent: test.concurrent,
      timeout: test.timeout,
      retries: test.retries,
      fixtures: test.fixtures,
    }));
  }
}
