
'use strict';

import { PhoneManager } from './PhoneManager.mjs';
import { PhoneFake } from './testing/PhoneFake.mjs';

export class Phone {
  constructor(options = {}) {
    this.manager = options instanceof PhoneManager ? options : new PhoneManager(options);
    this.logger = this.manager.logger;
    this.metricsCollector = this.manager.metrics;
    this.metrics = this.manager.metrics;
    this.providers = Object.fromEntries(this.manager.registry.names().map((name) => [name, this.manager.registry.get(name)]));
    this.defaultProvider = this.manager.router.defaultProvider;
    this.fallbackChain = [this.defaultProvider, ...this.manager.router.fallbackProviders].filter((value, index, list) => value && list.indexOf(value) === index);
    this.retryOptions = { attempts: this.manager.retryPolicy.attempts, delay: this.manager.retryPolicy.delay };
    this.rateLimiter = this.manager.rateLimiter;
    this.deliveryReceiptHandler = null;
  }

  static fake(options = {}) { return new PhoneFake(options); }
  to(recipient) { return this.manager.to(recipient); }
  message(input = {}) { return this.manager.message(input); }
  provider(name) { return this.manager.provider(name); }
  registerProvider(name, definition, options) { this.manager.registerProvider(name, definition, options); return this; }

  async sendSMS(params) { return this.manager.sendLegacy(params); }
  async sendDetailed(params) { return this.manager.send(params); }
  async send(params) { return this.sendDetailed(params); }
  async queue(params, options = {}) { return this.manager.queueMessage(params, options); }
  createWorker(options = {}) { return this.manager.createWorker(options); }

  registerDeliveryReceiptHandler(callback) { this.deliveryReceiptHandler = callback; this.manager.registerDeliveryReceiptHandler(callback); return this; }
  processDeliveryReceipt(receiptData) { return this.manager.processDeliveryReceipt(receiptData); }
  processWebhook(provider, request, options) { return this.manager.processWebhook(provider, request, options); }
  processInboundWebhook(provider, request, options) { return this.manager.processInboundWebhook(provider, request, options); }
  recordOutbox(input, options = {}) { return this.manager.recordOutbox(input, options); }
  flushOutbox(options = {}) { return this.manager.flushOutbox(options); }

  async sendRegistrationSMS(to, verificationCode, extraOptions = {}) { return this.sendSMS({ to, message: `Welcome! Your registration code is ${verificationCode}.`, ...extraOptions }); }
  async sendVerificationSMS(to, verificationCode, extraOptions = {}) { return this.sendSMS({ to, message: `Your verification code is ${verificationCode}.`, ...extraOptions }); }
  async sendPasswordResetSMS(to, resetCode, extraOptions = {}) { return this.sendSMS({ to, message: `Your password reset code is ${resetCode}.`, ...extraOptions }); }
  async sendNotificationSMS(to, notificationText, extraOptions = {}) { return this.sendSMS({ to, message: `Notification: ${notificationText}`, ...extraOptions }); }
  async sendInvoiceSMS(to, invoiceDetails, extraOptions = {}) { return this.sendSMS({ to, message: `Your invoice details: ${invoiceDetails}`, ...extraOptions }); }

  verification() { return this.manager.verification; }
  suppress(recipient, metadata) { return this.manager.policy.suppressions.suppress(recipient, metadata); }
  unsuppress(recipient) { return this.manager.policy.suppressions.release(recipient); }
  metricsSnapshot() { return this.manager.metricsSnapshot(); }
  prometheus() { return this.manager.prometheus(); }
  health(options) { return this.manager.healthCheck(options); }
  doctor() { return this.manager.doctor(); }
  close(options) { return this.manager.close(options); }

  _sendSMS(params) { return this.sendSMS(params); }
  _attemptSend(params) { return this.sendSMS(params); }
  _attemptWithRetry(fn) {
    let attempt = 0;
    const run = async () => {
      attempt += 1;
      try { return await fn(); }
      catch (error) { if (attempt >= this.retryOptions.attempts) throw error; await this.manager.retryPolicy.wait(attempt, error); return run(); }
    };
    return run();
  }
  _updateMetricsDashboard() { return this.manager.metrics.getMetrics(); }
}

export default Phone;
