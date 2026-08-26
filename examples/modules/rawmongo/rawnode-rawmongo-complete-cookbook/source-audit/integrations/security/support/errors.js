'use strict';

export class SecurityError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'SecurityError';
    this.code = options.code || 'SECURITY_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.details = options.details && typeof options.details === 'object'
      ? Object.freeze({ ...options.details })
      : Object.freeze({});
  }

  toJSON(options = {}) {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      retryable: this.retryable,
      details: this.details,
      ...(options.stack === true ? { stack: this.stack } : {}),
    };
  }
}

export class SecurityCapacityError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityCapacityError', code: options.code || 'SECURITY_CAPACITY_EXCEEDED', status: options.status || 503, retryable: true });
  }
}

export class SecurityLifecycleError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityLifecycleError', code: options.code || 'SECURITY_LIFECYCLE_ERROR', status: 503, retryable: options.retryable === true });
  }
}

export class SecurityConfigurationError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityConfigurationError', code: options.code || 'SECURITY_CONFIGURATION_ERROR', status: 500 });
  }
}

export class SecurityPolicyError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityPolicyError', code: options.code || 'SECURITY_POLICY_ERROR', status: options.status || 403 });
  }
}

export class SecurityPolicyDeniedError extends SecurityPolicyError {
  constructor(message = 'Security policy denied the operation.', options = {}) {
    super(message, { ...options, name: 'SecurityPolicyDeniedError', code: options.code || 'SECURITY_POLICY_DENIED', status: options.status || 403 });
  }
}

export class SecurityCapabilityError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityCapabilityError', code: options.code || 'SECURITY_CAPABILITY_ERROR', status: 503, retryable: options.retryable !== false });
  }
}

export class SecurityPostureError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityPostureError', code: options.code || 'SECURITY_POSTURE_ERROR', status: 503 });
  }
}

export class SecurityAdmissionError extends SecurityError {
  constructor(message = 'Security admission budget was exceeded.', options = {}) {
    super(message, { ...options, name: 'SecurityAdmissionError', code: options.code || 'SECURITY_ADMISSION_DENIED', status: options.status || 429, retryable: true });
    this.retryAfterMs = Number(options.retryAfterMs) || 0;
  }

  toJSON(options = {}) {
    return { ...super.toJSON(options), retryAfterMs: this.retryAfterMs };
  }
}

export class SecurityIncidentError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityIncidentError', code: options.code || 'SECURITY_INCIDENT_ERROR', status: options.status || 409 });
  }
}

export class SecurityAuditError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityAuditError', code: options.code || 'SECURITY_AUDIT_ERROR', status: 503, retryable: options.retryable === true });
  }
}

export class SecurityClusterError extends SecurityError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'SecurityClusterError', code: options.code || 'SECURITY_CLUSTER_ERROR', status: 503, retryable: true });
  }
}

export class SecurityOperationAbortedError extends SecurityError {
  constructor(message = 'Security operation was aborted.', options = {}) {
    super(message, { ...options, name: 'SecurityOperationAbortedError', code: options.code || 'SECURITY_OPERATION_ABORTED', status: 499, retryable: true });
  }
}
