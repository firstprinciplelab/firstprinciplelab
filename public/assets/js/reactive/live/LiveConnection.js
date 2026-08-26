
'use strict';

import { EventBus } from '../internal/EventBus.js';
import { createId, deferred, sleep, withTimeout } from '../internal/utils.js';
import { createLiveEnvelope, decodeLiveEnvelope, encodeLiveEnvelope } from './LiveProtocol.js';
import { LiveActionQueue } from './LiveActionQueue.js';

export class LiveConnection extends EventBus {
  constructor(urlOrOptions = {}, options = {}) {
    if (typeof urlOrOptions === 'string' || urlOrOptions instanceof URL) options = { ...options, url: String(urlOrOptions) }; else options = { ...urlOrOptions };
    super({ maxListeners: options.maxListeners || 500, errorHandler: options.onError });
    this.url = options.url || null; this.protocols = options.protocols; this.WebSocket = options.WebSocket || globalThis.WebSocket; this.protocolVersion = options.protocolVersion || 2;
    this.maxPacketBytes = Number(options.maxPacketBytes) || 512 * 1024; this.actionTimeoutMs = Number(options.actionTimeoutMs) || 15_000;
    this.reconnect = { enabled: options.reconnect !== false, maxAttempts: Number(options.maxReconnectAttempts) || Infinity, baseDelayMs: Number(options.reconnectDelayMs) || 250, maxDelayMs: Number(options.maxReconnectDelayMs) || 10_000, jitter: options.reconnectJitter ?? 0.2 };
    this.heartbeat = { enabled: options.heartbeat !== false, intervalMs: Number(options.heartbeatIntervalMs) || 25_000, timeoutMs: Number(options.heartbeatTimeoutMs) || 75_000 };
    this.ackResult = options.ackResult || (options.enterprise === true ? 'payload' : 'envelope');
    this.queue = new LiveActionQueue(options.queue); this.socket = null; this.state = 'idle'; this.closed = false; this.attempt = 0; this.pendingAcks = new Map(); this.sequences = new Map(); this.lastSeenAt = 0; this.heartbeatTimer = null; this.reconnectTimer = null; this.connectPromise = null;
  }
  connect() {
    if (this.closed) return Promise.reject(new Error('Live connection is closed.')); if (this.state === 'open') return Promise.resolve(this); if (this.connectPromise) return this.connectPromise; if (!this.WebSocket) return Promise.reject(new Error('WebSocket is not available.'));
    const pending = deferred(); this.connectPromise = pending.promise; this.state = 'connecting';
    try { this.socket = new this.WebSocket(this.url, this.protocols); } catch (error) { this.connectPromise = null; pending.reject(error); return pending.promise; }
    this.socket.addEventListener?.('open', () => { this.state = 'open'; this.attempt = 0; this.lastSeenAt = Date.now(); this.connectPromise = null; this._startHeartbeat(); this._flushQueue(); this.emit('open', this); pending.resolve(this); });
    this.socket.addEventListener?.('message', (event) => this._receive(event.data));
    this.socket.addEventListener?.('error', (event) => this.emit('connectionError', event.error || event));
    this.socket.addEventListener?.('close', (event) => { const wasConnecting = this.state === 'connecting'; this._stopHeartbeat(); this.state = this.closed ? 'closed' : 'disconnected'; this.connectPromise = null; if (wasConnecting) pending.reject(new Error(`Live connection closed before opening${event?.code ? ` (${event.code})` : ''}.`)); this.emit('close', event); if (!this.closed && this.reconnect.enabled) this._scheduleReconnect(); });
    return pending.promise;
  }
  send(type, payload = null, options = {}) { const envelope = typeof type === 'object' ? type : createLiveEnvelope(type, payload, { version: this.protocolVersion, componentId: options.componentId, generation: options.generation, sequence: options.sequence, ackId: options.ackId, traceId: options.traceId, maxBytes: this.maxPacketBytes }); return this.sendEnvelope(envelope, options); }
  sendEnvelope(envelope, options = {}) {
    const ackId = options.ack ? (envelope.ackId || envelope.id) : null;
    if (ackId) envelope.ackId = ackId;
    const encoded = encodeLiveEnvelope(envelope); if (new TextEncoder().encode(encoded).byteLength > this.maxPacketBytes) throw new Error('Live packet exceeds configured limit.');
    if (this.state === 'open' && this.socket?.readyState === 1) this.socket.send(encoded); else if (!this.queue.push(encoded)) throw new Error('Live outgoing queue capacity exceeded.');
    this.emit('sent', envelope); if (!options.ack) return envelope;
    const pending = deferred(); const timer = setTimeout(() => { this.pendingAcks.delete(ackId); pending.reject(new Error(`Live acknowledgement timed out after ${options.timeoutMs || this.actionTimeoutMs}ms`)); }, options.timeoutMs || this.actionTimeoutMs); timer.unref?.(); this.pendingAcks.set(ackId, { ...pending, timer }); return pending.promise;
  }
  action(componentId, action, params = [], options = {}) { return this.send('action', { action, params, state: options.state }, { ...options, componentId, ack: options.ack !== false }); }
  join(room, metadata = {}) { return this.send('join', { room, metadata }, { ack: true }); }
  leave(room) { return this.send('leave', { room }, { ack: true }); }
  _flushQueue() { while (this.state === 'open' && this.queue.length) this.socket.send(this.queue.shift()); }
  _receive(raw) {
    this.lastSeenAt = Date.now(); let packet; try { packet = decodeLiveEnvelope(raw, { versions: [1, 2], maxBytes: this.maxPacketBytes }); } catch (error) { this.emit('protocolError', error, raw); return; }
    if (packet.type === 'pong') return;
    if (packet.type === 'ack' || packet.ackId && this.pendingAcks.has(packet.ackId)) { const id = packet.ackId || packet.payload?.ackId || packet.id; const pending = this.pendingAcks.get(id); if (pending) { clearTimeout(pending.timer); this.pendingAcks.delete(id); if (packet.payload?.error || packet.error) pending.reject(Object.assign(new Error(packet.payload?.error?.message || packet.error?.message || 'Live action failed.'), packet.payload?.error || packet.error)); else pending.resolve(this.ackResult === 'payload' ? packet.payload : packet); } }
    if (packet.componentId && packet.sequence != null) { const previous = this.sequences.get(packet.componentId) ?? -1; if (packet.sequence <= previous) { this.emit('stale', packet); return; } this.sequences.set(packet.componentId, packet.sequence); }
    this.emit(packet.type, packet.payload, packet); this.emit('packet', packet);
  }
  _startHeartbeat() { this._stopHeartbeat(); if (!this.heartbeat.enabled) return; this.heartbeatTimer = setInterval(() => { if (Date.now() - this.lastSeenAt > this.heartbeat.timeoutMs) { this.socket?.close?.(4000, 'heartbeat timeout'); return; } try { this.send('ping', { at: Date.now() }); } catch {} }, this.heartbeat.intervalMs); this.heartbeatTimer.unref?.(); }
  _stopHeartbeat() { if (this.heartbeatTimer) clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
  _scheduleReconnect() { if (this.reconnectTimer || this.attempt >= this.reconnect.maxAttempts) return; const base = Math.min(this.reconnect.maxDelayMs, this.reconnect.baseDelayMs * 2 ** this.attempt++); const jitter = base * this.reconnect.jitter * (Math.random() * 2 - 1); this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; void this.connect().catch((error) => { this.emit('connectionError', error); this._scheduleReconnect(); }); }, Math.max(0, base + jitter)); this.reconnectTimer.unref?.(); }
  snapshot() { return { url: this.url, state: this.state, attempt: this.attempt, queued: this.queue.snapshot(), pendingAcks: this.pendingAcks.size, sequences: this.sequences.size, lastSeenAt: this.lastSeenAt, ackResult: this.ackResult }; }
  async close(code = 1000, reason = 'closed') { if (this.closed) return; this.closed = true; this.state = 'closing'; this._stopHeartbeat(); clearTimeout(this.reconnectTimer); this.queue.clear(); for (const pending of this.pendingAcks.values()) { clearTimeout(pending.timer); pending.reject(new Error('Live connection closed.')); } this.pendingAcks.clear(); if (this.socket && this.socket.readyState < 2) { const closed = new Promise((resolve) => this.socket.addEventListener?.('close', resolve, { once: true })); this.socket.close(code, reason); await Promise.race([closed, sleep(1000)]); } this.state = 'closed'; super.close(); }
}
