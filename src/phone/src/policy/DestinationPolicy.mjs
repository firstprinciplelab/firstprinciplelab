'use strict';

import { PhoneValidationError, SuppressedDestinationError } from '../errors/index.mjs';

export class DestinationPolicy {
  constructor(options = {}) { this.allowPrefixes = options.allowPrefixes || []; this.denyPrefixes = options.denyPrefixes || []; this.suppressions = options.suppressions || null; }
  async evaluate(message) {
    const destinations = Array.isArray(message.to) ? message.to : [message.to];
    for (const destination of destinations) {
      if (this.allowPrefixes.length && !this.allowPrefixes.some((prefix) => destination.startsWith(prefix))) throw new PhoneValidationError('Phone destination is outside the allowed regions', { code: 'PHONE_DESTINATION_REGION_DENIED' });
      if (this.denyPrefixes.some((prefix) => destination.startsWith(prefix))) throw new PhoneValidationError('Phone destination region is denied', { code: 'PHONE_DESTINATION_REGION_DENIED' });
      if (this.suppressions && await this.suppressions.isSuppressed(destination, { tenantId: message.tenantId })) throw new SuppressedDestinationError(destination);
    }
    return { allowed: true };
  }
}
export default DestinationPolicy;
