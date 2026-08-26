
'use strict';
const SCHEMAS = {
  twilio: ['accountSid', 'authToken', 'fromNumber'], vonage: ['apiKey', 'apiSecret', 'fromNumber'],
  bandwidth: ['apiToken', 'apiSecret', 'userId', 'fromNumber'], plivo: ['authId', 'authToken', 'fromNumber'],
  infobip: ['apiKey', 'baseUrl', 'fromNumber'], telnyx: ['apiKey', 'fromNumber'],
  'message-bird': ['accessKey', 'fromNumber'], messagebird: ['accessKey', 'fromNumber'], log: [], null: [], fake: [],
};
class ConfigValidator {
  static validateProviderConfig(providerKey, config, options = {}) {
    const key = String(providerKey || '').toLowerCase();
    if (!config || typeof config !== 'object') throw new Error(`Provider "${key}" configuration must be an object`);
    if (options.customProviders?.[key]) return true;
    const fields = SCHEMAS[key]; if (!fields) throw new Error(`No configuration schema defined for provider "${key}"`);
    for (const field of fields) if (config[field] == null || config[field] === '') throw new Error(`Missing required field "${field}" in ${key} configuration`);
    return true;
  }
  static validate(options) {
    if (!options || typeof options !== 'object') throw new Error('Configuration must be an object');
    if (!options.providers || typeof options.providers !== 'object') throw new Error("Configuration must include a 'providers' object");
    if (!options.defaultProvider) throw new Error("Configuration must specify a 'defaultProvider'");
    for (const [key, config] of Object.entries(options.providers)) this.validateProviderConfig(key, config, { customProviders: options.customProviders || {} });
    const configured = Object.keys(options.providers).map((key) => key.toLowerCase());
    if (!configured.includes(String(options.defaultProvider).toLowerCase())) throw new Error(`Default provider ${options.defaultProvider} is not configured`);
    for (const fallback of options.fallbackProviders || []) if (!configured.includes(String(fallback).toLowerCase())) throw new Error(`Fallback provider ${fallback} is not configured`);
    return true;
  }
}
ConfigValidator.schemas = SCHEMAS;
module.exports = ConfigValidator;
