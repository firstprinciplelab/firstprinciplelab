'use strict';

export class LiveStudioError extends Error {
  constructor(message, { code = 'LIVE_STUDIO_ERROR', details = null, cause = null, exitCode = 1 } = {}) {
    super(String(message), cause ? { cause } : undefined);
    this.name = this.constructor.name;
    this.code = code;
    this.details = details;
    this.exitCode = exitCode;
    Error.captureStackTrace?.(this, this.constructor);
  }

  toJSON() {
    return { name: this.name, code: this.code, message: this.message, details: this.details, exitCode: this.exitCode };
  }
}

export class LiveStudioValidationError extends LiveStudioError {
  constructor(message, details = null) { super(message, { code: 'LIVE_STUDIO_VALIDATION_FAILED', details, exitCode: 2 }); }
}

export class LiveStudioNotFoundError extends LiveStudioError {
  constructor(kind, identity) { super(`${kind} [${identity}] was not found.`, { code: 'LIVE_STUDIO_NOT_FOUND', details: { kind, identity }, exitCode: 3 }); }
}

export class LiveStudioPolicyError extends LiveStudioError {
  constructor(message, details = null) { super(message, { code: 'LIVE_STUDIO_POLICY_DENIED', details, exitCode: 5 }); }
}

export default LiveStudioError;
