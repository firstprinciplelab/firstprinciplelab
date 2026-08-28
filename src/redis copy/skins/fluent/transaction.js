'use strict';

// src/redis/skins/fluent/transaction.js

import { Buffer } from 'node:buffer';
import { calculateSlot } from '../../utils/crc16.js';

const TX_STATE = Object.freeze({
  BUILDING: 'building',
  WATCHING: 'watching',
  EXECUTING: 'executing',
  EXECUTED: 'executed',
  DISCARDED: 'discarded',
  FAILED: 'failed',
});

const DEFAULT_OPTIONS = Object.freeze({
  validateClusterKeys: true,
  observable: false,
  redact: true,
  detailed: false,
  commandLimit: 100_000,
  timeoutMs: 0,
  isolate: true,
  acquireTimeoutMs: 5_000,
  destroyLeaseOnError: true,
  events: null,
  observer: null,
});

let TX_ID = 0;

export class TransactionChainError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'TransactionChainError';
    this.code = options.code || 'TX_ERROR';
    this.transactionId = options.transactionId;
    this.command = options.command;
    this.commandIndex = options.commandIndex;
    this.cause = options.cause;
    this.detail = options.detail;
  }
}

function nextTransactionId() {
  TX_ID++;
  if (TX_ID > Number.MAX_SAFE_INTEGER) TX_ID = 1;
  return TX_ID;
}

function normalizeOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};

  return {
    validateClusterKeys: opts.validateClusterKeys !== false,
    observable: opts.observable === true,
    redact: opts.redact !== false,
    detailed: opts.detailed === true,
    commandLimit: Number.isSafeInteger(Number(opts.commandLimit)) && Number(opts.commandLimit) > 0
      ? Number(opts.commandLimit)
      : DEFAULT_OPTIONS.commandLimit,
    timeoutMs: Number.isFinite(Number(opts.timeoutMs)) && Number(opts.timeoutMs) > 0
      ? Number(opts.timeoutMs)
      : DEFAULT_OPTIONS.timeoutMs,
    isolate: opts.isolate !== false,
    acquireTimeoutMs: Number.isFinite(Number(opts.acquireTimeoutMs)) && Number(opts.acquireTimeoutMs) > 0
      ? Number(opts.acquireTimeoutMs)
      : DEFAULT_OPTIONS.acquireTimeoutMs,
    destroyLeaseOnError: opts.destroyLeaseOnError !== false,
    events: opts.events || null,
    observer: opts.observer || null,
    keys: Array.isArray(opts.keys) ? opts.keys.slice() : [],
  };
}

function nowMs() {
  return Date.now();
}

function isCommandArray(value) {
  return Array.isArray(value) && value.length > 0;
}

function normalizeCommandName(name) {
  if (Buffer.isBuffer(name)) return name.toString('utf8').toUpperCase();

  const out = String(name || '').trim().toUpperCase();
  if (!out) {
    throw new TransactionChainError('Redis command name must not be empty.', {
      code: 'TX_INVALID_COMMAND',
    });
  }
  return out;
}

function normalizeCommandArray(command) {
  if (!Array.isArray(command) || command.length === 0) {
    throw new TransactionChainError('Transaction command must be a non-empty array.', {
      code: 'TX_INVALID_COMMAND',
    });
  }

  return [normalizeCommandName(command[0]), ...command.slice(1)];
}

function flattenHash(input) {
  const out = [];

  if (input instanceof Map) {
    for (const [field, value] of input.entries()) out.push(field, value);
    return out;
  }

  if (Array.isArray(input)) {
    if (input.length % 2 !== 0) {
      throw new TransactionChainError('HSET flat array must contain an even number of items.', {
        code: 'TX_INVALID_COMMAND',
        command: 'HSET',
      });
    }
    return input.slice();
  }

  if (input && typeof input === 'object' && !Buffer.isBuffer(input) && !(input instanceof Uint8Array)) {
    for (const [field, value] of Object.entries(input)) out.push(field, value);
    return out;
  }

  throw new TransactionChainError('HSET object form expects object, Map, or flat field/value array.', {
    code: 'TX_INVALID_COMMAND',
    command: 'HSET',
  });
}

