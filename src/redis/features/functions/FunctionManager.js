'use strict';

// src/redis/features/functions/FunctionManager.js
import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { calculateSlot } from '../../utils/crc16.js';

const NAME = /^[A-Za-z0-9_.:-]{1,128}$/;

function checksum(source) {
  return createHash('sha256').update(String(source)).digest('hex');
}

function bytes(value) {
  return Buffer.byteLength(String(value), 'utf8');
}

function normalizeName(value, label = 'function library') {
  const name = String(value || '').trim();
  if (!NAME.test(name)) {
    const error = new TypeError(`Invalid Redis ${label} name: ${String(value)}`);
    error.code = 'REDIS_FUNCTION_NAME_INVALID';
    throw error;
  }
  return name;
}

function routeScope(client, routeBy) {
  if (routeBy !== undefined && routeBy !== null && typeof client?.sendCommandToKey === 'function') {
    return `slot:${calculateSlot(routeBy)}`;
  }
  const generation = client?.topology?.generation ?? client?.topology?.snapshot?.()?.generation;
  return generation == null ? 'global' : `topology:${generation}`;
}

function publicError(error) {
  return {
    name: error?.name || 'Error',
    code: error?.code,
    message: error?.message || String(error),
  };
}

export class FunctionManager {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('FunctionManager requires a Redis client.');
    this.client = client;
    this.prefix = String(options.prefix || 'rawnode');
    this.maxLibraries = Math.max(1, Number(options.maxLibraries) || 1_000);
    this.maxSourceBytes = Math.max(1, Number(options.maxSourceBytes) || 1024 * 1024);
    this.defaultConcurrency = Math.max(1, Number(options.concurrency) || 4);
    this.libraries = new Map();
    this.loaded = new Map(); // library -> Map<scope, state>
    this.inFlight = new Map();
    this.closed = false;
    this.metrics = {
      registered: 0,
      loads: 0,
      loadDedupes: 0,
      calls: 0,
      invalidations: 0,
      failures: 0,
      lastError: null,
    };
  }

  register(name, source, options = {}) {
    this._assertOpen();
    const library = normalizeName(name);
    const body = Buffer.isBuffer(source) ? source.toString('utf8') : String(source || '');
    const sourceBytes = bytes(body);
    if (!body.trim()) throw Object.assign(new TypeError('Redis function source must not be empty.'), { code: 'REDIS_FUNCTION_SOURCE_INVALID' });
    if (sourceBytes > this.maxSourceBytes) {
      throw Object.assign(new RangeError(`Redis function source exceeds ${this.maxSourceBytes} bytes.`), {
        code: 'REDIS_FUNCTION_SOURCE_TOO_LARGE',
        details: { sourceBytes, maxSourceBytes: this.maxSourceBytes },
      });
    }
    if (!this.libraries.has(library) && this.libraries.size >= this.maxLibraries) {
      throw Object.assign(new RangeError(`Redis function registry exceeds ${this.maxLibraries} libraries.`), {
        code: 'REDIS_FUNCTION_REGISTRY_FULL',
      });
    }

    const record = Object.freeze({
      name: library,
      version: String(options.version || '1'),
      source: body,
      sourceBytes,
      checksum: checksum(body),
      replace: options.replace !== false,
      minimumVersion: String(options.minimumVersion || '7.0'),
      functions: Object.freeze(Array.isArray(options.functions) ? options.functions.map((item) => String(item)) : []),
      metadata: Object.freeze({ ...(options.metadata || {}) }),
      registeredAt: Date.now(),
    });
    this.libraries.set(library, record);
    this.loaded.delete(library);
    this.metrics.registered = this.libraries.size;
    return this;
  }

  unregister(name) {
    const library = normalizeName(name);
    this.loaded.delete(library);
    return this.libraries.delete(library);
  }

  has(name) {
    return this.libraries.has(String(name));
  }

  get(name) {
    return this.libraries.get(String(name)) || null;
  }

  async load(name, options = {}) {
    this._assertOpen();
    const record = this._require(name);
    const routeBy = options.routeBy ?? options.routeKey;
    const scope = options.scope || routeScope(this.client, routeBy);
    const key = `${record.name}\u0000${scope}`;
    const current = this._loadedState(record.name, scope);
    if (!options.force && current?.checksum === record.checksum) return current.result;
    if (this.inFlight.has(key)) {
      this.metrics.loadDedupes++;
      return this.inFlight.get(key);
    }

    const task = (async () => {
      const args = ['FUNCTION', 'LOAD'];
      if (options.replace ?? record.replace) args.push('REPLACE');
      args.push(record.source);
      try {
        const result = routeBy !== undefined && typeof this.client.sendCommandToKey === 'function'
          ? await this.client.sendCommandToKey(routeBy, args, options)
          : await this.client.sendCommand(args, options);
        this._markLoaded(record, scope, result);
        this.metrics.loads++;
        return result;
      } catch (error) {
        this._recordFailure(error, record.name, 'FUNCTION LOAD');
        throw error;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, task);
    return task;
  }

  async loadAllNodes(name, options = {}) {
    const record = this._require(name);
    if (typeof this.client?.forEachNode !== 'function') return [await this.load(record.name, options)];
    const results = await this.client.forEachNode(async (node, nodeMeta) => {
      const result = await node.sendCommand(['FUNCTION', 'LOAD', ...(options.replace ?? record.replace ? ['REPLACE'] : []), record.source], options);
      const scope = `node:${nodeMeta?.id || nodeMeta?.endpoint?.host || node?.options?.host || 'unknown'}:${nodeMeta?.endpoint?.port || node?.options?.port || ''}`;
      this._markLoaded(record, scope, result);
      this.metrics.loads++;
      return result;
    }, { roles: options.roles || ['master'] });
    return results;
  }

  async preload(options = {}) {
    this._assertOpen();
    const concurrency = Math.max(1, Number(options.concurrency) || this.defaultConcurrency);
    const names = Array.from(this.libraries.keys());
    const results = new Array(names.length);
    let cursor = 0;

    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, names.length)) }, async () => {
      while (cursor < names.length) {
        const index = cursor++;
        const name = names[index];
        try {
          const result = options.allNodes
            ? await this.loadAllNodes(name, options)
            : await this.load(name, options);
          results[index] = { name, ok: true, result };
        } catch (error) {
          results[index] = { name, ok: false, error };
          if (options.failFast) throw error;
        }
      }
    }));

    return results;
  }

  deploy(options = {}) {
    return this.preload({ ...options, allNodes: options.allNodes !== false });
  }

  call(name, keys = [], args = [], options = {}) {
    this._assertOpen();
    const functionName = normalizeName(name, 'function');
    const keyList = Array.isArray(keys) ? keys : [keys];
    const argumentList = Array.isArray(args) ? args : [args];
    const command = options.readOnly ? 'FCALL_RO' : 'FCALL';
    const payload = [command, functionName, keyList.length, ...keyList, ...argumentList];
    this.metrics.calls++;
    if (keyList.length && typeof this.client?.sendCommandToKey === 'function') {
      return this.client.sendCommandToKey(keyList[0], payload, options);
    }
    return this.client.sendCommand(payload, options);
  }

  callReadonly(name, keys = [], args = [], options = {}) {
    return this.call(name, keys, args, { ...options, readOnly: true });
  }

  list(options = {}) {
    return this.client.sendCommand(['FUNCTION', 'LIST', ...(options.withCode ? ['WITHCODE'] : [])], options);
  }

  async delete(name, options = {}) {
    const library = normalizeName(name);
    const result = await this.client.sendCommand(['FUNCTION', 'DELETE', library], options);
    this.loaded.delete(library);
    return result;
  }

  async flush(mode = 'ASYNC', options = {}) {
    const normalized = String(mode || 'ASYNC').toUpperCase();
    const result = await this.client.sendCommand(['FUNCTION', 'FLUSH', normalized], options);
    this.invalidate();
    return result;
  }

  dump(options = {}) { return this.client.sendCommand(['FUNCTION', 'DUMP'], options); }
  restore(payload, policy = 'APPEND', options = {}) {
    return this.client.sendCommand(['FUNCTION', 'RESTORE', payload, String(policy || 'APPEND').toUpperCase()], options);
  }

  invalidate(name = undefined, scope = undefined) {
    if (name == null) {
      this.loaded.clear();
    } else {
      const library = String(name);
      if (scope == null) this.loaded.delete(library);
      else this.loaded.get(library)?.delete(String(scope));
    }
    this.metrics.invalidations++;
    return this;
  }

  isLoaded(name, scope = undefined) {
    const scopes = this.loaded.get(String(name));
    if (!scopes) return false;
    if (scope == null) return scopes.size > 0;
    return scopes.has(String(scope));
  }

  manifest() {
    return Array.from(this.libraries.values(), (record) => ({
      name: record.name,
      version: record.version,
      checksum: record.checksum,
      sourceBytes: record.sourceBytes,
      minimumVersion: record.minimumVersion,
      functions: record.functions.slice(),
      metadata: { ...record.metadata },
      loadedScopes: Array.from(this.loaded.get(record.name)?.entries() || [], ([scope, state]) => ({
        scope,
        checksum: state.checksum,
        loadedAt: state.loadedAt,
        result: state.result,
      })),
    }));
  }

  snapshot() {
    return {
      registered: this.libraries.size,
      loadedLibraries: Array.from(this.loaded.values()).filter((scopes) => scopes.size > 0).length,
      inFlightLoads: this.inFlight.size,
      metrics: { ...this.metrics },
      manifest: this.manifest(),
    };
  }

  close() {
    this.closed = true;
    this.inFlight.clear();
    this.loaded.clear();
  }

  _markLoaded(record, scope, result) {
    let scopes = this.loaded.get(record.name);
    if (!scopes) this.loaded.set(record.name, (scopes = new Map()));
    scopes.set(String(scope), {
      checksum: record.checksum,
      loadedAt: Date.now(),
      result: Buffer.isBuffer(result) ? result.toString('utf8') : result,
    });
  }

  _loadedState(name, scope) {
    return this.loaded.get(String(name))?.get(String(scope)) || null;
  }

  _require(name) {
    const record = this.libraries.get(String(name));
    if (!record) {
      const error = new Error(`Redis function library [${name}] is not registered.`);
      error.code = 'REDIS_FUNCTION_NOT_REGISTERED';
      throw error;
    }
    return record;
  }

  _recordFailure(error, library, command) {
    this.metrics.failures++;
    this.metrics.lastError = { ...publicError(error), library, command, at: Date.now() };
  }

  _assertOpen() {
    if (!this.closed) return;
    const error = new Error('Redis function manager is closed.');
    error.code = 'REDIS_FUNCTION_MANAGER_CLOSED';
    throw error;
  }
}

export default FunctionManager;
export class RedisFunctionManager extends FunctionManager {}
