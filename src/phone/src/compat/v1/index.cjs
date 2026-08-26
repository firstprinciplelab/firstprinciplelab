
'use strict';
const Logger = require('./Logger.cjs');
const MetricsCollector = require('./MetricsCollector.cjs');
const RateLimiter = require('./RateLimiter.cjs');
const ConfigValidator = require('./ConfigValidator.cjs');
const Providers = require('./providers.cjs');

const PROVIDER_BY_KEY = {
  twilio: Providers.TwilioProvider, vonage: Providers.VonageProvider, nexmo: Providers.VonageProvider,
  bandwidth: Providers.BandwidthProvider, plivo: Providers.PlivoProvider, infobip: Providers.InfobipProvider,
  telnyx: Providers.TelnyxProvider, 'message-bird': Providers.MessageBirdProvider, messagebird: Providers.MessageBirdProvider,
  log: Providers.LogProvider, null: Providers.NullProvider,
};

class LegacyMessageBuilder {
  constructor(phone, state = {}) { this.phone = phone; this.state = { ...state }; }
  _set(key, value) { this.state[key] = value; return this; }
  to(value) { return this._set('to', value); } from(value) { return this._set('from', value); }
  text(value) { return this._set('message', value); } body(value) { return this.text(value); }
  media(...values) { return this._set('mediaUrls', values.flat().filter(Boolean)); }
  via(value) { return this._set('provider', value); } fallback(...values) { return this._set('fallbackProviders', values.flat().filter(Boolean)); }
  callback(value) { return this._set('callbackUrl', value); } idempotent(value) { return this._set('idempotencyKey', value); }
  reference(value) { return this._set('clientReference', value); } tenant(value) { return this._set('tenantId', value); }
  priority(value) { return this._set('priority', Number(value)); } scheduleAt(value) { return this._set('scheduleAt', value); }
  later(ms) { return this.scheduleAt(new Date(Date.now() + Number(ms || 0))); } unicode(value = true) { return this._set('isUnicode', value === true); }
  metadata(value) { this.state.metadata = { ...(this.state.metadata || {}), ...(value || {}) }; return this; }
  options(provider, value) { this.state.providerOptions = { ...(this.state.providerOptions || {}), [provider]: value }; return this; }
  send(options = {}) { return this.phone.sendDetailed({ ...this.state, ...options }); }
  sendRaw(options = {}) { return this.phone.sendSMS({ ...this.state, ...options }); }
  queue(options = {}) { return this.phone.queue({ ...this.state, ...options }); }
}

class Phone {
  constructor(options) {
    ConfigValidator.validate(options);
    this.options = { ...options };
    this.logger = options.logger || new Logger(options.loggerOptions || {});
    this.metricsCollector = new MetricsCollector();
    this.metricsUpdateCallback = typeof options.metricsUpdateCallback === 'function' ? options.metricsUpdateCallback : null;
    this.alertCallback = typeof options.alertCallback === 'function' ? options.alertCallback : null;
    this.defaultProvider = String(options.defaultProvider).toLowerCase();
    this.fallbackChain = [this.defaultProvider];
    for (const fallback of options.fallbackProviders || []) { const key = String(fallback).toLowerCase(); if (!this.fallbackChain.includes(key)) this.fallbackChain.push(key); }
    this.retryOptions = { attempts: 3, delay: 1000, ...(options.retryOptions || {}) };
    this.rateLimiter = new RateLimiter(options.rateLimit || { limit: 60, interval: 60_000 });
    this.deliveryReceiptHandler = null;
    this.providers = {};
    for (const [name, config] of Object.entries(options.providers)) {
      const key = String(name).toLowerCase(); const custom = options.customProviders?.[key];
      if (custom) this.providers[key] = typeof custom === 'function' ? new custom(config, this.logger) : custom;
      else { const Provider = PROVIDER_BY_KEY[key]; if (!Provider) throw new Error(`Unsupported provider: ${name}`); this.providers[key] = new Provider(config, this.logger); }
    }
    this._managerPromise = null;
  }

