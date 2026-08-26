'use strict';
import { TcpCapacityError, TcpTimeoutError, TcpDeliveryError } from '../../errors/TcpError.js';

export class AckManager {
  constructor(owner, options = {}) { this.owner = owner; this.timeoutMs = Number(options.timeoutMs) || 10_000; this.maxPending = Math.max(1, Number(options.maxPending) || 2048); this.unrefTimers = options.unrefTimers === true; this.sequence = 0; this.pending = new Map(); }
  nextId() { this.sequence = (this.sequence + 1) >>> 0 || 1; return String(this.sequence); }
  create(callback = null, options = {}) {
    if (this.pending.size >= this.maxPending) throw new TcpCapacityError('Maximum pending ACKs exceeded', { code: 'TCP_ACK_CAPACITY', connectionId: this.owner?.id });
    const id = this.nextId(); const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    let resolve = null; let reject = null;
    const promise = callback ? null : new Promise((res, rej) => { resolve = res; reject = rej; });
    const entry = { id, callback, resolve, reject, createdAt: Date.now(), timer: null, signal: options.signal, onAbort: null };
    if (timeoutMs > 0) { entry.timer = setTimeout(() => { if (!this.pending.has(id)) return; this.pending.delete(id); const error = new TcpTimeoutError('TCP ACK timed out', { code: 'TCP_ACK_TIMEOUT', connectionId: this.owner?.id }); callback ? safeCall(callback, { error: 'ACK_TIMEOUT', code: error.code }) : reject(error); this.owner?.io?.metrics?.inc?.('acks_timeouts_total', 1); }, timeoutMs); if (this.unrefTimers) entry.timer.unref?.(); }
    if (options.signal) { if (options.signal.aborted) throw options.signal.reason || new Error('ABORTED'); entry.onAbort = () => { if (!this.pending.has(id)) return; this.pending.delete(id); if (entry.timer) clearTimeout(entry.timer); const error = options.signal.reason || new Error('ABORTED'); callback ? safeCall(callback, { error: error.message, code: error.code || 'ABORTED' }) : reject(error); }; options.signal.addEventListener('abort', entry.onAbort, { once: true }); }
    this.pending.set(id, entry); return { id, promise };
  }
  resolve(id, data) { const key = String(id); const entry = this.pending.get(key); if (!entry) return false; this.pending.delete(key); if (entry.timer) clearTimeout(entry.timer); if (entry.onAbort) entry.signal?.removeEventListener('abort', entry.onAbort); const rtt = Date.now() - entry.createdAt; this.owner?.io?.metrics?.observe?.('ack_rtt_ms', rtt); entry.callback ? safeCall(entry.callback, data) : entry.resolve(data); return true; }
  rejectAll(error = new TcpDeliveryError('Connection closed before ACK', { code: 'TCP_ACK_CONNECTION_CLOSED', delivery: 'ambiguous' })) { for (const entry of this.pending.values()) { if (entry.timer) clearTimeout(entry.timer); if (entry.onAbort) entry.signal?.removeEventListener('abort', entry.onAbort); entry.callback ? safeCall(entry.callback, { error: error.message, code: error.code }) : entry.reject(error); } this.pending.clear(); }
  snapshot() { return { pending: this.pending.size, maxPending: this.maxPending, timeoutMs: this.timeoutMs }; }
}
function safeCall(fn, value) { try { fn(value); } catch {} }
export default AckManager;
