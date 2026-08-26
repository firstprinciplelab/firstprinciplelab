'use strict';

import { createOperationId } from '../../universal/support.mjs';

export class CrossTabValidationCoordinator {
  constructor(options = {}) {
    this.channelName = options.channelName || 'rawnode.validator.v1';
    this.tabId = options.tabId || createOperationId('tab');
    this.maxEntries = Math.max(1, Number(options.maxEntries || 500));
    this.ttlMs = Math.max(0, Number(options.ttlMs || 30_000));
    this.cache = new Map(); this.listeners = new Set(); this.channel = null; this.storageHandler = null; this.started = false;
  }
  start() {
    if (this.started) return this; this.started = true;
    if (typeof BroadcastChannel === 'function') { this.channel = new BroadcastChannel(this.channelName); this.channel.addEventListener('message', (event) => this.receive(event.data)); }
    else if (globalThis.addEventListener) { this.storageHandler = (event) => { if (event.key !== `${this.channelName}:message` || !event.newValue) return; try { this.receive(JSON.parse(event.newValue)); } catch {} }; addEventListener('storage', this.storageHandler); }
    return this;
  }
  publish(key, result) { const message = { type: 'result', key: String(key), result, tabId: this.tabId, at: Date.now(), expiresAt: Date.now() + this.ttlMs }; this.receive(message); if (this.channel) this.channel.postMessage(message); else { try { localStorage.setItem(`${this.channelName}:message`, JSON.stringify(message)); localStorage.removeItem(`${this.channelName}:message`); } catch {} } return message; }
  receive(message) { if (!message || message.type !== 'result' || !message.key) return; if (message.expiresAt && message.expiresAt <= Date.now()) return; this.cache.set(String(message.key), { result: message.result, expiresAt: Number(message.expiresAt) || Date.now() + this.ttlMs }); this.prune(); for (const listener of this.listeners) { try { listener(message); } catch {} } }
  get(key) { const record = this.cache.get(String(key)); if (!record) return null; if (record.expiresAt <= Date.now()) { this.cache.delete(String(key)); return null; } return record.result; }
  subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  prune() { const now = Date.now(); for (const [key, record] of this.cache) if (record.expiresAt <= now) this.cache.delete(key); while (this.cache.size > this.maxEntries) this.cache.delete(this.cache.keys().next().value); }
  snapshot() { this.prune(); return { started: this.started, tabId: this.tabId, transport: this.channel ? 'broadcast-channel' : 'storage', entries: this.cache.size, ttlMs: this.ttlMs }; }
  close() { this.channel?.close?.(); this.channel = null; if (this.storageHandler) globalThis.removeEventListener?.('storage', this.storageHandler); this.storageHandler = null; this.listeners.clear(); this.cache.clear(); this.started = false; }
}

export default CrossTabValidationCoordinator;
