'use strict';

/**
 * Stable, transport-safe editor error base class.
 */
export class EditorError extends Error {
  constructor(message = 'Editor error', options = {}) {
    super(String(message || 'Editor error'), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'EDITOR_ERROR';
    this.statusCode = Number.isInteger(options.statusCode) ? options.statusCode : 500;
    this.status = this.statusCode;
    this.details = options.details ?? null;
    this.retryable = options.retryable === true;
    this.expose = options.expose ?? this.statusCode < 500;
    this.requestId = options.requestId ?? null;
    this.traceId = options.traceId ?? null;
    this.serverVersion = Number.isFinite(Number(options.serverVersion))
      ? Number(options.serverVersion)
      : null;
  }

  toJSON(options = {}) {
    const includeDetails = options.includeDetails === true || this.expose === true;
    return {
      code: this.code,
      message: this.expose || options.exposeInternal === true ? this.message : 'Internal editor error',
      status: this.statusCode,
      retryable: this.retryable,
      requestId: this.requestId,
      traceId: this.traceId,
      serverVersion: this.serverVersion,
      ...(includeDetails && this.details != null ? { details: this.details } : {}),
    };
  }
}

function defineEditorError(name, code, statusCode, retryable = false) {
  return class extends EditorError {
    constructor(message, options = {}) {
      super(message, { ...options, name, code: options.code || code, statusCode, retryable: options.retryable ?? retryable });
    }
  };
}

export const EditorInputError = defineEditorError('EditorInputError', 'EDITOR_INPUT_INVALID', 400);
export const EditorAuthenticationError = defineEditorError('EditorAuthenticationError', 'EDITOR_AUTHENTICATION_REQUIRED', 401);
export const EditorAuthorizationError = defineEditorError('EditorAuthorizationError', 'EDITOR_FORBIDDEN', 403);
export const EditorNotFoundError = defineEditorError('EditorNotFoundError', 'EDITOR_NOT_FOUND', 404);
export const EditorConflictError = defineEditorError('EditorConflictError', 'EDITOR_VERSION_CONFLICT', 409, true);
export const EditorOperationInProgressError = defineEditorError('EditorOperationInProgressError', 'EDITOR_OPERATION_IN_PROGRESS', 409, true);
export const EditorPayloadTooLargeError = defineEditorError('EditorPayloadTooLargeError', 'EDITOR_PAYLOAD_TOO_LARGE', 413);
export const EditorUnsupportedMediaError = defineEditorError('EditorUnsupportedMediaError', 'EDITOR_UNSUPPORTED_MEDIA_TYPE', 415);
export const EditorValidationError = defineEditorError('EditorValidationError', 'EDITOR_VALIDATION_FAILED', 422);
export const EditorRateLimitError = defineEditorError('EditorRateLimitError', 'EDITOR_RATE_LIMITED', 429, true);
export const EditorUnavailableError = defineEditorError('EditorUnavailableError', 'EDITOR_UNAVAILABLE', 503, true);

export function asEditorError(error, fallback = {}) {
  if (error instanceof EditorError) return error;

  const statusCode = Number.isInteger(error?.statusCode)
    ? error.statusCode
    : (Number.isInteger(error?.status) ? error.status : (fallback.statusCode || 500));

  const wrapped = new EditorError(error?.message || String(error || 'Editor error'), {
    cause: error instanceof Error ? error : undefined,
    code: error?.code || fallback.code || 'EDITOR_ERROR',
    statusCode,
    details: error?.details ?? fallback.details ?? null,
    retryable: error?.retryable ?? fallback.retryable ?? false,
    expose: error?.expose ?? statusCode < 500,
    requestId: error?.requestId ?? fallback.requestId ?? null,
    traceId: error?.traceId ?? fallback.traceId ?? null,
    serverVersion: error?.serverVersion ?? fallback.serverVersion ?? null,
  });

  return wrapped;
}

export function versionConflict(clientVersion, serverVersion, options = {}) {
  return new EditorConflictError(
    `[editor.operation] version conflict: client=${clientVersion}, server=${serverVersion}`,
    {
      ...options,
      code: 'EDITOR_VERSION_CONFLICT',
      serverVersion,
      details: {
        clientVersion,
        serverVersion,
        ...(options.details || {}),
      },
    },
  );
}
