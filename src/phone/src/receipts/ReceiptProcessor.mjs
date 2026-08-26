'use strict';

import { createId } from '../support/utilities.mjs';
import { WebhookVerificationError } from '../errors/index.mjs';
import { ReceiptStateMachine } from './ReceiptStateMachine.mjs';
import { ReceiptDeduplicator } from './ReceiptDeduplicator.mjs';
import { MemoryReceiptStore } from './MemoryReceiptStore.mjs';
import { normalizeDeliveryStatus } from './DeliveryStatus.mjs';

export class ReceiptProcessor {
  constructor(options = {}) { this.providers = options.providers || new Map(); this.store = options.store || new MemoryReceiptStore(options); this.deduplicator = options.deduplicator || new ReceiptDeduplicator(options); this.machine = options.machine || new ReceiptStateMachine(); this.events = options.events || null; this.metrics = options.metrics || null; this.requireVerification = options.requireVerification === true; this.listeners = new Set(); }
  onReceipt(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  async process(providerName, request, options = {}) {
    const provider = this.providers.get(String(providerName).toLowerCase());
    if (!provider) throw new WebhookVerificationError(`Unknown phone webhook provider: ${providerName}`);
    const verified = await provider.verifyWebhook(request);
    if (!verified && (this.requireVerification || options.requireVerification !== false)) throw new WebhookVerificationError(undefined, { provider: providerName });
    const parsed = await provider.parseWebhook(request);
    return this.processNormalized({ receiptId: parsed.receiptId || createId('receipt'), provider: String(providerName).toLowerCase(), providerMessageId: parsed.providerMessageId, status: normalizeDeliveryStatus(parsed.status), to: parsed.to || null, from: parsed.from || null, errorCode: parsed.errorCode || null, timestamp: parsed.timestamp ? new Date(parsed.timestamp) : new Date(), raw: parsed.raw || request.body || request });
  }
  async processNormalized(receipt) {
    if (!receipt.providerMessageId) throw new TypeError('Delivery receipt requires providerMessageId');
    if (await this.deduplicator.seen(receipt)) { this.metrics?.increment('receipt_duplicates_total', { provider: receipt.provider }); return { duplicate: true, receipt }; }
    const previous = await this.store.get(receipt.provider, receipt.providerMessageId);
    const transition = this.machine.transition(previous?.status || 'unknown', receipt.status);
    if (!transition.allowed) { this.metrics?.increment('receipt_regressions_total', { provider: receipt.provider }); return { ignored: true, reason: transition.reason, previous, receipt }; }
    const stored = await this.store.update({ ...receipt, status: transition.status, previousStatus: previous?.status || null });
    this.metrics?.increment('receipts_total', { provider: receipt.provider, status: transition.status });
    this.events?.emit('phone:receipt:received', stored);
    if (transition.status === 'delivered') this.events?.emit('phone:message:delivered', stored);
    for (const listener of this.listeners) { try { await listener(stored); } catch (error) { this.events?.emit('phone:hook:error', { hook: 'receipt', error }); } }
    return { duplicate: false, changed: transition.changed, receipt: stored };
  }
}
export default ReceiptProcessor;
