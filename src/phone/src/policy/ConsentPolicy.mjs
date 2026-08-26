'use strict';

import { PhoneValidationError } from '../errors/index.mjs';

export class ConsentPolicy {
  constructor(options = {}) { this.required = options.required === true; this.resolver = options.resolver || null; }
  async evaluate(message, context = {}) {
    if (!this.required) return { allowed: true };
    const consent = typeof this.resolver === 'function' ? await this.resolver(message, context) : message.metadata?.consent === true;
    if (!consent) throw new PhoneValidationError('Phone destination has not granted consent', { code: 'PHONE_CONSENT_REQUIRED' });
    return { allowed: true };
  }
}
export default ConsentPolicy;
