/**
 * Stable enterprise error codes. Codes are intentionally transport-agnostic so
 * callers can persist or aggregate them without parsing human-readable text.
 */
export const UdpErrorCode = Object.freeze({
  ADMISSION_REJECTED: 'RN_UDP_ADMISSION_REJECTED',
  CAPACITY_EXCEEDED: 'RN_UDP_CAPACITY_EXCEEDED',
  CLOSED: 'RN_UDP_CLOSED',
  CONFIGURATION_INVALID: 'RN_UDP_CONFIGURATION_INVALID',
  DELIVERY_EXPIRED: 'RN_UDP_DELIVERY_EXPIRED',
  LEASE_NOT_OWNED: 'RN_UDP_LEASE_NOT_OWNED',
  QUEUE_FULL: 'RN_UDP_QUEUE_FULL',
  SEND_REJECTED: 'RN_UDP_SEND_REJECTED',
});

export class UdpEnterpriseError extends Error {
  constructor(code, message, options = {}) {
    const { cause, details = undefined } = options;
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'UdpEnterpriseError';
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, UdpEnterpriseError);
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      ...(this.details === undefined ? null : { details: this.details }),
    };
  }
}
