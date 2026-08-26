'use strict';

export class PhoneStudioError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name;
    this.code = options.code || 'PHONE_STUDIO_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.details = options.details && typeof options.details === 'object' ? options.details : null;
    Error.captureStackTrace?.(this, new.target);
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

export class PhoneStudioConfigurationError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_STUDIO_CONFIGURATION_ERROR',
      status: options.status || 500,
    });
  }
}

export class PhonePathSecurityError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_STUDIO_PATH_SECURITY_ERROR',
      status: options.status || 400,
    });
  }
}

export class PhoneDefinitionInvalidError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_DEFINITION_INVALID',
      status: options.status || 422,
    });
  }
}

export class PhoneDefinitionNotFoundError extends PhoneStudioError {
  constructor(name, options = {}) {
    super(`Phone message definition [${name}] was not found.`, {
      ...options,
      code: options.code || 'PHONE_DEFINITION_NOT_FOUND',
      status: options.status || 404,
      details: { ...(options.details || {}), name },
    });
  }
}

export class PhoneManifestError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_MANIFEST_ERROR',
      status: options.status || 500,
    });
  }
}

export class PhoneStoryNotFoundError extends PhoneStudioError {
  constructor(definition, story, options = {}) {
    super(`Phone story [${definition}/${story}] was not found.`, {
      ...options,
      code: options.code || 'PHONE_STORY_NOT_FOUND',
      status: options.status || 404,
      details: { ...(options.details || {}), definition, story },
    });
  }
}

export class PhoneVariableValidationError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_VARIABLE_VALIDATION_FAILED',
      status: options.status || 422,
    });
  }
}

export class PhoneTemplateValidationError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_TEMPLATE_VALIDATION_FAILED',
      status: options.status || 422,
    });
  }
}

export class PhonePolicyDeniedError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_POLICY_DENIED',
      status: options.status || 403,
    });
  }
}

export class PhoneLiveDeliveryDeniedError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_LIVE_DELIVERY_DENIED',
      status: options.status || 403,
    });
  }
}

export class PhonePreviewError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_PREVIEW_ERROR',
      status: options.status || 500,
    });
  }
}

export class PhonePreviewLimitError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_PREVIEW_LIMIT_EXCEEDED',
      status: options.status || 413,
    });
  }
}

export class PhoneSnapshotConflictError extends PhoneStudioError {
  constructor(message = 'Phone message snapshot conflicts with an existing idempotent snapshot.', options = {}) {
    super(message, {
      ...options,
      name: 'PhoneSnapshotConflictError',
      code: options.code || 'PHONE_SNAPSHOT_CONFLICT',
      status: options.status || 409,
    });
  }
}

export class PhoneOperationUnavailableError extends PhoneStudioError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PHONE_OPERATION_UNAVAILABLE',
      status: options.status || 501,
    });
  }
}

export default PhoneStudioError;