function flattenStreamFields(input) {
  const out = [];

  if (input instanceof Map) {
    for (const [field, value] of input.entries()) out.push(field, value);
    return out;
  }

  if (Array.isArray(input)) {
    if (input.length > 0 && Array.isArray(input[0])) {
      for (const pair of input) {
        if (!Array.isArray(pair) || pair.length !== 2) {
          throw new TransactionChainError('XADD pair arrays must contain [field, value].', {
            code: 'TX_INVALID_COMMAND',
            command: 'XADD',
          });
        }
        out.push(pair[0], pair[1]);
      }
      return out;
    }

    if (input.length % 2 !== 0) {
      throw new TransactionChainError('XADD flat array must contain an even number of items.', {
        code: 'TX_INVALID_COMMAND',
        command: 'XADD',
      });
    }

    return input.slice();
  }

  if (input && typeof input === 'object' && !Buffer.isBuffer(input) && !(input instanceof Uint8Array)) {
    for (const [field, value] of Object.entries(input)) out.push(field, value);
    return out;
  }

  throw new TransactionChainError('XADD fields must be object, Map, pair array, or flat array.', {
    code: 'TX_INVALID_COMMAND',
    command: 'XADD',
  });
}

function redactCommand(command) {
  const out = command.slice();
  const name = String(out[0] || '').toUpperCase();

  if (name === 'SET' && out.length > 2) out[2] = '[redacted]';

  if (name === 'MSET' || name === 'MSETNX') {
    for (let i = 2; i < out.length; i += 2) out[i] = '[redacted]';
  }

  if (name === 'HSET') {
    for (let i = 3; i < out.length; i += 2) out[i] = '[redacted]';
  }

  if (name === 'XADD') {
    for (let i = 4; i < out.length; i += 2) out[i] = '[redacted]';
  }

  if (name === 'EVAL') out[1] = '[lua]';

  return out;
}

function commandName(command) {
  return String(command?.[0] || '').toUpperCase();
}

function pushRange(out, args, start, endExclusive, step = 1) {
  for (let i = start; i < endExclusive; i += step) {
    if (args[i] !== undefined) out.push(args[i]);
  }
}

function extractCommandKeys(command) {
  if (!Array.isArray(command) || command.length === 0) return [];

  const cmd = commandName(command);
  const keys = [];

  switch (cmd) {
    case 'PING':
    case 'AUTH':
    case 'HELLO':
    case 'SELECT':
    case 'MULTI':
    case 'EXEC':
    case 'DISCARD':
    case 'UNWATCH':
    case 'SCRIPT':
    case 'CLIENT':
      return [];

    case 'EVAL':
    case 'EVALSHA':
    case 'EVAL_RO':
    case 'EVALSHA_RO': {
      const numKeys = Number(command[2]);
      if (!Number.isFinite(numKeys) || numKeys <= 0) return [];
      return command.slice(3, 3 + numKeys);
    }

    case 'MGET':
    case 'DEL':
    case 'UNLINK':
    case 'EXISTS':
    case 'TOUCH':
      pushRange(keys, command, 1, command.length);
      return keys;

    case 'MSET':
    case 'MSETNX':
      pushRange(keys, command, 1, command.length, 2);
      return keys;

    case 'RENAME':
    case 'RENAMENX':
    case 'SMOVE':
    case 'RPOPLPUSH':
    case 'BRPOPLPUSH':
    case 'LMOVE':
    case 'BLMOVE':
      if (command[1] !== undefined) keys.push(command[1]);
      if (command[2] !== undefined) keys.push(command[2]);
      return keys;

    case 'BLPOP':
    case 'BRPOP':
    case 'BZPOPMIN':
    case 'BZPOPMAX':
      pushRange(keys, command, 1, Math.max(1, command.length - 1));
      return keys;

    case 'XREAD':
    case 'XREADGROUP': {
      const idx = command.findIndex((v) => String(v).toUpperCase() === 'STREAMS');
      if (idx !== -1) {
        const count = Math.floor((command.length - idx - 1) / 2);
        pushRange(keys, command, idx + 1, idx + 1 + count);
      }
      return keys;
    }

    default:
      if (command[1] !== undefined) keys.push(command[1]);
      return keys;
  }
}

