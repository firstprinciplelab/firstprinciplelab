
'use strict';

import { PhoneConfigurationError } from '../errors/PhoneError.mjs';
import { isPlainObject } from '../support/utilities.mjs';

export const PROVIDER_SCHEMAS = Object.freeze({
  twilio: ['accountSid', 'authToken', 'fromNumber'],
  vonage: ['apiKey', 'apiSecret', 'fromNumber'],
  bandwidth: ['apiToken', 'apiSecret', 'userId', 'fromNumber'],
  plivo: ['authId', 'authToken', 'fromNumber'],
  infobip: ['apiKey', 'baseUrl', 'fromNumber'],
  telnyx: ['apiKey', 'fromNumber'],
  'message-bird': ['accessKey', 'fromNumber'],
  messagebird: ['accessKey', 'fromNumber'],
  log: [],
  null: [],
});

export class ConfigValidator {
  static validateProviderConfig(providerKey, config, options = {}) {
    const key = String(providerKey || '').toLowerCase();
    if (!isPlainObject(config)) throw new PhoneConfigurationError(`Provider "${key}" configuration must be an object`);
    const custom = options.customProviders || {};
    if (custom[key] || options.registry?.has?.(key)) return true;
    const requiredFields = PROVIDER_SCHEMAS[key];
    if (!requiredFields) throw new PhoneConfigurationError(`No configuration schema defined for provider "${key}"`);
    for (const field of requiredFields) {
      if (config[field] == null || config[field] === '') {
        throw new PhoneConfigurationError(`Missing required field "${field}" in ${key} configuration`);
      }
    }
    return true;
  }

  static validate(options = {}, context = {}) {
    if (!isPlainObject(options)) throw new PhoneConfigurationError('Configuration must be an object');
    if (!isPlainObject(options.providers)) throw new PhoneConfigurationError("Configuration must include a 'providers' object");
    if (!options.defaultProvider) throw new PhoneConfigurationError("Configuration must specify a 'defaultProvider'");
    const customProviders = options.customProviders || {};
    for (const [key, config] of Object.entries(options.providers)) {
      this.validateProviderConfig(key, config, { customProviders, registry: context.registry });
    }
    const primary = String(options.defaultProvider).toLowerCase();
    if (!Object.keys(options.providers).some((key) => key.toLowerCase() === primary)) {
      throw new PhoneConfigurationError(`Default provider ${options.defaultProvider} is not configured`);
    }
    for (const fallback of options.fallbackProviders || []) {
      if (!Object.keys(options.providers).some((key) => key.toLowerCase() === String(fallback).toLowerCase())) {
        throw new PhoneConfigurationError(`Fallback provider ${fallback} is not configured`);
      }
    }
    return true;
  }
}

export default ConfigValidator;
