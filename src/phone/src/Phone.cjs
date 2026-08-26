"use strict";

const { PhoneManager } = require('./PhoneManager.cjs');
const { MessageBuilder } = require('./message/MessageBuilder.cjs');

class Phone {
  static fake(options = {}) {
    const { PhoneFake } = require('./testing/PhoneFake.cjs');
    return new PhoneFake(options);
  }

  constructor(options = {}) {
    this.manager = options instanceof PhoneManager ? options : new PhoneManager(options);
    this.logger = this.manager.logger;
    this.metricsCollector = this.manager.metrics;
    this.metricsUpdateCallback = this.manager.config.metricsUpdateCallback || null;
    this.providers = Object.fromEntries(this.manager.providers);
    this.defaultProvider = this.manager.router.defaultProvider;
    this.fallbackChain = [this.defaultProvider, ...this.manager.router.fallbackProviders];
    this.retryOptions = {
      attempts: this.manager.config.retry.attempts,
      delay: this.manager.config.retry.baseDelayMs,
      ...this.manager.config.retry,
    };
    this.alertCallback = this.manager.config.alertCallback || null;
    this.rateLimiter = this.manager.rateLimiter;
    this.deliveryReceiptHandler = null;
  }

  to(value) { return new MessageBuilder(this.manager, { to: value }); }
  message(seed = {}) { return new MessageBuilder(this.manager, seed); }
  provider(name) { return this.manager.provider(name); }
  metrics() { return this.manager.metricsSnapshot(); }
  prometheus() { return this.manager.prometheus(); }
  health(options) { return this.manager.health(options); }
  doctor() { return this.manager.doctor(); }
  queue(params, options) { return this.manager.queue(params, options); }
  sendDetailed(params) { return this.manager.send(params); }
  send(params) { return this.sendDetailed(params); }
  sendMany(messages, options) { return this.manager.sendMany(messages, options); }
  startWorker() { return this.manager.startWorker(); }
  stopWorker() { return this.manager.stopWorker(); }
  verification() { return this.manager.verification; }
  suppress(recipient, metadata) { return this.manager.suppression.suppress(recipient, metadata); }
  unsuppress(recipient, options) { return this.manager.suppression.release(recipient, options); }
  close() { return this.manager.close(); }

  registerDeliveryReceiptHandler(callback) {
    if (typeof callback !== 'function') throw new Error('Delivery receipt handler must be a function');
    this.deliveryReceiptHandler = callback;
    return this;
  }

  processDeliveryReceipt(receiptData, provider = 'custom') {
    if (this.deliveryReceiptHandler) this.deliveryReceiptHandler(receiptData);
    else this.logger.log('No delivery receipt handler registered');
    return this.manager.processReceipt(provider, receiptData, { skipHandler: true });
  }

  processVerifiedReceipt(provider, payload, options) { return this.manager.processReceipt(provider, payload, options); }
  processWebhook(provider, request, config) { return this.manager.processWebhook(provider, request, config); }
  processInboundWebhook(provider, request, options) { return this.manager.processInboundWebhook(provider, request, options); }
  processInbound(provider, request, options) { return this.manager.processInbound(provider, request, options); }
  recordOutbox(input, options) { return this.manager.recordOutbox(input, options); }
  outboxMessage(input, options) { return this.manager.outboxMessage(input, options); }
  flushOutbox(options) { return this.manager.flushOutbox(options); }

  async sendSMS(params) { return this.manager.sendLegacy(params); }
  async _sendSMS(params) { return this.sendSMS(params); }
  async _attemptSend(params) { return this.sendSMS(params); }

  async sendRegistrationSMS(to, verificationCode, extraOptions = {}) {
    return this.sendSMS({ to, message: `Welcome! Your registration code is ${verificationCode}.`, ...extraOptions });
  }
  async sendVerificationSMS(to, verificationCode, extraOptions = {}) {
    return this.sendSMS({ to, message: `Your verification code is ${verificationCode}.`, ...extraOptions });
  }
  async sendPasswordResetSMS(to, resetCode, extraOptions = {}) {
    return this.sendSMS({ to, message: `Your password reset code is ${resetCode}.`, ...extraOptions });
  }
  async sendNotificationSMS(to, notificationText, extraOptions = {}) {
    return this.sendSMS({ to, message: `Notification: ${notificationText}`, ...extraOptions });
  }
  async sendInvoiceSMS(to, invoiceDetails, extraOptions = {}) {
    return this.sendSMS({ to, message: `Your invoice details: ${invoiceDetails}`, ...extraOptions });
  }
}

module.exports = { Phone };
