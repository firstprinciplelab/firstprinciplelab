'use strict';

// src/session/invalidation.js
// Authenticated, bounded, replay-resistant invalidation with v1/v2 compatibility.

import { EventEmitter } from 'node:events';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

const V1 = 'SINV1';
const V2 = 'SINV2';
const V3 = 'SINV3';

function esc(value) { return encodeURIComponent(String(value ?? '')); }
function unesc(value) { try { return decodeURIComponent(String(value || '')); } catch { return String(value || ''); } }
function sign(body, secret) { return secret ? createHmac('sha256', secret).update(body).digest('base64url') : ''; }
function safeEqual(left, right) { const a = Buffer.from(String(left || '')); const b = Buffer.from(String(right || '')); return a.length === b.length && timingSafeEqual(a, b); }

export function encodeInvalidationMessage(message = {}, options = {}) {
  const issuedAt = Number.isFinite(Number(message.issuedAt)) ? Number(message.issuedAt) : Date.now();
  const expiresAt = Number.isFinite(Number(message.expiresAt)) ? Number(message.expiresAt) : issuedAt + (Number(options.replayWindowMs) || 5 * 60_000);
  const fields = [
    V3,
    esc(message.nodeId || ''),
    esc(message.event || 'destroy'),
    esc(message.sessionId || message.sid || message.id || ''),
    esc(message.userId || ''),
    esc(message.tenantId || ''),
    esc(message.reason || message.event || 'destroy'),
    String(issuedAt),
    esc(message.messageId || randomUUID()),
    String(expiresAt),
  ];
  const body = fields.join('|');
  return `${body}|${sign(body, options.secret)}`;
}

export function decodeInvalidationMessage(input, options = {}) {
  if (!input) return null;
  const text = Buffer.isBuffer(input) || input instanceof Uint8Array ? Buffer.from(input).toString('utf8') : String(input);
  const maxBytes = Number(options.maxBytes) || 64 * 1024;
  if (Buffer.byteLength(text) > maxBytes) return null;

  if (text.startsWith(`${V3}|`)) {
    const parts = text.split('|');
    if (parts.length !== 11) return null;
    const body = parts.slice(0, 10).join('|');
    const signature = parts[10];
    if (options.secret && !safeEqual(signature, sign(body, options.secret))) return null;
    const issuedAt = Number(parts[7]);
    const expiresAt = Number(parts[9]);
    const now = Number(options.now) || Date.now();
    const replayWindowMs = Number(options.replayWindowMs) || 5 * 60_000;
    if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt)) return null;
    if (issuedAt > now + 30_000 || expiresAt < now || now - issuedAt > replayWindowMs) return null;
    const sessionId = unesc(parts[3]);
    return {
      version: 3,
      nodeId: unesc(parts[1]),
      event: unesc(parts[2]) || 'destroy',
      sessionId, sid: sessionId, id: sessionId,
      userId: unesc(parts[4]) || null,
      tenantId: unesc(parts[5]) || null,
      reason: unesc(parts[6]) || null,
      issuedAt,
      messageId: unesc(parts[8]),
      expiresAt,
      authenticated: !!options.secret,
    };
  }

  if (text.startsWith(`${V2}|`)) {
    const parts = text.split('|');
    if (parts.length < 8 || options.requireAuthentication === true) return null;
    const sessionId = unesc(parts[3]);
    return { version: 2, nodeId: unesc(parts[1]), event: unesc(parts[2]) || 'destroy', sessionId, sid: sessionId, id: sessionId, userId: unesc(parts[4]) || null, tenantId: unesc(parts[5]) || null, reason: unesc(parts[6]) || null, issuedAt: Number(parts[7]) || Date.now(), messageId: null, authenticated: false };
  }

  if (text.startsWith(`${V1}|`)) {
    if (options.requireAuthentication === true) return null;
    const parts = text.split('|'); if (parts.length < 4) return null;
    const sessionId = parts.slice(3).join('|');
    return { version: 1, nodeId: parts[1] || '', event: parts[2] || 'destroy', sessionId, sid: sessionId, id: sessionId, userId: null, tenantId: null, reason: parts[2] || 'destroy', issuedAt: Date.now(), messageId: null, authenticated: false };
  }
  return null;
}

export class SessionInvalidationBus extends EventEmitter {
  constructor(options = {}) {
    super();
    this.pub = options.pub;
    this.sub = options.sub;
    this.durable = options.durable || null;
    this.channel = options.channel || 'rawnode:sessions:invalidate';
    this.nodeId = options.nodeId || `${process.pid}-${randomUUID()}`;
    this.logger = options.logger || console;
    this.secret = options.secret || null;
    this.maxBytes = Number(options.maxBytes) || 64 * 1024;
    this.replayWindowMs = Number(options.replayWindowMs) || 5 * 60_000;
    this.requireAuthentication = options.requireAuthentication === true;
    this.dedupeEntries = Math.max(128, Number(options.dedupeEntries) || 10_000);
    this.ownsPub = options.ownsPub === true;
    this.ownsSub = options.ownsSub === true;
    this.ownsDurable = options.ownsDurable === true;
    this.started = false;
    this._subscription = null;
    this._bound = (...args) => this._onMessage(args.at(-1));
    this._listeners = new Set();
    this._seen = new Map();
    this._stats = { published: 0, received: 0, rejected: 0, duplicates: 0, errors: 0, durablePublished: 0, createdAt: Date.now() };
  }

