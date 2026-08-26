'use strict';

export class WebSocketError extends Error {
  constructor(message = 'WebSocket error', options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'WebSocketError';
    this.code = options.code || 'WS_ERROR';
    this.phase = options.phase || 'runtime';
    this.status = Number.isInteger(options.status) ? options.status : null;
    this.closeCode = Number.isInteger(options.closeCode) ? options.closeCode : null;
    this.retryable = options.retryable === true;
    this.publicMessage = options.publicMessage || message;
    this.publicDetails = options.publicDetails || null;
    this.details = options.details || null;
    this.connectionId = options.connectionId || null;
    this.traceId = options.traceId || null;
    this.at = options.at || Date.now();
  }

  toJSON(options = {}) {
    const exposeInternal = options.exposeInternal === true;
    const out = {
      error: this.name,
      code: this.code,
      message: exposeInternal ? this.message : this.publicMessage,
      phase: this.phase,
      retryable: this.retryable,
      status: this.status,
      closeCode: this.closeCode,
      details: exposeInternal ? this.details : this.publicDetails,
      connectionId: this.connectionId,
      traceId: this.traceId,
      at: this.at
    };

    if (exposeInternal && this.stack) out.stack = this.stack;
    return out;
  }
}

export function asWebSocketError(error, options = {}) {
  if (error instanceof WebSocketError) return error;
  return new WebSocketError(error?.message || String(error || 'WebSocket error'), {
    ...options,
    cause: options.cause || error,
    code: options.code || error?.code || 'WS_ERROR'
  });
}

export default WebSocketError;
