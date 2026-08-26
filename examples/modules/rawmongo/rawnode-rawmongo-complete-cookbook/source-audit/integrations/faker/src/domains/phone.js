'use strict';

import { numericPattern, pick } from './helpers.js';

export function createPhoneDomain(faker) {
  const api = {
    number(options = {}) {
      if (!options.pattern) {
        const existing = faker.dataset('phones', { required: false });
        if (Array.isArray(existing) && existing.length) return faker.random.choice(existing);
      }
      const countryCode = options.countryCode || faker.dataset('phoneCountryCode', { required: false }) || '+1';
      return `${countryCode} ${numericPattern(faker, options.pattern || '###-###-####')}`;
    },
    phoneNumber(options = {}) { return api.number(options); },
    extension(length = 4) { return numericPattern(faker, '#'.repeat(length)); },
    imei() { return `TEST-${numericPattern(faker, '###############')}`; },
  };
  return Object.freeze(api);
}

export default createPhoneDomain;
