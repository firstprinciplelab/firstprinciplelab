'use strict';

import { withTimeout } from '../internal/async.mjs';
import { serializeError } from '../runtime/errors.mjs';

function normalizeResult(result) {
  if (result && typeof result === 'object' && ('value' in result || 'dispose' in result || 'cleanup' in result)) {
    return { value: 'value' in result ? result.value : result, dispose: result.dispose || result.cleanup || null };
  }
  return { value: result, dispose: null };
}

export class FixtureResolver {
  constructor(definitions, options = {}) {
    this.definitions = definitions instanceof Map ? definitions : new Map(Object.entries(definitions || {}));
    this.events = options.events || null;
    this.fileCache = new Map();
    this.suiteCaches = new Map();
    this.stack = [];
  }

  async resolveMany(names, context) {
    const values = Object.create(null);
    const requested = new Set([
      ...Array.from(this.definitions.values()).filter((definition) => definition.automatic).map((definition) => definition.name),
      ...(names || []),
    ]);
    for (const name of requested) values[name] = await this.resolve(name, context);
    return values;
  }

  async resolve(name, context) {
    const definition = this.definitions.get(name);
    if (!definition) {
      const error = new Error(`Unknown fixture '${name}'.`);
      error.code = 'RNT_FIXTURE_UNKNOWN';
      throw error;
    }
    const cache = this._cacheFor(definition.scope, context);
    if (cache?.has(name)) return cache.get(name).value;
    if (this.stack.includes(name)) {
      const cycle = [...this.stack, name].join(' -> ');
      const error = new Error(`Fixture dependency cycle detected: ${cycle}`);
      error.code = 'RNT_FIXTURE_CYCLE';
      throw error;
    }

    this.stack.push(name);
    await this.events?.('fixture:start', { name, scope: definition.scope }, context);
    try {
      const dependencies = Object.create(null);
      for (const dependency of definition.dependencies || []) dependencies[dependency] = await this.resolve(dependency, context);
      const result = await withTimeout(
        (signal) => definition.factory({ ...context, signal, fixtures: dependencies, use: (fixtureName) => this.resolve(fixtureName, context) }),
        definition.timeout,
        { signal: context.signal, errorFactory: (milliseconds) => Object.assign(new Error(`Fixture '${name}' timed out after ${milliseconds}ms.`), { code: 'RNT_FIXTURE_TIMEOUT' }) },
      );
      const normalized = normalizeResult(result);
      const record = { ...normalized, definition };
      if (cache) cache.set(name, record);
      else context.fixtureRecords.push(record);
      await this.events?.('fixture:complete', { name, scope: definition.scope }, context);
      return normalized.value;
    } catch (error) {
      await this.events?.('fixture:fail', { name, scope: definition.scope, error: serializeError(error) }, context);
      throw error;
    } finally {
      this.stack.pop();
    }
  }

  _cacheFor(scope, context) {
    if (scope === 'file' || scope === 'run') return this.fileCache;
    if (scope === 'suite') {
      let cache = this.suiteCaches.get(context.suiteId);
      if (!cache) { cache = new Map(); this.suiteCaches.set(context.suiteId, cache); }
      return cache;
    }
    if (scope === 'test') {
      context.fixtureCache ||= new Map();
      return context.fixtureCache;
    }
    return null;
  }

  async disposeTest(context) {
    const records = context.fixtureCache ? Array.from(context.fixtureCache.values()) : (context.fixtureRecords || []);
    await disposeRecords(records);
    context.fixtureCache?.clear();
    if (Array.isArray(context.fixtureRecords)) context.fixtureRecords.length = 0;
  }
  async disposeSuite(suiteId) {
    const cache = this.suiteCaches.get(suiteId);
    if (!cache) return;
    this.suiteCaches.delete(suiteId);
    await disposeRecords(Array.from(cache.values()));
  }
  async dispose() {
    const errors = [];
    for (const [suiteId] of Array.from(this.suiteCaches)) {
      try { await this.disposeSuite(suiteId); } catch (error) { errors.push(error); }
    }
    try { await disposeRecords(Array.from(this.fileCache.values())); } catch (error) { errors.push(error); }
    this.fileCache.clear();
    if (errors.length) throw new AggregateError(errors, 'Fixture cleanup failed.');
  }
}

async function disposeRecords(records) {
  const errors = [];
  for (const record of Array.from(records).reverse()) {
    try { if (typeof record.dispose === 'function') await record.dispose(record.value); }
    catch (error) { errors.push(error); }
  }
  records.length = 0;
  if (errors.length) throw new AggregateError(errors, 'Fixture cleanup failed.');
}
