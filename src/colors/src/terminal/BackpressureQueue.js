'use strict';
import { Buffer } from 'node:buffer';
import { BackpressureOverflowError } from '../foundation/errors.js';

function bytesOf(value) { return Buffer.byteLength(String(value ?? '')); }

export class BackpressureQueue {
  constructor(options = {}) {
    this.maxBytes = Number.isFinite(options.maxBytes) ? Math.max(1, options.maxBytes) : 4 * 1024 * 1024;
    this.maxItems = Number.isFinite(options.maxItems) ? Math.max(1, options.maxItems) : 10_000;
    this.overflow = options.overflow || 'coalesce';
    this.metrics = options.metrics || null;
    this._items = [];
    this._bytes = 0;
    this._coalesced = new Map();
  }
  get size() { return this._items.length; }
  get bytes() { return this._bytes; }
  push(value, options = {}) {
    const item = { value: String(value ?? ''), bytes: bytesOf(value), key: options.key == null ? null : String(options.key), resolve: options.resolve, reject: options.reject };
    if (item.key && this.overflow === 'coalesce') {
      const existing = this._coalesced.get(item.key);
      if (existing) {
        this._bytes -= existing.bytes;
        existing.value = item.value;
        existing.bytes = item.bytes;
        this._bytes += existing.bytes;
        existing.resolve?.({ coalesced: true, replaced: true });
        existing.resolve = item.resolve;
        existing.reject = item.reject;
        this.metrics?.increment?.('frames_coalesced_total');
        this._trim();
        return { accepted: true, coalesced: true };
      }
    }
    this._items.push(item);
    this._bytes += item.bytes;
    if (item.key) this._coalesced.set(item.key, item);
    this._trim(item);
    return { accepted: this._items.includes(item), coalesced: false };
  }
  shift() {
    const item = this._items.shift() || null;
    if (!item) return null;
    this._bytes -= item.bytes;
    if (item.key && this._coalesced.get(item.key) === item) this._coalesced.delete(item.key);
    return item;
  }
  clear(error = null) {
    while (this._items.length) {
      const item = this.shift();
      if (error) item.reject?.(error); else item.resolve?.({ dropped: true });
    }
  }
  _trim(newest = null) {
    while (this._items.length > this.maxItems || this._bytes > this.maxBytes) {
      if (this.overflow === 'drop-new' && newest) {
        const idx = this._items.indexOf(newest);
        if (idx >= 0) this._items.splice(idx, 1);
        this._bytes -= newest.bytes;
        if (newest.key && this._coalesced.get(newest.key) === newest) this._coalesced.delete(newest.key);
        newest.resolve?.({ dropped: true, reason: 'overflow' });
        this.metrics?.increment?.('output_dropped_total', 1, { policy: 'drop_new' });
        return;
      }
      if (this.overflow === 'error') {
        const error = new BackpressureOverflowError(undefined, { details: { bytes: this._bytes, maxBytes: this.maxBytes, items: this._items.length, maxItems: this.maxItems } });
        this.clear(error);
        throw error;
      }
      const dropped = this.shift();
      dropped?.resolve?.({ dropped: true, reason: 'overflow' });
      this.metrics?.increment?.('output_dropped_total', 1, { policy: 'drop_oldest' });
    }
  }
}
export default BackpressureQueue;
