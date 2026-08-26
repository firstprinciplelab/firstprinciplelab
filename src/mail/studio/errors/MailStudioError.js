'use strict';

class MailStudioError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Mail Studio error'), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'MAIL_STUDIO_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : null;
    this.retryable = options.retryable === true;
    this.details = options.details && typeof options.details === 'object'
      ? Object.freeze({ ...options.details })
      : null;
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

class MailableNotFoundError extends MailStudioError {
  constructor(name, options = {}) {
    super(`Mailable [${name}] was not found.`, {
      ...options,
      code: 'MAIL_STUDIO_MAILABLE_NOT_FOUND',
      details: { ...(options.details || {}), mailable: String(name || '') },
    });
  }
}

class MailStoryNotFoundError extends MailStudioError {
  constructor(mailable, story, options = {}) {
    super(`Mail story [${mailable}:${story}] was not found.`, {
      ...options,
      code: 'MAIL_STUDIO_STORY_NOT_FOUND',
      details: { ...(options.details || {}), mailable: String(mailable || ''), story: String(story || '') },
    });
  }
}

class MailVariableValidationError extends MailStudioError {
  constructor(errors = [], options = {}) {
    super(options.message || 'Mail variables failed validation.', {
      ...options,
      code: 'MAIL_STUDIO_VARIABLES_INVALID',
      details: { ...(options.details || {}), errors: Array.isArray(errors) ? errors : [errors] },
    });
    this.errors = Array.isArray(errors) ? errors : [errors];
  }
}

class MailTemplateValidationError extends MailStudioError {
  constructor(issues = [], options = {}) {
    super(options.message || 'Mail template failed validation.', {
      ...options,
      code: 'MAIL_STUDIO_TEMPLATE_INVALID',
      details: { ...(options.details || {}), issues: Array.isArray(issues) ? issues : [issues] },
    });
    this.issues = Array.isArray(issues) ? issues : [issues];
  }
}

class MailDeliveryDeniedError extends MailStudioError {
  constructor(message, options = {}) {
    super(message || 'CLI mail delivery is not authorized.', {
      ...options,
      code: 'MAIL_STUDIO_DELIVERY_DENIED',
      status: 403,
    });
  }
}

class MailPathSecurityError extends MailStudioError {
  constructor(message, options = {}) {
    super(message || 'Mail Studio refused an unsafe path.', {
      ...options,
      code: 'MAIL_STUDIO_PATH_DENIED',
      status: 400,
    });
  }
}

class MailStudioConfigurationError extends MailStudioError {
  constructor(message, options = {}) {
    super(message || 'Mail Studio configuration is invalid.', {
      ...options,
      code: 'MAIL_STUDIO_CONFIGURATION_ERROR',
    });
  }
}

module.exports = {
  MailStudioError,
  MailableNotFoundError,
  MailStoryNotFoundError,
  MailVariableValidationError,
  MailTemplateValidationError,
  MailDeliveryDeniedError,
  MailPathSecurityError,
  MailStudioConfigurationError,
};
