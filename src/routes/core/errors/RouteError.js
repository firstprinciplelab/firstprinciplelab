'use strict';

export class RouteError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'RouteError';
    this.code = options.code || 'ROUTE_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.protocol = options.protocol || null;
    this.route = options.route || null;
    this.details = options.details || null;
    this.expose = options.expose === true;
  }

  toJSON(options = {}) {
    const production = options.production !== false;
    const output = {
      name: this.name,
      code: this.code,
      message: this.expose || !production ? this.message : publicMessage(this.status),
      status: this.status,
    };
    if (this.protocol) output.protocol = this.protocol;
    if (this.route) output.route = this.route;
    if (!production && this.details) output.details = this.details;
    return output;
  }
}

export class RouteConfigurationError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'RouteConfigurationError', code: options.code || 'ROUTE_CONFIGURATION_ERROR', status: 500 }); }
}
export class DuplicateRouteError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'DuplicateRouteError', code: 'DUPLICATE_ROUTE', status: 500 }); }
}
export class DuplicateRouteNameError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'DuplicateRouteNameError', code: 'DUPLICATE_ROUTE_NAME', status: 500 }); }
}
export class ControllerResolutionError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'ControllerResolutionError', code: 'CONTROLLER_RESOLUTION_ERROR', status: 500 }); }
}
export class ControllerActionNotFoundError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'ControllerActionNotFoundError', code: 'CONTROLLER_ACTION_NOT_FOUND', status: 500 }); }
}
export class MiddlewareResolutionError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'MiddlewareResolutionError', code: 'MIDDLEWARE_RESOLUTION_ERROR', status: 500 }); }
}
export class MiddlewareExecutionError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'MiddlewareExecutionError', code: 'MIDDLEWARE_EXECUTION_ERROR', status: 500 }); }
}
export class RouteTimeoutError extends RouteError {
  constructor(message = 'Route execution timed out.', options = {}) { super(message, { ...options, name: 'RouteTimeoutError', code: 'ROUTE_TIMEOUT', status: 504, expose: true }); }
}
export class RouteAbortedError extends RouteError {
  constructor(message = 'Route execution was aborted.', options = {}) { super(message, { ...options, name: 'RouteAbortedError', code: 'ROUTE_ABORTED', status: 499, expose: true }); }
}
export class ReservedProtocolEventError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'ReservedProtocolEventError', code: 'RESERVED_PROTOCOL_EVENT', status: 400, expose: true }); }
}
export class ProtocolResponseAlreadySentError extends RouteError {
  constructor(message = 'The protocol response has already been sent.', options = {}) { super(message, { ...options, name: 'ProtocolResponseAlreadySentError', code: 'PROTOCOL_RESPONSE_ALREADY_SENT', status: 409, expose: true }); }
}
export class RouteConcurrencyError extends RouteError {
  constructor(message = 'Route concurrency limit exceeded.', options = {}) { super(message, { ...options, name: 'RouteConcurrencyError', code: 'ROUTE_CONCURRENCY_EXCEEDED', status: 429, expose: true }); }
}
export class ProtocolRouteNotAttachedError extends RouteError {
  constructor(message, options = {}) { super(message, { ...options, name: 'ProtocolRouteNotAttachedError', code: 'PROTOCOL_ROUTE_NOT_ATTACHED', status: 503, expose: true }); }
}

function publicMessage(status) {
  if (status === 400) return 'Bad Request';
  if (status === 401) return 'Unauthorized';
  if (status === 403) return 'Forbidden';
  if (status === 404) return 'Not Found';
  if (status === 409) return 'Conflict';
  if (status === 429) return 'Too Many Requests';
  if (status === 499) return 'Request Aborted';
  if (status === 504) return 'Gateway Timeout';
  return 'Internal Server Error';
}

export default RouteError;


