/**
 * RawNode JWT error hierarchy.
 * Existing names/codes remain stable; enterprise metadata is additive.
 */
export class JWTError extends Error {
  /**
   * @param {string} message
   * @param {{
   *   code?: string,
   *   status?: number,
   *   cause?: unknown,
   *   details?: any,
   *   category?: string,
   *   retryable?: boolean,
   *   expose?: boolean,
   *   publicMessage?: string,
   *   operation?: string
   * }=} options
   */
  constructor(message, options = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = this.constructor.name;
    this.code = options.code || 'jwt_error';
    this.status = Number.isInteger(options.status) ? options.status : 400;
    this.category = options.category || 'jwt';
    this.retryable = options.retryable === true;
    this.expose = options.expose !== false;
    this.publicMessage = options.publicMessage || (this.expose ? message : 'JWT operation failed');
    if (options.operation !== undefined) this.operation = options.operation;
    if (options.cause !== undefined && this.cause === undefined) this.cause = options.cause;
    if (options.details !== undefined) this.details = options.details;
    Error.captureStackTrace?.(this, this.constructor);
  }

  toJSON(options = {}) {
    const includeDetails = options.includeDetails === true;
    return {
      name: this.name,
      code: this.code,
      status: this.status,
      category: this.category,
      retryable: this.retryable,
      message: options.public === false ? this.message : this.publicMessage,
      ...(this.operation ? { operation: this.operation } : {}),
      ...(includeDetails && this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

export class InvalidTokenError extends JWTError {
  constructor(message = 'Invalid JWT', options = {}) {
    super(message, { code: 'invalid_token', status: 401, category: 'token', ...options });
  }
}

export class TokenTooLargeError extends InvalidTokenError {
  constructor(message = 'JWT exceeds configured size limits', options = {}) {
    super(message, { code: 'token_too_large', status: 413, ...options });
  }
}

export class InvalidHeaderError extends JWTError {
  constructor(message = 'Invalid JWT header', options = {}) {
    super(message, { code: 'invalid_header', status: 401, category: 'header', ...options });
  }
}

export class InvalidCriticalHeaderError extends InvalidHeaderError {
  constructor(message = 'Unsupported critical JWT header', options = {}) {
    super(message, { code: 'invalid_critical_header', ...options });
  }
}

export class InvalidPayloadError extends JWTError {
  constructor(message = 'Invalid JWT payload', options = {}) {
    super(message, { code: 'invalid_payload', status: 401, category: 'payload', ...options });
  }
}

export class InvalidSignatureError extends JWTError {
  constructor(message = 'Invalid token signature', options = {}) {
    super(message, { code: 'invalid_signature', status: 401, category: 'signature', ...options });
  }
}

export class InvalidAlgorithmError extends JWTError {
  constructor(message = 'Invalid or disallowed algorithm', options = {}) {
    super(message, { code: 'invalid_algorithm', status: 401, category: 'algorithm', ...options });
  }
}

export class InvalidKeyError extends JWTError {
  constructor(message = 'Invalid key material', options = {}) {
    super(message, {
      code: 'invalid_key',
      status: 500,
      category: 'key',
      expose: false,
      publicMessage: 'JWT key configuration is invalid',
      ...options,
    });
  }
}

export class KeyNotFoundError extends JWTError {
  constructor(message = 'Signing key not found for token', options = {}) {
    super(message, { code: 'key_not_found', status: 401, category: 'key', ...options });
  }
}

export class TokenExpiredError extends JWTError {
  constructor(message = 'Token expired', expiredAt = new Date(0), options = {}) {
    super(message, { code: 'token_expired', status: 401, category: 'claim', ...options });
    this.expiredAt = expiredAt;
  }
}

export class NotBeforeError extends JWTError {
  constructor(message = 'Token not yet active', date = new Date(0), options = {}) {
    super(message, { code: 'not_active', status: 401, category: 'claim', ...options });
    this.date = date;
  }
}

export class InvalidClaimError extends JWTError {
  constructor(message = 'Invalid token claim', options = {}) {
    super(message, { code: 'invalid_claim', status: 401, category: 'claim', ...options });
  }
}

export class TokenRevokedError extends JWTError {
  constructor(message = 'Token has been revoked', options = {}) {
    super(message, { code: 'token_revoked', status: 401, category: 'revocation', ...options });
  }
}

export class RevocationBackendError extends JWTError {
  constructor(message = 'Revocation backend is unavailable', options = {}) {
    super(message, {
      code: 'revocation_backend_error',
      status: 503,
      category: 'revocation',
      retryable: true,
      expose: false,
      publicMessage: 'Authentication service is temporarily unavailable',
      ...options,
    });
  }
}

export class JWTConfigurationError extends JWTError {
  constructor(message = 'Invalid JWT configuration', options = {}) {
    super(message, {
      code: 'jwt_configuration_error',
      status: 500,
      category: 'configuration',
      expose: false,
      publicMessage: 'JWT service is misconfigured',
      ...options,
    });
  }
}

export class JWTPolicyError extends JWTError {
  constructor(message = 'JWT policy rejected the operation', options = {}) {
    super(message, { code: 'jwt_policy_error', status: 401, category: 'policy', ...options });
  }
}

export class JWTTimeoutError extends JWTError {
  constructor(message = 'JWT operation timed out', options = {}) {
    super(message, {
      code: 'jwt_timeout',
      status: 503,
      category: 'timeout',
      retryable: true,
      expose: false,
      publicMessage: 'Authentication service timed out',
      ...options,
    });
  }
}

export class JWKSFetchError extends JWTError {
  constructor(message = 'JWKS fetch failed', options = {}) {
    super(message, {
      code: 'jwks_fetch_failed',
      status: 503,
      category: 'jwks',
      retryable: true,
      expose: false,
      publicMessage: 'Signing-key service is temporarily unavailable',
      ...options,
    });
  }
}

export class JWKSValidationError extends JWTError {
  constructor(message = 'JWKS response failed validation', options = {}) {
    super(message, {
      code: 'jwks_validation_failed',
      status: 500,
      category: 'jwks',
      expose: false,
      publicMessage: 'Signing-key service returned an invalid key set',
      ...options,
    });
  }
}

export class JWEError extends JWTError {
  constructor(message = 'JWE operation failed', options = {}) {
    super(message, { code: 'jwe_error', status: 400, category: 'jwe', ...options });
  }
}

export class DPoPError extends JWTError {
  constructor(message = 'Invalid DPoP proof', options = {}) {
    super(message, { code: 'invalid_dpop_proof', status: 401, category: 'dpop', ...options });
  }
}