function unique(values) {
  const out = [];
  const seen = new Set();

  for (const v of values) {
    const s = Buffer.isBuffer(v) ? v.toString('base64') : String(v);
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(v);
  }

  return out;
}

function formatDuration(startedAt) {
  return startedAt ? nowMs() - startedAt : undefined;
}

function makeTimeoutPromise(ms, signal, tx) {
  if ((!ms || ms <= 0) && !signal) return null;

  let timer = null;
  let abortHandler = null;

  const promise = new Promise((_, reject) => {
    if (signal?.aborted) {
      reject(new TransactionChainError('Transaction was aborted before execution.', {
        code: 'TX_ABORTED',
        transactionId: tx.id,
      }));
      return;
    }

    if (ms && ms > 0) {
      timer = setTimeout(() => {
        reject(new TransactionChainError(`Transaction timed out after ${ms}ms.`, {
          code: 'TX_TIMEOUT',
          transactionId: tx.id,
        }));
      }, ms);
    }

    if (signal) {
      abortHandler = () => {
        reject(new TransactionChainError('Transaction was aborted.', {
          code: 'TX_ABORTED',
          transactionId: tx.id,
        }));
      };
      signal.addEventListener('abort', abortHandler, { once: true });
    }
  });

  const cleanup = () => {
    if (timer) clearTimeout(timer);
    if (signal && abortHandler) {
      try { signal.removeEventListener('abort', abortHandler); } catch {}
    }
  };

  return { promise, cleanup };
}

/**
 * Production-grade Redis Transaction Chain.
 *
 * Important Redis semantics:
 * - WATCH/UNWATCH are immediate control commands because Redis requires WATCH before MULTI.
 * - queued transaction commands are not sent until exec().
 * - Redis transactions are atomic in execution order, but they do not provide SQL-style rollback.
 */
export class TransactionChain {
  constructor(client, options = {}) {
    this.client = client;
    this.options = normalizeOptions(options);

    this.id = nextTransactionId();
    this.pipeline = [];
    this._watchedKeys = [];
    this._keyHints = this.options.keys.slice();
    this._controlPromises = [];
    this._state = TX_STATE.BUILDING;
    this._executed = false;
    this._discarded = false;
    this._failed = false;
    this._aborted = false;
    this._lastResult = undefined;
    this._lastError = null;
    this._routeKey = undefined;
    this._lease = null;
    this._leasePromise = null;
    this._executionClient = null;
    this._leaseDirty = false;

    const proxy = new Proxy(this, {
      get: (target, prop, receiver) => {
        if (prop === 'then') return undefined;
        if (prop === Symbol.toStringTag) return 'TransactionChain';

        if (prop in target) {
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        }

        if (typeof prop === 'symbol') return undefined;

        return (...args) => {
          target.command(String(prop).toUpperCase(), ...args);
          return target._self();
        };
      },
    });

    this._proxy = proxy;
    return proxy;
  }

  get length() {
    return this.pipeline.length;
  }

  command(name, ...args) {
    this._assertMutable();

    if (this.pipeline.length >= this.options.commandLimit) {
      throw this._error('TX_INVALID_COMMAND', `Transaction command limit exceeded (${this.options.commandLimit}).`, {
        command: String(name || '').toUpperCase(),
      });
    }

    const command = [normalizeCommandName(name), ...args];

    this.pipeline.push(command);
    this._emit('transaction:queued', {
      commandCount: this.pipeline.length,
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
    });

    return this._self();
  }

  add(command) {
    return this.raw(command);
  }

  raw(command) {
    this._assertMutable();

    const normalized = normalizeCommandArray(command);

    if (this.pipeline.length >= this.options.commandLimit) {
      throw this._error('TX_INVALID_COMMAND', `Transaction command limit exceeded (${this.options.commandLimit}).`, {
        command: commandName(normalized),
      });
    }

    this.pipeline.push(normalized);
    return this._self();
  }

  set(key, value, ...options) {
    return this.command('SET', key, value, ...options);
  }

  get(key) {
    return this.command('GET', key);
  }

  del(...keys) {
    return this.command('DEL', ...keys);
  }

