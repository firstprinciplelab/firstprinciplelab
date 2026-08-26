'use strict';

export class SdspaAuthoringError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode SDSPA authoring error.'), {
      cause: options.cause,
    });
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'SDSPA_AUTHORING_ERROR';
    this.status = Number(options.status || 500);
    this.details = options.details || null;
    this.fix = options.fix || null;
    this.path = options.path || null;
    this.application = options.application || null;
    this.page = options.page || null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      details: this.details,
      fix: this.fix,
      path: this.path,
      application: this.application,
      page: this.page,
    };
  }
}

export class SdspaConventionError extends SdspaAuthoringError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'SdspaConventionError',
      code: options.code || 'SDSPA_CONVENTION_ERROR',
    });
  }
}

export class SdspaAuthorizationError extends SdspaAuthoringError {
  constructor(message = 'This SDSPA page is not authorized.', options = {}) {
    super(message, {
      ...options,
      name: 'SdspaAuthorizationError',
      code: options.code || 'SDSPA_PAGE_FORBIDDEN',
      status: options.status || 403,
    });
  }
}

export default SdspaAuthoringError;
