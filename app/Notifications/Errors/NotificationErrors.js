'use strict';

export class NotificationError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'Notification operation failed.'), { cause: options.cause });
    this.name = options.name || new.target.name;
    this.code = options.code || 'NOTIFICATION_ERROR';
    this.status = Number(options.status) || 500;
    this.retryable = options.retryable === true;
    this.details = Object.freeze({ ...(options.details || {}) });
  }
}

export class NotificationConfigurationError extends NotificationError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_CONFIGURATION_ERROR', status: 500 });
  }
}

export class NotificationPersistenceError extends NotificationError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_PERSISTENCE_ERROR', retryable: options.retryable !== false });
  }
}

export class NotificationLeaseLostError extends NotificationError {
  constructor(message = 'The outbox lease is no longer owned by this worker.', options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_OUTBOX_LEASE_LOST', status: 409, retryable: true });
  }
}

export class NotificationDeliveryError extends NotificationError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_DELIVERY_FAILED', retryable: options.retryable !== false });
  }
}

export class NotificationPermanentDeliveryError extends NotificationDeliveryError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_DELIVERY_PERMANENT', retryable: false });
  }
}

export class NotificationAuthorizationError extends NotificationError {
  constructor(message = 'The actor is not authorized to access notifications.', options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_AUTHORIZATION_DENIED', status: 403 });
  }
}

export class NotificationNotFoundError extends NotificationError {
  constructor(message = 'The notification resource was not found.', options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_NOT_FOUND', status: 404 });
  }
}

export class NotificationConflictError extends NotificationError {
  constructor(message = 'The notification operation conflicts with the current state.', options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_CONFLICT', status: 409 });
  }
}

export class NotificationCsrfError extends NotificationError {
  constructor(message = 'The notification security token is invalid or expired.', options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_CSRF_INVALID', status: 419 });
  }
}

export class NotificationValidationError extends NotificationError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'NOTIFICATION_VALIDATION_FAILED', status: 422 });
  }
}

export function notificationHttpStatus(error) {
  return Number(error?.status) || 500;
}
