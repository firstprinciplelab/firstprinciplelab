'use strict';
// src/redis/core/pubsub.js
import { Buffer } from 'node:buffer';
import { EventEmitter } from 'node:events';
import { RedisConnection } from './connection.js';
import { encodeCommandParts as encodeCommand } from '../utils/encoders.js';
import { JsonParsePool } from '../utils/json-pool.js';

const KINDS = Object.freeze({
  channel: Object.freeze({ subscribe: 'SUBSCRIBE', unsubscribe: 'UNSUBSCRIBE', message: 'message', ack: 'subscribe', unack: 'unsubscribe' }),
  pattern: Object.freeze({ subscribe: 'PSUBSCRIBE', unsubscribe: 'PUNSUBSCRIBE', message: 'pmessage', ack: 'psubscribe', unack: 'punsubscribe' }),
  sharded: Object.freeze({ subscribe: 'SSUBSCRIBE', unsubscribe: 'SUNSUBSCRIBE', message: 'smessage', ack: 'ssubscribe', unack: 'sunsubscribe' }),
});

let NEXT_SUBSCRIPTION_ID = 0;

function nextSubscriptionId() {
  NEXT_SUBSCRIPTION_ID = NEXT_SUBSCRIPTION_ID >= Number.MAX_SAFE_INTEGER ? 1 : NEXT_SUBSCRIPTION_ID + 1;
  return NEXT_SUBSCRIPTION_ID;
}

function asString(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function copyWireValue(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  return String(value);
}

function identity(value) {
  if (Buffer.isBuffer(value)) return `b:${value.toString('base64')}`;
  if (value instanceof Uint8Array) {
    return `b:${Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64')}`;
  }
  return `s:${String(value)}`;
}

function normalizeNames(input) {
  const list = Array.isArray(input) ? input : [input];
  const out = [];
  const seen = new Set();
  for (const value of list) {
    if (value === undefined || value === null) continue;
    const key = identity(value);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, value: copyWireValue(value), display: asString(value) });
  }
  return out;
}

function decodePayload(value, returnBuffers) {
  if (returnBuffers) {
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    return Buffer.from(String(value ?? ''));
  }
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function fnv1a(value) {
  const bytes = Buffer.isBuffer(value)
    ? value
    : (value instanceof Uint8Array
      ? Buffer.from(value.buffer, value.byteOffset, value.byteLength)
      : Buffer.from(String(value)));
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
  }
  return hash >>> 0;
}

function looksLikeJsonBuffer(buffer) {
  for (let i = 0; i < buffer.length; i++) {
    const code = buffer[i];
    if (code === 32 || code === 9 || code === 10 || code === 13) continue;
    return code === 123 || code === 91;
  }
  return false;
}

function looksLikeJsonString(value) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 32 || code === 9 || code === 10 || code === 13) continue;
    return code === 123 || code === 91;
  }
  return false;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

class SubscriptionState extends EventEmitter {
  constructor(manager, kind, names, handler, options = {}) {
    super();
    this.id = nextSubscriptionId();
    this.manager = manager;
    this.kind = kind;
    this.names = names;
    this.handler = typeof handler === 'function' ? handler : null;
    this.json = options.json === true;
    this.serial = options.serial === true;
    this.paused = false;
    this.closed = false;
    this.createdAt = Date.now();
    this._pending = new Set(names.map((name) => name.key));
    this._ready = deferred();
    this._serialChain = Promise.resolve();
  }

  ready() { return this._ready.promise; }

  _ack(key) {
    if (this.closed) return;
    this._pending.delete(key);
    if (this._pending.size === 0) {
      this._ready.resolve(this.publicHandle);
      this.emit('ready', this.publicHandle);
    }
  }

  _fail(error) {
    if (this.closed) return;
    this._ready.reject(error);
    this.emit('error', error);
  }