  hset(key, fieldOrObject, value = undefined) {
    if (value === undefined && fieldOrObject && typeof fieldOrObject === 'object' && !Buffer.isBuffer(fieldOrObject)) {
      return this.command('HSET', key, ...flattenHash(fieldOrObject));
    }

    return this.command('HSET', key, fieldOrObject, value);
  }

  expire(key, seconds) {
    return this.command('EXPIRE', key, seconds);
  }

  incr(key) {
    return this.command('INCR', key);
  }

  incrBy(key, amount) {
    return this.command('INCRBY', key, amount);
  }

  xadd(stream, id = '*', data = {}) {
    return this.command('XADD', stream, id, ...flattenStreamFields(data));
  }

  watch(...keys) {
    this._assertNotExecutedOrDiscarded();

    const list = this._normalizeKeys(keys);
    if (list.length === 0) {
      throw this._error('TX_WATCH_FAILED', 'watch() requires at least one key.');
    }

    this._watchedKeys.push(...list);
    this._state = TX_STATE.WATCHING;

    const routeKey = this._resolveRouteKey(list);
    const promise = this._send(['WATCH', ...list], routeKey);
    promise.catch(() => {});

    this._controlPromises.push(promise);

    return this._self();
  }

  async watchNow(...keys) {
    this.watch(...keys);
    await this._awaitControl();
    return this._self();
  }

  unwatch() {
    this._assertNotExecutedOrDiscarded();

    const routeKey = this._routeKey || this._watchedKeys[0] || this._keyHints[0];
    this._watchedKeys.length = 0;
    this._state = TX_STATE.BUILDING;

    const promise = this._send(['UNWATCH'], routeKey);
    promise.catch(() => {});

    this._controlPromises.push(promise);

    return this._self();
  }

  async unwatchNow() {
    this.unwatch();
    await this._awaitControl();
    return this._self();
  }

  key(key) {
    this._assertMutable();
    this._keyHints.push(key);
    return this._self();
  }

  keys(...keys) {
    if (keys.length === 0) return this._allKeys();

    this._assertMutable();
    const list = this._normalizeKeys(keys);
    this._keyHints.push(...list);
    return this._self();
  }

  allKeys() {
    return this._allKeys();
  }

  slot() {
    const keys = this._allKeys();
    if (keys.length === 0) return undefined;
    this.assertSameSlot();
    return calculateSlot(keys[0]);
  }

  slotInfo() {
    const keys = this._allKeys();
    return {
      slot: keys.length ? this.slot() : undefined,
      keys,
      commandCount: this.pipeline.length,
      watchedKeys: this._watchedKeys.slice(),
    };
  }

  assertSameSlot() {
    const keys = this._allKeys();
    if (keys.length <= 1) return this._self();

    const firstSlot = calculateSlot(keys[0]);

    for (let i = 1; i < keys.length; i++) {
      const actual = calculateSlot(keys[i]);
      if (actual !== firstSlot) {
        throw this._error('TX_CLUSTER_CROSS_SLOT', 'Transaction keys must hash to the same Redis Cluster slot.', {
          detail: {
            expectedSlot: firstSlot,
            actualSlot: actual,
            keyIndex: i,
            key: keys[i],
          },
        });
      }
    }

    return this._self();
  }

  commands() {
    return this.pipeline.map((cmd) => cmd.slice());
  }

  toPipeline(options = {}) {
    const includeWatch = options.includeWatch === true;
    const out = [];

    if (includeWatch && this._watchedKeys.length) out.push(['WATCH', ...this._watchedKeys]);

    out.push(['MULTI']);
    for (const cmd of this.pipeline) out.push(cmd.slice());
    out.push(['EXEC']);

    return out;
  }

  preview(options = {}) {
    const redact = options.redact ?? this.options.redact;

    return {
      id: this.id,
      state: this._state,
      commandCount: this.pipeline.length,
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
      routeKey: this._routeKey || this._allKeys()[0],
      commands: this.pipeline.map((cmd) => redact ? redactCommand(cmd) : cmd.slice()),
      watchedKeys: redact ? this._watchedKeys.map(() => '[redacted]') : this._watchedKeys.slice(),
      redacted: !!redact,
    };
  }

