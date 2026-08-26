'use strict';

const ConfigValidator = require('./ConfigValidator.cjs');
const LegacyMessageBuilder = require('./LegacyMessageBuilder.cjs');
const Logger = require('../../submodules/logger');
const MetricsCollector = require('../../submodules/metrics');
const RateLimiter = require('../../submodules/middleware/RateLimiter');
const TwilioProvider = require('../../submodules/providers/twilio');
const VonageProvider = require('../../submodules/providers/vonage');
const BandwidthProvider = require('../../submodules/providers/bandwidth');
const PlivoProvider = require('../../submodules/providers/plivo');
const InfobipProvider = require('../../submodules/providers/infobip');
const TelnyxProvider = require('../../submodules/providers/telnyx');
const MessageBirdProvider = require('../../submodules/providers/message-bird');

const BUILT_INS = { twilio: TwilioProvider, vonage: VonageProvider, nexmo: VonageProvider, bandwidth: BandwidthProvider, bandwith: BandwidthProvider, plivo: PlivoProvider, infobip: InfobipProvider, telnyx: TelnyxProvider, 'message-bird': MessageBirdProvider, messagebird: MessageBirdProvider };

class Phone {
  constructor(options) {
    ConfigValidator.validate(options);
    this.options = { ...options };
    this.logger = options.logger || new Logger(options.loggerOptions);
    this.metricsCollector = new MetricsCollector();
    this.metricsUpdateCallback = options.metricsUpdateCallback || null;
    this.alertCallback = options.alertCallback || null;
    this.retryOptions = Object.assign({ attempts: 3, delay: 1000 }, options.retryOptions);
    const { limit = 60, interval = 60000 } = options.rateLimit || {};
    this.rateLimiter = new RateLimiter(limit, interval);
    this.providers = {};
    this._customInstances = {};
    const custom = Object.fromEntries(Object.entries(options.customProviders || {}).map(([key, value]) => [key.toLowerCase(), value]));
    for (const [key, config] of Object.entries(options.providers)) {
      const name = key.toLowerCase(); const definition = custom[name] || BUILT_INS[name];
      if (!definition) throw new Error(`Unsupported provider: ${key}`);
      let instance;
      if (definition && typeof definition.sendSMS === 'function') instance = definition;
      else instance = new definition(config, this.logger);
      this.providers[name] = instance;
      if (custom[name]) this._customInstances[name] = instance;
    }
    this.defaultProvider = String(options.defaultProvider).toLowerCase();
    this.fallbackChain = [this.defaultProvider, ...(options.fallbackProviders || []).map((name) => String(name).toLowerCase()).filter((name, index, list) => name !== this.defaultProvider && list.indexOf(name) === index)];
    this.deliveryReceiptHandler = null;
    this._managerPromise = null;
  }

  _getManager() {
    if (!this._managerPromise) {
      const options = { ...this.options, providerInstances: { ...(this.options.providerInstances || {}), ...this._customInstances } };
      this._managerPromise = import('../../PhoneManager.mjs').then(({ PhoneManager }) => {
        const manager = new PhoneManager(options);
        if (this.deliveryReceiptHandler) manager.registerDeliveryReceiptHandler(this.deliveryReceiptHandler);
        this.manager = manager;
        this.rateLimiter = manager.rateLimiter;
        return manager;
      });
    }
    return this._managerPromise;
  }

  to(destination) { return new LegacyMessageBuilder(this, { to: destination }); }
  message(value = {}) { return new LegacyMessageBuilder(this, value); }

  async sendDetailed(params, options = {}) {
    const manager = await this._getManager();
    try { return await manager.sendDetailed(params, options); }
    finally { this.metricsCollector.replace(manager.metrics.legacySnapshot()); }
  }
  async sendSMS(params, options = {}) {
    const result = await this.sendDetailed(params, options);
    if (Array.isArray(result)) return result.map((item) => item.raw == null ? item : item.raw);
    return result.raw == null ? result : result.raw;
  }
  _sendSMS(params) { return this.sendSMS(params); }
  _attemptSend(params) { return this.sendSMS(params); }
  async _attemptWithRetry(fn) {
    const attempts = Math.max(1, Number(this.retryOptions.attempts) || 3); const delay = Math.max(0, Number(this.retryOptions.delay) || 1000);
    let last;
    for (let attempt = 1; attempt <= attempts; attempt++) { try { return await fn(); } catch (error) { last = error; if (attempt < attempts) await new Promise((resolve) => { const timer = setTimeout(resolve, delay * attempt); timer.unref?.(); }); } }
    throw last;
  }

  async queue(params, options = {}) { return (await this._getManager()).queueMessage(params, options); }
  async later(when, params, options = {}) { return (await this._getManager()).later(when, params, options); }
  provider(name) { const key = String(name || this.defaultProvider).toLowerCase(); if (!this.providers[key]) throw new Error(`Provider "${name}" is not configured`); return this.providers[key]; }
  registerDeliveryReceiptHandler(callback) { if (typeof callback !== 'function') throw new Error('Delivery receipt handler must be a function'); this.deliveryReceiptHandler = callback; if (this.manager) this.manager.registerDeliveryReceiptHandler(callback); }
  processDeliveryReceipt(receiptData) { if (this.deliveryReceiptHandler) return this.deliveryReceiptHandler(receiptData); this.logger.log('No delivery receipt handler registered'); }
  async handleWebhook(provider, request, options) { return (await this._getManager()).handleWebhook(provider, request, options); }
  async metrics() { return (await this._getManager()).metricsSnapshot(); }
  async health() { return (await this._getManager()).healthSnapshot(); }
  async startWorker() { return (await this._getManager()).startWorker(); }
  async stopWorker(options) { return (await this._getManager()).stopWorker(options); }
  async close() { this.rateLimiter.close?.(); if (this._managerPromise) return (await this._managerPromise).close(); }

  async sendRegistrationSMS(to, verificationCode, extraOptions = {}) { return this.sendSMS({ to, message: `Welcome! Your registration code is ${verificationCode}.`, ...extraOptions }); }
  async sendVerificationSMS(to, verificationCode, extraOptions = {}) { return this.sendSMS({ to, message: `Your verification code is ${verificationCode}.`, ...extraOptions }); }
  async sendPasswordResetSMS(to, resetCode, extraOptions = {}) { return this.sendSMS({ to, message: `Your password reset code is ${resetCode}.`, ...extraOptions }); }
  async sendNotificationSMS(to, notificationText, extraOptions = {}) { return this.sendSMS({ to, message: `Notification: ${notificationText}`, ...extraOptions }); }
  async sendInvoiceSMS(to, invoiceDetails, extraOptions = {}) { return this.sendSMS({ to, message: `Your invoice details: ${invoiceDetails}`, ...extraOptions }); }
}

module.exports = Phone;