  pause() { this.paused = true; this.emit('pause'); return this.publicHandle; }
  resume() { this.paused = false; this.emit('resume'); return this.publicHandle; }
  unsubscribe() { return this.manager._removeHandle(this); }
  close() { return this.unsubscribe(); }

  dispatch(task) {
    if (this.closed || this.paused || !this.handler) return;
    if (!this.serial) {
      this.manager._enqueueHandler(task, this);
      return;
    }
    this._serialChain = this._serialChain
      .then(() => this.manager._runHandler(task, this), () => this.manager._runHandler(task, this))
      .catch(() => {});
  }
}

function callableHandle(state) {
  const off = () => state.unsubscribe();
  Object.defineProperties(off, {
    id: { enumerable: true, get: () => state.id },
    kind: { enumerable: true, get: () => state.kind },
    names: { enumerable: true, get: () => state.names.map((entry) => entry.value) },
    paused: { enumerable: true, get: () => state.paused },
    closed: { enumerable: true, get: () => state.closed },
    handle: { enumerable: false, value: state },
  });
  off.ready = () => state.ready();
  off.pause = () => state.pause();
  off.resume = () => state.resume();
  off.unsubscribe = () => state.unsubscribe();
  off.close = () => state.close();
  off.on = (...args) => { state.on(...args); return off; };
  off.once = (...args) => { state.once(...args); return off; };
  off.off = (...args) => { state.off(...args); return off; };
  off[Symbol.asyncDispose] = () => state.unsubscribe();
  state.publicHandle = off;
  return off;
}

export class PubSubManager {
  constructor(options = {}, clientEmit = undefined) {
    this.options = options || {};
    this.clientEmit = typeof clientEmit === 'function' ? clientEmit : () => {};

    const config = this.options.pubsub && typeof this.options.pubsub === 'object' ? this.options.pubsub : {};
    const json = config.json && typeof config.json === 'object' ? config.json : {};

    this.poolSize = Math.max(1, Number(config.poolSize) || 1);
    this.maxHandlerConcurrency = Math.max(1, Number(config.maxHandlerConcurrency) || 64);
    this.maxBacklog = Math.max(0, Number(config.maxBacklog) || 10_000);
    this.handlerOverflow = config.handlerOverflow || config.overflow || 'drop-oldest';
    this.handlerTimeoutMs = Math.max(0, Number(config.handlerTimeoutMs) || 0);
    this.returnBuffers = Object.prototype.hasOwnProperty.call(config, 'returnBuffers')
      ? config.returnBuffers === true
      : json.enabled === true;

    this.jsonEnabled = json.enabled === true;
    this.jsonThresholdBytes = Math.max(0, Number(json.thresholdBytes) || 64 * 1024);
    this.jsonDetect = json.detect !== false;
    this.jsonOverflow = json.overflow || 'reject';
    this.jsonMaxInFlight = Math.max(128, Number(json.maxInFlight) || 4_096);
    this.jsonWorkers = json.workers;
    this.jsonPreserveOrder = json.preserveOrder !== false;
    this._jsonPool = null;
    this._jsonChains = this.jsonPreserveOrder ? new Map() : null;

    this.activeChannels = new Set();
    this.activePatterns = new Set();
    this.activeShardedChannels = new Set();

    // Compatibility maps expose only currently registered callable handlers.
    this.channelHandlers = new Map();
    this.patternHandlers = new Map();
    this.shardedHandlers = new Map();
    this.channelJsonHandlers = new Map();
    this.patternJsonHandlers = new Map();
    this.shardedJsonHandlers = new Map();

    this._records = {
      channel: new Map(),
      pattern: new Map(),
      sharded: new Map(),
    };
    this._handles = new Map();
    this._slots = Array.from({ length: this.poolSize }, () => ({
      conn: null,
      channel: new Map(),
      pattern: new Map(),
      sharded: new Map(),
    }));
    this.conn = null;

    this._handlerActive = 0;
    this._handlerBacklog = [];
    this._closing = false;
    this._stats = {
      subscriptionsCreated: 0,
      subscriptionsClosed: 0,
      messages: 0,
      patternMessages: 0,
      shardedMessages: 0,
      handlerRuns: 0,
      handlerErrors: 0,
      handlerTimeouts: 0,
      handlerDropped: 0,
      jsonParsed: 0,
      jsonErrors: 0,
      reconnects: 0,
    };
  }