  async _getManager() {
    if (!this._managerPromise) {
      const options = { ...this.options, logger: this.logger };
      delete options.metricsUpdateCallback;
      this._managerPromise = import('../../../index.mjs').then((mod) => new mod.PhoneManager(options));
      if (this.deliveryReceiptHandler) this._managerPromise.then((manager) => manager.registerDeliveryReceiptHandler(this.deliveryReceiptHandler));
    }
    return this._managerPromise;
  }
  to(value) { return new LegacyMessageBuilder(this).to(value); }
  message(value = {}) { return new LegacyMessageBuilder(this, value); }
  async _run(params, detailed = false) {
    this.metricsCollector.recordSend(); const started = Date.now();
    try {
      const manager = await this._getManager(); const value = detailed ? await manager.send(params) : await manager.sendLegacy(params);
      this.metricsCollector.recordSuccess(Date.now() - started); this._updateMetricsDashboard(); return value;
    } catch (error) { this.metricsCollector.recordFailure(Date.now() - started); this._updateMetricsDashboard(); throw error; }
  }
  sendSMS(params) { return this._run(params, false); }
  sendDetailed(params) { return this._run(params, true); }
  send(params) { return this.sendDetailed(params); }
  async queue(params, options = {}) { return (await this._getManager()).queueMessage(params, options); }
  async createWorker(options = {}) { return (await this._getManager()).createWorker(options); }
  registerDeliveryReceiptHandler(callback) { if (typeof callback !== 'function') throw new Error('Delivery receipt handler must be a function'); this.deliveryReceiptHandler = callback; if (this._managerPromise) this._managerPromise.then((manager) => manager.registerDeliveryReceiptHandler(callback)); return this; }
  processDeliveryReceipt(data) { if (this.deliveryReceiptHandler) return this.deliveryReceiptHandler(data); this.logger.log('No delivery receipt handler registered'); }
  async processWebhook(provider, request, options) { return (await this._getManager()).processWebhook(provider, request, options); }
  async sendRegistrationSMS(to, verificationCode, extraOptions = {}) { return this.sendSMS({ to, message: `Welcome! Your registration code is ${verificationCode}.`, ...extraOptions }); }
  async sendVerificationSMS(to, verificationCode, extraOptions = {}) { return this.sendSMS({ to, message: `Your verification code is ${verificationCode}.`, ...extraOptions }); }
  async sendPasswordResetSMS(to, resetCode, extraOptions = {}) { return this.sendSMS({ to, message: `Your password reset code is ${resetCode}.`, ...extraOptions }); }
  async sendNotificationSMS(to, text, extraOptions = {}) { return this.sendSMS({ to, message: `Notification: ${text}`, ...extraOptions }); }
  async sendInvoiceSMS(to, details, extraOptions = {}) { return this.sendSMS({ to, message: `Your invoice details: ${details}`, ...extraOptions }); }
  async provider(name) { return (await this._getManager()).provider(name); }
  async health(options) { return (await this._getManager()).healthCheck(options); }
  async doctor() { return (await this._getManager()).doctor(); }
  async metricsSnapshot() { return (await this._getManager()).metricsSnapshot(); }
  async prometheus() { return (await this._getManager()).prometheus(); }
  async verification() { return (await this._getManager()).verification; }
  async suppress(recipient, metadata) { return (await this._getManager()).policy.suppressions.suppress(recipient, metadata); }
  async unsuppress(recipient) { return (await this._getManager()).policy.suppressions.release(recipient); }
  async close(options) { if (this._managerPromise) return (await this._managerPromise).close(options); }
  _sendSMS(params) { return this.sendSMS(params); } _attemptSend(params) { return this.sendSMS(params); }
  async _attemptWithRetry(fn) { let tries = 0; while (true) { tries += 1; try { return await fn(); } catch (error) { if (tries >= this.retryOptions.attempts) throw error; await new Promise((resolve) => { const timer = setTimeout(resolve, this.retryOptions.delay * tries); timer.unref?.(); }); } } }
  _updateMetricsDashboard() { if (!this.metricsUpdateCallback) return; try { this.metricsUpdateCallback(this.metricsCollector.getMetrics()); } catch (error) { this.logger.error('Metrics update callback failed', error); } }
  static fake(options = {}) { const fake = Object.create(Phone.prototype); fake._fakePromise = import('../../../index.mjs').then((mod) => new mod.PhoneFake(options)); return { get sent() { return []; }, sendSMS: (...args) => fake._fakePromise.then((instance) => instance.sendSMS(...args)), sendDetailed: (...args) => fake._fakePromise.then((instance) => instance.sendDetailed(...args)), to: (value) => ({ text: (message) => ({ send: () => fake._fakePromise.then((instance) => instance.to(value).text(message).send()) }) }), close: () => fake._fakePromise.then((instance) => instance.close()) }; }
}

class PhoneManager extends Phone { send(input, context) { return this._getManager().then((manager) => manager.send(input, context)); } sendLegacy(input, context) { return this._getManager().then((manager) => manager.sendLegacy(input, context)); } }

module.exports = Phone;
module.exports.Phone = Phone;
module.exports.PhoneManager = PhoneManager;
module.exports.Logger = Logger;
module.exports.MetricsCollector = MetricsCollector;
module.exports.RateLimiter = RateLimiter;
module.exports.ConfigValidator = ConfigValidator;
Object.assign(module.exports, Providers);
module.exports.BandwithProvider = Providers.BandwidthProvider;
module.exports.default = Phone;
