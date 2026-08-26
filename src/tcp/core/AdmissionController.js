'use strict';

import { monitorEventLoopDelay } from 'node:perf_hooks';
import { RateLimiter } from '../security/RateLimiter.js';
import { TcpAdmissionError, TcpTimeoutError } from '../errors/TcpError.js';

export class AdmissionController {
  constructor(options = {}) {
    this.options = options;
    this.rateLimiter = new RateLimiter({ limit: options.maxNewConnectionsPerIPPerWindow || 0, windowMs: options.newConnectionWindowMs || 1000, maxEntries: options.maxRateLimitEntries || 100_000, ttlMs: options.rateLimitEntryTtlMs || 60_000 });
    this.accepted = 0; this.rejected = 0; this.byReason = new Map();
    this.eventLoop = null;
    if (Number(options.maxEventLoopDelayMs) > 0) { this.eventLoop = monitorEventLoopDelay({ resolution: Number(options.eventLoopResolutionMs) || 20 }); this.eventLoop.enable(); }
  }
  _reject(reason, meta = null) { this.rejected++; this.byReason.set(reason, (this.byReason.get(reason) || 0) + 1); return { accepted: false, reason, error: new TcpAdmissionError(`TCP connection rejected: ${reason}`, { code: `TCP_${reason}`, meta }) }; }
  async admit(socket, context, state = {}) {
    if (state.closing) return this._reject('SERVER_CLOSING');
    if (this.options.maxConnections > 0 && state.totalConnections >= this.options.maxConnections) return this._reject('MAX_CONNECTIONS');
    if (this.options.maxConnectionsPerIP > 0 && state.connectionsForIp >= this.options.maxConnectionsPerIP) return this._reject('MAX_CONNECTIONS_PER_IP');
    const rate = this.rateLimiter.consume(context.ip, 1);
    if (!rate.allowed) return this._reject('CONNECTION_RATE_LIMIT', rate);
    const pressure = this._pressure();
    if (pressure.reason) return this._reject(pressure.reason, pressure);
    if (typeof this.options.allowConnection === 'function') {
      const controller = new AbortController(); const timeoutMs = Number(this.options.admissionTimeoutMs) || 0;
      let timer = null;
      const timeout = new Promise((_, reject) => { if (timeoutMs > 0) { timer = setTimeout(() => { controller.abort(new TcpTimeoutError('Connection admission timed out', { code: 'TCP_ADMISSION_TIMEOUT' })); reject(controller.signal.reason); }, timeoutMs); if (this.options.unrefTimers) timer.unref?.(); } });
      try {
        const allowed = await (timeoutMs > 0 ? Promise.race([Promise.resolve(this.options.allowConnection(socket, context.server, context, controller.signal)), timeout]) : this.options.allowConnection(socket, context.server, context, controller.signal));
        if (!allowed) return this._reject('ALLOW_CONNECTION_DENIED');
      } catch (error) { return this._reject(error?.code === 'TCP_ADMISSION_TIMEOUT' ? 'ADMISSION_TIMEOUT' : 'ALLOW_CONNECTION_ERROR', { message: error?.message }); }
      finally { if (timer) clearTimeout(timer); }
    }
    this.accepted++; return { accepted: true, reason: null };
  }
  _pressure() {
    const memory = process.memoryUsage();
    if (this.options.maxRssBytes > 0 && memory.rss >= this.options.maxRssBytes) return { reason: 'RSS_PRESSURE', rss: memory.rss, maxRssBytes: this.options.maxRssBytes };
    if (this.options.maxHeapUsedBytes > 0 && memory.heapUsed >= this.options.maxHeapUsedBytes) return { reason: 'HEAP_PRESSURE', heapUsed: memory.heapUsed, maxHeapUsedBytes: this.options.maxHeapUsedBytes };
    if (this.eventLoop && this.options.maxEventLoopDelayMs > 0) { const delayMs = this.eventLoop.mean / 1e6; if (delayMs >= this.options.maxEventLoopDelayMs) return { reason: 'EVENT_LOOP_PRESSURE', delayMs, maxEventLoopDelayMs: this.options.maxEventLoopDelayMs }; }
    return { reason: null };
  }
  close() { this.rateLimiter.clear(); if (this.eventLoop) { this.eventLoop.disable(); this.eventLoop = null; } }
  snapshot() { return { accepted: this.accepted, rejected: this.rejected, byReason: Object.fromEntries(this.byReason), rateLimiter: this.rateLimiter.snapshot(), pressure: this._pressure() }; }
}
export default AdmissionController;
