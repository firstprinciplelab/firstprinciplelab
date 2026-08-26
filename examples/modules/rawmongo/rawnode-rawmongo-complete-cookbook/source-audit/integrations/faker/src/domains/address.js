'use strict';

import { numericPattern, pick } from './helpers.js';

const COUNTRY_CODES = Object.freeze({
  'United States': 'US', USA: 'US', Spain: 'ES', Mexico: 'MX', Canada: 'CA',
  Germany: 'DE', France: 'FR', Australia: 'AU', 'United Kingdom': 'GB', UK: 'GB',
});

export function createAddressDomain(faker) {
  const api = {
    buildingNumber() { return String(faker.random.int(1, 10_000)); },
    streetName() { return pick(faker, 'streetNames', 'Main Street'); },
    streetAddress(options = {}) {
      return `${options.buildingNumber || api.buildingNumber()} ${options.streetName || api.streetName()}`;
    },
    city() { return pick(faker, 'cities'); },
    state() { return pick(faker, 'states'); },
    country() { return pick(faker, 'countries'); },
    countryCode(country = undefined) {
      const selected = country || api.country();
      return COUNTRY_CODES[selected] || faker.dataset('countryCode', { required: false }) || String(selected).slice(0, 2).toUpperCase();
    },
    postalCode(pattern = undefined) {
      return numericPattern(faker, pattern || faker.dataset('postalCodePattern', { required: false }) || '#####');
    },
    zipCode(pattern = undefined) { return api.postalCode(pattern); },
    latitude(options = {}) { return faker.random.float(options.min ?? -90, options.max ?? 90, options.decimals ?? 6); },
    longitude(options = {}) { return faker.random.float(options.min ?? -180, options.max ?? 180, options.decimals ?? 6); },
    coordinates(options = {}) { return { latitude: api.latitude(options), longitude: api.longitude(options) }; },
    location(options = {}) {
      const localeCountryCode = faker.dataset('countryCode', { required: false });
      const localeCountry = localeCountryCode === 'US' ? 'United States' : localeCountryCode === 'ES' ? 'Spain' : null;
      const country = options.country || localeCountry || api.country();
      const state = options.state || api.state();
      const city = options.city || api.city();
      const postalCode = options.postalCode || api.postalCode();
      const streetAddress = options.streetAddress || api.streetAddress();
      return {
        streetAddress,
        city,
        state,
        postalCode,
        country,
        countryCode: options.countryCode || api.countryCode(country),
        coordinates: options.coordinates || api.coordinates(),
        formatted: `${streetAddress}, ${city}, ${state} ${postalCode}, ${country}`,
      };
    },
    fullAddress(options = {}) { return api.location(options).formatted; },
  };
  return Object.freeze(api);
}

export default createAddressDomain;