  subscribe(channels, handler, options = {}) { return this._subscribe('channel', channels, handler, options); }
  subscribeJSON(channels, handler, options = {}) { return this._subscribe('channel', channels, handler, { ...options, json: true }); }
  psubscribe(patterns, handler, options = {}) { return this._subscribe('pattern', patterns, handler, options); }
  psubscribeJSON(patterns, handler, options = {}) { return this._subscribe('pattern', patterns, handler, { ...options, json: true }); }
  ssubscribe(channels, handler, options = {}) { return this._subscribe('sharded', channels, handler, options); }
  ssubscribeJSON(channels, handler, options = {}) { return this._subscribe('sharded', channels, handler, { ...options, json: true }); }

  unsubscribe(channels) { return this._removeAll('channel', channels); }
  punsubscribe(patterns) { return this._removeAll('pattern', patterns); }
  sunsubscribe(channels) { return this._removeAll('sharded', channels); }

  _subscribe(kind, input, handler, options = {}) {
    if (!KINDS[kind]) throw new TypeError(`Unknown Redis subscription kind: ${kind}`);
    if (this._closing) throw new Error('Redis Pub/Sub manager is closing.');
    const names = normalizeNames(input);
    if (!names.length) throw new TypeError(`${KINDS[kind].subscribe} requires at least one channel or pattern.`);

    const state = new SubscriptionState(this, kind, names, handler, options);
    const handle = callableHandle(state);
    this._handles.set(state.id, state);
    this._stats.subscriptionsCreated++;

    for (const name of names) {
      const record = this._ensureRecord(kind, name);
      record.handles.add(state);
      this._indexCompatibilityHandler(record, state, true);
      if (record.acknowledged) state._ack(name.key);
    }

    return handle;
  }

  _ensureRecord(kind, name) {
    let record = this._records[kind].get(name.key);
    if (record) return record;

    const slotIndex = this._slotIndexFor(name.value);
    record = {
      kind,
      key: name.key,
      value: name.value,
      display: name.display,
      slotIndex,
      handles: new Set(),
      acknowledged: false,
      subscribedAt: 0,
    };
    this._records[kind].set(name.key, record);
    this._slots[slotIndex][kind].set(name.key, record);
    this._activeSet(kind).add(name.display);

    const conn = this._ensureConn(slotIndex);
    if (conn.isReady?.() || conn.status === 'ready') this._writeSubscription(conn, kind, [record.value]);
    return record;
  }

  async _removeHandle(state) {
    if (!state || state.closed) return false;
    state.closed = true;
    this._handles.delete(state.id);
    this._stats.subscriptionsClosed++;

    const removals = new Map();
    for (const name of state.names) {
      const record = this._records[state.kind].get(name.key);
      if (!record) continue;
      record.handles.delete(state);
      this._indexCompatibilityHandler(record, state, false);
      if (record.handles.size === 0) {
        this._deleteRecord(record);
        let values = removals.get(record.slotIndex);
        if (!values) removals.set(record.slotIndex, (values = []));
        values.push(record.value);
      }
    }

    for (const [slotIndex, values] of removals) {
      const conn = this._slots[slotIndex].conn;
      if (conn && (conn.isReady?.() || conn.status === 'ready')) {
        this._writeUnsubscription(conn, state.kind, values);
      }
    }

    state._pending.clear();
    state._ready.resolve(state.publicHandle);
    state.emit('close');
    return true;
  }