  clear() {
    this._assertMutable();
    this.pipeline.length = 0;
    return this._self();
  }

  reset() {
    this.pipeline.length = 0;
    this._watchedKeys.length = 0;
    this._keyHints = this.options.keys.slice();
    this._controlPromises.length = 0;
    this._state = TX_STATE.BUILDING;
    this._executed = false;
    this._discarded = false;
    this._failed = false;
    this._aborted = false;
    this._lastResult = undefined;
    this._lastError = null;
    this._routeKey = undefined;
    this._leaseDirty = false;
    return this._self();
  }

  clone() {
    const next = new TransactionChain(this.client, this.options);
    next.pipeline = this.pipeline.map((cmd) => cmd.slice());
    next._watchedKeys = this._watchedKeys.slice();
    next._keyHints = this._keyHints.slice();
    next._state = next._watchedKeys.length ? TX_STATE.WATCHING : TX_STATE.BUILDING;
    return next;
  }

  isEmpty() {
    return this.pipeline.length === 0;
  }

  isExecuted() {
    return this._executed;
  }

  isDiscarded() {
    return this._discarded;
  }

  isAborted() {
    return this._aborted;
  }

  state() {
    return this._state;
  }

  lastResult() {
    return this._lastResult;
  }

  lastError() {
    return this._lastError;
  }

  async exec(options = {}) {
    this._assertClient();
    this._assertNotExecutedOrDiscarded();

    const opts = {
      detailed: options.detailed ?? this.options.detailed,
      timeoutMs: options.timeoutMs ?? this.options.timeoutMs,
      signal: options.signal,
    };

    if (opts.signal?.aborted) {
      throw this._error('TX_ABORTED', 'Transaction was aborted before execution.');
    }

    if (this.pipeline.length === 0 && this._watchedKeys.length === 0) {
      this._executed = true;
      this._state = TX_STATE.EXECUTED;
      this._lastResult = [];
      return opts.detailed ? this._detailedResult({
        ok: true,
        aborted: false,
        multi: undefined,
        queued: [],
        results: [],
        durationMs: 0,
      }) : [];
    }

    if (this.options.validateClusterKeys) this.assertSameSlot();

    const startedAt = nowMs();
    const routeKey = this._routeKey || this._allKeys()[0];

    this._state = TX_STATE.EXECUTING;
    this._emit('transaction:exec:start', {
      commandCount: this.pipeline.length,
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
    });

    await this._awaitControl();

    const promises = [];
    promises.push(this._send(['MULTI'], routeKey));

    for (const cmd of this.pipeline) {
      promises.push(this._send(cmd, routeKey));
    }

    promises.push(this._send(['EXEC'], routeKey));

    const all = Promise.all(promises);
    all.catch(() => {});

    const timeout = makeTimeoutPromise(opts.timeoutMs, opts.signal, this);

    try {
      const replies = timeout
        ? await Promise.race([all, timeout.promise]).finally(timeout.cleanup)
        : await all;

      const multi = replies[0];
      const queued = replies.slice(1, -1);
      const results = replies[replies.length - 1];
      const aborted = results === null;

      this._executed = true;
      this._aborted = aborted;
      this._state = TX_STATE.EXECUTED;
      this._lastResult = results;

      this._emit(aborted ? 'transaction:exec:abort' : 'transaction:exec:success', {
        commandCount: this.pipeline.length,
        watchedKeysCount: this._watchedKeys.length,
        keySlots: this._safeSlots(),
        durationMs: formatDuration(startedAt),
        aborted,
      });

      if (opts.detailed) {
        return this._detailedResult({
          ok: !aborted,
          aborted,
          multi,
          queued,
          results,
          durationMs: formatDuration(startedAt),
        });
      }

      return results;
    } catch (err) {
      this._failed = true;
      this._state = TX_STATE.FAILED;
      this._lastError = err;
      this._leaseDirty = true;

      const wrapped = err instanceof TransactionChainError
        ? err
        : this._error('TX_EXEC_FAILED', err?.message || 'Transaction execution failed.', {
            cause: err,
          });

      this._emit('transaction:exec:error', {
        commandCount: this.pipeline.length,
        watchedKeysCount: this._watchedKeys.length,
        keySlots: this._safeSlots(),
        durationMs: formatDuration(startedAt),
        errorCode: wrapped.code,
      });

      throw wrapped;
    } finally {
      await this._releaseLease({ destroy: this._leaseDirty && this.options.destroyLeaseOnError });
    }
  }

