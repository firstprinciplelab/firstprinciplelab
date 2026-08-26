'use strict';

export class ClientProtocolRouteError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'Client protocol route error.'), {
      cause: options.cause,
    });

    this.name = options.name || 'ClientProtocolRouteError';
    this.code = options.code || 'CLIENT_PROTOCOL_ROUTE_ERROR';
    this.protocol = options.protocol || null;
    this.route = options.route || null;
    this.status = Number.isInteger(options.status) ? options.status : null;
    this.retryable = options.retryable === true;
    this.expose = options.expose === true;
    this.phase = options.phase || null;
    this.details = options.details || null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      protocol: this.protocol,
      route: this.route,
      status: this.status,
      retryable: this.retryable,
      phase: this.phase,
      details: this.details,
    };
  }
}

export function clientRouteError(message, code, options = {}) {
  return new ClientProtocolRouteError(message, {
    ...options,
    code,
  });
}

export default ClientProtocolRouteError;
