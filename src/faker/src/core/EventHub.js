'use strict';

import { EventEmitter } from 'node:events';
import { byteSizeOf, clampInt } from './utils.js';

function globToRegExp(glob) {
  const source = String(glob)
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^:]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${source}$`);
}

function matchesAny(name, patterns) {
  if (!patterns?.length) return false;
  return patterns.some((pattern) => globToRegExp(pattern).test(name));
}

/**
 * Bounded event hub used for Faker observability.
 * Event-name cardinality, replay depth, and retained bytes are independently
 * capped so long-running workers cannot leak memory through dynamic events.
 */
export class FakerEventHub extends EventEmitter {
  constructor(options = {}) {
    super();
    this.setMaxListeners(clampInt(options.maxListeners, 100, 1, 100_000));
    this.historyLimit = clampInt(options.historyLimit, 100, 0, 100_000);
    this.maxHistoryEvents = clampInt(options.maxHistoryEvents, 256, 1, 100_000);
    this.maxHistoryBytes = clampInt(options.maxHistoryBytes, 4 * 1024 * 1024, 0, Number.MAX_SAFE_INTEGER);
    this.maxPayloadBytes = clampInt(options.maxPayloadBytes, 64 * 1024, 0, Number.MAX_SAFE_INTEGER);
    this.historyAllow = Array.isArray(options.historyAllow) ? options.historyAllow : ['faker:**'];
    this.historyDeny = Array.isArray(options.historyDeny) ? options.historyDeny : ['faker:value:**'];
    this.external = options.external || null;
    this._history = new Map();
    this._historyBytes = 0;
    this._patterns = new Set();
    this._stats = { dispatched: 0, stored: 0, skipped: 0, evicted: 0, externalErrors: 0 };
  }

  dispatch(name, payload = undefined) {
    const eventName = String(name);
    this._stats.dispatched++;
    this._store(eventName, payload);
    super.emit(eventName, payload);
    super.emit('*', eventName, payload);
    for (const record of this._patterns) {
      if (record.regex.test(eventName)) record.listener(eventName, payload);
    }

    try {
      const external = this.external;
      if (typeof external === 'function') external(eventName, payload);
      else if (external?.dispatch) external.dispatch(eventName, payload);
      else if (external?.emit) external.emit(eventName, payload);
    } catch (error) {
      this._stats.externalErrors++;
      super.emit('faker:events:external-error', { eventName, error });
    }
    return this;
  }

  onPattern(pattern, listener) {
    if (typeof listener !== 'function') throw new TypeError('Pattern listener must be a function.');
    const record = { pattern: String(pattern), regex: globToRegExp(pattern), listener };
    this._patterns.add(record);
    return () => this._patterns.delete(record);
  }

  replay(name, listener, options = {}) {
    const entries = this._history.get(String(name)) || [];
    const limit = options.limit == null ? entries.length : clampInt(options.limit, entries.length, 0, entries.length);
    const selected = entries.slice(-limit);
    for (const entry of selected) listener(entry.payload, { at: entry.at, event: String(name) });
    return selected.map(({ bytes: _bytes, ...entry }) => ({ ...entry }));
  }

  history(name = undefined) {
    const clean = (entries) => entries.map(({ bytes: _bytes, ...entry }) => ({ ...entry }));
    if (name !== undefined) return clean(this._history.get(String(name)) || []);
    return Object.fromEntries(Array.from(this._history, ([key, entries]) => [key, clean(entries)]));
  }

  clearHistory(name = undefined) {
    if (name === undefined) {
      this._history.clear();
      this._historyBytes = 0;
      return;
    }
    const key = String(name);
    const entries = this._history.get(key) || [];
    for (const entry of entries) this._historyBytes = Math.max(0, this._historyBytes - entry.bytes);
    this._history.delete(key);
  }

  stats() {
    return {
      ...this._stats,
      listenerEvents: this.eventNames().length,
      patternListeners: this._patterns.size,
      historyEvents: this._history.size,
      historyEntries: Array.from(this._history.values()).reduce((sum, entries) => sum + entries.length, 0),
      historyBytes: this._historyBytes,
    };
  }

  close() {
    this.removeAllListeners();
    this._patterns.clear();
    this._history.clear();
    this._historyBytes = 0;
  }

  _store(name, payload) {
    if (this.historyLimit === 0) return;
    if (matchesAny(name, this.historyDeny)) { this._stats.skipped++; return; }
    if (this.historyAllow.length && !matchesAny(name, this.historyAllow)) { this._stats.skipped++; return; }

    const bytes = byteSizeOf(name) + byteSizeOf(payload) + 16;
    if ((this.maxPayloadBytes > 0 && bytes > this.maxPayloadBytes) || (this.maxHistoryBytes > 0 && bytes > this.maxHistoryBytes)) {
      this._stats.skipped++;
      return;
    }

    if (!this._history.has(name) && this._history.size >= this.maxHistoryEvents) {
      const oldest = this._history.entries().next().value;
      if (oldest) this._removeHistoryEvent(oldest[0], oldest[1]);
    }

    let entries = this._history.get(name) || [];
    // Refresh event-name LRU position when it receives a new event.
    if (this._history.has(name)) this._history.delete(name);
    entries.push({ at: Date.now(), payload, bytes });
    this._historyBytes += bytes;

    while (entries.length > this.historyLimit) {
      const removed = entries.shift();
      this._historyBytes = Math.max(0, this._historyBytes - removed.bytes);
      this._stats.evicted++;
    }

    this._history.set(name, entries);
    this._stats.stored++;
    this._trimBytes();
  }

  _trimBytes() {
    if (this.maxHistoryBytes === 0) return;
    while (this._historyBytes > this.maxHistoryBytes && this._history.size > 0) {
      const oldest = this._history.entries().next().value;
      if (!oldest) break;
      const [name, entries] = oldest;
      const removed = entries.shift();
      if (removed) {
        this._historyBytes = Math.max(0, this._historyBytes - removed.bytes);
        this._stats.evicted++;
      }
      if (entries.length === 0) this._history.delete(name);
      else this._history.set(name, entries);
    }
  }

  _removeHistoryEvent(name, entries) {
    for (const entry of entries) this._historyBytes = Math.max(0, this._historyBytes - entry.bytes);
    this._history.delete(name);
    this._stats.evicted += entries.length;
  }
}

export default FakerEventHub;
