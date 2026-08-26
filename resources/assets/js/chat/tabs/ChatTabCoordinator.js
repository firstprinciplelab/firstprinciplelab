'use strict';

export default class ChatTabCoordinator {
  constructor(options = {}) {
    this.name = String(options.name || 'rawnode.chat.enterprise');
    this.tabId = options.tabId || identifier('tab');
    this.listeners = new Set();
    this.channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(this.name) : null;
    this.storageKey = `${this.name}.broadcast`;
    this.onStorage = (event) => {
      if (event.key !== this.storageKey || !event.newValue) return;
      try { this._dispatch(JSON.parse(event.newValue)); } catch {}
    };
    this.channel?.addEventListener?.('message', (event) => this._dispatch(event.data));
    window.addEventListener?.('storage', this.onStorage);
  }
  publish(type, payload = {}) {
    const event = { id: identifier('evt'), type: String(type), payload, source: this.tabId, at: Date.now() };
    try { this.channel?.postMessage?.(event); } catch {}
    if (!this.channel) {
      try { localStorage.setItem(this.storageKey, JSON.stringify(event)); localStorage.removeItem(this.storageKey); } catch {}
    }
    return event;
  }
  on(listener) { if (typeof listener === 'function') this.listeners.add(listener); return () => this.listeners.delete(listener); }
  _dispatch(event) { if (!event || event.source === this.tabId) return; for (const listener of this.listeners) { try { listener(event); } catch {} } }
  close() { this.channel?.close?.(); window.removeEventListener?.('storage', this.onStorage); this.listeners.clear(); }
}
function identifier(prefix) { return `${prefix}:${globalThis.crypto?.randomUUID?.() || `${Date.now()}:${Math.random().toString(16).slice(2)}`}`; }