  async _removeAll(kind, input) {
    const names = input === undefined || input === null
      ? Array.from(this._records[kind].values(), (record) => ({ key: record.key, value: record.value }))
      : normalizeNames(input);
    const handles = new Set();
    for (const name of names) {
      const record = this._records[kind].get(name.key);
      if (record) for (const handle of record.handles) handles.add(handle);
    }
    await Promise.all(Array.from(handles, (handle) => this._removeHandle(handle)));
    return handles.size;
  }

  _deleteRecord(record) {
    this._records[record.kind].delete(record.key);
    this._slots[record.slotIndex][record.kind].delete(record.key);
    this._activeSet(record.kind).delete(record.display);
    this._compatibilityMap(record.kind, false).delete(record.display);
    this._compatibilityMap(record.kind, true).delete(record.display);
  }

  _slotIndexFor(value) {
    return this.poolSize === 1 ? 0 : fnv1a(value) % this.poolSize;
  }

  _ensureConn(slotIndex) {
    const slot = this._slots[slotIndex];
    if (slot.conn) return slot.conn;

    const conn = new RedisConnection({
      ...this.options,
      role: 'subscriber',
      writeOnly: false,
      clientReplyOff: false,
      autoConnect: false,
      lazyConnect: true,
      publisher: { enabled: false },
      roles: { enabled: false },
    });
    slot.conn = conn;
    if (slotIndex === 0) this.conn = conn;

    conn.on('ready', () => this._resubscribe(slotIndex));
    conn.on('reconnecting', (info) => {
      this._stats.reconnects++;
      this.clientEmit('pubsub:reconnecting', { slot: slotIndex, ...info });
    });
    conn.on('response', (frames) => this._handleMessages(slotIndex, frames));
    conn.on('disconnect', (info) => this.clientEmit('pubsub:disconnect', { slot: slotIndex, ...info }));
    conn.on('error', (error) => {
      this.clientEmit('pubsub:error', error, { slot: slotIndex });
      for (const kind of Object.keys(KINDS)) {
        for (const record of slot[kind].values()) {
          for (const handle of record.handles) handle._fail(error);
        }
      }
    });
    conn.connect();
    return conn;
  }

  _resubscribe(slotIndex) {
    const slot = this._slots[slotIndex];
    if (!slot.conn || !(slot.conn.isReady?.() || slot.conn.status === 'ready')) return;
    for (const kind of Object.keys(KINDS)) {
      const records = Array.from(slot[kind].values());
      if (!records.length) continue;
      for (const record of records) record.acknowledged = false;
      this._writeSubscription(slot.conn, kind, records.map((record) => record.value));
    }
  }

  _writeSubscription(conn, kind, values) {
    if (!values.length) return;
    try { conn.write(encodeCommand([KINDS[kind].subscribe, ...values])); }
    catch (error) { this.clientEmit('pubsub:error', error, { kind, operation: 'subscribe' }); }
  }

  _writeUnsubscription(conn, kind, values) {
    if (!values.length) return;
    try { conn.write(encodeCommand([KINDS[kind].unsubscribe, ...values])); }
    catch (error) { this.clientEmit('pubsub:error', error, { kind, operation: 'unsubscribe' }); }
  }

  _handlePushFrame(frame) {
    this._handleMessages(-1, [frame]);
  }

  _handleMessages(slotIndex, frames) {
    for (const frame of frames) {
      let message = frame;
      if (frame && typeof frame === 'object' && frame.type === 'push') message = frame.data;
      if (!Array.isArray(message) || message.length === 0) continue;

      const type = asString(message[0]).toLowerCase();
      if (type === 'message') {
        this._stats.messages++;
        this._dispatchMessage('channel', message[1], message[2]);
      } else if (type === 'pmessage') {
        this._stats.patternMessages++;
        this._dispatchPattern(message[1], message[2], message[3]);
      } else if (type === 'smessage') {
        this._stats.shardedMessages++;
        this._dispatchMessage('sharded', message[1], message[2]);
      } else {
        this._handleAck(type, message, slotIndex);
      }
    }
  }

