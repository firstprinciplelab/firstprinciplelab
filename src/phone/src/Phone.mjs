'use strict';

import { PhoneManager } from './PhoneManager.mjs';
import { MessageBuilder } from './message/MessageBuilder.mjs';

export class Phone {
  constructor(options = {}) {
    this.manager = options instanceof PhoneManager ? options : new PhoneManager(options);
    this.providers = Object.fromEntries(this.manager.providers);
    this.defaultProvider = this.manager.defaultProvider;
    this.fallbackChain = [this.defaultProvider, ...this.manager.fallbackProviders];
    this.metricsCollector = { getMetrics: () => this.manager.metrics.legacySnapshot() };
    this.rateLimiter = this.manager.rateLimiter;
  }
  to(destination) { return new MessageBuilder(this, { to: destination }); }
  message(value = {}) { return new MessageBuilder(this, value); }
  sendDetailed(params, options) { return this.manager.sendDetailed(params, options); }
  sendSMS(params, options) { return this.manager.sendLegacy(params, options); }
  queue(params, options) { return this.manager.queueMessage(params, options); }
  later(when, params, options) { return this.manager.later(when, params, options); }
  provider(name) { return this.manager.provider(name); }
  extend(name, definition, options) { this.manager.extend(name, definition, options); this.providers = Object.fromEntries(this.manager.providers); return this; }
  registerDeliveryReceiptHandler(callback) { return this.manager.registerDeliveryReceiptHandler(callback); }
  processDeliveryReceipt(receipt) { return this.manager.processDeliveryReceipt(receipt); }
  handleWebhook(provider, request, options) { return this.manager.handleWebhook(provider, request, options); }
  metrics() { return this.manager.metricsSnapshot(); }
  prometheus() { return this.manager.prometheus(); }
  health() { return this.manager.healthSnapshot(); }
  startWorker() { return this.manager.startWorker(); }
  stopWorker(options) { return this.manager.stopWorker(options); }
  close() { return this.manager.close(); }
  async sendRegistrationSMS(to, verificationCode, extraOptions = {}) { return this.sendSMS({ to, message: `Welcome! Your registration code is ${verificationCode}.`, ...extraOptions }); }
  async sendVerificationSMS(to, verificationCode, extraOptions = {}) { return this.sendSMS({ to, message: `Your verification code is ${verificationCode}.`, ...extraOptions }); }
  async sendPasswordResetSMS(to, resetCode, extraOptions = {}) { return this.sendSMS({ to, message: `Your password reset code is ${resetCode}.`, ...extraOptions }); }
  async sendNotificationSMS(to, notificationText, extraOptions = {}) { return this.sendSMS({ to, message: `Notification: ${notificationText}`, ...extraOptions }); }
  async sendInvoiceSMS(to, invoiceDetails, extraOptions = {}) { return this.sendSMS({ to, message: `Your invoice details: ${invoiceDetails}`, ...extraOptions }); }
}

export function createPhone(options) { return new Phone(options); }
export default Phone;
