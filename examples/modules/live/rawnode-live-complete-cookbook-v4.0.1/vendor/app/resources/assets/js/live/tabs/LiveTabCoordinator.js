'use strict';

import { boundedInteger, randomId } from '../shared/safe.js';

export class LiveTabCoordinator {
  constructor(options = {}) {
    this.channelName = options.channelName || 'rawnode.live.v4';
    this.tabId = options.tabId || readOrCreateTabId();
    this.heartbeatMs = boundedInteger(options.heartbeatMs, 2_000, 250, 60_000);
    this.leaseMs = boundedInteger(options.leaseMs, 7_000, this.heartbeatMs * 2, 5 * 60_000);
    this.claimTtlMs = boundedInteger(options.claimTtlMs, 60_000, 1_000, 24 * 60 * 60_000);
    this.lifecycle = options.lifecycle || null;
    this.diagnostics = options.diagnostics || null;
    this.peers = new Map();
    this.claims = new Map();
    this.channel = null;
    this.timer = null;
    this.storageListener = null;
    this.started = false;
    this.closed = false;
  }

  start() {
    if (this.started || this.closed) return this;
    this.started = true;
    if (typeof BroadcastChannel === 'function') {
      this.channel = new BroadcastChannel(this.channelName);
      this.channel.addEventListener('message', (event) => this.receive(event.data));
    } else if (globalThis.addEventListener) {
      this.storageListener = (event) => {
        if (event.key !== `${this.channelName}:message` || !event.newValue) return;
        try { this.receive(JSON.parse(event.newValue)); } catch {}
      };
      addEventListener('storage', this.storageListener);
    }
    this.beat();
    this.timer = setInterval(() => this.beat(), this.heartbeatMs);
    return this;
  }

  beat() {
    const now = Date.now();
    this.peers.set(this.tabId, now + this.leaseMs);
    this.broadcast({ type: 'heartbeat', tabId: this.tabId, expiresAt: now + this.leaseMs });
    this.prune(now);
    this.diagnostics?.gauge?.('tab_peers', this.peers.size);
    return this.leaderId();
  }

  receive(message) {
    if (!message || message.tabId === this.tabId) return;
    const now = Date.now();
    if (message.type === 'heartbeat') this.peers.set(String(message.tabId), Number(message.expiresAt) || now + this.leaseMs);
    if (message.type === 'claim' && message.operationId) this.claims.set(String(message.operationId), { tabId: String(message.tabId), expiresAt: Number(message.expiresAt) || now + this.claimTtlMs });
    if (message.type === 'release' && message.operationId) this.claims.delete(String(message.operationId));
    if (message.type === 'event') void this.lifecycle?.emit?.('tabs:event', message.payload || {});
    this.prune(now);
  }

  broadcast(message) {
    const envelope = { ...message, tabId: this.tabId, at: Date.now(), nonce: randomId('tab-message') };
    if (this.channel) this.channel.postMessage(envelope);
    else {
      try { localStorage.setItem(`${this.channelName}:message`, JSON.stringify(envelope)); localStorage.removeItem(`${this.channelName}:message`); } catch {}
    }
    return envelope;
  }

  leaderId() {
    this.prune();
    const ids = Array.from(new Set([this.tabId, ...this.peers.keys()])).sort();
    return ids[0] || this.tabId;
  }
  isLeader() { return this.leaderId() === this.tabId; }

  claim(operationId, options = {}) {
    const id = String(operationId);
    this.prune();
    const existing = this.claims.get(id);
    if (existing && existing.tabId !== this.tabId && existing.expiresAt > Date.now()) return false;
    const record = { tabId: this.tabId, expiresAt: Date.now() + boundedInteger(options.ttlMs, this.claimTtlMs, 1_000, 24 * 60 * 60_000) };
    this.claims.set(id, record);
    this.broadcast({ type: 'claim', operationId: id, expiresAt: record.expiresAt });
    return true;
  }

  release(operationId) { const id = String(operationId); const record = this.claims.get(id); if (record?.tabId !== this.tabId) return false; this.claims.delete(id); this.broadcast({ type: 'release', operationId: id }); return true; }

  prune(now = Date.now()) {
    for (const [id, expiresAt] of this.peers) if (expiresAt <= now) this.peers.delete(id);
    for (const [id, claim] of this.claims) if (claim.expiresAt <= now) this.claims.delete(id);
  }

  snapshot() { return { tabId: this.tabId, leaderId: this.leaderId(), leader: this.isLeader(), peers: Object.fromEntries(this.peers), claims: Object.fromEntries(this.claims), transport: this.channel ? 'broadcast-channel' : 'storage' }; }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer); this.timer = null;
    this.channel?.close?.(); this.channel = null;
    if (this.storageListener) globalThis.removeEventListener?.('storage', this.storageListener);
    this.storageListener = null;
    this.peers.clear(); this.claims.clear();
  }
}

function readOrCreateTabId() {
  try { const key = 'rawnode.live.tabId'; const existing = sessionStorage.getItem(key); if (existing) return existing; const value = randomId('tab'); sessionStorage.setItem(key, value); return value; }
  catch { return randomId('tab'); }
}
export default LiveTabCoordinator;