  _handleAck(type, message, slotIndex) {
    let kind = null;
    let isSubscribe = false;
    for (const [candidate, spec] of Object.entries(KINDS)) {
      if (type === spec.ack) { kind = candidate; isSubscribe = true; break; }
      if (type === spec.unack) { kind = candidate; break; }
    }
    if (!kind) return;

    const wireName = message[1];
    const key = identity(wireName);
    const record = this._records[kind].get(key)
      || (slotIndex >= 0
        ? Array.from(this._slots[slotIndex][kind].values()).find((entry) => entry.display === asString(wireName))
        : undefined);

    if (record && isSubscribe) {
      record.acknowledged = true;
      record.subscribedAt = Date.now();
      for (const handle of record.handles) handle._ack(record.key);
    }

    this.clientEmit(type, asString(wireName), message[2]);
  }

  _dispatchMessage(kind, channelValue, raw) {
    const channel = asString(channelValue);
    const record = this._findRecord(kind, channelValue);
    const payload = decodePayload(raw, this.returnBuffers);

    if (record) this._dispatchRecord(record, payload, raw, [payload, channel]);
    this.clientEmit(kind === 'sharded' ? 'smessage' : 'message', channel, payload);
  }

  _dispatchPattern(patternValue, channelValue, raw) {
    const pattern = asString(patternValue);
    const channel = asString(channelValue);
    const record = this._findRecord('pattern', patternValue);
    const payload = decodePayload(raw, this.returnBuffers);

    if (record) this._dispatchRecord(record, payload, raw, [payload, channel, pattern]);
    this.clientEmit('pmessage', pattern, channel, payload);
  }

  _findRecord(kind, wireValue) {
    return this._records[kind].get(identity(wireValue))
      || Array.from(this._records[kind].values()).find((record) => record.display === asString(wireValue));
  }

  _dispatchRecord(record, payload, raw, args) {
    const jsonHandles = [];
    for (const handle of record.handles) {
      if (handle.closed || handle.paused || !handle.handler) continue;
      if (handle.json) jsonHandles.push(handle);
      else handle.dispatch(() => handle.handler(...args));
    }

    if (jsonHandles.length) {
      const channel = record.kind === 'pattern' ? args[1] : args[1];
      this._enqueueJson(String(channel), async () => {
        let parsed;
        try {
          parsed = await this._parseJsonValue(raw, channel);
          if (parsed === null) return;
          this._stats.jsonParsed++;
        } catch (error) {
          this._stats.jsonErrors++;
          this.clientEmit('pubsub:json_error', error, { kind: record.kind, name: record.display, channel });
          return;
        }

        for (const handle of jsonHandles) {
          const jsonArgs = record.kind === 'pattern'
            ? [parsed, args[1], args[2]]
            : [parsed, args[1]];
          handle.dispatch(() => handle.handler(...jsonArgs));
        }

        const event = record.kind === 'pattern' ? 'pmessage:json' : (record.kind === 'sharded' ? 'smessage:json' : 'message:json');
        this.clientEmit(event, ...(record.kind === 'pattern' ? [args[2], args[1], parsed] : [args[1], parsed]));
      });
    }
  }

  _enqueueHandler(task, state) {
    if (this._handlerActive < this.maxHandlerConcurrency) {
      void this._runHandler(task, state);
      return true;
    }

    if (this.maxBacklog === 0 || this._handlerBacklog.length >= this.maxBacklog) {
      this._stats.handlerDropped++;
      if (this.handlerOverflow === 'drop-oldest' && this._handlerBacklog.length) {
        this._handlerBacklog.shift();
      } else {
        const error = new Error('Redis Pub/Sub handler backlog limit exceeded.');
        error.code = 'REDIS_PUBSUB_HANDLER_OVERFLOW';
        this.clientEmit('pubsub:overflow', error, { subscriptionId: state.id, backlog: this._handlerBacklog.length });
        return false;
      }
    }

    this._handlerBacklog.push({ task, state });
    return true;
  }

