'use strict';

export class TcpError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'TcpError';
    this.code = options.code || 'TCP_ERROR';
    this.phase = options.phase || null;
    this.retryable = options.retryable === true;
    this.delivery = options.delivery || null;
    this.connectionId = options.connectionId || null;
    this.event = options.event || null;
    this.route = options.route || null;
    this.meta = options.meta || null;
    Error.captureStackTrace?.(this, new.target);
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      phase: this.phase,
      retryable: this.retryable,
      delivery: this.delivery,
      connectionId: this.connectionId,
      event: this.event,
      route: this.route,
      meta: this.meta,
    };
  }
}

export class TcpConfigurationError extends TcpError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'TCP_CONFIGURATION_ERROR' }); }
}
export class TcpStateError extends TcpError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'TCP_STATE_ERROR' }); }
}
export class TcpAdmissionError extends TcpError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'TCP_ADMISSION_ERROR', phase: options.phase || 'admission' }); }
}
export class TcpProtocolError extends TcpError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'TCP_PROTOCOL_ERROR', phase: options.phase || 'protocol' }); }
}
export class TcpCapacityError extends TcpError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'TCP_CAPACITY_EXCEEDED', phase: options.phase || 'capacity', retryable: options.retryable !== false, delivery: options.delivery || 'not_admitted' }); }
}
export class TcpTimeoutError extends TcpError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'TCP_TIMEOUT', retryable: options.retryable !== false }); }
}
export class TcpAuthenticationError extends TcpError {
  constructor(message = 'Unauthenticated', options = {}) { super(message, { ...options, code: options.code || 'TCP_UNAUTHENTICATED' }); }
}
export class TcpAuthorizationError extends TcpError {
  constructor(message = 'Forbidden', options = {}) { super(message, { ...options, code: options.code || 'TCP_FORBIDDEN' }); }
}
export class TcpClusterError extends TcpError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'TCP_CLUSTER_ERROR', phase: options.phase || 'cluster' }); }
}
export class TcpDeliveryError extends TcpError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'TCP_DELIVERY_ERROR', phase: options.phase || 'delivery', delivery: options.delivery || 'ambiguous' }); }
}
