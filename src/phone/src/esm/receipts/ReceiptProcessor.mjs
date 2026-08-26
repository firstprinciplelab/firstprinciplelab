
'use strict';

import { createHash } from 'node:crypto';
import { WebhookVerificationError } from '../errors/PhoneError.mjs';
import { DELIVERY_STATUS } from '../message/MessageResult.mjs';
import { PHONE_EVENTS } from '../events/PhoneEvents.mjs';
import { ReceiptStateMachine } from './ReceiptStateMachine.mjs';
import { safeClone, stableStringify } from '../support/utilities.mjs';

export class MemoryReceiptStore {
  constructor(options = {}) { this.maxMessages = Math.max(1, Number(options.maxMessages || 1_000_000)); this.messages = new Map(); this.providerIndex = new Map(); this.receipts = new Set(); }
  async register(result) {
    if (this.messages.size >= this.maxMessages && !this.messages.has(result.messageId)) this.messages.delete(this.messages.keys().next().value);
    const record = { messageId: result.messageId, providerMessageId: result.providerMessageId, provider: result.provider, status: result.status, history: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    this.messages.set(record.messageId, record); if (record.providerMessageId) this.providerIndex.set(`${record.provider}:${record.providerMessageId}`, record.messageId); return safeClone(record);
  }
  async resolve(provider, providerMessageId, messageId = null) { const id = messageId || this.providerIndex.get(`${provider}:${providerMessageId}`); return id ? safeClone(this.messages.get(id)) : null; }
  async save(record) { this.messages.set(record.messageId, safeClone(record)); return record; }
  async seen(receiptId) { return this.receipts.has(receiptId); }
  async markSeen(receiptId) { this.receipts.add(receiptId); }
  async get(messageId) { const record = this.messages.get(messageId); return record ? safeClone(record) : null; }
  snapshot() { return { type: 'memory', messages: this.messages.size, receipts: this.receipts.size }; }
  async close() { this.messages.clear(); this.providerIndex.clear(); this.receipts.clear(); }
}

function normalizeStatus(value) {
  const status = String(value || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (['delivered', 'deliverysuccess', 'success'].includes(status)) return DELIVERY_STATUS.DELIVERED;
  if (['sent', 'submitted'].includes(status)) return DELIVERY_STATUS.SENT;
  if (['accepted', 'queued', 'pending', 'received'].includes(status)) return DELIVERY_STATUS.ACCEPTED;
  if (['undelivered', 'rejected', 'expired'].includes(status)) return DELIVERY_STATUS.UNDELIVERED;
  if (['failed', 'error'].includes(status)) return DELIVERY_STATUS.FAILED;
  return DELIVERY_STATUS.ACCEPTED;
}

export class ReceiptProcessor {
  constructor(options = {}) {
    this.registry = options.registry; this.events = options.events; this.metrics = options.metrics; this.logger = options.logger;
    this.requireVerification = options.requireVerification === true;
    this.store = options.store || new MemoryReceiptStore(options);
    this.stateMachine = options.stateMachine || new ReceiptStateMachine();
    this.legacyHandler = null;
  }
  registerDeliveryReceiptHandler(callback) { if (typeof callback !== 'function') throw new TypeError('Delivery receipt handler must be a function'); this.legacyHandler = callback; return this; }
  processLegacy(data) { if (this.legacyHandler) return this.legacyHandler(data); this.logger?.info?.('No delivery receipt handler registered'); return undefined; }
  registerResult(result) { return this.store.register(result); }

  async process(providerName, request, options = {}) {
    const provider = this.registry.get(providerName);
    const verified = await provider.verifyWebhook?.(request);
    if ((options.requireVerification ?? this.requireVerification) && verified !== true) throw new WebhookVerificationError(undefined, { provider: providerName });
    const raw = await provider.parseWebhook?.(request) ?? request?.body ?? request;
    const normalized = typeof provider.normalizeReceipt === 'function' ? await provider.normalizeReceipt(raw, request) : this._normalize(providerName, raw);
    const receiptId = normalized.receiptId || createHash('sha256').update(stableStringify({ providerName, normalized })).digest('hex');
    if (await this.store.seen(receiptId)) { this.metrics?.increment?.('receipt_duplicates_total', 1, { provider: providerName }); return { duplicate: true, receiptId }; }
    await this.store.markSeen(receiptId);
    const current = await this.store.resolve(providerName, normalized.providerMessageId, normalized.messageId);
    const transition = this.stateMachine.transition(current || { messageId: normalized.messageId || `external:${providerName}:${normalized.providerMessageId}`, provider: providerName, providerMessageId: normalized.providerMessageId, status: DELIVERY_STATUS.CREATED, history: [] }, normalized.status, { receiptId, raw: safeClone(normalized.metadata || {}) });
    if (transition.applied) await this.store.save(transition.record);
    this.metrics?.increment?.('receipts_total', 1, { provider: providerName, status: normalized.status, applied: transition.applied });
    await this.events?.dispatch?.(PHONE_EVENTS.RECEIPT, { provider: providerName, receipt: normalized, transition });
    if (normalized.status === DELIVERY_STATUS.DELIVERED) await this.events?.dispatch?.(PHONE_EVENTS.DELIVERED, { provider: providerName, receipt: normalized, record: transition.record });
    if (this.legacyHandler) await this.legacyHandler(raw);
    return { duplicate: false, verified, receiptId, receipt: normalized, transition };
  }

  _normalize(provider, raw = {}) {
    const providerMessageId = raw.MessageSid || raw.messageId || raw.id || raw.data?.payload?.id || raw.message_uuid || raw['message-id'] || null;
    const status = normalizeStatus(raw.MessageStatus || raw.status || raw.data?.payload?.to?.[0]?.status || raw['message-status'] || raw.event_type);
    return { provider, providerMessageId, messageId: raw.messageIdInternal || raw.clientReference || null, status, receiptId: raw.idempotencyKey || raw.event?.id || null, metadata: raw };
  }
  getStatus(messageId) { return this.store.get(messageId); }
  snapshot() { return { requireVerification: this.requireVerification, store: this.store.snapshot?.() || null, legacyHandler: !!this.legacyHandler }; }
  async close() { this.legacyHandler = null; await this.store.close?.(); }
}

export default ReceiptProcessor;
