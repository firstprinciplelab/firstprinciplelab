"use strict";

const { ReceiptStateMachine } = require('./ReceiptStateMachine.cjs');
const { MemoryReceiptStore } = require('./MemoryReceiptStore.cjs');
const { createId } = require('../support/utilities.cjs');

class ReceiptProcessor {
  constructor(options = {}, dependencies = {}) {
    this.providers = dependencies.providers || new Map();
    this.store = dependencies.store || options.store || new MemoryReceiptStore(options);
    this.stateMachine = dependencies.stateMachine || new ReceiptStateMachine();
    this.metrics = dependencies.metrics || null;
    this.events = dependencies.events || null;
    this.logger = dependencies.logger || null;
    this.handler = null;
    this.eventTtlMs = Number(options.eventTtlMs || 24 * 60 * 60 * 1000);
  }

  registerHandler(callback) {
    if (typeof callback !== 'function') throw new TypeError('Delivery receipt handler must be a function.');
    this.handler = callback;
    return this;
  }

  async process(providerName, payload, options = {}) {
    const provider = this.providers.get(String(providerName).toLowerCase());
    const receipt = provider?.parseWebhook ? await provider.parseWebhook(payload, options) : normalizeReceipt(payload, providerName);
    receipt.provider = String(providerName).toLowerCase();
    receipt.eventId ||= createId('receipt');
    if (await this.store.hasEvent(receipt.eventId)) return { duplicate: true, receipt };
    await this.store.markEvent(receipt.eventId, this.eventTtlMs);
    const key = receipt.providerMessageId || receipt.messageId || receipt.eventId;
    const current = await this.store.getState(receipt.provider, key);
    const transition = this.stateMachine.apply(current, receipt);
    if (transition.applied) await this.store.setState(receipt.provider, key, transition.state);
    this.metrics?.recordReceipt?.(receipt.status, { provider: receipt.provider, messageId: key });
    this.events?.emitIsolated?.('phone:receipt:received', { receipt, transition });
    if (transition.applied) this.events?.emitIsolated?.(`phone:message:${receipt.status}`, { receipt, state: transition.state });
    if (this.handler && options.skipHandler !== true) {
      try { await this.handler(payload, receipt, transition); }
      catch (error) { this.logger?.error?.('Delivery receipt handler failed.', { error }); if (options.propagateHandlerErrors) throw error; }
    }
    return { duplicate: false, receipt, transition };
  }

  snapshot() { return { store: this.store.snapshot?.() || null, handler: Boolean(this.handler) }; }
  async close() { await this.store.close?.(); }
}

function normalizeReceipt(payload = {}, provider = 'custom') {
  const status = String(payload.status || payload.messageStatus || 'unknown').toLowerCase();
  return {
    eventId: payload.eventId || payload.id || null,
    providerMessageId: payload.providerMessageId || payload.messageId || payload.id || null,
    status,
    errorCode: payload.errorCode || null,
    provider,
    raw: payload,
  };
}

module.exports = { ReceiptProcessor };
