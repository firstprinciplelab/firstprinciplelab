'use strict';

// resources/assets/js/app/shared/errors.js
export class FrontendApplicationError extends Error {
  constructor(message, { code = 'RAWNODE_FRONTEND_ERROR', cause, details = {} } = {}) {
    super(message, { cause }); this.name = 'FrontendApplicationError'; this.code = code; this.details = details;
  }
}