  async discard() {
    this._assertClient();

    if (this._executed) {
      throw this._error('TX_ALREADY_EXECUTED', 'Cannot discard a transaction that has already executed.');
    }

    if (this._discarded) return 'OK';

    const routeKey = this._routeKey || this._watchedKeys[0] || this._keyHints[0];

    this.pipeline.length = 0;
    this._discarded = true;
    this._state = TX_STATE.DISCARDED;

    try {
      await this._awaitControl();

      const result = this._watchedKeys.length
        ? await this._send(['UNWATCH'], routeKey)
        : 'OK';

      this._watchedKeys.length = 0;

      this._emit('transaction:discard', {
        commandCount: 0,
        watchedKeysCount: 0,
        keySlots: [],
      });

      return result;
    } catch (err) {
      this._leaseDirty = true;
      throw this._error('TX_DISCARD_FAILED', err?.message || 'Transaction discard failed.', {
        cause: err,
      });
    } finally {
      await this._releaseLease({ destroy: this._leaseDirty && this.options.destroyLeaseOnError });
    }
  }

  async retryOnAbort(retries, fn) {
    const max = Number.isSafeInteger(Number(retries)) && Number(retries) >= 0
      ? Number(retries)
      : 0;

    let last;

    for (let attempt = 0; attempt <= max; attempt++) {
      const tx = attempt === 0 ? this : this.clone().reset();
      last = await fn(tx, attempt);

      if (tx.isExecuted()) {
        const result = tx.lastResult();
        if (result !== null) return result;
      }

      if (last !== null) return last;
    }

    return last;
  }

  _detailedResult({ ok, aborted, multi, queued, results, durationMs }) {
    return {
      ok,
      aborted,
      transactionId: this.id,
      state: this._state,
      multi,
      queued,
      results,
      commands: this.commands(),
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
      durationMs,
    };
  }

  _normalizeKeys(keys) {
    const list = keys.length === 1 && Array.isArray(keys[0]) ? keys[0] : keys;
    return list.filter((k) => k !== undefined && k !== null);
  }

  _allKeys() {
    const keys = [];

    keys.push(...this._keyHints);
    keys.push(...this._watchedKeys);

    for (const cmd of this.pipeline) {
      keys.push(...extractCommandKeys(cmd));
    }

    return unique(keys);
  }

  _resolveRouteKey(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    const routeKey = this._routeKey || list[0] || this._keyHints[0];

    if (routeKey !== undefined) this._routeKey = routeKey;

    return routeKey;
  }

  _safeSlots() {
    try {
      return unique(this._allKeys().map((key) => calculateSlot(key)));
    } catch {
      return [];
    }
  }

  async _send(args, routeKey = undefined) {
    const target = await this._getExecutionClient(routeKey);

    if (routeKey !== undefined && typeof target.sendCommandToKey === 'function') {
      return target.sendCommandToKey(routeKey, args, { dedicated: false, role: 'transaction' });
    }

    return target.sendCommand(args, { dedicated: false, role: 'transaction' });
  }

  _shouldIsolate() {
    if (!this.options.isolate) return false;
    if (!this.client || typeof this.client.acquireRole !== 'function') return false;
    if (this.client.options?.roles?.enabled === false) return false;
    return true;
  }

  async _getExecutionClient(routeKey = undefined) {
    if (this._executionClient) return this._executionClient;
    if (!this._shouldIsolate()) return this.client;

    if (!this._leasePromise) {
      this._leasePromise = Promise.resolve(this.client.acquireRole('transaction', {
        timeoutMs: this.options.acquireTimeoutMs,
        routeKey,
      })).then((lease) => {
        this._lease = lease;
        this._executionClient = lease?.client || lease?.resource;
        if (!this._executionClient) {
          throw this._error('TX_LEASE_INVALID', 'Transaction connection pool returned an invalid lease.');
        }
        this._emit('transaction:lease:acquired', {
          leaseId: lease.id,
          role: lease.role || 'transaction',
        });
        return this._executionClient;
      }).catch((error) => {
        this._leasePromise = null;
        throw this._error('TX_LEASE_ACQUIRE_FAILED', error?.message || 'Failed to acquire transaction connection.', {
          cause: error,
        });
      });
    }

    return this._leasePromise;
  }

