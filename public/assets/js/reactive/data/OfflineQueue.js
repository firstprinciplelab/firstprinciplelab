
'use strict';

import { createId } from '../internal/utils.js';

export class OfflineQueue {
  constructor(options = {}) { this.maxItems = Math.max(1, Number(options.maxItems) || 1000); this.maxBytes = Math.max(1024, Number(options.maxBytes) || 8 * 1024 * 1024); this.overflow = options.overflow || 'reject'; this.items = []; this.bytes = 0; this.handler = options.handler || null; this.running = false; this.persistence = options.persistence || null; }
  async restore() { const items = await this.persistence?.get?.('offline-queue'); if (Array.isArray(items)) { this.items = items; this.bytes = items.reduce((sum, item) => sum + item.bytes, 0); } return this; }
  async enqueue(payload, options = {}) { const bytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength; if (bytes > this.maxBytes) throw new Error('Offline queue item exceeds byte limit.'); while (this.items.length >= this.maxItems || this.bytes + bytes > this.maxBytes) { if (this.overflow !== 'drop-oldest') throw new Error('Offline queue capacity exceeded.'); const removed = this.items.shift(); this.bytes -= removed.bytes; } const item = { id: options.id || createId('offline'), payload, bytes, attempts: 0, createdAt: Date.now(), idempotencyKey: options.idempotencyKey || null }; this.items.push(item); this.bytes += bytes; await this._persist(); return item; }
  async flush(handler = this.handler, options = {}) { if (this.running || typeof handler !== 'function') return; this.running = true; try { while (this.items.length) { const item = this.items[0]; try { await handler(item.payload, { ...item, signal: options.signal }); this.items.shift(); this.bytes -= item.bytes; await this._persist(); } catch (error) { item.attempts++; if (item.attempts >= (options.maxAttempts || 5)) { if (options.deadLetter) await options.deadLetter(item, error); this.items.shift(); this.bytes -= item.bytes; await this._persist(); continue; } throw error; } } } finally { this.running = false; } }
  async _persist() { await this.persistence?.set?.('offline-queue', this.items); }
  snapshot() { return { items: this.items.length, bytes: this.bytes, running: this.running, maxItems: this.maxItems, maxBytes: this.maxBytes }; }
}
