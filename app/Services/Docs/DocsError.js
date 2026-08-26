'use strict';

export class DocsError extends Error {
  constructor(message, options = {}) {
    super(String(message), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'DocsError';
    this.code = options.code || 'DOCS_ERROR';
    this.status = Number(options.status || 500);
    this.details = options.details || null;
    this.retryable = options.retryable === true;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      retryable: this.retryable,
      details: this.details,
    };
  }
}

export class DocsNotFoundError extends DocsError {
  constructor(pathname) {
    super('The requested documentation page was not found.', {
      name: 'DocsNotFoundError',
      code: 'DOCS_PAGE_NOT_FOUND',
      status: 404,
      details: { pathname: String(pathname || '') },
    });
  }
}

export class DocsManifestError extends DocsError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'DocsManifestError', code: options.code || 'DOCS_MANIFEST_INVALID', status: options.status || 500 });
  }
}

export default DocsError;