  async _releaseLease(options = {}) {
    const lease = this._lease;
    this._lease = null;
    this._leasePromise = null;
    this._executionClient = null;
    if (!lease) return;

    if (options.destroy === true && typeof lease.markDirty === 'function') lease.markDirty();
    try {
      await lease.release({ destroy: options.destroy === true });
      this._emit('transaction:lease:released', {
        leaseId: lease.id,
        destroyed: options.destroy === true,
      });
    } catch (error) {
      this._emit('transaction:lease:error', {
        leaseId: lease.id,
        errorCode: error?.code,
      });
    }
  }

  async dispose() {
    if (!this._executed && !this._discarded && this._watchedKeys.length) {
      try { await this._send(['UNWATCH'], this._routeKey || this._watchedKeys[0]); }
      catch { this._leaseDirty = true; }
    }
    await this._releaseLease({ destroy: this._leaseDirty });
  }

  async [Symbol.asyncDispose]() {
    await this.dispose();
  }

  async _awaitControl() {
    if (!this._controlPromises.length) return [];

    const promises = this._controlPromises.slice();
    return Promise.all(promises);
  }

  _assertClient() {
    if (!this.client || typeof this.client.sendCommand !== 'function') {
      throw this._error('TX_CLIENT_MISSING_SEND_COMMAND', 'TransactionChain requires a client with sendCommand(args).');
    }
  }

  _assertMutable() {
    this._assertNotExecutedOrDiscarded();

    if (this._state === TX_STATE.EXECUTING) {
      throw this._error('TX_INVALID_STATE', 'Cannot mutate a transaction while it is executing.');
    }

    if (this._state === TX_STATE.FAILED) {
      throw this._error('TX_INVALID_STATE', 'Cannot mutate a failed transaction. Use reset() or clone().');
    }
  }

  _assertNotExecutedOrDiscarded() {
    if (this._executed) {
      throw this._error('TX_ALREADY_EXECUTED', 'Transaction has already been executed. Use clone() or reset().');
    }

    if (this._discarded) {
      throw this._error('TX_ALREADY_DISCARDED', 'Transaction has already been discarded. Use clone() or reset().');
    }
  }

  _self() {
    return this._proxy || this;
  }

  _emit(event, payload) {
    if (!this.options.observable && !this.options.observer && !this.options.events) return;

    const safePayload = {
      id: this.id,
      transactionId: this.id,
      commandCount: this.pipeline.length,
      watchedKeysCount: this._watchedKeys.length,
      keySlots: this._safeSlots(),
      ...payload,
    };

    const observer = this.options.observer;
    if (typeof observer === 'function') {
      try { observer(event, safePayload); } catch {}
    } else if (observer && typeof observer === 'object') {
      const fn = observer[event] || observer[event.replace('transaction:', '')];
      if (typeof fn === 'function') {
        try { fn(safePayload); } catch {}
      }
    }

    if (this.client && typeof this.client.listeners === 'function' && typeof this.client.emit === 'function') {
      if (this.client.listenerCount(event) > 0) {
        try { this.client.emit(event, safePayload); } catch {}
      }
    }

    const dispatcher = this.options.events;
    if (dispatcher) {
      const rawnodeEvent = `redis:${event}`;
      try {
        if (typeof dispatcher.dispatch === 'function') {
          Promise.resolve(dispatcher.dispatch(rawnodeEvent, safePayload)).catch(() => {});
        } else if (typeof dispatcher.emit === 'function') {
          dispatcher.emit(rawnodeEvent, safePayload);
        }
      } catch {}
    }
  }

  _error(code, message, extra = {}) {
    return new TransactionChainError(message, {
      code,
      transactionId: this.id,
      ...extra,
    });
  }
}