  onInvalidate(listener) { if (typeof listener === 'function') this._listeners.add(listener); return () => this._listeners.delete(listener); }

  async start() {
    if (this.started) return this;
    if ((!this.pub || !this.sub) && !this.durable) throw new Error('[session] invalidation requires pub/sub or a durable transport.');
    this.started = true;
    if (this.sub) await this._startSubscriber();
    if (this.durable?.start) await this.durable.start((message) => this._onMessage(message));
    return this;
  }

  async _startSubscriber() {
    if (typeof this.sub.subscribe === 'function') {
      try {
        const result = await this.sub.subscribe(this.channel, this._bound, { serial: true });
        this._subscription = result || { unsubscribe: () => this.sub.unsubscribe?.(this.channel, this._bound) };
        await this._subscription.ready?.();
        return;
      } catch (error) {
        this.logger.debug?.('[session] subscribe(channel, handler) failed; falling back to message events.', error);
      }
    }
    if (typeof this.sub.on === 'function') {
      this.sub.on('message', this._bound);
      await this.sub.subscribe?.(this.channel);
      this._subscription = { unsubscribe: () => this.sub.unsubscribe?.(this.channel) };
      return;
    }
    throw new Error('[session] invalidation subscriber does not support subscribe/on.');
  }

  async stop() {
    if (!this.started) return;
    this.started = false;
    try { await this._subscription?.unsubscribe?.(); } catch {}
    try { this.sub?.off?.('message', this._bound); } catch {}
    try { this.sub?.removeListener?.('message', this._bound); } catch {}
    this._subscription = null;
    if (this.ownsDurable) await this.durable?.close?.(); else await this.durable?.stop?.();
    if (this.ownsPub && this.pub !== this.sub) await closeClient(this.pub);
    if (this.ownsSub) await closeClient(this.sub);
    this._listeners.clear();
    this._seen.clear();
  }

  invalidate(sessionId, reason = 'destroy', meta = {}) { return this.publishInvalidate(sessionId, reason, meta); }
  publishInvalidate(sessionId, event = 'destroy', meta = {}) { return this._publish({ event, sessionId, reason: meta.reason || event, userId: meta.userId, tenantId: meta.tenantId }); }
  publishUserInvalidation(userId, event = 'destroy_user_sessions', meta = {}) { return this._publish({ event, userId, tenantId: meta.tenantId, reason: meta.reason || event }); }
  publishTenantInvalidation(tenantId, event = 'destroy_tenant_sessions', meta = {}) { return this._publish({ event, tenantId, userId: meta.userId, reason: meta.reason || event }); }

  async _publish(payload) {
    const message = encodeInvalidationMessage({ nodeId: this.nodeId, ...payload }, { secret: this.secret, replayWindowMs: this.replayWindowMs });
    if (Buffer.byteLength(message) > this.maxBytes) throw new Error('[session] invalidation message exceeds maxBytes.');
    let result = null;
    try {
      if (this.pub?.publish) result = await this.pub.publish(this.channel, message);
      else if (this.pub?.emit) result = this.pub.emit('message', message);
      if (this.durable?.publish) { await this.durable.publish(message); this._stats.durablePublished++; }
      this._stats.published++;
      return result;
    } catch (error) {
      this._stats.errors++;
      this.logger.error?.('[session] invalidation publish error', error);
      throw error;
    }
  }

  _onMessage(message) {
    const decoded = decodeInvalidationMessage(message, { secret: this.secret, maxBytes: this.maxBytes, replayWindowMs: this.replayWindowMs, requireAuthentication: this.requireAuthentication });
    if (!decoded) { this._stats.rejected++; return false; }
    if (decoded.nodeId && decoded.nodeId === this.nodeId) return false;
    if (decoded.messageId && this._seen.has(decoded.messageId)) { this._stats.duplicates++; return false; }
    if (decoded.messageId) {
      this._seen.set(decoded.messageId, decoded.expiresAt || Date.now() + this.replayWindowMs);
      while (this._seen.size > this.dedupeEntries) this._seen.delete(this._seen.keys().next().value);
      const now = Date.now();
      for (const [id, expiresAt] of this._seen) { if (expiresAt < now) this._seen.delete(id); else break; }
    }
    this._stats.received++;
    this.emit('invalidate', decoded);
    if (decoded.userId) this.emit('invalidate:user', decoded);
    if (decoded.tenantId) this.emit('invalidate:tenant', decoded);
    for (const listener of this._listeners) {
      try { listener(decoded); } catch (error) { this._stats.errors++; this.logger.error?.('[session] invalidation listener error', error); }
    }
    return true;
  }

  stats() { return { ...this._stats, started: this.started, seen: this._seen.size, uptimeMs: Date.now() - this._stats.createdAt }; }
  async health() { return { ok: this.started || (!this.pub && !this.sub), driver: 'session-invalidation', channel: this.channel, authenticated: !!this.secret, durable: !!this.durable, stats: this.stats() }; }
}

async function closeClient(client) { for (const method of ['quit', 'close', 'disconnect']) { if (typeof client?.[method] === 'function') { await client[method](); return; } } }
export default SessionInvalidationBus;
