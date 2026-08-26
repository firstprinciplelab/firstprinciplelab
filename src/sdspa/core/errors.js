'use strict';

export class SdspaError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode SDSPA error'), { cause: options.cause });
    this.name = this.constructor.name;
    this.code = options.code || 'SDSPA_ERROR';
    this.status = Number.isFinite(Number(options.status)) ? Number(options.status) : 500;
    this.expose = options.expose === true;
    this.details = options.details || null;
    this.traceId = options.traceId || null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.expose ? this.message : 'SDSPA request failed.',
      status: this.status,
      details: this.expose ? this.details : null,
      traceId: this.traceId,
    };
  }
}

export class SdspaConfigurationError extends SdspaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SDSPA_CONFIGURATION_ERROR', status: 500 });
  }
}

export class SdspaProtocolError extends SdspaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SDSPA_PROTOCOL_ERROR', status: options.status || 422, expose: true });
  }
}

export class SdspaRenderError extends SdspaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SDSPA_RENDER_ERROR', status: options.status || 500 });
  }
}

export class SdspaSecurityError extends SdspaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SDSPA_SECURITY_ERROR', status: options.status || 403, expose: true });
  }
}

export class SdspaLifecycleError extends SdspaError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'SDSPA_LIFECYCLE_ERROR', status: options.status || 500 });
  }
}
