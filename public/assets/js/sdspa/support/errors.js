export class SdspaClientError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode SDSPA client error'), { cause: options.cause });
    this.name = this.constructor.name;
    this.code = options.code || 'SDSPA_CLIENT_ERROR';
    this.phase = options.phase || null;
    this.navigationId = options.navigationId || null;
    this.details = options.details || null;
    this.recoverable = options.recoverable !== false;
  }
}
export class SdspaProtocolError extends SdspaClientError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'SDSPA_PROTOCOL_ERROR', phase: options.phase || 'validated' }); }
}
export class SdspaAssetError extends SdspaClientError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'SDSPA_ASSET_ERROR', phase: options.phase || 'preparing' }); }
}
export class SdspaLifecycleError extends SdspaClientError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'SDSPA_LIFECYCLE_ERROR', phase: options.phase || 'activating' }); }
}
export class SdspaNavigationCancelled extends SdspaClientError {
  constructor(message = 'SDSPA navigation was cancelled.', options = {}) { super(message, { ...options, code: options.code || 'SDSPA_NAVIGATION_CANCELLED', recoverable: true }); }
}
