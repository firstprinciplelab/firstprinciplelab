'use strict';

const PUBLIC_CODES = new Set([
  'LIVE_VIEW_DESCRIPTOR_INVALID',
  'LIVE_VIEW_FORMAT_UNKNOWN',
  'LIVE_VIEW_FORMAT_FROZEN',
  'LIVE_VIEW_FORMAT_DUPLICATE',
  'LIVE_VIEW_ENGINE_REQUIRED',
  'LIVE_VIEW_RENDER_FAILED',
  'LIVE_MARKDOWN_DISABLED',
  'LIVE_MARKDOWN_TRUST_INVALID',
  'LIVE_MARKDOWN_COMPONENTS_DISABLED',
  'LIVE_MARKDOWN_LIVE_COMPONENT_DENIED',
  'LIVE_MARKDOWN_LIVE_COMPONENT_KEY_REQUIRED',
  'LIVE_MARKDOWN_LIVE_COMPONENT_LIMIT',
  'LIVE_MARKDOWN_LIVE_COMPONENT_DEPTH',
  'LIVE_MARKDOWN_BRIDGE_INVALID',
]);

export class LiveViewError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Live view operation failed.'), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'LiveViewError';
    this.code = options.code || 'LIVE_VIEW_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.details = options.details && typeof options.details === 'object' ? { ...options.details } : null;
  }

  toJSON(options = {}) {
    const production = options.production === true;
    const publicCode = PUBLIC_CODES.has(this.code);
    return {
      name: this.name,
      code: this.code,
      message: production && !publicCode ? 'The Live view could not be rendered.' : this.message,
      status: this.status,
      retryable: this.retryable,
      details: production ? redactDetails(this.details) : this.details,
    };
  }

  static wrap(error, options = {}) {
    if (error instanceof LiveViewError) return error;
    return new LiveViewError(options.message || error?.message || 'RawNode Live view operation failed.', {
      ...options,
      cause: error,
      code: options.code || error?.code || 'LIVE_VIEW_RENDER_FAILED',
      status: options.status || error?.status || 500,
      retryable: options.retryable ?? error?.retryable,
    });
  }
}

function redactDetails(details) {
  if (!details || typeof details !== 'object') return null;
  const output = Object.create(null);
  for (const [key, value] of Object.entries(details)) {
    if (/path|file|root|secret|token|cookie|authorization|password/i.test(key)) continue;
    if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) output[key] = value;
  }
  return Object.keys(output).length ? output : null;
}

export default LiveViewError;
