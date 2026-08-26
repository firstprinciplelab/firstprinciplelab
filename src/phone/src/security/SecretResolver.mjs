'use strict';

import { PhoneConfigurationError } from '../errors/index.mjs';

export class SecretResolver {
  constructor(options = {}) {
    this.env = options.env || process.env;
    this.provider = options.provider || null;
  }

  async resolve(value, context = {}) {
    if (typeof value === 'function') return await value(context);
    if (value && typeof value === 'object' && typeof value.resolve === 'function') return await value.resolve(context);
    if (typeof value === 'string' && value.startsWith('env:')) {
      const key = value.slice(4);
      const found = this.env[key];
      if (found == null) throw new PhoneConfigurationError(`Required phone secret is missing: ${key}`, { code: 'PHONE_SECRET_MISSING' });
      return found;
    }
    if (typeof value === 'string' && value.startsWith('secret:') && this.provider) return await this.provider(value.slice(7), context);
    return value;
  }
}

export default SecretResolver;