  async _runHandler(task, state) {
    if (state.closed || state.paused) return;
    this._handlerActive++;
    this._stats.handlerRuns++;
    let timer = null;
    try {
      const execution = Promise.resolve().then(task);
      if (this.handlerTimeoutMs > 0) {
        await Promise.race([
          execution,
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              const error = new Error(`Redis Pub/Sub handler timed out after ${this.handlerTimeoutMs}ms.`);
              error.code = 'REDIS_PUBSUB_HANDLER_TIMEOUT';
              reject(error);
            }, this.handlerTimeoutMs);
            timer.unref?.();
          }),
        ]);
      } else {
        await execution;
      }
    } catch (error) {
      this._stats.handlerErrors++;
      if (error?.code === 'REDIS_PUBSUB_HANDLER_TIMEOUT') this._stats.handlerTimeouts++;
      this.clientEmit('pubsub:handler_error', error, { subscriptionId: state.id, kind: state.kind });
    } finally {
      if (timer) clearTimeout(timer);
      this._handlerActive--;
      this._drainHandlerBacklog();
    }
  }

  _drainHandlerBacklog() {
    while (this._handlerActive < this.maxHandlerConcurrency && this._handlerBacklog.length) {
      const next = this._handlerBacklog.shift();
      if (next.state.closed || next.state.paused) continue;
      void this._runHandler(next.task, next.state);
    }
  }

  _getJsonPool() {
    if (!this._jsonPool) {
      this._jsonPool = new JsonParsePool({
        workers: this.jsonWorkers,
        maxInFlight: this.jsonMaxInFlight,
        overflow: this.jsonOverflow,
      });
    }
    return this._jsonPool;
  }

  async _parseJsonValue(raw, shardKey) {
    if (raw == null) return null;
    if (Buffer.isBuffer(raw)) {
      if (this.jsonDetect && !looksLikeJsonBuffer(raw)) return null;
      if (raw.length >= this.jsonThresholdBytes) return this._getJsonPool().parse(raw, shardKey);
      return JSON.parse(raw.toString('utf8'));
    }
    const value = String(raw);
    if (this.jsonDetect && !looksLikeJsonString(value)) return null;
    if (Buffer.byteLength(value) >= this.jsonThresholdBytes) return this._getJsonPool().parse(value, shardKey);
    return JSON.parse(value);
  }

  _enqueueJson(key, task) {
    if (!this._jsonChains) {
      Promise.resolve().then(task).catch(() => {});
      return;
    }
    const previous = this._jsonChains.get(key);
    const current = (previous ? previous.then(task, task) : Promise.resolve().then(task)).catch(() => {});
    this._jsonChains.set(key, current);
    current.finally(() => {
      if (this._jsonChains.get(key) === current) this._jsonChains.delete(key);
    });
  }

  _indexCompatibilityHandler(record, state, add) {
    if (!state.handler) return;
    const map = this._compatibilityMap(record.kind, state.json);
    let handlers = map.get(record.display);
    if (add) {
      if (!handlers) map.set(record.display, (handlers = new Set()));
      handlers.add(state.handler);
    } else if (handlers) {
      handlers.delete(state.handler);
      if (!handlers.size) map.delete(record.display);
    }
  }

  _compatibilityMap(kind, json) {
    if (kind === 'pattern') return json ? this.patternJsonHandlers : this.patternHandlers;
    if (kind === 'sharded') return json ? this.shardedJsonHandlers : this.shardedHandlers;
    return json ? this.channelJsonHandlers : this.channelHandlers;
  }

  _activeSet(kind) {
    if (kind === 'pattern') return this.activePatterns;
    if (kind === 'sharded') return this.activeShardedChannels;
    return this.activeChannels;
  }

  async setEndpoint(endpoint = {}, options = {}) {
    this.options = { ...this.options, ...endpoint };
    const reconnect = options.reconnect !== false;
    const closing = this._closing;
    this._closing = false;

    await Promise.allSettled(this._slots.map(async (slot) => {
      const conn = slot.conn;
      slot.conn = null;
      for (const kind of Object.keys(KINDS)) {
        for (const record of slot[kind].values()) record.acknowledged = false;
      }
      if (conn) {
        try { await conn.close?.({ drain: false, timeoutMs: options.timeoutMs || 500 }); }
        catch { try { conn.disconnect?.(); } catch {} }
      }
    }));
    this.conn = null;

    if (reconnect) {
      for (let index = 0; index < this._slots.length; index++) {
        const slot = this._slots[index];
        if (slot.channel.size || slot.pattern.size || slot.sharded.size) this._ensureConn(index);
      }
    }
    this._closing = closing;
    return this;
  }

  pressure() {
    return {
      subscriptions: this._handles.size,
      channels: this.activeChannels.size,
      patterns: this.activePatterns.size,
      shardedChannels: this.activeShardedChannels.size,
      handlerActive: this._handlerActive,
      handlerBacklog: this._handlerBacklog.length,
      handlerConcurrency: this.maxHandlerConcurrency,
      jsonChains: this._jsonChains?.size || 0,
      jsonPool: this._jsonPool?.snapshot?.() || null,
    };
  }

  snapshot() {
    return {
      ...this.pressure(),
      poolSize: this.poolSize,
      connections: this._slots.map((slot, index) => ({
        index,
        status: slot.conn?.status || 'idle',
        channels: slot.channel.size,
        patterns: slot.pattern.size,
        shardedChannels: slot.sharded.size,
        connection: slot.conn?.snapshot?.() || null,
      })),
      stats: { ...this._stats },
    };
  }

  health() {
    const pressure = this.maxBacklog > 0 ? this._handlerBacklog.length / this.maxBacklog : 0;
    const readyConnections = this._slots.filter((slot) => slot.conn?.isReady?.()).length;
    const neededConnections = this._slots.filter((slot) => slot.channel.size || slot.pattern.size || slot.sharded.size).length;
    return {
      status: this._closing ? 'closing' : (pressure >= 1 ? 'pressure' : (neededConnections && readyConnections < neededConnections ? 'degraded' : 'ok')),
      pressure,
      readyConnections,
      neededConnections,
      ...this.snapshot(),
    };
  }

  async close(options = {}) {
    if (this._closing) return;
    this._closing = true;
    for (const handle of Array.from(this._handles.values())) await this._removeHandle(handle);
    const timeoutMs = Math.max(0, Number(options.timeoutMs) || 2_000);
    await Promise.allSettled(this._slots.map(async (slot) => {
      if (!slot.conn) return;
      await slot.conn.close?.({ timeoutMs, drain: false }).catch(() => slot.conn.disconnect());
      slot.conn = null;
    }));
    this._cleanup();
  }

  disconnect() {
    this._closing = true;
    for (const slot of this._slots) {
      try { slot.conn?.disconnect?.(); } catch {}
      slot.conn = null;
    }
    this._cleanup();
  }

  _cleanup() {
    for (const state of this._handles.values()) {
      state.closed = true;
      state._ready.resolve(state.publicHandle);
    }
    this._handles.clear();
    for (const kind of Object.keys(this._records)) this._records[kind].clear();
    for (const slot of this._slots) {
      slot.channel.clear();
      slot.pattern.clear();
      slot.sharded.clear();
    }
    this.activeChannels.clear();
    this.activePatterns.clear();
    this.activeShardedChannels.clear();
    this.channelHandlers.clear();
    this.patternHandlers.clear();
    this.shardedHandlers.clear();
    this.channelJsonHandlers.clear();
    this.patternJsonHandlers.clear();
    this.shardedJsonHandlers.clear();
    this._handlerBacklog.length = 0;
    this._jsonChains?.clear();
    this._jsonPool?.destroy?.();
    this._jsonPool = null;
    this.conn = null;
  }
}

export default PubSubManager;
