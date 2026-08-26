
'use strict';
const Logger = require('./Logger.cjs');
const REQUIRED = {
  TwilioProvider: ['accountSid', 'authToken', 'fromNumber'], VonageProvider: ['apiKey', 'apiSecret', 'fromNumber'],
  BandwidthProvider: ['apiToken', 'apiSecret', 'userId', 'fromNumber'], PlivoProvider: ['authId', 'authToken', 'fromNumber'],
  InfobipProvider: ['apiKey', 'baseUrl', 'fromNumber'], TelnyxProvider: ['apiKey', 'fromNumber'], MessageBirdProvider: ['accessKey', 'fromNumber'],
  LogProvider: [], NullProvider: [],
};
function wrapper(exportName, providerName) {
  return class ProviderCompatibilityWrapper {
    constructor(config = {}, logger = new Logger()) {
      for (const field of REQUIRED[exportName] || []) if (config[field] == null || config[field] === '') throw new Error(`${providerName} configuration requires ${field}`);
      this.config = { ...config }; this.logger = logger; this.name = providerName; this._instancePromise = null;
    }
    async _instance() {
      if (!this._instancePromise) this._instancePromise = import('../../../index.mjs').then((mod) => new mod[exportName](this.config, { logger: this.logger, transport: new mod.HttpTransport(this.config.transport || {}) }));
      return this._instancePromise;
    }
    async sendSMS(to, message, options = {}) { return (await this._instance()).sendSMS(to, message, options); }
    async send(message, context = {}) { return (await this._instance()).send(message, context); }
    capabilities() { const maps = { twilio: ['sms','mms','unicode','receipts','inbound'], vonage: ['sms','unicode','receipts','inbound'], bandwidth: ['sms','mms','unicode','receipts','inbound'], plivo: ['sms','mms','unicode','receipts','inbound'], infobip: ['sms','unicode','receipts','inbound'], telnyx: ['sms','mms','unicode','receipts','inbound','idempotency'], 'message-bird': ['sms','unicode','receipts','inbound'], log: ['sms','mms','unicode','receipts','inbound','idempotency'], null: ['sms','mms','unicode','receipts','inbound','idempotency'] }; return new Set(maps[providerName] || ['sms']); }
    supports(value) { return this.capabilities().has(value); }
    async close() { const instance = await this._instancePromise; return instance?.close?.(); }
  };
}
module.exports = {
  TwilioProvider: wrapper('TwilioProvider', 'twilio'), VonageProvider: wrapper('VonageProvider', 'vonage'),
  BandwidthProvider: wrapper('BandwidthProvider', 'bandwidth'), PlivoProvider: wrapper('PlivoProvider', 'plivo'),
  InfobipProvider: wrapper('InfobipProvider', 'infobip'), TelnyxProvider: wrapper('TelnyxProvider', 'telnyx'),
  MessageBirdProvider: wrapper('MessageBirdProvider', 'message-bird'), LogProvider: wrapper('LogProvider', 'log'), NullProvider: wrapper('NullProvider', 'null'),
};
