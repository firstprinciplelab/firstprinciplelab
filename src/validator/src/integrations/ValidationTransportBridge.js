'use strict';

class ValidationTransportBridge {
  constructor(options = {}) {
    if (!options.controller) throw new TypeError('ValidationTransportBridge requires RemoteValidationController.');
    this.controller = options.controller;
    this.events = options.events || null;
    this.stats = { handled: 0, errors: 0, byTransport: Object.create(null) };
  }
  middleware(transport, options = {}) {
    const type = String(transport || 'message');
    return async (message, context = {}, next = null) => {
      try {
        this.stats.handled++;
        this.stats.byTransport[type] = (this.stats.byTransport[type] || 0) + 1;
        const result = await this.controller.validate(message, { ...context, transport: type }, { ...options, transport: type, signal: context.signal });
        try { this.events?.emit?.('validator:remote:validated', { transport: type, schemaId: result.schemaId, operationId: result.operationId, valid: result.valid }); } catch {}
        return typeof next === 'function' ? await next(result, context) : result;
      } catch (error) {
        this.stats.errors++;
        try { this.events?.emit?.('validator:remote:failed', { transport: type, error: { code: error.code || null, message: error.message } }); } catch {}
        throw error;
      }
    };
  }
  http(options = {}) { return (req, res, next) => this.controller.handleHttp(req, res, { ...options, next }); }
  websocket(options = {}) { return this.middleware('websocket', options); }
  live(options = {}) { return this.middleware('live', options); }
  sdspa(options = {}) { return this.middleware('sdspa', options); }
  tcp(options = {}) { return this.middleware('tcp', options); }
  udp(options = {}) { return this.middleware('udp', options); }
  snapshot() { return { stats: { ...this.stats, byTransport: { ...this.stats.byTransport } }, controller: this.controller.snapshot() }; }
}

module.exports = { ValidationTransportBridge };
